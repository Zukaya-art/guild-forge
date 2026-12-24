// 工程 4〜6: 関節点の推定とパーツ分割。
//  1) シルエットから足元・頭頂・細長い武器を見つけ、標準体型の比率で関節点を置く
//  2) 関節点のまわりに「種」を置き、色の境目を越えにくい距離で陣取りをさせる (種つき領域分割)
//  人の修正は「関節点を動かす」「種を足す (ここはこのパーツ)」「直接塗る」の 3 種類だけ。どれも残りは自動で計算し直す
import { type Img } from '../../armed/engine/rig';
import { cdist, luma } from './ingest';

export const PARTS = ['', 'hair', 'cape', 'quiver', 'leg_b', 'leg_f', 'torso', 'arm2_u', 'arm2_l', 'head', 'arm_u', 'weapon', 'arm_l', 'shield', 'extra'] as const;
export type Part = Exclude<(typeof PARTS)[number], ''>;
export const PART_NAME: Record<Part, string> = { hair: '後ろ髪', cape: 'マント', quiver: '矢筒', leg_b: '左の脚', leg_f: '右の脚', torso: '胴', arm2_u: '左上腕', arm2_l: '左前腕', head: '頭', arm_u: '右上腕', weapon: '武器', arm_l: '右前腕', shield: '盾', extra: '装飾' };
export const pid = (p: Part) => PARTS.indexOf(p);
export type Pt = [number, number];
export const KPS = ['top', 'neck', 'hip', 'soleB', 'soleF', 'sh', 'el', 'ha', 'sh2', 'el2', 'ha2', 'grip', 'tip', 'shield'] as const;
export type KpName = (typeof KPS)[number];
export type KP = Record<KpName, Pt>;
export const KP_NAME: Record<KpName, string> = { top: '頭頂', neck: '首', hip: '腰', soleB: '左足', soleF: '右足', sh: '右肩', el: '右肘', ha: '右手', sh2: '左肩', el2: '左肘', ha2: '左手', grip: '握り', tip: '武器の先', shield: '盾の中心' };
export type WeaponType = 'sword' | 'staff' | 'bow' | 'none';
/** 人が最初に選ぶ項目 (これだけは自動判定しない) */
export interface Kit { weapon: WeaponType; shield: boolean; cape: boolean; hair: boolean; quiver: boolean; robe: boolean }
export interface Edits { kp?: Partial<KP>; seeds?: [number, number, Part][]; paint?: [number, number, number, Part][]; order?: Part[]; backHead?: Pt; extraParent?: Part }
export interface Segmented { labels: Uint8Array; kp: KP; auto: KP }

type Mask = Uint8Array;
const dil = (m: Mask, w: number, h: number, r: number, inv = false) => { const o = new Uint8Array(m.length); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let hit = 0; for (let a = -r; a <= r && !hit; a++) for (let b = -r; b <= r; b++) { if (a * a + b * b > r * r + 1) continue; const X = x + a, Y = y + b, v = X >= 0 && X < w && Y >= 0 && Y < h ? m[Y * w + X] : 0; if (inv ? !v : v) { hit = 1; break; } } o[y * w + x] = inv ? 1 - hit : hit; } return o; };
const comps = (m: Mask, w: number, h: number) => { const s = new Uint8Array(m.length), out: number[][] = []; for (let i = 0; i < m.length; i++) if (m[i] && !s[i]) { const q = [i], c: number[] = []; s[i] = 1; while (q.length) { const p = q.pop()!; c.push(p); const x = p % w, y = (p / w) | 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const X = x + a, Y = y + b, k = Y * w + X; if (X >= 0 && X < w && Y >= 0 && Y < h && m[k] && !s[k]) { s[k] = 1; q.push(k); } } } out.push(c); } return out.sort((a, b) => b.length - a.length); };
const r1 = (p: Pt): Pt => [Math.round(p[0] * 2) / 2, Math.round(p[1] * 2) / 2];

/** 関節点の自動推定 */
export function estimate(im: Img, kit: Kit): { kp: KP; thin: Mask } {
  const { w, h } = im, m: Mask = Uint8Array.from(im.d, (c) => (c ? 1 : 0)), R = Math.max(2, Math.round(h / 24));
  const open = dil(dil(m, w, h, R, true), w, h, R), body = comps(open, w, h)[0], core = new Uint8Array(w * h); body.forEach((i) => (core[i] = 1));
  let bottom = 0; body.forEach((i) => { bottom = Math.max(bottom, (i / w) | 0); });
  let sx = 0, sn = 0; body.forEach((i) => { if (((i / w) | 0) > bottom - 4) { sx += i % w; sn++; } }); let ax = sx / sn;
  let top = h; body.forEach((i) => { const x = i % w; if (Math.abs(x - ax) < h * 0.2) top = Math.min(top, (i / w) | 0); });
  const sole = bottom, H = sole - top, P = (x: number, y: number): Pt => [ax + x * H, sole - y * H];
  // 足: 一番下の数行を左右の塊に分ける
  const cols: number[] = []; for (let x = 0; x < w; x++) { let n = 0; for (let y = sole - 3; y <= sole; y++) n += m[y * w + x]; if (n >= 2 && Math.abs(x - ax) < H * 0.32) cols.push(x); }
  let gap = [0, 0]; for (let i = 1; i < cols.length; i++) if (cols[i] - cols[i - 1] > gap[0] && Math.abs((cols[i] + cols[i - 1]) / 2 - ax) < H * 0.14) gap = [cols[i] - cols[i - 1], i];
  const avg = (a: number[]) => a.reduce((p, q) => p + q, 0) / a.length;
  let fb = ax - 0.13 * H, ff = ax + 0.13 * H; if (gap[0] > 1) { fb = avg(cols.slice(0, gap[1])); ff = avg(cols.slice(gap[1])); ax = (fb + ff) / 2; }
  const neck = P(0, 0.555), hip = P(0, kit.robe ? 0.34 : 0.245);
  const kp: KP = { top: P(0, 1), neck, hip, soleB: [fb, sole], soleF: [ff, sole], sh: P(-0.18, 0.49), el: P(-0.225, 0.36), ha: P(-0.27, 0.27), sh2: P(0.18, 0.49), el2: P(0.25, 0.38), ha2: P(0.3, 0.3), grip: P(-0.27, 0.27), tip: P(-0.45, 0.02), shield: P(0.3, 0.32) };
  // 細長い部分 = 体を太らせ直しても残らない画素。武器の側でいちばん長いもの
  const fat = dil(core, w, h, 1), thinM = m.map((v, i) => (v && !fat[i] ? 1 : 0)) as Mask, thin = new Uint8Array(w * h);
  if (kit.weapon !== 'none') {
    const side = kit.weapon === 'bow' ? 1 : -1; let best: number[] = [], bl = 0;
    for (const c of comps(thinM, w, h)) { let mx = 0, x0 = w, x1 = 0, y0 = h, y1 = 0; for (const i of c) { const x = i % w, y = (i / w) | 0; mx += x; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } mx = mx / c.length - ax; const len = Math.hypot(x1 - x0, y1 - y0) * (kit.weapon === 'staff' || kit.weapon === 'bow' ? (y1 - y0) / (x1 - x0 + 1) : 1); if (mx * side > 0.12 * H && c.length > 8 && len > bl) { bl = len; best = c; } }
    if (best.length) {
      best.forEach((i) => (thin[i] = 1)); const X = best.map((i) => i % w), Y = best.map((i) => (i / w) | 0);
      if (kit.weapon === 'sword') {   // 体から一番遠い点 = 先、近い点 = 握り
        let far = 0, near = 0; const D = best.map((_, k) => Math.hypot(X[k] - kp.sh[0], Y[k] - kp.sh[1])); D.forEach((d, k) => { if (d > D[far]) far = k; if (d < D[near]) near = k; });
        kp.tip = [X[far], Y[far]]; const g: Pt = [X[near], Y[near]], L = Math.hypot(g[0] - kp.tip[0], g[1] - kp.tip[1]) || 1; const e = 0.03 * H; kp.grip = [g[0] + ((g[0] - kp.tip[0]) / L) * e, g[1] + ((g[1] - kp.tip[1]) / L) * e]; kp.ha = [...kp.grip];
      } else {
        const y0 = Math.min(...Y), y1 = Math.max(...Y), near = (y: number) => { let b = 0; Y.forEach((v, k) => { if (Math.abs(v - y) < Math.abs(Y[b] - y)) b = k; }); return X[b]; };
        if (kit.weapon === 'staff') { const gy = sole - 0.4 * H; const tx = avg(X); let ty = y0; for (let y = 0; y < y0; y++) if ([-2, -1, 0, 1, 2].filter((u) => m[y * w + Math.round(tx) + u]).length >= 3) { ty = y; break; } kp.tip = [tx, ty]; kp.grip = [near(gy), gy]; kp.ha = [...kp.grip]; }
        else { const gy = (y0 + y1) / 2; kp.tip = [near(y0), y0]; kp.grip = [Math.max(...X), gy]; kp.ha2 = [...kp.grip]; }
      }
      if (kit.weapon === 'bow') kp.el2 = [(kp.sh2[0] + kp.ha2[0]) / 2 - 1, (kp.sh2[1] + kp.ha2[1]) / 2 + 0.05 * H]; else kp.el = [(kp.sh[0] + kp.ha[0]) / 2 - 0.015 * H, (kp.sh[1] + kp.ha[1]) / 2];
    }
  }
  if (kit.shield) { let sx2 = 0, sy2 = 0, n = 0; for (let y = Math.round(sole - 0.55 * H); y < sole - 0.05 * H; y++) for (let x = Math.round(ax + 0.2 * H); x < w; x++) if (m[y * w + x]) { sx2 += x; sy2 += y; n++; } if (n) kp.shield = [sx2 / n, sy2 / n]; }
  for (const k of KPS) kp[k] = r1(kp[k]);
  return { kp, thin };
}

/** 種の配置 → 色の境目を越えにくい陣取り */
export function segment(im: Img, kit: Kit, ed: Edits = {}): Segmented {
  const { w, h, d } = im, { kp: auto, thin } = estimate(im, kit), kp = { ...auto, ...(ed.kp ?? {}) } as KP;
  const N = w * h, cost = new Float64Array(N).fill(1e9), L = new Uint8Array(N), H = kp.soleF[1] - kp.top[1];
  const seed = (x: number, y: number, p: Part, c: number) => { x = Math.round(x); y = Math.round(y); const i = y * w + x; if (x >= 0 && x < w && y >= 0 && y < h && d[i] && c < cost[i]) { cost[i] = c; L[i] = pid(p); } };
  const cap = (a: Pt, b: Pt, r: number, p: Part, c = 0) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])) * 2 + 1; for (let k = 0; k <= n; k++) { const x = a[0] + ((b[0] - a[0]) * k) / n, y = a[1] + ((b[1] - a[1]) * k) / n; for (let u = -r; u <= r; u++) for (let v = -r; v <= r; v++) if (u * u + v * v <= r * r + 0.3) seed(x + u, y + v, p, c); } };
  const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], q = H / 60;
  const nk = kp.neck, hp = kp.hip;
  cap(lerp(kp.top, nk, 0.22), lerp(kp.top, nk, 0.82), 6 * q, 'head'); cap(lerp(kp.top, nk, 0.55), lerp(kp.top, nk, 0.78), 9 * q, 'head', 1);
  cap([nk[0], nk[1] + 4 * q], [hp[0], hp[1] - 1], 4 * q, 'torso');
  if (kit.robe) { cap(hp, [(kp.soleB[0] + kp.soleF[0]) / 2, kp.soleF[1] - 7 * q], 4 * q, 'torso'); cap(hp, [kp.soleB[0], kp.soleB[1] - 7 * q], 2 * q, 'torso', 1); cap(hp, [kp.soleF[0], kp.soleF[1] - 7 * q], 2 * q, 'torso', 1); }
  const lt = (s: Pt): Pt => [s[0] + (hp[0] - s[0]) * 0.1, kit.robe ? s[1] - 1 : hp[1] + (s[1] - hp[1]) * 0.55];
  cap(lt(kp.soleB), [kp.soleB[0], kp.soleB[1] - 1], kit.robe ? 1 : 2 * q, 'leg_b'); cap(lt(kp.soleF), [kp.soleF[0], kp.soleF[1] - 1], kit.robe ? 1 : 2 * q, 'leg_f');
  cap(kp.sh, lerp(kp.sh, kp.el, 0.75), 2 * q, 'arm_u'); cap(lerp(kp.el, kp.ha, 0.35), kp.ha, 1.3 * q, 'arm_l');
  if (kit.shield) { cap(kp.shield, kp.shield, 5 * q, 'shield'); cap(lerp(kp.sh2, kp.neck, 0.1), kp.sh2, 1.2 * q, 'arm2_u', 1); }
  else { cap(kp.sh2, lerp(kp.sh2, kp.el2, 0.75), 2 * q, 'arm2_u'); cap(lerp(kp.el2, kp.ha2, 0.35), kp.ha2, 1.3 * q, 'arm2_l'); }
  if (kit.weapon !== 'none') { for (let i = 0; i < N; i++) if (thin[i]) seed(i % w, (i / w) | 0, 'weapon', 0); if (kit.weapon === 'staff') { const lo: Pt = [kp.grip[0] + (kp.grip[0] - kp.tip[0]) * 0.3, kp.soleF[1] - 1]; cap(kp.tip, lerp(kp.tip, kp.grip, 0.86), 0.8, 'weapon', -1); cap(lerp(kp.grip, lo, 0.2), lo, 0.8, 'weapon', -1); } else if (kit.weapon !== 'bow') cap(lerp(kp.tip, kp.grip, 0.05), lerp(kp.tip, kp.grip, 0.8), 0.6, 'weapon', 0.5); }
  const back = ax2(kp), bx = back - 0.22 * H;
  if (kit.cape) cap([bx + 2, nk[1] + 0.2 * H], [bx + 3, hp[1] + 3], 1, 'cape', 1);
  if (kit.hair) cap([bx, nk[1] - 0.05 * H], [bx - 1, hp[1] + 2], 1, 'hair', 1);
  if (kit.quiver) cap([bx - 3, kp.top[1] + 0.22 * H], [bx - 1, nk[1] - 2], 1.2, 'quiver', 1);
  // 人のタップ: 同じ色つながりの中にある「違うパーツの自動の種」を消し、そこに確定の種を置く
  const lock = new Uint8Array(N);
  for (const [x, y, p] of ed.seeds ?? []) {
    const s0 = y * w + x; if (!(x >= 0 && x < w && y >= 0 && y < h && d[s0])) continue;
    const st = [s0], seen = new Set(st), R = 7 * q;
    while (st.length) { const i = st.pop()!; if (!lock[i] && cost[i] < 1e9 && L[i] !== pid(p)) { cost[i] = 1e9; L[i] = 0; } const X = i % w; for (const k of [X ? i - 1 : -1, X < w - 1 ? i + 1 : -1, i - w, i + w]) if (k >= 0 && k < N && !seen.has(k) && d[k] && luma(d[k]) > 40 && cdist(d[i], d[k]) < 34 && Math.hypot((k % w) - x, ((k / w) | 0) - y) <= R) { seen.add(k); st.push(k); } }
    for (const [u, v] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = (y + v) * w + x + u; if (x + u >= 0 && x + u < w && y + v >= 0 && y + v < h && d[k] && !lock[k] && cdist(d[k], d[s0]) < 40) { cost[k] = -1; L[k] = pid(p); } } cost[s0] = -1; L[s0] = pid(p); lock[s0] = 1;
  }
  // ダイクストラ (値の小さい順に広げる)
  const heap: [number, number][] = []; const up = (e: [number, number]) => { let i = heap.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const t = heap[0], e = heap.pop()!; if (heap.length) { heap[0] = e; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return t; };
  for (let i = 0; i < N; i++) if (cost[i] < 1e9) up([cost[i], i]);
  const lum = Float32Array.from(d, (c) => (c ? luma(c) : 255));
  while (heap.length) {
    const [c, i] = pop(); if (c > cost[i]) continue; const x = i % w, y = (i / w) | 0;
    for (const [a, b, l] of [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.5], [1, -1, 1.5], [-1, 1, 1.5], [-1, -1, 1.5]]) {
      const X = x + a, Y = y + b, k = Y * w + X; if (X < 0 || Y < 0 || X >= w || Y >= h || !d[k]) continue;
      const e = cdist(d[i], d[k]) / 42, n = c + l * (0.35 + e * e * 1.6 + (lum[k] < 55 ? 2.2 : 0)); if (n < cost[k] - 1e-9 && !lock[k]) { cost[k] = n; L[k] = L[i]; up([n, k]); }
    }
  }
  for (let i = 0; i < N; i++) if (d[i] && !L[i]) L[i] = pid('torso');
  for (const [y, x0, x1, p] of ed.paint ?? []) for (let x = x0; x <= x1; x++) if (x >= 0 && x < w && y >= 0 && y < h && d[y * w + x]) L[y * w + x] = pid(p);
  tidy(L, w, h, ed);
  return { labels: L, kp, auto };
}
const ax2 = (kp: KP) => (kp.soleB[0] + kp.soleF[0]) / 2;
export const axisOf = ax2;
/** 本体から切れた小さな飛び地を、まわりで一番多いパーツへ移す */
function tidy(L: Uint8Array, w: number, h: number, ed: Edits) {
  const keep = new Set<number>(); for (const [x, y] of ed.seeds ?? []) keep.add(y * w + x); for (const [y, a, b] of ed.paint ?? []) for (let x = a; x <= b; x++) keep.add(y * w + x);
  for (let p = 1; p < PARTS.length; p++) {
    const cs = comps(L.map((v) => (v === p ? 1 : 0)) as Mask, w, h);
    for (const c of cs.slice(1)) { if (c.length > 14 || c.some((i) => keep.has(i))) continue; const n = new Map<number, number>(); for (const i of c) for (const k of [i - 1, i + 1, i - w, i + w]) if (L[k] && L[k] !== p) n.set(L[k], (n.get(L[k]) ?? 0) + 1); const t = [...n].sort((a, b) => b[1] - a[1])[0]; if (t) for (const i of c) L[i] = t[0]; }
  }
}
export { comps, dil };
