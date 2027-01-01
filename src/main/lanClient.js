import http from 'node:http';
import { StringDecoder } from 'node:string_decoder';

const DEFAULT_BACKOFF_STEPS_MS = [1000, 2000, 4000, 5000];

function makeLanError(code, message) {
  const err = new Error(message || code);
  err.code = code;
  return err;
}

function cleanHostInput(raw) {
  let clean = String(raw || '').trim();
  if (!clean) return '';
  clean = clean.replace(/^https?:\/\//i, '');
  clean = clean.split(/[/?#]/)[0].trim();
  clean = clean.replace(/:\d+$/, '').trim();
  return clean;
}

export function buildHostBaseUrl(hostAddress, port) {
  const cleanHost = cleanHostInput(hostAddress);
  const portNum = Number(port);
  if (!cleanHost || !Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
    throw makeLanError('INVALID_HOST', 'Adresse hôte ou port LAN invalide');
  }
  return `http://${cleanHost}:${portNum}`;
}

function requestJson({ baseUrl, method = 'GET', path = '/', pairingKey = '', clientId = '', body = null, timeoutMs = 4000 }) {
  return new Promise((resolve, reject) => {
    let url;
    try {
      url = new URL(path, baseUrl);
    } catch {
      reject(makeLanError('INVALID_HOST', 'Invalid LAN URL'));
      return;
    }

    const payload = body !== null && body !== undefined ? Buffer.from(JSON.stringify(body), 'utf8') : null;
    const headers = {
      'x-pharma-key': String(pairingKey || '').trim().toUpperCase(),
      'x-pharma-client-id': String(clientId || '').trim(),
    };
    if (payload) {
      headers['Content-Type'] = 'application/json; charset=utf-8';
      headers['Content-Length'] = payload.length;
    }

    let settled = false;
    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    const req = http.request(
      {
        hostname: url.hostname,
        port: Number(url.port) || 80,
        path: url.pathname + url.search,
        method,
        headers,
        agent: false,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        res.on('end', () => {
          if (settled) return;
          settled = true;
          const text = Buffer.concat(chunks).toString('utf8');
          let parsed = null;
          try {
            parsed = text ? JSON.parse(text) : null;
          } catch {
            parsed = null;
          }
          resolve({ statusCode: res.statusCode || 0, body: parsed, rawText: text });
        });
        res.on('error', (err) => {
          fail(makeLanError('LAN_OFFLINE', err?.message || 'Host connection interrupted'));
        });
      }
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(makeLanError('LAN_TIMEOUT', 'LAN request timed out'));
    });

    req.on('error', (err) => {
      if (err?.code === 'LAN_TIMEOUT') {
        fail(err);
        return;
      }
      fail(makeLanError('LAN_OFFLINE', err?.message || 'Could not reach LAN host'));
    });

    if (payload) {
      req.write(payload);
    }
    req.end();
  });
}

export async function testLanConnection({
  hostAddress,
  port,
  pairingKey,
  clientId = 'lan-probe',
  timeoutMs = 4000,
}) {
  const startedAt = Date.now();
  let baseUrl = '';
  try {
    baseUrl = buildHostBaseUrl(hostAddress, port);
    const res = await requestJson({
      baseUrl,
      method: 'GET',
      path: '/api/ping',
      pairingKey,
      clientId,
      timeoutMs,
    });
    if (res.statusCode === 401) {
      return {
        ok: false,
        errorCode: 'LAN_UNAUTHORIZED',
        message: res.body?.message || 'Invalid pairing key',
      };
    }
    if (res.statusCode !== 200 || !res.body?.ok) {
      return {
        ok: false,
        errorCode: res.body?.errorCode || 'LAN_OFFLINE',
        message: res.body?.message || `Unexpected status ${res.statusCode}`,
      };
    }
    return {
      ok: true,
      stateRev: res.body.stateRev,
      hostName: res.body.hostName || '',
      latencyMs: Math.max(0, Date.now() - startedAt),
    };
  } catch (err) {
    return {
      ok: false,
      errorCode: err?.code || 'LAN_OFFLINE',
      message: err?.message || 'Could not reach LAN host',
    };
  }
}

export function createLanClient({
  getConfig,
  onStatusChange,
  onStateEvent,
  reconnectDelayMs = null,
  sseConnectTimeoutMs = 10000,
  sseIdleTimeoutMs = 45000,
}) {
  if (typeof getConfig !== 'function') throw new TypeError('getConfig must be a function');

  let status = {
    state: 'idle',
    lastError: null,
    lastConnectedAt: null,
    hostUrl: '',
  };

  let sseLoopActive = false;
  let stopped = true;
  let attemptIndex = 0;
  let reconnectTimer = null;
  let activeSseReq = null;
  let activeSseRes = null;

  function getStatus() {
    return { ...status };
  }

  function setStatus(patch) {
    const next = { ...status, ...patch };
    if (
      next.state === status.state &&
      next.lastError === status.lastError &&
      next.lastConnectedAt === status.lastConnectedAt &&
      next.hostUrl === status.hostUrl
    ) {
      return;
    }
    status = next;
    try {
      onStatusChange?.(getStatus());
    } catch {
      // Isolate status listener failures
    }
  }

  function clearReconnectTimer() {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  function destroyActiveSse() {
    if (activeSseRes) {
      const res = activeSseRes;
      activeSseRes = null;
      try {
        res.destroy();
      } catch {
        // Ignore teardown error
      }
    }
    if (activeSseReq) {
      const req = activeSseReq;
      activeSseReq = null;
      try {
        req.destroy();
      } catch {
        // Ignore teardown error
      }
    }
  }

  function emitParsedSseFrame(rawFrame) {
    const lines = rawFrame.split('\n');
    let eventName = 'message';
    const dataLines = [];
    for (const line of lines) {
      if (!line || line.startsWith(':')) continue;
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (dataLines.length === 0) return;
    if (eventName !== 'ready' && eventName !== 'state') return;
    let parsed = null;
    try {
      parsed = JSON.parse(dataLines.join('\n'));
    } catch {
      return;
    }
    try {
      onStateEvent?.({ type: eventName, ...parsed });
    } catch {
      // Isolate consumer errors so SSE stream stays alive
    }
  }

  function scheduleReconnect(reason) {
    if (stopped || !sseLoopActive) return;
    clearReconnectTimer();
    const delay =
      typeof reconnectDelayMs === 'number' && reconnectDelayMs >= 0
        ? reconnectDelayMs
        : DEFAULT_BACKOFF_STEPS_MS[Math.min(attemptIndex, DEFAULT_BACKOFF_STEPS_MS.length - 1)];
    attemptIndex += 1;
    setStatus({ state: 'reconnecting', lastError: reason || null });
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      if (!stopped && sseLoopActive) {
        connectSse();
      }
    }, delay);
    reconnectTimer.unref?.();
  }

  function connectSse() {
    if (stopped || !sseLoopActive) return;
    destroyActiveSse();

    let cfg;
    let baseUrl;
    try {
      cfg = getConfig() || {};
      baseUrl = buildHostBaseUrl(cfg.hostAddress, cfg.lanPort);
    } catch (err) {
      setStatus({ state: 'offline', lastError: err?.message || 'Invalid host', hostUrl: '' });
      scheduleReconnect(err?.message || 'Invalid host');
      return;
    }

    const url = new URL('/api/events', baseUrl);
    if (attemptIndex === 0) {
      setStatus({ state: 'connecting', lastError: null, hostUrl: baseUrl });
    } else {
      setStatus({ state: 'reconnecting', hostUrl: baseUrl });
    }

    let handledClose = false;
    const handleDisconnect = (reason) => {
      if (handledClose || stopped) return;
      handledClose = true;
      destroyActiveSse();
      scheduleReconnect(reason);
    };

    const onConnectTimeout = () => handleDisconnect('SSE connect timeout');

    const req = http.request(
      {
        hostname: url.hostname,
        port: Number(url.port) || 80,
        path: url.pathname,
        method: 'GET',
        headers: {
          Accept: 'text/event-stream',
          'x-pharma-key': String(cfg.pairingKey || '').trim().toUpperCase(),
          'x-pharma-client-id': String(cfg.clientId || '').trim(),
        },
        agent: false,
      },
      (res) => {
        if (stopped) {
          res.destroy();
          return;
        }
        activeSseRes = res;

        if (res.statusCode === 401) {
          handledClose = true;
          sseLoopActive = false;
          clearReconnectTimer();
          destroyActiveSse();
          setStatus({
            state: 'unauthorized',
            lastError: 'Invalid pairing key',
            hostUrl: baseUrl,
          });
          return;
        }

        if (res.statusCode !== 200) {
          res.resume();
          handleDisconnect(`SSE status ${res.statusCode}`);
          return;
        }

        req.removeListener('timeout', onConnectTimeout);
        req.setTimeout(0);
        res.setTimeout(sseIdleTimeoutMs, () => handleDisconnect('SSE heartbeat timeout'));

        attemptIndex = 0;
        setStatus({
          state: 'connected',
          lastError: null,
          lastConnectedAt: Date.now(),
          hostUrl: baseUrl,
        });

        const decoder = new StringDecoder('utf8');
        let buffer = '';

        res.on('data', (chunk) => {
          if (stopped) return;
          buffer += decoder.write(chunk).replace(/\r\n/g, '\n');
          let sepIdx = buffer.indexOf('\n\n');
          while (sepIdx !== -1) {
            const rawFrame = buffer.slice(0, sepIdx);
            buffer = buffer.slice(sepIdx + 2);
            emitParsedSseFrame(rawFrame);
            sepIdx = buffer.indexOf('\n\n');
          }
        });

        res.on('end', () => handleDisconnect('SSE stream closed'));
        res.on('close', () => handleDisconnect('SSE connection closed'));
        res.on('error', (err) => handleDisconnect(err?.message || 'SSE stream error'));
      }
    );

    activeSseReq = req;
    req.setTimeout(sseConnectTimeoutMs, onConnectTimeout);
    req.on('error', (err) => handleDisconnect(err?.message || 'SSE connection failed'));
    req.end();
  }

  function startEvents() {
    if (sseLoopActive && !stopped) return;
    stopped = false;
    sseLoopActive = true;
    attemptIndex = 0;
    clearReconnectTimer();
    connectSse();
  }

  function stop() {
    stopped = true;
    sseLoopActive = false;
    attemptIndex = 0;
    clearReconnectTimer();
    destroyActiveSse();
    setStatus({ state: 'idle', lastError: null });
  }

  async function callRpc(method, args = [], { timeoutMs = 15000 } = {}) {
    const cfg = getConfig() || {};
    const baseUrl = buildHostBaseUrl(cfg.hostAddress, cfg.lanPort);
    let res;
    try {
      res = await requestJson({
        baseUrl,
        method: 'POST',
        path: '/api/rpc',
        pairingKey: cfg.pairingKey,
        clientId: cfg.clientId,
        body: { method, args },
        timeoutMs,
      });
    } catch (err) {
      const code = err?.code || 'LAN_OFFLINE';
      setStatus({
        state: sseLoopActive && !stopped ? 'reconnecting' : 'offline',
        lastError: err?.message || code,
        hostUrl: baseUrl,
      });
      throw makeLanError(code, err?.message || 'Could not reach LAN host');
    }

    if (res.statusCode === 401) {
      setStatus({
        state: 'unauthorized',
        lastError: res.body?.message || 'Invalid pairing key',
        hostUrl: baseUrl,
      });
      throw makeLanError('LAN_UNAUTHORIZED', res.body?.message || 'Invalid pairing key');
    }

    if (res.statusCode !== 200) {
      throw makeLanError(
        res.body?.errorCode || 'RPC_ERROR',
        res.body?.message || `HTTP ${res.statusCode}`
      );
    }

    if (res.body && res.body.rpcOk === true) {
      setStatus({ lastConnectedAt: Date.now(), hostUrl: baseUrl });
      return res.body.result;
    }

    if (res.body && res.body.rpcOk === false) {
      setStatus({ lastConnectedAt: Date.now(), hostUrl: baseUrl });
      throw makeLanError(res.body.errorCode || 'RPC_ERROR', res.body.message || 'RPC execution failed');
    }

    throw makeLanError('RPC_ERROR', 'Malformed RPC response');
  }

  return {
    callRpc,
    startEvents,
    stop,
    getStatus,
  };
}
