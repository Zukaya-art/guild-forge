import { useSyncExternalStore } from 'react';
import { ctx, newGame, tick } from './game/game';
import { loadGame, saveGame, clearSave } from './game/save';
import type { GameState } from './game/types';

export interface Toast {
  id: number;
  text: string;
  kind: 'info' | 'error' | 'success';
}

type Listener = () => void;

/** ゲーム状態ストア: エンジン(純粋関数)の結果を保持し、自動セーブする */
class GameStore {
  state: GameState;
  toasts: Toast[] = [];
  private listeners = new Set<Listener>();
  private toastSeq = 1;
  private dirty = false;
  private timer?: number;
  offlineSummary: { ms: number; completed: number } | null = null;

  constructor() {
    const storage = safeStorage();
    const loaded = storage ? loadGame(storage) : null;
    const now = Date.now();
    if (loaded) {
      const before = loaded.active.filter((a) => a.status === 'running').length;
      const ms = now - loaded.lastTick;
      this.state = tick(loaded, ctx(now));
      const after = this.state.active.filter((a) => a.status === 'running').length;
      if (ms > 60_000) this.offlineSummary = { ms, completed: before - after };
    } else {
      this.state = newGame(ctx(now));
      this.dirty = true;
    }
  }

  start() {
    if (this.timer) return;
    this.timer = window.setInterval(() => this.set(tick(this.state, ctx()), false), 1000);
    window.setInterval(() => this.flush(), 5000);
    const onHide = () => this.flush();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') onHide();
      else this.set(tick(this.state, ctx()), false);
    });
    window.addEventListener('pagehide', onHide);
    this.flush();
  }

  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  getState = () => this.state;
  getToasts = () => this.toasts;

  set(next: GameState, saveNow = true) {
    if (next === this.state) return;
    this.state = next;
    this.dirty = true;
    if (saveNow) this.flush();
    this.emit();
  }

  /** エンジンのアクション結果を適用。失敗時はトーストで表示 */
  apply(res: { ok: boolean; state: GameState; error?: string }, successMsg?: string): boolean {
    return this.applyValue(res, successMsg).ok;
  }

  applyValue<T>(res: { ok: boolean; state: GameState; error?: string; value?: T }, successMsg?: string): { ok: boolean; value?: T } {
    if (!res.ok) {
      this.toast(res.error ?? 'エラー', 'error');
      return { ok: false };
    }
    this.set(res.state);
    if (successMsg) this.toast(successMsg, 'success');
    return { ok: true, value: res.value };
  }

  flush() {
    if (!this.dirty) return;
    const storage = safeStorage();
    if (storage && saveGame(storage, this.state)) this.dirty = false;
  }

  reset() {
    const storage = safeStorage();
    if (storage) clearSave(storage);
    this.state = newGame(ctx());
    this.dirty = true;
    this.flush();
    this.emit();
  }

  replace(state: GameState) {
    this.state = tick(state, ctx());
    this.dirty = true;
    this.flush();
    this.emit();
  }

  toast(text: string, kind: Toast['kind'] = 'info') {
    const t = { id: this.toastSeq++, text, kind };
    this.toasts = [...this.toasts.slice(-2), t];
    this.emit();
    window.setTimeout(() => {
      this.toasts = this.toasts.filter((x) => x.id !== t.id);
      this.emit();
    }, 2600);
  }

  private emit() {
    for (const l of this.listeners) l();
  }
}

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export const store = new GameStore();

export function useGame(): GameState {
  return useSyncExternalStore(store.subscribe, store.getState);
}

export function useToasts(): Toast[] {
  return useSyncExternalStore(store.subscribe, store.getToasts);
}

/** 1秒ごとに再描画する現在時刻 */
export function useNow(): number {
  const s = useGame();
  return Math.max(s.lastTick, Date.now());
}

if (typeof window !== 'undefined') {
  // E2E テスト・デバッグ用
  (window as unknown as { __guild: GameStore }).__guild = store;
}
