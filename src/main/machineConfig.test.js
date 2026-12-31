import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createMachineConfigStore,
  DEFAULT_LAN_PORT,
  getLocalLanAddresses,
  VALID_LAN_MODES,
} from './machineConfig.js';

describe('machineConfig store', () => {
  let tmpDir;
  let configPath;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pharmascan-mc-'));
    configPath = path.join(tmpDir, 'machine-config.json');
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('creates configPath on first load() with valid defaults', () => {
    const store = createMachineConfigStore({ configPath });
    const cfg = store.load();

    expect(fs.existsSync(configPath)).toBe(true);
    expect(VALID_LAN_MODES).toEqual(['standalone', 'host', 'client']);
    expect(DEFAULT_LAN_PORT).toBe(3847);
    expect(cfg.clientId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(cfg.pairingKey).toMatch(/^[0-9A-F]{24}$/);
    expect(cfg.lanMode).toBe('standalone');
    expect(cfg.lanPort).toBe(3847);
    expect(cfg.hostAddress).toBe('');
    expect(cfg.stationSettings).toEqual({
      maxDelayMs: 60,
      azertyFix: false,
      audioEnabled: true,
      autoAddToBasket: true,
    });
  });

  it('preserves clientId, pairingKey, and saved updates across reloads', () => {
    const first = createMachineConfigStore({ configPath });
    const initial = first.load();
    first.update({
      lanMode: 'client',
      lanPort: 4000,
      hostAddress: '192.168.1.42',
      stationSettings: { autoAddToBasket: false },
    });

    const second = createMachineConfigStore({ configPath });
    const reloaded = second.load();
    expect(reloaded.clientId).toBe(initial.clientId);
    expect(reloaded.pairingKey).toBe(initial.pairingKey);
    expect(reloaded.lanMode).toBe('client');
    expect(reloaded.lanPort).toBe(4000);
    expect(reloaded.hostAddress).toBe('192.168.1.42');
    expect(reloaded.stationSettings.autoAddToBasket).toBe(false);
    expect(reloaded.stationSettings.audioEnabled).toBe(true);
  });

  it('recovers cleanly to valid defaults when config JSON is corrupt', () => {
    fs.writeFileSync(configPath, '{not valid json!!!', 'utf8');
    const store = createMachineConfigStore({ configPath });
    const cfg = store.load();

    expect(cfg.lanMode).toBe('standalone');
    expect(cfg.lanPort).toBe(3847);
    expect(cfg.clientId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(cfg.pairingKey).toMatch(/^[0-9A-F]{24}$/);

    const disk = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    expect(disk.clientId).toBe(cfg.clientId);
  });

  it('merges partial stationSettings, clamps maxDelayMs, and normalizes hostAddress including :port', () => {
    const store = createMachineConfigStore({ configPath });
    store.load();

    const updated = store.update({
      hostAddress: '  http://192.168.1.50:3847/api/health  ',
      stationSettings: { azertyFix: true, maxDelayMs: 999 },
    });

    expect(updated.hostAddress).toBe('192.168.1.50');
    expect(updated.stationSettings).toEqual({
      maxDelayMs: 150,
      azertyFix: true,
      audioEnabled: true,
      autoAddToBasket: true,
    });

    const low = store.update({
      hostAddress: 'https://POSTE-HOST/',
      stationSettings: { maxDelayMs: 5 },
    });
    expect(low.hostAddress).toBe('POSTE-HOST');
    expect(low.stationSettings.maxDelayMs).toBe(20);
  });

  it('rejects invalid lanMode, out-of-range lanPort, and short/non-string pairingKey without mutating config', () => {
    const store = createMachineConfigStore({ configPath });
    const initial = store.load();

    expect(() => store.update({ lanMode: 'mesh' })).toThrow('Invalid lanMode');
    expect(() => store.update({ lanPort: 80 })).toThrow('Invalid lanPort');
    expect(() => store.update({ lanPort: 70000 })).toThrow('Invalid lanPort');
    expect(() => store.update({ lanPort: 3847.5 })).toThrow('Invalid lanPort');
    expect(() => store.update({ pairingKey: 'SHORT' })).toThrow('Invalid pairingKey');
    expect(() => store.update({ pairingKey: 123456789 })).toThrow('Invalid pairingKey');

    expect(store.get()).toEqual(initial);
    const disk = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    expect(disk).toEqual(initial);
  });

  it('regenerates pairingKey persistently and returns non-loopback IPv4 LAN addresses', () => {
    const store = createMachineConfigStore({ configPath });
    const initial = store.load();
    const rotated = store.regeneratePairingKey();

    expect(rotated.pairingKey).toMatch(/^[0-9A-F]{24}$/);
    expect(rotated.pairingKey).not.toBe(initial.pairingKey);
    expect(JSON.parse(fs.readFileSync(configPath, 'utf8')).pairingKey).toBe(rotated.pairingKey);

    const addrs = getLocalLanAddresses();
    expect(Array.isArray(addrs)).toBe(true);
    expect(addrs).not.toContain('127.0.0.1');
    for (const ip of addrs) {
      expect(ip).toMatch(/^\d{1,3}(\.\d{1,3}){3}$/);
    }
  });
});
