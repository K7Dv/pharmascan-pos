import http from 'node:http';
import os from 'node:os';
import { timingSafeEqual } from 'node:crypto';
import { getLocalLanAddresses } from './machineConfig.js';

const MAX_RPC_BODY_BYTES = 10 * 1024 * 1024;
const HEARTBEAT_INTERVAL_MS = 20_000;
const MAX_CLIENT_ID_LEN = 128;

const RPC_METHOD_MAX_ARGS = Object.freeze({
  // State & Auth (0-arg reads; 1-arg mutations block positional clientId/nowMs spoofing)
  getAllState: 0,
  getOwnerAuthStatus: 0,
  lockOwnerSession: 0,
  unlockOwnerSession: 1,
  setOwnerPin: 1,
  disableOwnerPin: 1,
  setOwnerAutoLockMinutes: 1,

  // Products
  listProducts: 0,
  saveProducts: 1,
  upsertProduct: 1,
  saveProductAtomic: 2,
  deleteProduct: 1,
  deleteProductAtomic: 1,
  adjustProductStockAtomic: 2,

  // Import
  previewImportProducts: 1,
  importProductsUpsert: 2,

  // Batches
  listBatches: 0,
  saveBatches: 1,
  addBatchAtomic: 2,
  adjustBatchQtyAtomic: 2,

  // Provider Mappings
  listProviderMappings: 0,
  saveProviderMappings: 1,

  // Scan History
  listScanHistory: 0,
  saveScanHistory: 1,
  recordScanHistory: 1,

  // Sales & Reports
  listSales: 1,
  completeSale: 1,
  getTodaySalesSummary: 1,
  getPeriodStatistics: 1,
  getDatabaseStats: 0,

  // Settings & Demo Flag
  getSettings: 0,
  saveSettings: 1,
  getDemoFlag: 0,
  setDemoFlag: 1,
});

export const ALLOWED_RPC_METHODS = new Set(Object.keys(RPC_METHOD_MAX_ARGS));

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  if (res.headersSent || res.writableEnded) return;
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    ...extraHeaders,
  });
  res.end(body);
}

function isAuthorizedRequest(req, getPairingKey) {
  const expectedRaw = typeof getPairingKey === 'function' ? getPairingKey() : '';
  const expected = String(expectedRaw || '').trim().toUpperCase();
  const received = String(req.headers['x-pharma-key'] || '').trim().toUpperCase();
  if (!expected || !received) return false;
  const expectedBuf = Buffer.from(expected, 'utf8');
  const receivedBuf = Buffer.from(received, 'utf8');
  if (expectedBuf.length !== receivedBuf.length) return false;
  return timingSafeEqual(expectedBuf, receivedBuf);
}

function resolveLanClientId(req) {
  const raw = String(req.headers['x-pharma-client-id'] || '')
    .trim()
    .slice(0, MAX_CLIENT_ID_LEN);
  if (!raw) return 'lan-anonymous';
  if (raw.toLowerCase() === 'local') return 'lan-client';
  return raw;
}

function readJsonBody(req, maxBytes = MAX_RPC_BODY_BYTES) {
  return new Promise((resolve) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    const finish = (outcome) => {
      if (settled) return;
      settled = true;
      resolve(outcome);
    };

    req.on('data', (chunk) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > maxBytes) {
        finish({ ok: false, status: 413, errorCode: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds 10 MB limit' });
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      if (settled) return;
      if (totalBytes === 0) {
        finish({ ok: false, status: 400, errorCode: 'BAD_REQUEST', message: 'Empty request body' });
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks, totalBytes).toString('utf8'));
        finish({ ok: true, value: parsed });
      } catch {
        finish({ ok: false, status: 400, errorCode: 'BAD_REQUEST', message: 'Invalid JSON body' });
      }
    });

    req.on('error', () => {
      finish({ ok: false, status: 400, errorCode: 'BAD_REQUEST', message: 'Request stream error' });
    });
  });
}

export function createLanServer({ dbController, getPairingKey, host = '0.0.0.0', port = 3847, onClientsChange }) {
  if (!dbController) throw new TypeError('dbController is required');
  if (typeof getPairingKey !== 'function') throw new TypeError('getPairingKey must be a function');

  let server = null;
  let running = false;
  let boundHost = host;
  let boundPort = port;
  let heartbeatTimer = null;
  let unsubscribeState = null;
  const sseClients = new Set();

  function notifyClientsChange() {
    try {
      onClientsChange?.(sseClients.size);
    } catch {
      // Isolate listener failures
    }
  }

  function removeSseClient(res) {
    if (sseClients.delete(res)) {
      notifyClientsChange();
    }
  }

  function broadcastSse(eventName, payload) {
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    let removed = false;
    for (const res of sseClients) {
      if (res.writableEnded || res.destroyed) {
        if (sseClients.delete(res)) removed = true;
        continue;
      }
      try {
        res.write(frame);
      } catch {
        if (sseClients.delete(res)) removed = true;
      }
    }
    if (removed) notifyClientsChange();
  }

  async function handleRequest(req, res) {
    let pathname = '/';
    try {
      pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname;
    } catch {
      sendJson(res, 400, { ok: false, errorCode: 'BAD_REQUEST', message: 'Invalid request URL' });
      return;
    }

    if (!isAuthorizedRequest(req, getPairingKey)) {
      sendJson(res, 401, { ok: false, errorCode: 'LAN_UNAUTHORIZED', message: 'Invalid pairing key' });
      return;
    }

    // GET /api/ping
    if (req.method === 'GET' && pathname === '/api/ping') {
      sendJson(res, 200, {
        ok: true,
        stateRev: dbController.getStateRev(),
        hostName: os.hostname(),
        serverTime: Date.now(),
      });
      return;
    }

    // GET /api/events (SSE)
    if (req.method === 'GET' && pathname === '/api/events') {
      req.setTimeout(0);
      res.setTimeout(0);
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      });
      res.flushHeaders?.();
      res.write(`event: ready\ndata: ${JSON.stringify({ rev: dbController.getStateRev() })}\n\n`);
      sseClients.add(res);
      notifyClientsChange();
      const cleanup = () => removeSseClient(res);
      req.on('close', cleanup);
      res.on('close', cleanup);
      res.on('error', cleanup);
      return;
    }

    // POST /api/rpc
    if (req.method === 'POST' && pathname === '/api/rpc') {
      const parsedBody = await readJsonBody(req, MAX_RPC_BODY_BYTES);
      if (!parsedBody.ok) {
        sendJson(
          res,
          parsedBody.status,
          { ok: false, errorCode: parsedBody.errorCode, message: parsedBody.message },
          parsedBody.status === 413 ? { Connection: 'close' } : {}
        );
        if (parsedBody.status === 413) {
          res.once('finish', () => req.destroy());
        }
        return;
      }

      const body = parsedBody.value;
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        sendJson(res, 400, { ok: false, errorCode: 'BAD_REQUEST', message: 'RPC payload must be an object' });
        return;
      }

      const method = body.method;
      const args = body.args === undefined ? [] : body.args;
      if (!Array.isArray(args)) {
        sendJson(res, 400, { ok: false, errorCode: 'BAD_REQUEST', message: 'RPC args must be an array' });
        return;
      }

      if (
        typeof method !== 'string' ||
        !ALLOWED_RPC_METHODS.has(method) ||
        typeof dbController[method] !== 'function'
      ) {
        sendJson(res, 404, { ok: false, errorCode: 'METHOD_NOT_ALLOWED', message: 'Unsupported RPC method' });
        return;
      }

      const maxArgs = RPC_METHOD_MAX_ARGS[method];
      const safeArgs = args.slice(0, maxArgs);
      const clientId = resolveLanClientId(req);

      try {
        const result = dbController.runAsClient(clientId, () => dbController[method](...safeArgs));
        sendJson(res, 200, { rpcOk: true, result });
      } catch (err) {
        sendJson(res, 200, {
          rpcOk: false,
          errorCode: err?.code || 'RPC_ERROR',
          message: err?.message || 'RPC execution failed',
        });
      }
      return;
    }

    sendJson(res, 404, { ok: false, errorCode: 'NOT_FOUND', message: 'Not found' });
  }

  function start(options = {}) {
    if (running && server) {
      return Promise.resolve({
        host: boundHost,
        port: boundPort,
        addresses: getLocalLanAddresses(),
      });
    }

    const targetHost = options.host ?? host;
    const targetPort = options.port ?? port;

    return new Promise((resolve, reject) => {
      const nextServer = http.createServer((req, res) => {
        handleRequest(req, res).catch(() => {
          sendJson(res, 500, { ok: false, errorCode: 'INTERNAL_ERROR', message: 'Internal server error' });
        });
      });

      const onStartupError = (err) => {
        nextServer.removeListener('listening', onListening);
        reject(err);
      };

      const onListening = () => {
        nextServer.removeListener('error', onStartupError);
        const addr = nextServer.address();
        server = nextServer;
        running = true;
        boundHost = targetHost;
        boundPort = typeof addr === 'object' && addr ? addr.port : targetPort;

        unsubscribeState = dbController.onStateChange((ev) => {
          broadcastSse('state', ev);
        });

        heartbeatTimer = setInterval(() => {
          let removed = false;
          for (const res of sseClients) {
            if (res.writableEnded || res.destroyed) {
              if (sseClients.delete(res)) removed = true;
              continue;
            }
            try {
              res.write(': ping\n\n');
            } catch {
              if (sseClients.delete(res)) removed = true;
            }
          }
          if (removed) notifyClientsChange();
        }, HEARTBEAT_INTERVAL_MS);
        heartbeatTimer.unref?.();

        resolve({
          host: boundHost,
          port: boundPort,
          addresses: getLocalLanAddresses(),
        });
      };

      nextServer.once('error', onStartupError);
      nextServer.once('listening', onListening);
      nextServer.listen(targetPort, targetHost);
    });
  }

  function stop() {
    if (unsubscribeState) {
      unsubscribeState();
      unsubscribeState = null;
    }
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    for (const res of sseClients) {
      try {
        res.end();
      } catch {
        // Ignore already closed stream
      }
    }
    const hadClients = sseClients.size > 0;
    sseClients.clear();
    if (hadClients) notifyClientsChange();

    if (!server) {
      running = false;
      return Promise.resolve();
    }

    const closingServer = server;
    server = null;
    running = false;

    return new Promise((resolve) => {
      closingServer.closeAllConnections?.();
      closingServer.close(() => resolve());
    });
  }

  function getInfo() {
    return {
      running,
      host: boundHost,
      port: boundPort,
      connectedClients: sseClients.size,
    };
  }

  return {
    start,
    stop,
    getInfo,
  };
}
