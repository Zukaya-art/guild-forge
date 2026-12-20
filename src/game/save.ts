import { SAVE_VERSION } from './data';
import type { GameState } from './types';

export const SAVE_KEY = 'guild-forge/save/v1';
export const BACKUP_KEY = 'guild-forge/save/backup';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

interface SaveEnvelope {
  app: 'guild-forge';
  version: number;
  savedAt: number;
  state: GameState;
}

export function serialize(state: GameState, now = Date.now()): string {
  const env: SaveEnvelope = { app: 'guild-forge', version: SAVE_VERSION, savedAt: now, state };
  return JSON.stringify(env);
}

/** セーブデータの妥当性検証。不正なら null */
export function deserialize(raw: string): GameState | null {
  let env: unknown;
  try {
    env = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!env || typeof env !== 'object') return null;
  const e = env as Partial<SaveEnvelope>;
  if (e.app !== 'guild-forge' || typeof e.version !== 'number' || !e.state) return null;
  if (e.version > SAVE_VERSION) return null;
  const s = migrate(e.state, e.version);
  return isValidState(s) ? sanitize(s) : null;
}

function migrate(state: GameState, _from: number): GameState {
  // Ver.0.1.0 時点ではマイグレーション不要。将来のバージョンでここに追加する。
  return { ...state, version: SAVE_VERSION };
}

function isValidState(s: unknown): s is GameState {
  if (!s || typeof s !== 'object') return false;
  const g = s as GameState;
  return (
    typeof g.gold === 'number' && Number.isFinite(g.gold) &&
    typeof g.fame === 'number' &&
    Array.isArray(g.adventurers) && Array.isArray(g.recruits) &&
    Array.isArray(g.board) && Array.isArray(g.active) &&
    Array.isArray(g.inventory) && Array.isArray(g.claimedIds) &&
    typeof g.facilities === 'object' && g.facilities !== null &&
    typeof g.lastTick === 'number' && typeof g.nextId === 'number'
  );
}

/** 不正値の補正 (資金のマイナス化など) */
function sanitize(s: GameState): GameState {
  return {
    ...s,
    gold: Math.max(0, Math.floor(s.gold)),
    fame: Math.max(0, Math.floor(s.fame)),
    log: Array.isArray(s.log) ? s.log : [],
    stats: s.stats ?? { questsCompleted: 0, greatSuccesses: 0, goldEarned: 0, itemsFound: 0 },
  };
}

export function saveGame(storage: StorageLike, state: GameState, now = Date.now()): boolean {
  try {
    storage.setItem(SAVE_KEY, serialize(state, now));
    return true;
  } catch {
    return false;
  }
}

export function loadGame(storage: StorageLike): GameState | null {
  let raw: string | null = null;
  try {
    raw = storage.getItem(SAVE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  const state = deserialize(raw);
  if (!state) {
    // 破損データは退避しておく
    try { storage.setItem(BACKUP_KEY, raw); } catch { /* noop */ }
    return null;
  }
  return state;
}

export function clearSave(storage: StorageLike) {
  try { storage.removeItem(SAVE_KEY); } catch { /* noop */ }
}

/** エクスポート用文字列 (Base64, UTF-8安全) */
export function exportSave(state: GameState, now = Date.now()): string {
  const bytes = new TextEncoder().encode(serialize(state, now));
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin);
}

export function importSave(code: string): GameState | null {
  try {
    const bin = atob(code.trim());
    const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
    return deserialize(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}
