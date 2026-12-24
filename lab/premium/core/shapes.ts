// 形の部品: 回転体 (腕・脚・胴)、だ円体 (肩・膝)、布の格子
import { at, type Bone, type V } from './space'; import type { Mat, Mesh } from './raster';
type T3 = [number, number, number];
const grid = (nu: number, nv: number, wrap: boolean): T3[] => { const t: T3[] = [], w = nu + 1; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * w + i, b = a + 1, c = a + w, d = c + 1; t.push([a, c, b], [b, c, d]); } void wrap; return t; };
export interface Prof { u: number; f: number; l: number; cf?: number; cl?: number }   // 高さ u での前後・左右の半径と中心のずれ
/** 断面がだ円の筒。uv.u = 角度 (0 = 正面, 0.25 = 左, 0.5 = 後ろ), uv.v = 上 0 → 下 1 */
let thin: (id: number) => number = () => 1; export const setThin = (f: (id: number) => number) => { thin = f; };
export function tube(id: number, b: Bone | Bone[], pr: Prof[], mat: Mat, o: Partial<Mesh> & { n?: number; w?: (u: number) => number } = {}): Mesh {
  const n = o.n ?? 14, K = thin(id), v: V[] = [], uv: [number, number][] = [], bs = Array.isArray(b) ? b : [b]; const u0 = pr[0].u, u1 = pr[pr.length - 1].u;
  for (const p of pr) for (let i = 0; i <= n; i++) { const a = (i / n) * 2 * Math.PI, q: V = [(p.cf ?? 0) + Math.cos(a) * p.f * K, (p.cl ?? 0) + Math.sin(a) * p.l * K, p.u]; if (bs.length > 1) { const w = o.w!(p.u), A = at(bs[0], q), B = at(bs[1], [q[0], q[1], q[2] - (bs[1] as Bone & { rest?: number }).rest!]); v.push([A[0] + (B[0] - A[0]) * w, A[1] + (B[1] - A[1]) * w, A[2] + (B[2] - A[2]) * w]); } else v.push(at(bs[0], q)); uv.push([i / n, (u0 - p.u) / (u0 - u1 || 1)]); }
  return { id, v, uv, t: grid(n, pr.length - 1, true).map(([x, y, z]) => [x, y, z]), mat, metal: o.metal, bias: o.bias, flat: o.flat };
}
export function ball(id: number, b: Bone, c: V, r: V, mat: Mat, o: Partial<Mesh> & { from?: number; to?: number } = {}): Mesh { const pr: Prof[] = [], a = o.from ?? 0, z = o.to ?? 1; for (let i = 0; i <= 7; i++) { const t = (a + ((z - a) * i) / 7) * Math.PI, s = Math.sin(t); pr.push({ u: c[2] + Math.cos(t) * r[2], f: Math.max(0.01, r[0] * s), l: Math.max(0.01, r[1] * s), cf: c[0], cl: c[1] }); } return tube(id, b, pr, mat, o); }
/** 点の格子 (布・板)。点は [行][列] */
export function sheet(id: number, pts: V[][], mat: Mat, o: Partial<Mesh> = {}): Mesh { const nu = pts[0].length - 1, nv = pts.length - 1; return { id, v: pts.flat(), uv: pts.flatMap((r, j) => r.map((_, i) => [i / nu, j / nv] as [number, number])), t: grid(nu, nv, false), mat, two: true, ...o }; }
export function box(id: number, b: Bone, c: V, h: V, mat: Mat, o: Partial<Mesh> = {}): Mesh { const v: V[] = [], uv: [number, number][] = [], t: T3[] = []; for (const [ax, s] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) { const e = [(ax + 1) % 3, (ax + 2) % 3], k = v.length; for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const w: V = [0, 0, 0]; w[ax] = s; w[e[0]] = p * s; w[e[1]] = q; v.push(at(b, [c[0] + w[0] * h[0], c[1] + w[1] * h[1], c[2] + w[2] * h[2]])); uv.push([(p + 1) / 2, (q + 1) / 2]); } if (s < 0) t.push([k, k + 2, k + 1], [k, k + 3, k + 2]); else t.push([k, k + 1, k + 2], [k, k + 2, k + 3]); } return { id, v, uv, t, mat, flat: true, two: false, ...o }; }
