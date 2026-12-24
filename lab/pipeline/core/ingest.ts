// 工程 1〜3: 原画 (1 枚絵) の取り込み → 本来の画素への復元 → 背景の透過 → 減色。DOM 非依存 (ツールと CLI で同じ結果)
import { newImg, type Img } from '../../armed/engine/rig';

export const rgb = (c: number): [number, number, number] => [c & 255, (c >> 8) & 255, (c >> 16) & 255];
export const pack = (r: number, g: number, b: number) => ((r | (g << 8) | (b << 16) | (255 << 24)) >>> 0);
export const cdist = (a: number, b: number) => { const p = rgb(a), q = rgb(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
export const luma = (c: number) => { const p = rgb(c); return 0.3 * p[0] + 0.59 * p[1] + 0.11 * p[2]; };

export interface Ingested { native: Img; cell: number; palette: number[]; bg: number | null; notes: string[] }
export interface IngestOpts { colors?: number; bgTol?: number; cell?: number }

function edgeProfile(im: Img, axis: 0 | 1) {   // axis 0: 縦線 (x 方向の境界)
  const n = axis === 0 ? im.w : im.h, m = axis === 0 ? im.h : im.w, o = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < m; j++) {
    const a = axis === 0 ? im.d[j * im.w + i] : im.d[i * im.w + j], b = axis === 0 ? im.d[j * im.w + i + 1] : im.d[(i + 1) * im.w + j];
    if (a !== b) o[i] += Math.abs((a & 255) - (b & 255)) + Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)) + Math.abs(((a >> 16) & 255) - ((b >> 16) & 255));
  }
  const s = [...o].sort((a, b) => a - b), base = s[s.length >> 1] * 0.5 + s[Math.floor(s.length * 0.2)] * 0.5;   // ノイズの床を引く
  return o.map((v) => Math.max(0, v - base));
}
/** 1 ドットの大きさ: 「等間隔の線が輪郭の強さをどれだけ拾えるか」から偶然ぶんを引いた値が最大の間隔 */
function cellSize(gx: Float64Array, gy: Float64Array) {
  let best = [0, 1];
  const score = (g: Float64Array, p: number) => {
    const tot = g.reduce((a, b) => a + b, 0) || 1; let top = 0;
    for (let ph = 0; ph < p; ph += 0.5) { let s = 0; for (let x = ph; x < g.length; x += p) { const i = Math.round(x); s += (g[i] ?? 0) + 0.7 * ((g[i - 1] ?? 0) + (g[i + 1] ?? 0)); } top = Math.max(top, s / tot); }
    return top - 2.4 / p;
  };
  for (let p = 3; p <= 26; p += 0.05) { const s = score(gx, p) + score(gy, p); if (s > best[0]) best = [s, p]; }
  return { p: best[1], conf: best[0] / 2 };
}
/** 格子が揺らいでいる原画用: 輪郭の強さの自己相関が最初に高くなる間隔 */
function cellByCorrelation(gx: Float64Array, gy: Float64Array) {
  const ac = (g: Float64Array, l: number) => { const m = g.reduce((a, b) => a + b, 0) / g.length; let s = 0, v = 0; for (let i = 0; i + l < g.length; i++) { s += (g[i] - m) * (g[i + l] - m); } for (const x of g) v += (x - m) ** 2; return s / v; };
  const A: number[] = []; for (let l = 0; l <= 28; l++) A.push(ac(gx, l) + ac(gy, l));
  for (let l = 3; l < 27; l++) if (A[l] > A[l - 1] && A[l] >= A[l + 1] && A[l] > 0.08) { const k = (A[l + 1] - A[l - 1]) / (2 * (2 * A[l] - A[l - 1] - A[l + 1]) || 1); return l + Math.max(-0.5, Math.min(0.5, k)); }
  return null;
}
/** 区切り位置を動的計画法で選ぶ (lab/tools/grid.py の移植)。間隔が少し揺らぐ原画にも追従する */
function cuts(g: Float64Array, p: number) {
  const N = g.length + 1, mean = g.reduce((a, b) => a + b, 0) / g.length + 1e-9, lo = Math.max(2, Math.floor(p * 0.75)), hi = Math.ceil(p * 1.3), lam = 4.8 / p;
  const best = new Float64Array(N + 1).fill(-1e18), prev = new Int32Array(N + 1); best[0] = 0;
  for (let w = 1; w < hi; w++) best[w] = w === 1 ? -0.5 : -0.5;   // 端の半端なマス
  for (let c = 1; c <= N; c++) for (let w = c === N ? 1 : lo; w <= hi; w++) {
    const q = c - w; if (q < 0 || best[q] < -1e17) continue;
    const v = best[q] + (c === N ? 0 : g[c - 1] / mean) - (c === N && w < lo ? 0.5 : lam * (w - p) ** 2 / Math.max(1, p / 5)); if (v > best[c]) { best[c] = v; prev[c] = q; }
  }
  const o = [N]; let c = N; while (c > 0) { c = prev[c]; o.push(c); } return o.reverse();
}
function downsample(im: Img, cx: number[], cy: number[]): Img {
  const o = newImg(cx.length - 1, cy.length - 1), ch: number[][] = [[], [], [], []];
  for (let j = 0; j < o.h; j++) for (let i = 0; i < o.w; i++) {
    let [x0, x1, y0, y1] = [cx[i], cx[i + 1], cy[j], cy[j + 1]]; const mx = Math.max(1, Math.round((x1 - x0) * 0.22)), my = Math.max(1, Math.round((y1 - y0) * 0.22));
    if (x1 - x0 > 2) { x0 += mx; x1 -= mx; } if (y1 - y0 > 2) { y0 += my; y1 -= my; }
    ch.forEach((c) => (c.length = 0));
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const c = im.d[y * im.w + x]; ch[0].push(c & 255); ch[1].push((c >> 8) & 255); ch[2].push((c >> 16) & 255); ch[3].push(c >>> 24); }
    const md = ch.map((c) => { c.sort((a, b) => a - b); return c[c.length >> 1] ?? 0; }); o.d[j * o.w + i] = md[3] < 128 ? 0 : pack(md[0], md[1], md[2]);
  }
  return o;
}
function removeBg(im: Img, tol: number): { bg: number | null; cut: number } {
  const { w, h, d } = im, edge: number[] = [];
  for (let x = 0; x < w; x++) edge.push(d[x], d[(h - 1) * w + x]); for (let y = 0; y < h; y++) edge.push(d[y * w], d[y * w + w - 1]);
  if (edge.filter((c) => !c).length > edge.length * 0.5) return { bg: null, cut: 0 };                 // もともと透過
  const med = [0, 1, 2].map((k) => edge.map((c) => rgb(c)[k]).sort((a, b) => a - b)[edge.length >> 1]), bg = pack(med[0], med[1], med[2]);
  const spread = edge.map((c) => cdist(c, bg)).sort((a, b) => a - b)[Math.floor(edge.length * 0.97)]; tol = Math.min(tol, Math.max(7, spread * 1.6 + 4));
  const seen = new Uint8Array(w * h), st: number[] = []; let cut = 0;
  const push = (i: number) => { if (!seen[i] && cdist(d[i], bg) < tol) { seen[i] = 1; st.push(i); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); } for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  const flood = () => { while (st.length) { const i = st.pop()!, x = i % w; if (x) push(i - 1); if (x < w - 1) push(i + 1); if (i >= w) push(i - w); if (i < w * (h - 1)) push(i + w); } };
  flood();
  // 囲まれた背景 (弓と弦の間・杖と体の間): ほぼ同じ色が 6 画素以上まとまっていれば抜く
  const tight = tol, done = new Uint8Array(w * h);
  for (let s = 0; s < w * h; s++) if (!seen[s] && !done[s] && cdist(d[s], bg) < tight) {
    const q = [s], comp: number[] = []; done[s] = 1;
    while (q.length) { const i = q.pop()!; comp.push(i); const x = i % w; for (const n of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (n >= 0 && n < w * h && !done[n] && !seen[n] && cdist(d[n], bg) < tight) { done[n] = 1; q.push(n); } }
    if (comp.length >= 6) for (const i of comp) seen[i] = 1;
  }
  for (let i = 0; i < w * h; i++) if (seen[i]) { d[i] = 0; cut++; }
  return { bg, cut };
}
/** k-means++ による減色 (乱数は固定)。暗い輪郭線の色が混ざらないよう、近い色どうしだけをまとめる */
function quantize(im: Img, k: number): number[] {
  let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const px: number[] = []; im.d.forEach((c, i) => { if (c) px.push(i); });
  const X = px.map((i) => rgb(im.d[i])), C: number[][] = [X[Math.floor(rnd() * X.length)].slice()], D = new Float64Array(X.length).fill(1e18);
  const d2 = (a: number[], b: number[]) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  while (C.length < k) { let t = 0; const c = C[C.length - 1]; X.forEach((x, i) => { D[i] = Math.min(D[i], d2(x, c)); t += D[i]; }); if (t < 1) break; let r = rnd() * t, i = 0; while (i < X.length - 1 && (r -= D[i]) > 0) i++; C.push(X[i].slice()); }
  const lab = new Int32Array(X.length);
  for (let it = 0; it < 25; it++) {
    X.forEach((x, i) => { let b = 1e18; C.forEach((c, j) => { const q = d2(x, c); if (q < b) { b = q; lab[i] = j; } }); });
    const S = C.map(() => [0, 0, 0, 0]); X.forEach((x, i) => { const s = S[lab[i]]; s[0] += x[0]; s[1] += x[1]; s[2] += x[2]; s[3]++; });
    S.forEach((s, j) => { if (s[3]) C[j] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
  }
  const pal = C.map((c) => pack(Math.round(c[0]), Math.round(c[1]), Math.round(c[2]))); px.forEach((i, n) => { im.d[i] = pal[lab[n]]; });
  return [...new Set(px.map((i) => im.d[i]))];
}
function trim(im: Img): Img {
  let x0 = im.w, y0 = im.h, x1 = -1, y1 = -1; im.d.forEach((c, i) => { if (c) { const x = i % im.w, y = (i / im.w) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } });
  if (x1 < 0) throw new Error('絵が見つかりません (背景と同じ色しかありません)');
  const o = newImg(x1 - x0 + 5, y1 - y0 + 5); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) o.d[(y - y0 + 2) * o.w + x - x0 + 2] = im.d[y * im.w + x]; return o;
}
/** 離れ小島のゴミ (3 画素以下) を消す */
function despeckle(im: Img) {
  const { w, h, d } = im, s = new Uint8Array(w * h); let n = 0;
  for (let i = 0; i < w * h; i++) if (d[i] && !s[i]) { const q = [i], c: number[] = []; s[i] = 1; while (q.length) { const p = q.pop()!; c.push(p); const x = p % w, y = (p / w) | 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const X = x + a, Y = y + b, k = Y * w + X; if (X >= 0 && X < w && Y >= 0 && Y < h && d[k] && !s[k]) { s[k] = 1; q.push(k); } } } if (c.length <= 3) { c.forEach((p) => (d[p] = 0)); n += c.length; } }
  return n;
}
export function ingest(src: Img, o: IngestOpts = {}): Ingested {
  const notes: string[] = []; let im = src, cell = 1;
  if (Math.max(src.w, src.h) > 150) {
    const gx = edgeProfile(src, 0), gy = edgeProfile(src, 1), best = cellSize(gx, gy), conf = best.conf; let p = best.p; if (conf < 0.3) p = cellByCorrelation(gx, gy) ?? p; if (o.cell) p = o.cell; cell = p;
    notes.push(`1 ドット = ${p.toFixed(2)}px ${o.cell ? ' (手動指定)' : ` と推定 (確からしさ ${conf.toFixed(2)})`}`); if (conf < 0.3) notes.push('注意: 格子が不均一です。隣り合うドットがずれている箇所がないか確認してください');
    im = downsample(src, cuts(gx, p), cuts(gy, p));
  } else im = { w: src.w, h: src.h, d: src.d.map((c) => (c >>> 24 < 128 ? 0 : (c | 0xff000000) >>> 0)) };
  const { bg, cut } = removeBg(im, o.bgTol ?? 24); notes.push(bg === null ? '透過済みの画像' : `背景 ${cut} 画素を除去`);
  const sp = despeckle(im); if (sp) notes.push(`小さなゴミ ${sp} 画素を除去`);
  const palette = quantize(im, o.colors ?? 32); return { native: trim(im), cell, palette, bg, notes };
}
