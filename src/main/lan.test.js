import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDatabaseController } from './database.js';
import { createLanClient, testLanConnection } from './lanClient.js';
import { createLanServer } from './lanServer.js';

function waitFor(predicate, timeoutMs = 4000, intervalMs = 25) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      if (predicate()) {
        resolve();
        return;
      }
      if (Date.now() - start >= timeoutMs) {
        reject(new Error('Timed out waiting for condition'));
        return;
      }
      setTimeout(check, intervalMs);
    };
    check();
  });
}

describe('LAN Host Server & Client (zero-dependency HTTP + SSE)', () => {
  const PAIRING_KEY = 'A1B2C3D4E5F60718293A4B5C';
  let tmpDir;
  let dbController;
  let server;
  let clients;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pharmascan-lan-'));
    dbController = createDatabaseController({
      dbPath: path.join(tmpDir, 'pharmascan.db'),
      isPackaged: true,
    });
    dbController.open();
    server = createLanServer({
      dbController,
      getPairingKey: () => PAIRING_KEY,
      host: '127.0.0.1',
      port: 0,
    });
    clients = [];
  });

  afterEach(async () => {
    for (const c of clients) {
      c.stop();
    }
    await server?.stop();
    dbController?.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function makeClient({ port, clientId, pairingKey = PAIRING_KEY, onStatusChange, onStateEvent, reconnectDelayMs = 100 }) {
    const c = createLanClient({
      getConfig: () => ({
        hostAddress: '127.0.0.1',
        lanPort: port,
        pairingKey,
        clientId,
      }),
      onStatusChange,
      onStateEvent,
      reconnectDelayMs,
    });
    clients.push(c);
    return c;
  }

  it('validates pairing key on ping (case-insensitive) and rejects unauthorized or disallowed RPC methods', async () => {
    const info = await server.start({ host: '127.0.0.1', port: 0 });

    const okPing = await testLanConnection({
      hostAddress: '127.0.0.1',
      port: info.port,
      pairingKey: PAIRING_KEY.toLowerCase(),
      clientId: 'pc-probe',
    });
    expect(okPing.ok).toBe(true);
    expect(okPing.stateRev).toBe(dbController.getStateRev());
    expect(typeof okPing.hostName).toBe('string');

    const badPing = await testLanConnection({
      hostAddress: '127.0.0.1',
      port: info.port,
      pairingKey: 'WRONG_KEY_1234567890',
      clientId: 'pc-probe',
    });
    expect(badPing.ok).toBe(false);
    expect(badPing.errorCode).toBe('LAN_UNAUTHORIZED');

    const missingPing = await testLanConnection({
      hostAddress: '127.0.0.1',
      port: info.port,
      pairingKey: '',
      clientId: 'pc-probe',
    });
    expect(missingPing.ok).toBe(false);
    expect(missingPing.errorCode).toBe('LAN_UNAUTHORIZED');

    const client = makeClient({ port: info.port, clientId: 'pc-1' });
    await expect(client.callRpc('clearAllData', [])).rejects.toMatchObject({
      code: 'METHOD_NOT_ALLOWED',
    });
    await expect(client.callRpc('close', [])).rejects.toMatchObject({
      code: 'METHOD_NOT_ALLOWED',
    });
  });

  it('completes RPC round-trips and preserves thrown OWNER_LOCKED errors without marking client offline', async () => {
    const info = await server.start({ host: '127.0.0.1', port: 0 });
    const client = makeClient({ port: info.port, clientId: 'pc-1' });

    const saved = await client.callRpc('saveProductAtomic', [
      { id: 'p-lan', code: '6130009100001', name: 'LAN Med', providerPrice: 250, stock: 8 },
      { logPurchase: false },
    ]);
    expect(saved.ok).toBe(true);

    const state = await client.callRpc('getAllState', []);
    expect(state.products.some((p) => p.id === 'p-lan')).toBe(true);

    // Enable PIN and lock pc-1; saveProviderMappings throws OWNER_LOCKED
    dbController.setOwnerPin({ newPin: '5678' });
    dbController.lockOwnerSession();
    await expect(client.callRpc('saveProviderMappings', [[]])).rejects.toMatchObject({
      code: 'OWNER_LOCKED',
    });
    expect(client.getStatus().state).not.toBe('offline');
  });

  it('isolates Owner PIN sessions per PC and blocks local header and positional-arg spoofing', async () => {
    const info = await server.start({ host: '127.0.0.1', port: 0 });
    // Host unlocks its own 'local' session
    dbController.setOwnerPin({ newPin: '1234' });
    expect(dbController.isOwnerUnlocked(Date.now(), 'local')).toBe(true);

    const client1 = makeClient({ port: info.port, clientId: 'pc-1' });
    const client2 = makeClient({ port: info.port, clientId: 'pc-2' });
    const spoofClient = makeClient({ port: info.port, clientId: 'local' });

    // pc-1 unlocks its own session; pc-2 stays locked
    const unlock1 = await client1.callRpc('unlockOwnerSession', ['1234']);
    expect(unlock1.ok).toBe(true);

    const pc1Save = await client1.callRpc('saveProductAtomic', [
      { id: 'p-c1', code: '6130009200001', name: 'PC1 Product', providerPrice: 100, stock: 3 },
      { logPurchase: false },
    ]);
    expect(pc1Save.ok).toBe(true);

    const pc2Save = await client2.callRpc('saveProductAtomic', [
      { id: 'p-c2', code: '6130009200002', name: 'PC2 Product', providerPrice: 100, stock: 3 },
      { logPurchase: false },
    ]);
    expect(pc2Save.ok).toBe(false);
    expect(pc2Save.errorCode).toBe('OWNER_LOCKED');

    // Spoofing x-pharma-client-id: 'local' cannot hijack Host's unlocked 'local' session
    const spoofSave = await spoofClient.callRpc('saveProductAtomic', [
      { id: 'p-spoof', code: '6130009200003', name: 'Spoof', providerPrice: 100, stock: 3 },
      { logPurchase: false },
    ]);
    expect(spoofSave.ok).toBe(false);
    expect(spoofSave.errorCode).toBe('OWNER_LOCKED');

    // Positional argument ['local'] is sliced away by arity enforcement (maxArgs=0)
    const spoofState = await client2.callRpc('getAllState', ['local']);
    expect(spoofState.ownerAuth.unlocked).toBe(false);
  });

  it('prevents overselling when two PCs concurrently sell the last box (stock: 1)', async () => {
    const info = await server.start({ host: '127.0.0.1', port: 0 });
    dbController.saveProductAtomic(
      { id: 'p-last', code: '6130009300001', name: 'Last Box', providerPrice: 400, stock: 1 },
      { logPurchase: false }
    );

    const client1 = makeClient({ port: info.port, clientId: 'pc-1' });
    const client2 = makeClient({ port: info.port, clientId: 'pc-2' });

    const [r1, r2] = await Promise.all([
      client1.callRpc('completeSale', [{ items: [{ productId: 'p-last', qty: 1 }] }]),
      client2.callRpc('completeSale', [{ items: [{ productId: 'p-last', qty: 1 }] }]),
    ]);

    const successes = [r1, r2].filter((r) => r.ok);
    const failures = [r1, r2].filter((r) => !r.ok);
    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);
    expect(['OUT_OF_STOCK', 'INSUFFICIENT_STOCK']).toContain(failures[0].errorCode);
    expect(dbController.listProducts().find((p) => p.id === 'p-last').stock).toBe(0);
  });

  it('broadcasts ready and real-time state SSE events on mutations', async () => {
    const info = await server.start({ host: '127.0.0.1', port: 0 });
    dbController.saveProductAtomic(
      { id: 'p-sse', code: '6130009400001', name: 'SSE Med', providerPrice: 150, stock: 5 },
      { logPurchase: false }
    );

    const events = [];
    const client2 = makeClient({
      port: info.port,
      clientId: 'pc-2',
      onStateEvent: (ev) => events.push(ev),
    });
    client2.startEvents();
    // Calling startEvents() again must be idempotent
    client2.startEvents();

    await waitFor(() => events.some((e) => e.type === 'ready'));
    const saleRes = dbController.completeSale({ items: [{ productId: 'p-sse', qty: 1 }] });
    expect(saleRes.ok).toBe(true);

    await waitFor(() => events.some((e) => e.type === 'state' && e.reason === 'sale'));
    const stateEv = events.find((e) => e.type === 'state' && e.reason === 'sale');
    expect(stateEv.rev).toBe(saleRes.state.stateRev);
    expect(server.getInfo().connectedClients).toBe(1);
  });

  it('transitions to reconnecting when Host stops and automatically reconnects after restart on same port', async () => {
    const info = await server.start({ host: '127.0.0.1', port: 0 });
    const statuses = [];
    const events = [];

    const client = makeClient({
      port: info.port,
      clientId: 'pc-reconnect',
      reconnectDelayMs: 80,
      onStatusChange: (s) => statuses.push(s.state),
      onStateEvent: (ev) => events.push(ev),
    });

    client.startEvents();
    await waitFor(() => client.getStatus().state === 'connected' && events.some((e) => e.type === 'ready'));

    await server.stop();
    await waitFor(() => statuses.includes('reconnecting'));

    await server.start({ host: '127.0.0.1', port: info.port });
    await waitFor(() => client.getStatus().state === 'connected' && events.filter((e) => e.type === 'ready').length >= 2);

    dbController.notifyStateChange('post-restart');
    await waitFor(() => events.some((e) => e.type === 'state' && e.reason === 'post-restart'));
  });

  it('fires onClientsChange on SSE connect/stop and triggers reconnecting on silent heartbeat timeout', async () => {
    const clientCounts = [];
    const trackedServer = createLanServer({
      dbController,
      getPairingKey: () => PAIRING_KEY,
      host: '127.0.0.1',
      port: 0,
      onClientsChange: (count) => clientCounts.push(count),
    });

    const silentSockets = new Set();
    const silentMock = http.createServer((req, res) => {
      silentSockets.add(res);
      res.on('close', () => silentSockets.delete(res));
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      });
      res.flushHeaders?.();
      res.write('event: ready\ndata: {"rev":1}\n\n');
      // Intentionally silent — no heartbeat pings
    });

    try {
      const info = await trackedServer.start({ host: '127.0.0.1', port: 0 });
      const trackedClient = makeClient({ port: info.port, clientId: 'pc-count' });
      trackedClient.startEvents();
      await waitFor(() => clientCounts.includes(1));

      trackedClient.stop();
      await waitFor(() => clientCounts[clientCounts.length - 1] === 0);

      // Verify stop() also notifies 0 when a client is connected
      trackedClient.startEvents();
      await waitFor(() => trackedServer.getInfo().connectedClients === 1);
      await trackedServer.stop();
      expect(clientCounts[clientCounts.length - 1]).toBe(0);

      // Verify sseIdleTimeoutMs detects a dead/silent SSE stream and transitions to 'reconnecting'
      await new Promise((resolve) => silentMock.listen(0, '127.0.0.1', resolve));
      const mockPort = silentMock.address().port;
      const statuses = [];
      const idleClient = createLanClient({
        getConfig: () => ({
          hostAddress: '127.0.0.1',
          lanPort: mockPort,
          pairingKey: PAIRING_KEY,
          clientId: 'pc-idle',
        }),
        reconnectDelayMs: 500,
        sseIdleTimeoutMs: 120,
        onStatusChange: (s) => statuses.push(s.state),
      });
      clients.push(idleClient);
      idleClient.startEvents();

      await waitFor(() => statuses.includes('connected'));
      await waitFor(() => statuses.includes('reconnecting'), 2000);
      idleClient.stop();
    } finally {
      await trackedServer.stop();
      for (const s of silentSockets) {
        try {
          s.destroy();
        } catch {
          // Ignore teardown
        }
      }
      silentMock.closeAllConnections?.();
      await new Promise((resolve) => silentMock.close(() => resolve()));
    }
  });
});
