// 外部原画の取り込み (Vol.4.1 で追加した共通処理)。Vol.4 の ingest() をそのまま呼び、その前後だけを足す。
//  1) 縁の白い残り (背景と輪郭線の混色) の除去  2) ドット単位を保つ解像度変換 (縮小 3 方式・拡大 1 方式)
import { newImg, type Img } from '../../armed/engine/rig';
import { cdist, ingest, luma, pack, rgb, type Ingested, type IngestOpts } from '../../pipeline/core/ingest';

const N8 = (i: number, w: number) => [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1];
/** 縁の混色: 外周が暗い輪郭線の絵で、外に接していて背景に近い明るさの画素は、背景と線が 1 マスに同居したもの */
export function defringe(im: Img, bg: number): number {
  const { w, h, d } = im; let n = 0;
  for (let pass = 0; pass < 2; pass++) {
    const rim: number[] = []; for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (d[i] && N8(i, w).some((k) => !d[k])) rim.push(i); }
    const dark = rim.filter((i) => luma(d[i]) < 75).length / Math.max(1, rim.length); if (dark < 0.5) return n;   // 輪郭線のない画風では何もしない
    const cut: number[] = [], ink: number[] = [];
    for (const i of rim) { const [r, g, b] = rgb(d[i]), sat = Math.max(r, g, b) - Math.min(r, g, b), e = cdist(d[i], bg), nd = N8(i, w).filter((k) => d[k] && luma(d[k]) < 75).length; const lit = [i - 1, i + 1, i - w, i + w].some((k) => d[k] && luma(d[k]) > 150 && N8(k, w).every((q) => d[q]));   // 内側にも明るい面が続く (刀身など) なら、欠けた輪郭線として補う
      if (e < 95 && sat < 42 && nd) (lit ? ink : cut).push(i); else if (pass === 0 && e < 260 && sat < 26 && luma(d[i]) > 75 && nd >= 3 && [i - 1, i + 1, i - w, i + w].filter((k) => !d[k]).length >= 1) ink.push(i); }
    cut.forEach((i) => (d[i] = 0)); for (const i of ink) { const q = N8(i, w).filter((k) => d[k]).sort((a, b) => luma(d[a]) - luma(d[b]))[0]; if (q !== undefined) d[i] = d[q]; } n += cut.length + ink.length;
  }
  return n;
}
export interface Art extends Ingested { fringe: number }
export function importArt(src: Img, o: IngestOpts = {}): Art { const g = ingest(src, { colors: 64, ...o }), fringe = g.bg === null ? 0 : defringe(g.native, g.bg); return { ...g, fringe, notes: [...g.notes, `縁の混色 ${fringe} 画素を整理`] }; }

// ---------------- 解像度変換 ----------------
export type Method = 'native' | 'nearest' | 'vote' | 'select' | 'warp' | 'epx';
export interface Scaled { im: Img; /** 変換後の各画素が原寸のどの画素から来たか (パーツ分割を引き継ぐ) */ from: Int32Array; method: Method }
function scale2(im: Img, id: Int32Array): [Img, Int32Array] {   // EPX (Scale2x)。由来の画素番号も一緒に運ぶ
  const { w, h, d } = im, o = newImg(w * 2, h * 2), q = new Int32Array(w * h * 4); const at = (x: number, y: number) => Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const e = y * w + x, a = at(x, y - 1), b = at(x + 1, y), c = at(x - 1, y), f = at(x, y + 1), k = y * 4 * w + x * 2, A = d[a], B = d[b], C = d[c], F = d[f]; const s = [C === A && C !== F && A !== B ? a : e, A === B && A !== C && B !== F ? b : e, F === C && F !== B && C !== A ? c : e, B === F && B !== A && F !== C ? f : e]; [k, k + 1, k + w * 2, k + w * 2 + 1].forEach((t, j) => { o.d[t] = d[s[j]]; q[t] = id[s[j]]; }); }
  return [o, q];
}
/** 面積の投票で縮小。暗い線と、まわりと違う色 (目・宝石・金の縁) は小さくても残るよう票を重くする */
function vote(im: Img, id: Int32Array, W: number, H: number, detail: number, bx?: number[], by?: number[]): Scaled {
  const o = newImg(W, H), from = new Int32Array(W * H).fill(-1), sx = im.w / W, sy = im.h / H, imp = new Float32Array(im.d.length);
  im.d.forEach((c, i) => { if (!c) { imp[i] = 1; return; } const x = i % im.w; let s = 0, n = 0; for (const k of [x ? i - 1 : -1, x < im.w - 1 ? i + 1 : -1, i - im.w, i + im.w]) if (k >= 0 && k < im.d.length && im.d[k]) { s += cdist(c, im.d[k]); n++; } imp[i] = 1 + detail * Math.min(1, (n ? s / n : 0) / 140) + (luma(c) < 60 ? detail * 0.35 : 0); });
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = bx ? bx[x] : x * sx, x1 = bx ? bx[x + 1] : x0 + sx, y0 = by ? by[y] : y * sy, y1 = by ? by[y + 1] : y0 + sy, T = new Map<number, [number, number, number]>(); let emp = 0, tot = 0;
    for (let v = Math.floor(y0); v < Math.min(im.h, Math.ceil(y1)); v++) for (let u = Math.floor(x0); u < Math.min(im.w, Math.ceil(x1)); u++) { const a = (Math.min(x1, u + 1) - Math.max(x0, u)) * (Math.min(y1, v + 1) - Math.max(y0, v)), i = v * im.w + u, c = im.d[i]; tot += a; if (!c) { emp += a; continue; } const t = T.get(c) ?? [0, 0, i]; t[0] += a * imp[i]; if (a > t[1]) { t[1] = a; t[2] = i; } T.set(c, t); }
    if (emp > tot * 0.52 || !T.size) continue;
    let b = -1, bi = 0; for (const [c, t] of T) { let s = 0; for (const [c2, t2] of T) s += t2[0] * Math.max(0, 1 - cdist(c, c2) / 70); if (s > b) { b = s; bi = t[2]; } }   // 近い色どうしは票を分け合う
    o.d[y * W + x] = im.d[bi]; from[y * W + x] = id[bi];
  }
  return { im: o, from, method: 'vote' };
}
/** 行と列を「間引く」縮小: 残す画素は原画のまま。隣と似ている (情報の少ない) 行・列から、間隔が偏らないように消す */
function select(im: Img, W: number, H: number): Scaled & { xs: number[]; ys: number[] } {
  const pick = (n: number, m: number, cost: Float64Array) => {   // n 本から m 本を残す。等間隔からのずれを抑えた動的計画法
    const st = n / m, INF = 1e15, B = Array.from({ length: m }, () => new Float64Array(n).fill(INF)), P = Array.from({ length: m }, () => new Int32Array(n)), mean = cost.reduce((a, b) => a + b, 0) / n + 1e-9, sum = new Float64Array(n + 1); for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + cost[i] / mean;
    for (let k = 0; k < m; k++) for (let i = 0; i < n; i++) { const off = Math.abs(i + 0.5 - (k + 0.5) * st) / st; if (off > 1.6) continue; const pen = 0.25 * off * off; if (!k) { B[0][i] = sum[i] + pen; continue; } for (let j = Math.max(0, i - Math.ceil(st) - 1); j < i; j++) { const v = B[k - 1][j] + (sum[i] - sum[j + 1]) + pen; if (v < B[k][i]) { B[k][i] = v; P[k][i] = j; } } }
    let bi = 0, bv = INF; for (let i = 0; i < n; i++) { const v = B[m - 1][i] + sum[n] - sum[i + 1]; if (v < bv) { bv = v; bi = i; } } const o: number[] = []; for (let k = m - 1; k >= 0; k--) { o.push(bi); bi = P[k][bi]; } return o.reverse();
  };
  const cost = (n: number, m: number, at: (i: number, j: number) => number) => { const c = new Float64Array(n); for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < m; j++) { const a = at(i, j), p = i ? at(i - 1, j) : 0, q = i < n - 1 ? at(i + 1, j) : 0, D = (u: number, v: number) => (u && v ? cdist(u, v) : u === v ? 0 : 200); s += Math.min(D(a, p), D(a, q)) ** 1.3; } c[i] = s; } return c; };
  const ys = pick(im.h, H, cost(im.h, im.w, (i, j) => im.d[i * im.w + j])), xs = pick(im.w, W, cost(im.w, im.h, (i, j) => im.d[j * im.w + i])), o = newImg(W, H), from = new Int32Array(W * H).fill(-1);
  ys.forEach((y, v) => xs.forEach((x, u) => { const i = y * im.w + x; o.d[v * W + u] = im.d[i]; if (im.d[i]) from[v * W + u] = i; })); return { im: o, from, method: 'select', xs, ys };
}
/** 本体の高さ body (原寸の画素) を target に。原寸との差が 4% 以内なら変換しない */
export function rescale(im: Img, body: number, target: number, force?: Method): Scaled {
  const k = target / body, id = Int32Array.from(im.d, (c, i) => (c ? i : -1)), m: Method = force ?? (Math.abs(k - 1) < 0.04 ? 'native' : k > 1 ? 'epx' : k > 0.75 ? 'select' : 'warp');
  if (m === 'native') return { im, from: id, method: m }; const W = Math.round(im.w * k), H = Math.round(im.h * k);
  if (m === 'nearest') { const o = newImg(W, H), from = new Int32Array(W * H).fill(-1); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = Math.min(im.h - 1, Math.floor((y + 0.5) / k)) * im.w + Math.min(im.w - 1, Math.floor((x + 0.5) / k)); o.d[y * W + x] = im.d[i]; from[y * W + x] = id[i]; } return { im: o, from, method: m }; }
  if (m === 'select') return select(im, W, H);
  if (m === 'warp') { const s = select(im, W, H), mid = (a: number[], n: number) => [0, ...a.slice(1).map((v, i) => (v + a[i] + 1) / 2), n]; const v = vote(im, id, W, H, 2.2, mid(s.xs, im.w), mid(s.ys, im.h)); return { ...v, method: 'warp' }; } if (m === 'vote') return vote(im, id, W, H, 1.6);
  let a: [Img, Int32Array] = [im, id]; for (let i = 0; i < 3; i++) a = scale2(...a); const r = vote(a[0], a[1], W, H, 0.2); return { ...r, method: 'epx' };   // 拡大: 8 倍に補間 → 面積の投票
}
export { rgb, pack, luma, cdist };
