// 地形・エフェクト用のドット絵テクスチャを、乱数とピクセル操作だけで生成する。
// 外部画像は一切使わない。1マス = 32px (32px/ワールド単位)。
import * as THREE from 'three';

export const CELL = 32;
export const ATLAS_COLS = 8;
export const ATLAS_SIZE = CELL * ATLAS_COLS; // 256

// アトラス上のセル番号
export const C = {
  grass: [0, 1, 2, 3], dirt: [4, 5], stone: [6, 7, 8], wallTop: 9, wood: 10,
  grassSide: 11, dirtSide: 12, stoneSide: 13, wallSide: 14, bed: 15,
  bark: 16, leaves: 17, crate: 18, rock: 19, leaves2: 20, metal: 21,
} as const;

type RGB = [number, number, number];
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Px {
  img: ImageData;
  constructor(public w: number, public h: number) { this.img = new ImageData(w, h); }
  set(x: number, y: number, c: RGB, a = 255) {
    x = ((x % this.w) + this.w) % this.w; y = ((y % this.h) + this.h) % this.h;
    const i = (y * this.w + x) * 4; const d = this.img.data;
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = a;
  }
  get(x: number, y: number): RGB {
    x = ((x % this.w) + this.w) % this.w; y = ((y % this.h) + this.h) % this.h;
    const i = (y * this.w + x) * 4; const d = this.img.data; return [d[i], d[i + 1], d[i + 2]];
  }
}

/** セルの中だけに描くためのビュー (セル内で折り返す = タイル可能) */
class CellView {
  constructor(private p: Px, private cx: number, private cy: number, public w = CELL, public h = CELL) {}
  set(x: number, y: number, c: RGB) { this.p.set(this.cx + (((x % this.w) + this.w) % this.w), this.cy + (((y % this.h) + this.h) % this.h), c); }
  get(x: number, y: number) { return this.p.get(this.cx + (((x % this.w) + this.w) % this.w), this.cy + (((y % this.h) + this.h) % this.h)); }
  fill(c: RGB) { for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) this.set(x, y, c); }
  shade(x: number, y: number, k: number) { const c = this.get(x, y); this.set(x, y, [clamp(c[0] * k), clamp(c[1] * k), clamp(c[2] * k)]); }
}
const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
const pick = <T,>(r: () => number, arr: T[]) => arr[Math.floor(r() * arr.length)];

function grass(v: CellView, r: () => number, flowers: boolean) {
  const base = hex('#5b9a3b'), dark = hex('#447f2e'), dk2 = hex('#356a25'), light = hex('#78b548'), hi = hex('#a2d25e');
  for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) {
    const n = r(); v.set(x, y, n < 0.18 ? dark : n < 0.3 ? light : base);
  }
  // 草の葉: 明るい先端 + 暗い根元
  for (let i = 0; i < 46; i++) {
    const x = Math.floor(r() * v.w), y = Math.floor(r() * v.h);
    v.set(x, y, r() < 0.4 ? hi : light); v.set(x, y + 1, dark); v.set(x, y + 2, dk2);
  }
  if (flowers) for (let i = 0; i < 3; i++) {
    const x = Math.floor(r() * v.w), y = Math.floor(r() * v.h); const c = pick(r, [hex('#f4e27a'), hex('#f2a6c8'), hex('#ffffff')]);
    v.set(x, y, c); v.set(x - 1, y, c); v.set(x + 1, y, c); v.set(x, y - 1, c); v.set(x, y + 1, hex('#c9a63a'));
  }
}

function dirt(v: CellView, r: () => number, side = false) {
  const base = hex('#8c6a45'), dark = hex('#765838'), light = hex('#a2805a');
  for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) {
    const n = r(); v.set(x, y, n < 0.22 ? dark : n < 0.36 ? light : base);
  }
  if (side) { // 地層の筋
    for (const sy of [7, 19, 27]) for (let x = 0; x < v.w; x++) if (r() < 0.7) v.set(x, sy + (r() < 0.25 ? 1 : 0), hex('#6c5034'));
  }
  for (let i = 0; i < 9; i++) { // 小石
    const x = Math.floor(r() * v.w), y = Math.floor(r() * v.h);
    v.set(x, y, hex('#b9a383')); v.set(x + 1, y, hex('#a38d6c')); v.set(x, y + 1, hex('#5e4630')); v.set(x + 1, y + 1, hex('#5e4630'));
  }
}

function blocks(v: CellView, r: () => number, rowsH: number[], minW: number, maxW: number, pal: RGB[], grout: RGB, moss = 0) {
  let y0 = 0;
  for (const rh of rowsH) {
    let x = Math.floor(r() * maxW);
    const startX = x; let first = true;
    while (first || x < startX + v.w) {
      first = false;
      const w = Math.min(minW + Math.floor(r() * (maxW - minW + 1)), startX + v.w - x);
      const base = pick(r, pal);
      for (let yy = 0; yy < rh; yy++) for (let xx = 0; xx < w; xx++) {
        let c: RGB = base;
        const n = r();
        if (n < 0.12) c = [clamp(base[0] * 0.92), clamp(base[1] * 0.92), clamp(base[2] * 0.92)];
        else if (n < 0.2) c = [clamp(base[0] * 1.06), clamp(base[1] * 1.06), clamp(base[2] * 1.06)];
        if (yy === 0 || xx === 0) c = grout;
        else if (yy === 1 || xx === 1) c = [clamp(base[0] * 1.13), clamp(base[1] * 1.13), clamp(base[2] * 1.13)];
        else if (yy === rh - 1 || xx === w - 1) c = [clamp(base[0] * 0.8), clamp(base[1] * 0.8), clamp(base[2] * 0.8)];
        v.set(x + xx, y0 + yy, c);
      }
      if (moss && r() < moss) { // 苔
        const mx = x + 2 + Math.floor(r() * Math.max(1, w - 4));
        for (let k = 0; k < 5; k++) v.set(mx + Math.floor(r() * 3) - 1, y0 + rh - 2 - Math.floor(r() * 2), pick(r, [hex('#5f8a3a'), hex('#4c7430')]));
      }
      x += w;
    }
    y0 += rh;
  }
}

function wood(v: CellView, r: () => number) {
  const pal = [hex('#9c6b3d'), hex('#8e6034'), hex('#a8774a')];
  for (let p = 0; p < 4; p++) {
    const base = pick(r, pal);
    for (let y = 0; y < 8; y++) for (let x = 0; x < v.w; x++) {
      let c = base; const n = r();
      if (n < 0.15) c = [clamp(base[0] * 0.88), clamp(base[1] * 0.88), clamp(base[2] * 0.88)];
      if (y === 0) c = hex('#5b3a1f'); else if (y === 1) c = [clamp(base[0] * 1.12), clamp(base[1] * 1.12), clamp(base[2] * 1.12)];
      else if (y === 7) c = [clamp(base[0] * 0.78), clamp(base[1] * 0.78), clamp(base[2] * 0.78)];
      v.set(x, p * 8 + y, c);
    }
    // 木目と釘
    const gx = Math.floor(r() * 32); for (let x = 0; x < 9; x++) v.set(gx + x, p * 8 + 3 + (x > 4 ? 1 : 0), hex('#7a5130'));
    const nx = 3 + Math.floor(r() * 2) + (p % 2) * 16; v.set(nx, p * 8 + 4, hex('#3a2a1e')); v.set(nx + 16, p * 8 + 4, hex('#3a2a1e'));
  }
}

function grassSide(v: CellView, r: () => number) {
  dirt(v, r, true);
  const g = [hex('#5b9a3b'), hex('#78b548'), hex('#447f2e')];
  for (let x = 0; x < v.w; x++) {
    const len = 4 + Math.floor(r() * 4) + (x % 7 === 3 ? 2 : 0);
    for (let y = 0; y < len; y++) v.set(x, y, y === 0 ? hex('#8cc552') : pick(r, g));
    v.set(x, len, hex('#3e6a26')); v.set(x, len + 1, hex('#5d4530'));
  }
}

function bark(v: CellView, r: () => number) {
  const pal = [hex('#6e4a2c'), hex('#5c3d24'), hex('#7d5634')];
  for (let x = 0; x < v.w; x++) { const c = pick(r, pal); for (let y = 0; y < v.h; y++) v.set(x, y, r() < 0.15 ? hex('#4a3020') : c); }
  for (let i = 0; i < 6; i++) { const x = Math.floor(r() * 32), y = Math.floor(r() * 32); v.set(x, y, hex('#3b2618')); v.set(x, y + 1, hex('#3b2618')); }
}

function leaves(v: CellView, r: () => number, autumn = false) {
  const base = autumn ? hex('#3f7a34') : hex('#3c7a33'), dark = hex('#2b5e28'), light = hex('#5c9c3e'), hi = hex('#86c25a');
  v.fill(base);
  for (let i = 0; i < 200; i++) v.set(Math.floor(r() * 32), Math.floor(r() * 32), r() < 0.5 ? dark : base);
  for (let i = 0; i < 22; i++) { // 葉の房: 上側ハイライト・下側影
    const x = Math.floor(r() * 32), y = Math.floor(r() * 32);
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      if (dx * dx + dy * dy > 5) continue;
      v.set(x + dx, y + dy, dy < 0 ? (dy === -2 ? hi : light) : dy === 2 ? dark : base);
    }
  }
}

function crate(v: CellView, r: () => number) {
  wood(v, r);
  const frame = hex('#5b3a1f'), fl = hex('#b88a55');
  for (let i = 0; i < 32; i++) for (const t of [0, 1, 30, 31]) { v.set(i, t, t === 1 ? fl : frame); v.set(t, i, t === 1 ? fl : frame); }
  for (let i = 3; i < 29; i++) { v.set(i, i, fl); v.set(i + 1, i, frame); v.set(31 - i, i, fl); v.set(30 - i, i, frame); }
}

function rock(v: CellView, r: () => number) {
  const pal = [hex('#8d8a84'), hex('#7c7973'), hex('#9b9890')];
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) v.set(x, y, pick(r, pal));
  for (let i = 0; i < 12; i++) { const x = Math.floor(r() * 32), y = Math.floor(r() * 32); for (let k = 0; k < 4; k++) v.set(x + k, y + (k >> 1), hex('#5f5c57')); }
  for (let i = 0; i < 5; i++) { const x = Math.floor(r() * 32), y = Math.floor(r() * 32); v.set(x, y, hex('#5f8a3a')); v.set(x + 1, y, hex('#4c7430')); }
}

export function makeAtlas(): THREE.CanvasTexture {
  const p = new Px(ATLAS_SIZE, ATLAS_SIZE);
  const cv = (i: number) => new CellView(p, (i % ATLAS_COLS) * CELL, Math.floor(i / ATLAS_COLS) * CELL);
  C.grass.forEach((i, k) => grass(cv(i), rng(11 + k), k >= 2));
  C.dirt.forEach((i, k) => dirt(cv(i), rng(21 + k)));
  const stonePal = [hex('#b3ab9e'), hex('#a39b8e'), hex('#c0b9ab'), hex('#aaa294')];
  C.stone.forEach((i, k) => blocks(cv(i), rng(31 + k), [11, 11, 10], 8, 14, stonePal, hex('#6f675d'), 0.15));
  blocks(cv(C.wallTop), rng(41), [16, 16], 12, 18, [hex('#a69d8d'), hex('#9a9282')], hex('#615a50'), 0.3);
  wood(cv(C.wood), rng(51));
  grassSide(cv(C.grassSide), rng(61));
  dirt(cv(C.dirtSide), rng(71), true);
  blocks(cv(C.stoneSide), rng(81), [8, 8, 8, 8], 10, 16, [hex('#9b9385'), hex('#8e8678'), hex('#a59d8f')], hex('#5c554b'), 0.25);
  blocks(cv(C.wallSide), rng(91), [8, 8, 8, 8], 9, 13, [hex('#8f8676'), hex('#857c6c'), hex('#978e7e'), hex('#7d7465')], hex('#4f483f'), 0.35);
  dirt(cv(C.bed), rng(101)); for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) cv(C.bed).shade(x, y, 0.75);
  bark(cv(C.bark), rng(111));
  leaves(cv(C.leaves), rng(121));
  leaves(cv(C.leaves2), rng(131), true);
  crate(cv(C.crate), rng(141));
  rock(cv(C.rock), rng(151));
  const m = cv(C.metal); m.fill(hex('#3b3633')); for (let i = 0; i < 40; i++) m.set(Math.floor(rng(161 + i)() * 32), i % 32, hex('#5a524c'));
  return toTex(p);
}

function toTex(p: Px, wrap = false): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = p.w; c.height = p.h;
  c.getContext('2d')!.putImageData(p.img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  if (wrap) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}

/** セル i の UV 範囲 (半テクセル内側) */
export function cellUV(i: number, half: 0 | 1 | 2 = 0) {
  const u0 = ((i % ATLAS_COLS) * CELL + 0.5) / ATLAS_SIZE, u1 = ((i % ATLAS_COLS) * CELL + CELL - 0.5) / ATLAS_SIZE;
  const top = Math.floor(i / ATLAS_COLS) * CELL;
  let y0 = top, y1 = top + CELL; // half 1 = 上半分 (縁), 2 = 下半分
  if (half === 1) y1 = top + CELL / 2; else if (half === 2) y0 = top + CELL / 2;
  // three の UV は v=0 が画像の下 (flipY=true)
  const v1 = 1 - (y0 + 0.5) / ATLAS_SIZE, v0 = 1 - (y1 - 0.5) / ATLAS_SIZE;
  return { u0, u1, v0, v1 };
}

/** 水面: 周期関数で作るタイル可能な波紋 */
export function makeWater(): THREE.CanvasTexture {
  const S = 64; const p = new Px(S, S);
  const deep = hex('#2f6aa6'), mid = hex('#3d82bf'), light = hex('#6fb2e2'), hi = hex('#d5f0ff');
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const a = Math.sin(2 * Math.PI * (x / S * 2 + 0.35 * Math.sin(2 * Math.PI * y / S * 2)));
    const b = Math.sin(2 * Math.PI * (y / S * 3 + 0.25 * Math.sin(2 * Math.PI * x / S)));
    const v = a * 0.6 + b * 0.4;
    p.set(x, y, v > 0.82 ? hi : v > 0.5 ? light : v > -0.3 ? mid : deep, v > 0.82 ? 255 : 210);
  }
  return toTex(p, true);
}

export function makeSparkleWater(): THREE.CanvasTexture {
  const S = 64; const p = new Px(S, S); const r = rng(7);
  for (let i = 0; i < 28; i++) {
    const x = Math.floor(r() * S), y = Math.floor(r() * S), L = 2 + Math.floor(r() * 4);
    for (let k = 0; k < L; k++) p.set(x + k, y, [255, 255, 255], k === 0 || k === L - 1 ? 120 : 220);
  }
  return toTex(p, true);
}

/** 接地影: ドット調の楕円 (2段階の濃さ) */
export function makeBlob(): THREE.CanvasTexture {
  const S = 32; const p = new Px(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (x + 0.5 - S / 2) / (S / 2), dy = (y + 0.5 - S / 2) / (S / 2); const d = dx * dx + dy * dy;
    if (d < 0.45) p.set(x, y, [0, 0, 0], 150); else if (d < 1) p.set(x, y, [0, 0, 0], 80);
  }
  return toTex(p);
}

/** 斬撃: 4コマの三日月 (横並び 64x64) */
export function makeSlash(): THREE.CanvasTexture {
  const S = 64, N = 4; const p = new Px(S * N, S);
  const R = 27;
  for (let f = 0; f < N; f++) {
    const head = -2.4 + [1.2, 2.3, 3.1, 3.4][f];      // 先端の角度 (コマごとに伸びる)
    const len = [1.1, 2.0, 2.6, 2.2][f];              // 弧の長さ
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = x + 0.5 - S / 2, dy = y + 0.5 - S / 2; const rr = Math.hypot(dx, dy);
      let a = Math.atan2(dy, dx); while (a < head - len) a += Math.PI * 2; while (a > head) a -= Math.PI * 2;
      const u = (head - a) / len; if (u < 0 || u > 1) continue;  // 0 = 先端, 1 = 尾
      const thick = (f === 3 ? 2.2 : 4.2) * Math.pow(1 - u, 0.6) * Math.min(1, u * 8 + 0.35) + 0.6;
      const d = rr - R; if (d > thick * 0.45 || d < -thick) continue;
      const core = d > -thick * 0.45;
      const alpha = Math.round(255 * (f === 3 ? 0.55 : 1) * (u > 0.7 ? 1 - (u - 0.7) / 0.3 : 1));
      p.set(f * S + x, y, core ? [255, 255, 255] : d > -thick * 0.75 ? [170, 230, 255] : [70, 140, 255], alpha);
    }
  }
  return toTex(p);
}

/** マーカー (移動先) */
export function makeMarker(): THREE.CanvasTexture {
  const S = 32; const p = new Px(S, S);
  for (let i = 0; i < S; i++) for (const t of [1, 2, S - 3, S - 2]) {
    const corner = i < 9 || i > S - 10;
    const a = corner ? 255 : 110;
    p.set(i, t, [255, 240, 170], a); p.set(t, i, [255, 240, 170], a);
  }
  return toTex(p);
}

/** 5x7 ドットフォントのダメージ数字 */
const DIG: Record<string, string[]> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
};
export function makeNumber(text: string, fill: RGB = [255, 255, 255], fill2: RGB = [255, 214, 92]): { tex: THREE.CanvasTexture; w: number; h: number } {
  const cw = 6, w = text.length * cw + 3, h = 10; const p = new Px(w, h);
  const ink: boolean[][] = Array.from({ length: h }, () => Array(w).fill(false));
  [...text].forEach((ch, k) => (DIG[ch] || []).forEach((row, y) => [...row].forEach((b, x) => { if (b === '1') ink[y + 1][k * cw + x + 1] = true; })));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (ink[y][x]) { p.set(x, y, y < 4 ? fill : fill2); continue; }
    let near = false; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (ink[y + dy]?.[x + dx]) near = true;
    if (near) p.set(x, y, [24, 12, 6]);
  }
  return { tex: toTex(p), w, h };
}

/** 空のグラデーション */
export function makeSky(top: string, mid: string, bottom: string): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 4; c.height = 256;
  const g = c.getContext('2d')!; const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, top); gr.addColorStop(0.55, mid); gr.addColorStop(1, bottom);
  g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** 炎 (たいまつ) 4コマ */
export function makeFlame(): THREE.CanvasTexture {
  const W = 8, H = 12, N = 4; const p = new Px(W * N, H); const r = rng(5);
  for (let f = 0; f < N; f++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const cx = W / 2 - 0.5 + (r() - 0.5) * 0.8 * (1 - y / H) * 2, wy = (y / H);
    const half = 3.4 * Math.sin(Math.PI * Math.min(1, wy * 1.05 + 0.05)) * (0.8 + 0.2 * Math.sin(f * 1.7 + y));
    const d = Math.abs(x - cx);
    if (d > half) continue;
    const t = d / Math.max(0.5, half);
    p.set(f * W + x, y, t < 0.4 && wy > 0.4 ? [255, 250, 210] : t < 0.75 ? [255, 190, 60] : [230, 90, 30]);
  }
  return toTex(p);
}
