// 立体の姿勢計算。キャラクター座標: f = 正面, l = 本人の左, u = 上 (単位は 96px 版の 1 画素)
export type V = [number, number, number]; export type M3 = number[];   // 行優先 3×3
const r2 = Math.SQRT1_2, S = 0.5736, C = 0.8192; export const rad = (d: number) => (d * Math.PI) / 180;
/** 前右向きのカメラ (見下ろし 35°): [画面 x, 画面 y (下が正), 手前への距離] */
export const proj = ([f, l, u]: V): V => { const g = (f - l) * r2; return [(f + l) * r2, g * S - u * C, g * C + u * S]; };
export const unproj = ([x, y, d]: V): V => { const g = S * y + C * d; return [(x + g) * r2, (x - g) * r2, -C * y + S * d]; };
export const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k], dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a: V) => Math.hypot(...a), norm = (a: V): V => mul(a, 1 / (len(a) || 1)), cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const ap = (m: M3, v: V): V => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]], tr = (m: M3): M3 => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
export const mm = (a: M3, b: M3): M3 => { const o: M3 = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push(a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]); return o; };
/** yaw: + で左を向く / pitch: + で前へ倒れる / roll: + で左へ傾く (度) */
export const rot = (yaw = 0, pitch = 0, roll = 0): M3 => { const a = rad(yaw), b = rad(pitch), c = rad(roll), ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c); return mm([ca, -sa, 0, sa, ca, 0, 0, 0, 1], mm([cb, 0, sb, 0, 1, 0, -sb, 0, cb], [1, 0, 0, 0, cc, sc, 0, -sc, cc])); };
/** u 軸を -dir に、f 軸をできるだけ hint に向ける (骨は局所座標の -u 方向へ伸びる) */
export const boneFrame = (dir: V, hint: V): M3 => { const u = mul(norm(dir), -1), l = norm(cross(u, hint)), f = cross(l, u); return [f[0], l[0], u[0], f[1], l[1], u[1], f[2], l[2], u[2]]; };
export const azel = (az: number, el: number): V => { const a = rad(az), e = rad(el); return [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)]; };
/** 2 本の骨: 根元 a から先 b へ。pole の側へ曲がる */
export function ik(a: V, b: V, l1: number, l2: number, pole: V): { mid: V; end: V } { let d = sub(b, a), n = len(d); const mx = (l1 + l2) * 0.995; if (n > mx) { d = mul(d, mx / n); n = mx; } const u = norm(d), x = (l1 * l1 - l2 * l2 + n * n) / (2 * n), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), p = norm(sub(pole, mul(u, dot(pole, u)))); return { mid: add(add(a, mul(u, x)), mul(p, h)), end: add(a, d) }; }
export interface Bone { o: V; m: M3 }   // 局所 → キャラクター座標
export const at = (b: Bone, v: V): V => add(b.o, ap(b.m, v));
