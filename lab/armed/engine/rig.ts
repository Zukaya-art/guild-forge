// ドット絵リグの描画 (lab/tools/rig.py の移植)。DOM に依存しないので、ブラウザでも Node でも同じ画素になる。
//  - 角度 0 の平行移動は整数画素でそのまま転写 (元絵の画素を 1 つも変えない)
//  - 回転は RotSprite 方式 (Scale2x を 3 回で 8 倍 → 逆写像で最近傍)
export type Vec = [number, number];
/** [a, b, c, d, e, f] = | a b c | d e f | */
export type Mat = [number, number, number, number, number, number];
export interface Img { w: number; h: number; d: Uint32Array }

export const CW = 128, CH = 88, OX = 32, OY = 20;
export const newImg = (w: number, h: number): Img => ({ w, h, d: new Uint32Array(w * h) });
export const T = (x: number, y: number): Mat => [1, 0, x, 0, 1, y];
export const mul = (p: Mat, q: Mat): Mat => [
  p[0] * q[0] + p[1] * q[3], p[0] * q[1] + p[1] * q[4], p[0] * q[2] + p[1] * q[5] + p[2],
  p[3] * q[0] + p[4] * q[3], p[3] * q[1] + p[4] * q[4], p[3] * q[2] + p[4] * q[5] + p[5]];
export function R(deg: number, px: number, py: number): Mat {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return mul(mul(T(px, py), [c, -s, 0, s, c, 0]), T(-px, -py));
}

/** Python の round() と同じ (0.5 は偶数へ) */
export function pyRound(v: number) {
  const f = Math.floor(v), d = v - f;
  if (d < 0.5) return f; if (d > 0.5) return f + 1;
  return f % 2 === 0 ? f : f + 1;
}
export const r05 = (v: number) => Math.floor(v + 0.5);
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function scale2x(im: Img): Img {
  const { w, h, d } = im, o = newImg(w * 2, h * 2);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const E = d[y * w + x];
    const A = d[Math.max(0, y - 1) * w + x], B = d[y * w + Math.min(w - 1, x + 1)];
    const C = d[y * w + Math.max(0, x - 1)], D = d[Math.min(h - 1, y + 1) * w + x];
    const k = y * 2 * w * 2 + x * 2;
    o.d[k] = C === A && C !== D && A !== B ? A : E;
    o.d[k + 1] = A === B && A !== C && B !== D ? B : E;
    o.d[k + w * 2] = D === C && D !== B && C !== A ? C : E;
    o.d[k + w * 2 + 1] = B === D && B !== A && D !== C ? D : E;
  }
  return o;
}

export class Layer {
  private _up: Img | null = null;
  private _box: [number, number, number, number] | null = null;
  constructor(public name: string, public img: Img, public pivot: Vec, public offset: Vec = [0, 0]) {}
  get up() { return (this._up ??= scale2x(scale2x(scale2x(this.img)))); }
  /** 不透明画素の範囲 [x0, y0, x1, y1] */
  get box() {
    if (!this._box) {
      let x0 = 99, y0 = 99, x1 = -1, y1 = -1; const { w, h, d } = this.img;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[y * w + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      this._box = [x0, y0, x1, y1];
    }
    return this._box;
  }
  with(img: Img) { return new Layer(this.name, img, this.pivot, this.offset); }
}

const near = (a: number, b: number) => Math.abs(a - b) <= 1e-8 + 1e-5 * Math.abs(b);

export function render(cv: Img, L: Layer, M: Mat) {
  const [bx0, by0, bx1, by1] = L.box; if (bx1 < 0) return;
  const src = L.img;
  if (near(M[0], 1) && near(M[1], 0) && near(M[3], 0) && near(M[4], 1) && near(M[2], pyRound(M[2])) && near(M[5], pyRound(M[5]))) {
    const dx = pyRound(M[2]), dy = pyRound(M[5]);
    for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) {
      const c = src.d[y * src.w + x]; if (!c) continue;
      const X = x + dx, Y = y + dy;
      if (X >= 0 && X < cv.w && Y >= 0 && Y < cv.h) cv.d[Y * cv.w + X] = c;
    }
    return;
  }
  const det = M[0] * M[4] - M[1] * M[3];
  const ia = M[4] / det, ib = -M[1] / det, id = -M[3] / det, ie = M[0] / det;
  const ic = -(ia * M[2] + ib * M[5]), if_ = -(id * M[2] + ie * M[5]);
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [cx, cy] of [[bx0 - 2, by0 - 2], [bx1 + 3, by0 - 2], [bx0 - 2, by1 + 3], [bx1 + 3, by1 + 3]]) {
    const X = M[0] * cx + M[1] * cy + M[2], Y = M[3] * cx + M[4] * cy + M[5];
    x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y);
  }
  x0 = Math.max(0, Math.floor(x0) - 4); x1 = Math.min(cv.w, Math.ceil(x1) + 4);
  y0 = Math.max(0, Math.floor(y0) - 4); y1 = Math.min(cv.h, Math.ceil(y1) + 4);
  const up = L.up;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const gx = x + 0.5, gy = y + 0.5;
    const ix = Math.floor((ia * gx + ib * gy + ic) * 8), iy = Math.floor((id * gx + ie * gy + if_) * 8);
    if (ix < 0 || iy < 0 || ix >= up.w || iy >= up.h) continue;
    const c = up.d[iy * up.w + ix]; if (c) cv.d[y * cv.w + x] = c;
  }
}

/** 行ごとに整数画素だけ横へずらす (再サンプリングなし)。f(y) = ずらし量, 範囲 x0..x1 の画素だけを動かす */
export function shiftRows(im: Img, f: (y: number) => number, x0 = 0, x1 = im.w - 1): Img {
  const o = newImg(im.w, im.h);
  for (let y = 0; y < im.h; y++) {
    const dx = f(y);
    if (dx) for (let x = 0; x < im.w; x++) if (x < x0 || x > x1) o.d[y * im.w + x] = im.d[y * im.w + x];
    for (let x = dx ? x0 : 0; x <= (dx ? x1 : im.w - 1); x++) {
      const c = im.d[y * im.w + x]; const X = x + dx;
      if (c && X >= 0 && X < im.w) o.d[y * im.w + X] = c;
    }
  }
  return o;
}

export function flipX(im: Img): Img {
  const o = newImg(im.w, im.h);
  for (let y = 0; y < im.h; y++) for (let x = 0; x < im.w; x++) o.d[y * im.w + (im.w - 1 - x)] = im.d[y * im.w + x];
  return o;
}

// ---------------- リグの読み込み ----------------
export type ViewId = 'fr' | 'fl' | 'br' | 'bl';
export const VIEWS: ViewId[] = ['fr', 'fl', 'br', 'bl'];
export interface RigView { id: ViewId; order: string[]; mirror: boolean; front: boolean; armMirrored: boolean; layers: Record<string, Layer>; hairDown: Layer }
export type Rig = Record<ViewId, RigView> & { palette?: never };

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function unb64(s: string) {
  const out: number[] = []; let acc = 0, n = 0;
  for (const ch of s) { const v = B64.indexOf(ch); if (v < 0) break; acc = (acc << 6) | v; n += 6; if (n >= 8) { n -= 8; out.push((acc >> n) & 255); } }
  return out;
}
/** 毛先だけを 1px 下げた頭 (体が沈んだ次のコマで使う) */
function hairTips(head: Layer): Layer {
  const { w, h, d } = head.img, o: Img = { w, h, d: d.slice() }; const top = head.box[1];
  for (let y = top; y <= top + 6; y++) for (let x = 0; x < w; x++) {
    const c = d[y * w + x]; if (!c) continue;
    const r = c & 255, g = (c >> 8) & 255, b = (c >> 16) & 255;
    if (!(r > g && g > b && r - b > 40)) continue;
    if ((y === 0 || !d[(y - 1) * w + x]) && y + 1 < h && d[(y + 1) * w + x]) o.d[y * w + x] = 0;
  }
  return head.with(o);
}
export interface RigJson { size: number[]; palette: string[]; views: Record<string, { order: string[]; mirror: boolean; front: boolean; armMirrored: boolean; layers: Record<string, { pivot: number[]; offset: number[]; box: number[]; px: string }> }> }
export function loadRig(j: RigJson): Rig {
  const pal = j.palette.map((s) => { const n = (i: number) => parseInt(s.slice(i, i + 2), 16); return (n(1) | (n(3) << 8) | (n(5) << 16) | (n(7) << 24)) >>> 0; });
  const rig = {} as Record<ViewId, RigView>;
  for (const v of VIEWS) {
    const s = j.views[v], layers: Record<string, Layer> = {};
    for (const [n, l] of Object.entries(s.layers)) {
      const im = newImg(j.size[0], j.size[1]), px = unb64(l.px), [bx, by, bw] = l.box;
      px.forEach((p, i) => { im.d[(by + Math.floor(i / bw)) * im.w + bx + (i % bw)] = pal[p]; });
      layers[n] = new Layer(n, im, l.pivot as Vec, l.offset as Vec);
    }
    rig[v] = { id: v, order: s.order, mirror: s.mirror, front: s.front, armMirrored: s.armMirrored, layers, hairDown: hairTips(layers.head) };
  }
  return rig as Rig;
}
