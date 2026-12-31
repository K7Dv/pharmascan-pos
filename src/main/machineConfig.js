import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';

export const DEFAULT_LAN_PORT = 3847;
export const VALID_LAN_MODES = ['standalone', 'host', 'client'];

const DEFAULT_STATION_SETTINGS = Object.freeze({
  maxDelayMs: 60,
  azertyFix: false,
  audioEnabled: true,
  autoAddToBasket: true,
});

function generatePairingKey() {
  return randomBytes(12).toString('hex').toUpperCase();
}

function isValidLanPort(value) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1024 && value <= 65535;
}

function normalizeHostAddress(raw) {
  if (raw === null || raw === undefined) return '';
  let clean = String(raw).trim();
  if (!clean) return '';
  clean = clean.replace(/^https?:\/\//i, '');
  clean = clean.split(/[/?#]/)[0].trim();
  clean = clean.replace(/:\d+$/, '').trim();
  return clean;
}

function normalizeStationSettings(raw, base = DEFAULT_STATION_SETTINGS) {
  const merged = {
    maxDelayMs: base.maxDelayMs,
    azertyFix: base.azertyFix,
    audioEnabled: base.audioEnabled,
    autoAddToBasket: base.autoAddToBasket,
  };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return merged;
  }
  if (raw.maxDelayMs !== undefined) {
    const num = Number(raw.maxDelayMs);
    if (Number.isFinite(num)) {
      merged.maxDelayMs = Math.min(150, Math.max(20, Math.floor(num)));
    }
  }
  for (const key of ['azertyFix', 'audioEnabled', 'autoAddToBasket']) {
    if (typeof raw[key] === 'boolean') {
      merged[key] = raw[key];
    }
  }
  return merged;
}

function cloneSnapshot(config) {
  return {
    ...config,
    stationSettings: { ...config.stationSettings },
  };
}

function createDefaultConfig() {
  return {
    clientId: randomUUID(),
    lanMode: 'standalone',
    lanPort: DEFAULT_LAN_PORT,
    pairingKey: generatePairingKey(),
    hostAddress: '',
    stationSettings: { ...DEFAULT_STATION_SETTINGS },
  };
}

function writeJsonAtomic(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const suffix = randomBytes(4).toString('hex');
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${suffix}.tmp`;
  try {
    fs.writeFileSync(tmpPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup errors
    }
    throw err;
  }
}

export function getLocalLanAddresses() {
  const interfaces = os.networkInterfaces();
  const seen = new Set();
  for (const entries of Object.values(interfaces)) {
    if (!Array.isArray(entries)) continue;
    for (const addr of entries) {
      if ((addr.family === 'IPv4' || addr.family === 4) && !addr.internal && addr.address) {
        seen.add(addr.address);
      }
    }
  }
  return Array.from(seen).sort();
}

export function createMachineConfigStore({ configPath }) {
  if (!configPath || typeof configPath !== 'string') {
    throw new TypeError('configPath must be a non-empty string');
  }

  let current = null;

  function load() {
    let raw = null;
    let needsWrite = false;

    if (!fs.existsSync(configPath)) {
      needsWrite = true;
    } else {
      try {
        const text = fs.readFileSync(configPath, 'utf8');
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          needsWrite = true;
        } else {
          raw = parsed;
        }
      } catch {
        needsWrite = true;
      }
    }

    if (!raw) {
      const defaults = createDefaultConfig();
      writeJsonAtomic(configPath, defaults);
      current = defaults;
      return cloneSnapshot(current);
    }

    const clientId =
      typeof raw.clientId === 'string' && raw.clientId.trim().length > 0
        ? raw.clientId.trim()
        : randomUUID();
    if (clientId !== raw.clientId) needsWrite = true;

    const lanMode = VALID_LAN_MODES.includes(raw.lanMode) ? raw.lanMode : 'standalone';
    if (lanMode !== raw.lanMode) needsWrite = true;

    const lanPort = isValidLanPort(raw.lanPort) ? raw.lanPort : DEFAULT_LAN_PORT;
    if (lanPort !== raw.lanPort) needsWrite = true;

    const pairingKey =
      typeof raw.pairingKey === 'string' && raw.pairingKey.trim().length >= 8
        ? raw.pairingKey.trim()
        : generatePairingKey();
    if (pairingKey !== raw.pairingKey) needsWrite = true;

    const hostAddress = normalizeHostAddress(raw.hostAddress);
    if (hostAddress !== raw.hostAddress) needsWrite = true;

    const stationSettings = normalizeStationSettings(raw.stationSettings, DEFAULT_STATION_SETTINGS);
    const rawStation = raw.stationSettings;
    if (
      !rawStation ||
      typeof rawStation !== 'object' ||
      Array.isArray(rawStation) ||
      stationSettings.maxDelayMs !== rawStation.maxDelayMs ||
      stationSettings.azertyFix !== rawStation.azertyFix ||
      stationSettings.audioEnabled !== rawStation.audioEnabled ||
      stationSettings.autoAddToBasket !== rawStation.autoAddToBasket
    ) {
      needsWrite = true;
    }

    const normalized = {
      clientId,
      lanMode,
      lanPort,
      pairingKey,
      hostAddress,
      stationSettings,
    };

    if (needsWrite) {
      writeJsonAtomic(configPath, normalized);
    }
    current = normalized;
    return cloneSnapshot(current);
  }

  function get() {
    if (!current) return load();
    return cloneSnapshot(current);
  }

  function update(patch = {}) {
    if (!current) load();
    const input = patch && typeof patch === 'object' && !Array.isArray(patch) ? patch : {};

    if (input.lanMode !== undefined && !VALID_LAN_MODES.includes(input.lanMode)) {
      throw new Error('Invalid lanMode');
    }
    if (input.lanPort !== undefined && !isValidLanPort(input.lanPort)) {
      throw new Error('Invalid lanPort');
    }
    if (input.pairingKey !== undefined) {
      if (typeof input.pairingKey !== 'string' || input.pairingKey.trim().length < 8) {
        throw new Error('Invalid pairingKey');
      }
    }

    const next = {
      clientId: current.clientId,
      lanMode: input.lanMode !== undefined ? input.lanMode : current.lanMode,
      lanPort: input.lanPort !== undefined ? input.lanPort : current.lanPort,
      pairingKey: input.pairingKey !== undefined ? input.pairingKey.trim() : current.pairingKey,
      hostAddress:
        input.hostAddress !== undefined ? normalizeHostAddress(input.hostAddress) : current.hostAddress,
      stationSettings:
        input.stationSettings !== undefined
          ? normalizeStationSettings(input.stationSettings, current.stationSettings)
          : { ...current.stationSettings },
    };

    writeJsonAtomic(configPath, next);
    current = next;
    return cloneSnapshot(current);
  }

  function regeneratePairingKey() {
    if (!current) load();
    const next = {
      ...current,
      pairingKey: generatePairingKey(),
      stationSettings: { ...current.stationSettings },
    };
    writeJsonAtomic(configPath, next);
    current = next;
    return cloneSnapshot(current);
  }

  return {
    configPath,
    load,
    get,
    update,
    regeneratePairingKey,
  };
}
