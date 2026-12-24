// 1 コマずつ面から描き起こす描画器。画像の回転はしない: 形を置き直し、面の向きから配色の段を決め、輪郭線を引き直す
import { cross, norm, proj, sub, type V } from './space';
export const W = 264, H = 192, AX = 132, SOLE = 168;
export const hex = (s: string) => (parseInt(s.slice(0, 2), 16) | (parseInt(s.slice(2, 4), 16) << 8) | (parseInt(s.slice(4, 6), 16) << 16) | 0xff000000) >>> 0;
export type Ramp = number[]; const R = (s: string): Ramp => s.split(' ').map(hex);
/** 原画から抜き出した配色 (暗い順)。新しい色は足さない */
export const RAMP = { silver: R('1b1618 362e34 504752 6f646d 908184 b9aaaa e4dad6 f9f7f4'), gold: R('48322f 764d3e a16f56 bf895e d4a06b e7bc82 f4d49f fae3b9'), blue: R('17192d 1d1e3b 23264a 2d3262 3c447e 475191 5a6bb0'), cape: R('17192d 1d1e3b 23264a 282b56 2d3262 373d72 475191'), leather: R('1b1618 2c1f21 48322f 624239 825846 9b6947 b17c53'), mail: R('151213 1b1618 231c1e 302629 40383e 5a4f59'), red: R('8c312f 8c312f ba4c40 cc5245'), blade: R('5d5566 82767e 8e8495 b9aaaa e4dad6 f1eae3 f9f7f4'), sky: R('3769b2 3769b2 7fa5d2'), skin: R('a16f56 d4a06b f7dbad fce4c9') };
export const INK = hex('151213');
/** 色の決め方: uv と面の明るさ (0〜1) → 色。null は透明 */
export type Mat = (u: number, v: number, lit: number, back: boolean) => number;
export const tone = (r: Ramp, l: number) => r[Math.max(0, Math.min(r.length - 1, Math.floor(l * r.length)))];
export interface Mesh { id: number; v: V[]; uv: [number, number][]; t: [number, number, number][]; mat: Mat; metal?: number; flat?: boolean; bias?: number; two?: boolean; snap?: V }
/** 金属は中間を締めて、明るい所を狭くする (原画の鎧の描き方) */
export const steel = (l: number) => tone(RAMP.silver, Math.max(0.12, l > 0.93 ? 0.99 : Math.min(0.86, l * 1.4 - 0.3)));
export interface Buf { c: Uint32Array; z: Float32Array; id: Uint8Array; out: Uint8Array }
export const buf = (): Buf => ({ c: new Uint32Array(W * H), z: new Float32Array(W * H).fill(-1e9), id: new Uint8Array(W * H), out: new Uint8Array(W * H) });
const L = norm([-0.42, -0.72, 0.55]), HV = norm([L[0], L[1], L[2] + 1]);
/** v はキャラクター座標で渡す */
export function draw(b: Buf, m: Mesh): void {
  const p = m.v.map((q) => { const s = proj(q); return [s[0] + AX + (m.snap?.[0] ?? 0), s[1] + SOLE + (m.snap?.[1] ?? 0), s[2] + (m.bias ?? 0)] as V; }), N: V[] = m.v.map(() => [0, 0, 0]);
  const fn = m.t.map(([i, j, k]) => { const c = cross(sub(p[k], p[i]), sub(p[j], p[i])); /* 画面は左手系 */ if (!m.flat) for (const q of [i, j, k]) { N[q][0] += c[0]; N[q][1] += c[1]; N[q][2] += c[2]; } return norm(c); });
  m.t.forEach(([i, j, k], ti) => {
    const A = p[i], B = p[j], C = p[k], ar = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]); if (Math.abs(ar) < 1e-6) return; const back = fn[ti][2] < 0; if (back && !m.two) return;
    const x0 = Math.max(1, Math.ceil(Math.min(A[0], B[0], C[0]) - 0.5)), x1 = Math.min(W - 2, Math.floor(Math.max(A[0], B[0], C[0]) - 0.5)), y0 = Math.max(1, Math.ceil(Math.min(A[1], B[1], C[1]) - 0.5)), y1 = Math.min(H - 2, Math.floor(Math.max(A[1], B[1], C[1]) - 0.5));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const X = x + 0.5, Y = y + 0.5, a = ((B[0] - X) * (C[1] - Y) - (B[1] - Y) * (C[0] - X)) / ar, c1 = ((C[0] - X) * (A[1] - Y) - (C[1] - Y) * (A[0] - X)) / ar, d = 1 - a - c1; if (a < -1e-6 || c1 < -1e-6 || d < -1e-6) continue; const z = a * A[2] + c1 * B[2] + d * C[2], o = y * W + x; if (z <= b.z[o]) continue;
      let n = m.flat ? fn[ti] : norm([a * N[i][0] + c1 * N[j][0] + d * N[k][0], a * N[i][1] + c1 * N[j][1] + d * N[k][1], a * N[i][2] + c1 * N[j][2] + d * N[k][2]]); if (back) n = [-n[0], -n[1], -n[2]]; const df = n[0] * L[0] + n[1] * L[1] + n[2] * L[2], sp = Math.max(0, n[0] * HV[0] + n[1] * HV[1] + n[2] * HV[2]) ** 14, lit = Math.max(0, Math.min(0.999, 0.36 + 0.42 * df + (m.metal ?? 0) * sp));
      const col = m.mat(a * m.uv[i][0] + c1 * m.uv[j][0] + d * m.uv[k][0], a * m.uv[i][1] + c1 * m.uv[j][1] + d * m.uv[k][1], lit, back); if (!col) continue; b.c[o] = col; b.z[o] = z; b.id[o] = m.id;
    }
  });
}
const dark = (c: number) => (c & 255) + ((c >> 8) & 255) + ((c >> 16) & 255) < 105;
const N4 = [-1, 1, -W, W];
/** 輪郭: 外側に 1 画素の濃い線。部位どうしの段差では奥の側を濃くする。同じ材質の中の 1 画素だけの点は周りに合わせる */
export function finish(b: Buf, gap = 2.2, tidy = true): Uint32Array {
  const { c, z, id } = b; if (tidy) { const s = c.slice(); for (let i = W + 1; i < W * H - W - 1; i++) { if (!s[i]) continue; if (N4.some((k) => s[i + k] === s[i])) continue; const m = new Map<number, number>(); for (const k of [...N4, -W - 1, -W + 1, W - 1, W + 1]) if (s[i + k] && id[i + k] === id[i]) m.set(s[i + k], (m.get(s[i + k]) ?? 0) + 1); const q = [...m].sort((x, y) => y[1] - x[1])[0]; if (q && q[1] >= 4) c[i] = q[0]; } }
  for (let i = W + 1; i < W * H - W - 1; i++) { const L = (q: number) => (c[q] & 255) + ((c[q] >> 8) & 255) + ((c[q] >> 16) & 255); if (!c[i] || L(i) < 420) continue; let n = 0; for (const k of [...N4, -W - 1, -W + 1, W - 1, W + 1]) if (!c[i + k] || L(i + k) < 190) n++; if (n >= 7) c[i] = hex('40383e'); }  // 暗い所に 1 点だけ残った明るい画素を沈める
  const o = c.slice(); for (let i = W; i < W * H - W; i++) { if (!c[i]) { if (N4.some((k) => c[i + k] && !dark(c[i + k]))) o[i] = INK; continue; } if (N4.some((k) => c[i + k] && id[i + k] !== id[i] && z[i + k] - z[i] > gap)) { o[i] = INK; b.out[i] = 1; } } return o;
}
