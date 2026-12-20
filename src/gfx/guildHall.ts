// ===== ギルドホール: 冒険者が暮らす酒場兼ギルドの情景 =====
import type { Adventurer, GameState } from '../game/types';
import { appearanceOf, composeCharacter, spriteKey, type Appearance } from './character';
import { blit, drawChar, flame, glow, lookOf, noise, pixelText, px, shadow, type CharLook, type Ctx } from './draw';
import { cachedCanvas } from './pixel';

export const HALL_H = 132;
const WALL_Y = 76;

interface Ent {
  id: string;
  x: number;
  y: number;
  tx: number;
  ty: number;
  moving: boolean;
  activity: 'wander' | 'sit' | 'board' | 'counter' | 'train' | 'rest' | 'leave' | 'enter';
  seat?: string;
  until: number;
  flip: boolean;
  phase: number;
}

const RECEPTIONIST: Appearance = {
  job: 'priest', skin: '#f1c8a8', hair: '#8a2d22', hairStyle: 'ponytail', eye: '#3f7d3a',
  outfit: '#3a5a8a', accent: '#d9a441', headgear: 0, beard: false, cape: false, blush: true,
};

export interface HallLayout {
  W: number;
  door: { x: number; y: number };
  board: { x: number; w: number };
  counter: { x: number; w: number };
  windows: number[];
  tables: { x: number; y: number }[];
  bench: { x: number; y: number };
  dummy: { x: number; y: number } | null;
  anvil: { x: number; y: number } | null;
  seats: Record<string, { x: number; y: number; flip: boolean }>;
}

export function hallLayout(W: number, s: GameState): HallLayout {
  const tav = s.facilities.tavern;
  const tableCount = tav >= 5 ? 3 : tav >= 3 ? 2 : 1;
  const tables = [
    { x: Math.round(W * 0.36), y: 104 },
    { x: Math.round(W * 0.56), y: 120 },
    { x: Math.round(W * 0.2), y: 122 },
  ].slice(0, tableCount);
  const seats: HallLayout['seats'] = {};
  tables.forEach((t, i) => {
    seats[`t${i}a`] = { x: t.x - 12, y: t.y + 2, flip: false };
    seats[`t${i}b`] = { x: t.x + 12, y: t.y + 2, flip: true };
  });
  for (let i = 0; i < 4; i++) seats[`b${i}`] = { x: 10 + i * 10, y: 96, flip: false };
  return {
    W,
    door: { x: W - 16, y: 84 },
    board: { x: Math.round(W * 0.42), w: 34 },
    counter: { x: Math.round(W * 0.66), w: Math.min(48, Math.round(W * 0.22)) },
    windows: W >= 200 ? [Math.round(W * 0.27), Math.round(W * 0.6)] : [Math.round(W * 0.27)],
    tables,
    bench: { x: 6, y: 98 },
    dummy: s.facilities.training >= 2 ? { x: Math.round(W * 0.84), y: 126 } : null,
    anvil: s.facilities.smithy >= 2 ? { x: Math.round(W * 0.08), y: 126 } : null,
    seats,
  };
}

/** 時刻による環境光 */
export function daylight(date: Date) {
  const h = date.getHours() + date.getMinutes() / 60;
  if (h >= 7 && h < 17) return { phase: 'day' as const, dark: 0.08 };
  if ((h >= 17 && h < 19) || (h >= 5 && h < 7)) return { phase: 'dusk' as const, dark: 0.25 };
  return { phase: 'night' as const, dark: 0.42 };
}

export class GuildHallSim {
  ents = new Map<string, Ent>();
  away = new Set<string>();
  initialized = false;
  looks = new Map<string, { key: string; look: CharLook }>();

  private lookFor(adv: Adventurer, s: GameState) {
    const key = `${adv.equipment.weapon}|${adv.equipment.armor}`;
    const c = this.looks.get(adv.id);
    if (c && c.key === key) return c.look;
    const look = lookOf(adv, s.inventory);
    this.looks.set(adv.id, { key, look });
    return look;
  }

  sync(s: GameState, L: HallLayout, t: number) {
    const ids = new Set(s.adventurers.map((a) => a.id));
    for (const id of [...this.ents.keys()]) if (!ids.has(id)) this.ents.delete(id);
    for (const adv of s.adventurers) {
      let e = this.ents.get(adv.id);
      if (adv.status === 'questing') {
        if (e && e.activity !== 'leave') {
          e.activity = 'leave';
          e.tx = L.door.x;
          e.ty = L.door.y;
          e.moving = true;
        } else if (!e) {
          this.away.add(adv.id);
        }
        continue;
      }
      if (!e) {
        const returning = this.initialized && this.away.has(adv.id);
        this.away.delete(adv.id);
        const r = noise(adv.id.length * 13 + adv.id.charCodeAt(adv.id.length - 1));
        e = {
          id: adv.id,
          x: returning ? L.door.x : 20 + r * (L.W - 50),
          y: returning ? L.door.y : 90 + noise(r * 99) * 30,
          tx: 0, ty: 0, moving: false, activity: returning ? 'enter' : 'wander', until: t, flip: false, phase: r * 10,
        };
        if (returning) {
          e.tx = L.W * 0.6;
          e.ty = 100;
          e.moving = true;
          e.until = t + 6;
        }
        this.ents.set(adv.id, e);
      }
      if (adv.status === 'injured' && e.activity !== 'rest') {
        const seat = this.freeSeat(L, 'b');
        e.activity = 'rest';
        e.seat = seat ?? undefined;
        const p = seat ? L.seats[seat] : { x: 20, y: 96 };
        e.tx = p.x;
        e.ty = p.y;
        e.moving = true;
      } else if (adv.status === 'idle' && e.activity === 'rest') {
        e.activity = 'wander';
        e.seat = undefined;
        e.until = t;
      }
    }
    this.initialized = true;
  }

  private freeSeat(L: HallLayout, prefix: string): string | null {
    const used = new Set([...this.ents.values()].map((e) => e.seat).filter(Boolean));
    const free = Object.keys(L.seats).filter((k) => k.startsWith(prefix) && !used.has(k));
    return free.length ? free[Math.floor(Math.random() * free.length)] : null;
  }

  update(s: GameState, L: HallLayout, t: number, dt: number) {
    for (const e of this.ents.values()) {
      const adv = s.adventurers.find((a) => a.id === e.id);
      if (!adv) continue;
      const speed = adv.fatigue > 60 ? 12 : 18;
      if (e.moving) {
        const dx = e.tx - e.x;
        const dy = e.ty - e.y;
        const d = Math.hypot(dx, dy);
        if (d < 1) {
          e.moving = false;
          e.x = e.tx;
          e.y = e.ty;
          if (e.activity === 'leave') {
            this.ents.delete(e.id);
            this.away.add(e.id);
          }
        } else {
          const step = Math.min(d, speed * dt);
          e.x += (dx / d) * step;
          e.y += (dy / d) * step;
          if (Math.abs(dx) > 0.5) e.flip = dx < 0;
        }
        continue;
      }
      if (e.activity === 'rest') continue;
      if (t < e.until) continue;
      // 次の行動を選ぶ
      e.seat = undefined;
      const r = Math.random();
      const tired = adv.fatigue > 50;
      if (r < (tired ? 0.55 : 0.28)) {
        const seat = this.freeSeat(L, 't');
        if (seat) {
          const p = L.seats[seat];
          Object.assign(e, { activity: 'sit', seat, tx: p.x, ty: p.y, moving: true, until: t + 6 + Math.random() * 8 });
          continue;
        }
      }
      if (r < 0.5) {
        Object.assign(e, { activity: 'board', tx: L.board.x + L.board.w / 2 + (Math.random() * 20 - 10), ty: 84 + Math.random() * 4, moving: true, until: t + 3 + Math.random() * 4 });
      } else if (r < 0.62) {
        Object.assign(e, { activity: 'counter', tx: L.counter.x - 8, ty: 96 + Math.random() * 6, moving: true, until: t + 3 + Math.random() * 4 });
      } else if (r < 0.74 && L.dummy) {
        Object.assign(e, { activity: 'train', tx: L.dummy.x - 14, ty: L.dummy.y, moving: true, until: t + 5 + Math.random() * 4 });
      } else {
        Object.assign(e, { activity: 'wander', tx: 14 + Math.random() * (L.W - 44), ty: 88 + Math.random() * 38, moving: true, until: t + 2 + Math.random() * 5 });
      }
    }
  }

  hit(x: number, y: number): string | null {
    let best: { id: string; d: number } | null = null;
    for (const e of this.ents.values()) {
      if (e.activity === 'leave') continue;
      if (Math.abs(x - e.x) <= 7 && y <= e.y + 2 && y >= e.y - 24) {
        const d = Math.abs(x - e.x) + Math.abs(y - (e.y - 10)) * 0.3;
        if (!best || d < best.d) best = { id: e.id, d };
      }
    }
    return best?.id ?? null;
  }

  draw(ctx: Ctx, s: GameState, L: HallLayout, t: number, now: number, selected?: string | null) {
    const { W } = L;
    const light = daylight(new Date(now));
    drawRoom(ctx, s, L, t, light.phase);

    // 奥行き順に並べて描画
    type D = { y: number; fn: () => void };
    const items: D[] = [];
    for (const tb of L.tables) items.push({ y: tb.y, fn: () => drawTable(ctx, tb.x, tb.y, s.facilities.tavern) });
    items.push({ y: 97, fn: () => drawBench(ctx, L.bench.x, L.bench.y, s.facilities.barracks) });
    items.push({ y: 92, fn: () => drawCounter(ctx, L.counter.x, L.counter.w, t, s.facilities.tavern) });
    if (L.dummy) items.push({ y: L.dummy.y, fn: () => drawDummy(ctx, L.dummy!.x, L.dummy!.y, t, [...this.ents.values()].some((e) => e.activity === 'train' && !e.moving)) });
    if (L.anvil) items.push({ y: L.anvil.y, fn: () => drawAnvil(ctx, L.anvil!.x, L.anvil!.y, t) });

    for (const e of this.ents.values()) {
      const adv = s.adventurers.find((a) => a.id === e.id);
      if (!adv) continue;
      const look = this.lookFor(adv, s);
      items.push({
        y: e.y,
        fn: () => {
          const fr = Math.floor(t * (e.moving ? 8 : 2) + e.phase);
          let pose: 'idle' | 'walk' | 'sit' | 'rest' | 'attack' | 'cheer' = 'idle';
          let flip = e.flip;
          if (e.moving) pose = 'walk';
          else if (e.activity === 'sit') { pose = 'sit'; flip = L.seats[e.seat ?? '']?.flip ?? flip; }
          else if (e.activity === 'rest') { pose = 'rest'; flip = false; }
          else if (e.activity === 'train') { pose = 'attack'; flip = false; }
          else if (e.activity === 'board') { flip = false; }
          else if (e.activity === 'counter') { flip = false; }
          const frame = pose === 'attack' ? Math.floor(t * 5 + e.phase) : fr;
          shadow(ctx, e.x, e.y, 10);
          if (selected === e.id) {
            ctx.strokeStyle = '#f3d27a';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.ellipse(Math.round(e.x) + 0.5, Math.round(e.y) + 0.5, 7, 2.5, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
          drawChar(ctx, look, pose, frame, e.x, e.y + 1, flip, adv.status === 'injured');
          if (adv.status === 'injured') {
            const zt = (t * 0.8 + e.phase) % 2;
            pixelText(ctx, 'z', e.x + 6 + zt * 2, e.y - 26 - zt * 5, '#cfe0ff');
          } else if (adv.fatigue > 70 && !e.moving) {
            const st = (t + e.phase) % 1.6;
            if (st < 0.8) px(ctx, e.x + 7, e.y - 22 + st * 4, 1, 2, '#9ad0ff');
          }
        },
      });
    }
    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.fn();

    drawLighting(ctx, L, t, light.dark, s);
    void W;
  }
}

// ---------------- 部屋 ----------------
function drawRoom(ctx: Ctx, s: GameState, L: HallLayout, t: number, phase: 'day' | 'dusk' | 'night') {
  const { W } = L;
  // 壁 (キャッシュ)
  const key = `room|${W}|${s.facilities.hq}|${s.facilities.tavern}`;
  const room = cachedCanvasRaw(key, W, HALL_H, (c) => paintRoomStatic(c, s, L));
  ctx.drawImage(room, 0, 0);

  // 窓の空
  for (const wx of L.windows) drawWindow(ctx, wx, 16, t, phase);

  // 暖炉の炎
  flame(ctx, 14, 70, 18, t, 16);
  for (let i = 0; i < 3; i++) {
    const ey = (t * 14 + i * 9) % 24;
    px(ctx, 18 + noise(i + Math.floor((t * 14 + i * 9) / 24)) * 12, 62 - ey, 1, 1, '#ffb050');
  }

  // 依頼掲示板の紙
  const n = Math.min(s.board.length, 9);
  const b = L.board;
  for (let i = 0; i < n; i++) {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const nx = b.x + 4 + col * 10;
    const ny = 21 + row * 9;
    const sway = Math.sin(t * 2 + i) > 0.92 ? 1 : 0;
    const q = s.board[i];
    px(ctx, nx, ny + sway, 8, 7, q && q.tier >= 4 ? '#f4d8a0' : '#efe6cc');
    px(ctx, nx + 1, ny + 2 + sway, 6, 1, '#9a8a6a');
    px(ctx, nx + 1, ny + 4 + sway, 4, 1, '#9a8a6a');
    px(ctx, nx + 3, ny - 1, 2, 2, q ? ({ hunt: '#c04030', gather: '#40a050', escort: '#d0a030', ruins: '#7060d0' } as const)[q.type] : '#c04030');
  }
  // 扉の上の派遣中ランプ
  const out = s.active.filter((a) => a.status === 'running').length;
  if (out > 0) {
    px(ctx, L.door.x - 4, 33, 9, 7, '#2a1a10');
    pixelText(ctx, String(out), L.door.x + 1, 34, '#ffd060');
  }
  const ret = s.active.filter((a) => a.status === 'completed').length;
  if (ret > 0) {
    const by = 26 + Math.round(Math.sin(t * 5) * 1.5);
    pixelText(ctx, '!', L.door.x + 1, by, '#ff6040');
  }
}

const rawCache = new Map<string, HTMLCanvasElement>();
function cachedCanvasRaw(key: string, w: number, h: number, paint: (c: Ctx) => void) {
  let c = rawCache.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      paint(ctx);
    }
    rawCache.set(key, c);
    if (rawCache.size > 20) rawCache.delete(rawCache.keys().next().value!);
  }
  return c;
}

function paintRoomStatic(ctx: Ctx, s: GameState, L: HallLayout) {
  const { W } = L;
  // 石壁
  px(ctx, 0, 0, W, WALL_Y, '#3a302a');
  for (let row = 0; row < 12; row++) {
    const y = 8 + row * 6;
    const off = row % 2 ? 6 : 0;
    for (let x = -12 + off; x < W; x += 12) {
      const v = noise(x * 3.1 + row * 17);
      px(ctx, x + 1, y + 1, 10, 4, v > 0.66 ? '#463a32' : v > 0.33 ? '#40352e' : '#3c322b');
      px(ctx, x + 1, y + 1, 10, 1, '#4e4239');
    }
  }
  // 梁
  px(ctx, 0, 0, W, 7, '#4a3020');
  px(ctx, 0, 6, W, 1, '#2a1a10');
  for (let x = 8; x < W; x += 40) px(ctx, x, 0, 4, 7, '#3a2418');
  // 腰板
  px(ctx, 0, 58, W, WALL_Y - 58, '#5a3a22');
  px(ctx, 0, 58, W, 2, '#7a5030');
  for (let x = 0; x < W; x += 14) px(ctx, x, 60, 1, WALL_Y - 60, '#40281a');
  // 床
  px(ctx, 0, WALL_Y, W, HALL_H - WALL_Y, '#6a4a2e');
  for (let y = WALL_Y; y < HALL_H; y += 6) {
    px(ctx, 0, y, W, 1, '#4e341f');
    const off = ((y / 6) % 3) * 13;
    for (let x = off; x < W; x += 38) px(ctx, x, y, 1, 6, '#4e341f');
  }
  px(ctx, 0, WALL_Y, W, 2, '#3a2416');
  // 絨毯
  const rx = Math.round(W * 0.3);
  const rw = Math.round(W * 0.4);
  px(ctx, rx, 108, rw, 16, '#6a1e1e');
  px(ctx, rx + 2, 110, rw - 4, 12, '#8a2a24');
  for (let x = rx + 4; x < rx + rw - 4; x += 6) px(ctx, x, 115, 3, 2, '#d9a441');
  px(ctx, rx + 2, 110, rw - 4, 1, '#b04030');

  // 暖炉
  px(ctx, 4, 24, 38, 52, '#5a5048');
  for (let y = 26; y < 74; y += 5) for (let x = 5 + ((y / 5) % 2) * 3; x < 40; x += 7) px(ctx, x, y, 6, 4, '#6a6058');
  px(ctx, 2, 22, 42, 5, '#7a6e64');
  px(ctx, 2, 22, 42, 1, '#958a80');
  px(ctx, 10, 44, 26, 30, '#1a1008');
  px(ctx, 11, 43, 24, 2, '#1a1008');
  px(ctx, 12, 70, 22, 4, '#3a2a1a');
  // 暖炉上の飾り (ギルド紋章の盾)
  drawShield(ctx, 23, 28);

  // 掲示板
  const b = L.board;
  px(ctx, b.x - 2, 14, b.w + 4, 36, '#4a3020');
  px(ctx, b.x, 16, b.w, 32, '#a07a4a');
  for (let i = 0; i < 20; i++) px(ctx, b.x + noise(i * 3.3) * b.w, 16 + noise(i * 7.7) * 32, 1, 1, '#8a6438');
  px(ctx, b.x - 2, 50, 2, 10, '#4a3020');
  px(ctx, b.x + b.w, 50, 2, 10, '#4a3020');
  // 看板の文字代わりの装飾
  px(ctx, b.x + 6, 10, b.w - 12, 5, '#2a1a10');
  px(ctx, b.x + 8, 12, b.w - 16, 1, '#d9a441');

  // 窓枠
  for (const wx of L.windows) {
    px(ctx, wx - 2, 12, 20, 34, '#4a3020');
    px(ctx, wx - 3, 45, 22, 3, '#6a4a2e');
  }

  // 棚とボトル (酒場Lvで増える)
  const cx = L.counter.x;
  const shelves = Math.min(3, 1 + Math.floor((s.facilities.tavern - 1) / 2));
  for (let i = 0; i < shelves; i++) {
    const sy = 30 + i * 11;
    px(ctx, cx, sy, L.counter.w, 2, '#5a3a22');
    for (let k = 0; k < Math.floor(L.counter.w / 6); k++) {
      const col = ['#3a7a3a', '#7a2a2a', '#c8a040', '#3a4a8a', '#8a5a2a'][(k + i * 2) % 5];
      const h = 5 + (k % 2);
      px(ctx, cx + 2 + k * 6, sy - h, 3, h, col);
      px(ctx, cx + 3 + k * 6, sy - h - 2, 1, 2, col);
    }
  }

  // 旗 (本部Lvで増える)
  const banners = Math.min(4, 1 + Math.floor((s.facilities.hq - 1) / 3));
  const bannerXs = [Math.round(W * 0.27) + 26, b.x + b.w + 10, Math.round(W * 0.27) - 12, b.x - 14];
  for (let i = 0; i < banners; i++) {
    const x = bannerXs[i];
    if (x < 46 || x > W - 30) continue;
    px(ctx, x - 1, 7, 10, 2, '#2a1a10');
    px(ctx, x, 9, 8, 16, i % 2 ? '#2a3e6e' : '#7a1e1e');
    px(ctx, x, 25, 2, 2, i % 2 ? '#2a3e6e' : '#7a1e1e');
    px(ctx, x + 3, 25, 2, 3, i % 2 ? '#2a3e6e' : '#7a1e1e');
    px(ctx, x + 6, 25, 2, 2, i % 2 ? '#2a3e6e' : '#7a1e1e');
    px(ctx, x + 2, 12, 4, 5, '#d9a441');
    px(ctx, x + 3, 13, 2, 3, i % 2 ? '#2a3e6e' : '#7a1e1e');
  }

  // 扉
  const dx = L.door.x - 9;
  px(ctx, dx - 2, 38, 22, 38, '#3a2418');
  px(ctx, dx, 42, 18, 34, '#6a4426');
  px(ctx, dx + 2, 40, 14, 2, '#6a4426');
  for (let x = dx + 4; x < dx + 18; x += 5) px(ctx, x, 42, 1, 34, '#4e3019');
  px(ctx, dx, 52, 18, 2, '#2a2a2a');
  px(ctx, dx, 66, 18, 2, '#2a2a2a');
  px(ctx, dx + 13, 58, 2, 3, '#d9a441');
  // ランタン
  px(ctx, dx - 7, 46, 4, 6, '#2a1a10');
  px(ctx, dx - 6, 47, 2, 4, '#ffd060');
}

function drawShield(ctx: Ctx, cx: number, y: number) {
  px(ctx, cx - 6, y, 12, 8, '#7a1e1e');
  px(ctx, cx - 5, y + 8, 10, 3, '#7a1e1e');
  px(ctx, cx - 3, y + 11, 6, 2, '#7a1e1e');
  px(ctx, cx - 6, y, 12, 1, '#d9a441');
  px(ctx, cx - 1, y + 2, 2, 8, '#d9a441');
  px(ctx, cx - 4, y + 4, 8, 2, '#d9a441');
}

function drawWindow(ctx: Ctx, x: number, y: number, t: number, phase: 'day' | 'dusk' | 'night') {
  const w = 16;
  const h = 28;
  const sky = phase === 'day' ? ['#6aaee8', '#9ccdf0'] : phase === 'dusk' ? ['#5a3a7a', '#e08a5a'] : ['#0a1028', '#1a2048'];
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, sky[0]);
  g.addColorStop(1, sky[1]);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  if (phase === 'night') {
    for (let i = 0; i < 6; i++) {
      const tw = noise(i * 5 + Math.floor(t * 2 + i)) > 0.3;
      if (tw) px(ctx, x + 1 + noise(i * 9.1) * (w - 2), y + 1 + noise(i * 3.7) * (h - 8), 1, 1, '#ffffff');
    }
    px(ctx, x + 10, y + 4, 3, 3, '#f4f0d0');
    px(ctx, x + 11, y + 4, 2, 2, '#0a1028');
  } else if (phase === 'day') {
    const cx = ((t * 2) % (w + 14)) - 7;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    px(ctx, x + cx, y + 6, 7, 2, '#ffffff');
    px(ctx, x + cx + 1, y + 5, 4, 1, '#ffffff');
    ctx.restore();
  } else {
    px(ctx, x + 4, y + h - 8, 6, 3, '#ffb060');
  }
  // 遠景の丘
  px(ctx, x, y + h - 6, w, 6, phase === 'night' ? '#101a20' : '#3a6a3a');
  px(ctx, x + 3, y + h - 8, 6, 2, phase === 'night' ? '#101a20' : '#3a6a3a');
  // 格子
  px(ctx, x + w / 2 - 0.5, y, 1, h, '#4a3020');
  px(ctx, x, y + h / 2, w, 1, '#4a3020');
}

function drawTable(ctx: Ctx, x: number, y: number, tav: number) {
  shadow(ctx, x, y + 1, 22);
  px(ctx, x - 2, y - 8, 4, 8, '#4a2e1a');
  px(ctx, x - 11, y - 12, 22, 4, '#8a5a30');
  px(ctx, x - 11, y - 12, 22, 1, '#a87440');
  px(ctx, x - 11, y - 8, 22, 1, '#4a2e1a');
  // ジョッキ
  px(ctx, x - 6, y - 16, 3, 4, '#d9c080');
  px(ctx, x - 6, y - 16, 3, 1, '#ffffff');
  px(ctx, x + 3, y - 15, 3, 3, '#8a8a8a');
  if (tav >= 4) {
    px(ctx, x - 1, y - 19, 2, 7, '#3a7a3a');
    px(ctx, x - 1, y - 20, 2, 1, '#d9a441');
  }
  // 椅子
  for (const sx of [x - 14, x + 11]) {
    px(ctx, sx, y - 4, 4, 2, '#6a4224');
    px(ctx, sx, y - 2, 1, 3, '#4a2e1a');
    px(ctx, sx + 3, y - 2, 1, 3, '#4a2e1a');
  }
}

function drawBench(ctx: Ctx, x: number, y: number, barracks: number) {
  px(ctx, x, y - 6, 40, 3, '#7a5030');
  px(ctx, x + 2, y - 3, 2, 4, '#4a2e1a');
  px(ctx, x + 36, y - 3, 2, 4, '#4a2e1a');
  if (barracks >= 2) {
    px(ctx, x + 1, y - 8, 14, 2, '#d8d0c0');
    px(ctx, x + 1, y - 8, 4, 2, '#f0ece4');
  }
  if (barracks >= 4) px(ctx, x + 20, y - 8, 16, 2, barracks >= 6 ? '#3a5a9a' : '#9a3a3a');
}

function drawCounter(ctx: Ctx, x: number, w: number, t: number, tav: number) {
  // 受付嬢
  const ap = RECEPTIONIST;
  const fr = Math.floor(t * 1.5) % 2 + (Math.floor(t / 4) % 5 === 4 ? 8 : 0);
  const key = spriteKey(ap, 'idle', fr, {});
  const c = cachedCanvas(key, () => composeCharacter(ap, 'idle', fr, {}));
  blit(ctx, c, x + w / 2 - c.width / 2 + 4, 81 - 27, true);
  px(ctx, x - 2, 78, w + 4, 4, '#a06a38');
  px(ctx, x - 2, 78, w + 4, 1, '#c88a50');
  px(ctx, x, 82, w, 12, '#6a4224');
  for (let i = x + 4; i < x + w; i += 8) px(ctx, i, 83, 1, 10, '#4e3019');
  // 卓上
  px(ctx, x + 3, 74, 6, 4, '#efe6cc');
  px(ctx, x + 4, 75, 4, 1, '#9a8a6a');
  px(ctx, x + w - 8, 73, 3, 5, '#d9c080');
  if (tav >= 3) px(ctx, x + w - 14, 72, 4, 6, '#7a2a2a');
}

function drawDummy(ctx: Ctx, x: number, y: number, t: number, hit: boolean) {
  const wob = hit ? Math.round(Math.sin(t * 20)) : 0;
  shadow(ctx, x, y, 12);
  px(ctx, x - 1, y - 16, 2, 16, '#6a4224');
  px(ctx, x - 5 + wob, y - 20, 10, 9, '#c8a060');
  px(ctx, x - 8 + wob, y - 18, 16, 2, '#8a6438');
  px(ctx, x - 3 + wob, y - 26, 6, 6, '#d8b070');
  px(ctx, x - 2 + wob, y - 24, 1, 1, '#2a1a10');
  px(ctx, x + 1 + wob, y - 24, 1, 1, '#2a1a10');
}

function drawAnvil(ctx: Ctx, x: number, y: number, t: number) {
  shadow(ctx, x + 4, y, 14);
  px(ctx, x - 2, y - 9, 14, 3, '#4a4a52');
  px(ctx, x - 4, y - 9, 3, 2, '#4a4a52');
  px(ctx, x + 2, y - 6, 6, 4, '#3a3a40');
  px(ctx, x, y - 2, 10, 2, '#3a3a40');
  px(ctx, x - 2, y - 9, 14, 1, '#7a7a84');
  if (Math.floor(t * 3) % 3 === 0) {
    for (let i = 0; i < 4; i++) px(ctx, x + 4 + (noise(i + Math.floor(t * 9)) - 0.5) * 12, y - 12 - noise(i * 2 + Math.floor(t * 9)) * 6, 1, 1, '#ffd060');
  }
}

function drawLighting(ctx: Ctx, L: HallLayout, t: number, dark: number, s: GameState) {
  const { W } = L;
  ctx.save();
  ctx.fillStyle = `rgba(12,6,24,${dark})`;
  ctx.fillRect(0, 0, W, HALL_H);
  ctx.restore();
  const flick = 0.85 + noise(Math.floor(t * 10)) * 0.15;
  glow(ctx, 23, 62, 46, '#ff8a30', 0.42 * flick);
  glow(ctx, L.door.x - 15, 49, 18, '#ffc060', 0.35 * flick);
  for (const wx of L.windows) glow(ctx, wx + 8, 30, 26, dark > 0.3 ? '#4060c0' : '#ffe8b0', dark > 0.3 ? 0.18 : 0.22);
  if (s.facilities.tavern >= 2) glow(ctx, L.counter.x + L.counter.w / 2, 40, 22, '#ffb050', 0.22 * flick);
  // ほこりの粒
  for (let i = 0; i < 10; i++) {
    const x = (noise(i * 7.7) * W + t * (2 + noise(i) * 3)) % W;
    const y = 10 + ((noise(i * 3.3) * 100 + t * (1 + noise(i * 5))) % 100);
    px(ctx, x, y, 1, 1, 'rgba(255,230,180,0.35)');
  }
  // 周辺減光
  const g = ctx.createRadialGradient(W / 2, HALL_H * 0.55, HALL_H * 0.3, W / 2, HALL_H * 0.55, W * 0.75);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.45)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, HALL_H);
}

export function appearanceForPreview(adv: Adventurer) {
  return appearanceOf(adv);
}
