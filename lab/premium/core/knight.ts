// 王国騎士の「描き方」: 各部位の形と、面ごとの塗り分け (原画の配色と装飾を 96px の画素数に合わせて決めたもの)
import { at, proj, type Bone, type V } from './space';
import { hex, INK, RAMP, steel, tone, type Mat, type Mesh } from './raster';
import { ball, sheet, tube, type Prof } from './shapes';
import type { Rig } from './pose';
export const ID = { cape: 1, thR: 2, knR: 3, shR: 4, ftR: 5, thL: 6, knL: 7, shL: 8, ftL: 9, skirt: 10, tabard: 11, chest: 12, belt: 13, scarf: 14, neck: 15, uaR: 16, paR: 17, faR: 18, haR: 19, uaL: 20, paL: 21, faL: 22, haL: 23, sword: 24, hilt: 25, shield: 26, head: 27, brooch: 28, tassel: 29, fauld: 30 } as const;
export type Key = keyof typeof ID;
const { silver, gold, blue, cape, leather, mail, red, blade, sky } = RAMP, G = (l: number) => tone(gold, 0.25 + l * 0.8), SV = steel, D = hex('2c1f21');
const band = (v: number, a: number, b: number) => v >= a && v < b;
/** 金の縁取り + 板の継ぎ目が入った鎧 */
const plate = (o: { trim?: [number, number][]; seam?: number[]; w?: number; k?: number }): Mat => (_u, v, l) => { for (const [a, b] of o.trim ?? []) if (band(v, a, b)) return G(l); for (const s of o.seam ?? []) if (Math.abs(v - s) < (o.w ?? 0.05)) return tone(silver, l * 0.35); return SV(Math.min(0.999, l * (o.k ?? 1.08))); };
const chain: Mat = (u, v, l) => tone(mail, l * 0.8 + ((Math.floor(u * 28) + Math.floor(v * 9)) % 3 === 0 ? 0.14 : 0));
const P = (...a: number[][]): Prof[] => a.map(([u, f, l, cf, cl]) => ({ u, f, l, cf, cl }));
export interface Opt { cape?: V[][]; tabard?: number }
export function body(r: Rig, o: Opt = {}): Mesh[] {
  const m: Mesh[] = [];
  if (o.cape) m.push(sheet(ID.cape, o.cape, (u, v, l, back) => { const jag = Math.abs(((u * 6.5 + 0.2) % 1) - 0.5) * 0.09; if (v > 0.93 + jag) return 0; if (v > 0.855 + jag * 1.2 || u < 0.03 || u > 0.97) return G(l * 0.75 + (Math.sin(u * 23) > 0.3 ? 0.15 : 0)); const f = Math.sin(u * 27 + v * 2.2 + Math.sin(v * 5) * 0.7) * (0.35 + v * 0.65); return tone(cape, (back ? l * 0.5 : l * 0.95) + (f > 0.45 ? 0.24 : f < -0.5 ? -0.16 : 0)); }, { bias: -1.2 }));
  for (const s of ['R', 'L'] as const) {
    const th = r[`th${s}`], sh = r[`sh${s}`], ft = r[`ft${s}`], toe = s === 'R' ? r.toeR : r.toeL;
    m.push(tube(ID[`th${s}`], th, P([2, 6, 5.6], [-6, 5.8, 5.2], [-16, 4.6, 4.4]), chain));
    m.push(tube(ID[`sh${s}`], sh, P([-0.5, 4.4, 4.3], [-7, 4.6, 4.4, -0.4], [-16, 3.7, 3.7], [-19, 4.6, 4.6], [-23.4, 4.8, 4.8]), (u, v, l) => (band(v, 0.72, 0.77) ? tone(silver, l * 0.4) : Math.abs(u - 0.02) < 0.035 || u > 0.985 ? SV(Math.min(0.99, l * 1.3)) : u > 0.36 && u < 0.64 ? tone(leather, l * 0.7) : SV(l * 1.05)), { metal: 0.35 }));
    m.push(ball(ID[`kn${s}`], sh, [1.4, 0, -0.4], [4.9, 5.1, 5.6], (u, v, l) => (band(v, 0.7, 0.84) ? G(l) : Math.abs(u - 0.5) < 0.2 ? tone(mail, l) : band(v, 0.5, 0.56) ? tone(silver, l * 0.45) : SV(l * 1.15)), { metal: 0.45 }));
    // 足甲: 踵〜母指球と、つま先 (蹴り出しで折れる)
    const c = Math.cos((toe * Math.PI) / 180), sn = Math.sin((toe * Math.PI) / 180), Q = (f: number, l: number, u: number): V => (f > 5.2 ? at(ft, [5.2 + (f - 5.2) * c - (u + 4.6) * sn, l, -4.6 + (f - 5.2) * sn + (u + 4.6) * c]) : at(ft, [f, l, u]));
    const rows = [[-4.2, 2.4, 1.2], [-3.6, 3.8, 4.8], [-1, 4.3, 6], [2.4, 4.4, 5.2], [5.2, 4.5, 4], [7.6, 4.1, 3], [9.8, 2.9, 2], [10.8, 1.1, 0.8]].map(([f, w, h]) => { const e: V[] = []; for (let i = 0; i <= 12; i++) { const a = (i / 12) * 2 * Math.PI; e.push(Q(f, Math.sin(a) * w, -4.6 + Math.max(0, (Math.cos(a) * 0.62 + 0.38)) * h)); } return e; });
    m.push(sheet(ID[`ft${s}`], rows, (u, v, l) => { const side = Math.abs(u - 0.5) * 2; if (side < 0.38) return tone(leather, 0.25 + l * 0.7); if (band(v, 0.5, 0.56) || band(v, 0.7, 0.75)) return tone(silver, l * 0.45); return SV(l * 0.94); }, { metal: 0.3, two: false }));
  }
  const ch = r.chest, pv: Bone = { o: at(r.pelvis, [0, 0, -7.5]), m: r.pelvis.m };
  m.push(tube(ID.skirt, pv, P([20, 6.6, 7.8], [10, 7.8, 9.4], [2, 8.6, 10.6], [-1.5, 8.6, 10.8]), (u, v, l) => (v > 0.93 ? tone(leather, l) : Math.abs(((u * 9) % 1) - 0.5) > 0.42 ? INK : tone(mail, l * 0.75 + (Math.floor(v * 14) % 3 ? 0 : 0.15)))));
  // 腰の両わきの板 (原画の左腰に見える 2 段の鎧)
  for (const s of [-1, 1]) m.push(tube(ID.fauld, pv, P([19, 7.2, 8.6], [13, 8.2, 10], [12, 8.8, 10.6], [6, 9.4, 11.4], [4.6, 9, 11]), (u, v, l) => { const c = s < 0 ? u - 0.78 : u - 0.24, w = 0.125 + v * 0.03; if (Math.abs(c) > w) return 0; if (Math.abs(c) > w - 0.018) return tone(silver, l * 0.4); if (band(v, 0.38, 0.47)) return D; return v > 0.93 ? tone(silver, l * 0.4) : SV(l * 1.2); }, { metal: 0.5, n: 24, bias: 0.4 }));
  const sw = o.tabard ?? 0; m.push(sheet(ID.tabard, [21, 14, 7, 0, -4].map((u, j) => { const f = 9.6 + j * 0.55 + (sw * j * j) / 9, w = j === 4 ? 0.4 : 4.2 + j * 0.42; return [1, 0.5, 0, -0.5, -1].map((k) => at(pv, [f - Math.abs(k) * 0.8, -k * w * -1, u - (j === 3 ? Math.abs(k) * -0.6 : 0)])); }), (u, v, l) => { const c = Math.abs(u - 0.5); if (Math.abs(c) < 0.06 && v < 0.36) return tone(silver, 0.3 + l * 0.6); if (c > 0.38 || v > 0.86) return G(l * 0.9); if (band(v, 0.42, 0.78)) { const y = (v - 0.42) / 0.36; if (c < 0.07 || (band(y, 0.3, 0.46) && c < 0.27) || (y > 0.55 && Math.abs(c - (y - 0.5) * 0.5) < 0.05)) return tone(gold, 0.45 + l * 0.5); } return tone(blue, l * 1.25); }, { bias: 0.8 }));
  m.push(tube(ID.chest, ch, P([28, 3.6, 4.6], [26, 5.4, 9.4], [21, 7.6, 10.4, 0.4], [14, 8.2, 9.4, 0.6], [7, 6.8, 7.8], [0, 6.6, 7.6]), (u, v, l) => { const c = u > 0.5 ? u - 1 : u; if (Math.abs(c) < 0.012 && band(v, 0.2, 0.72)) return SV(Math.min(0.99, l * 1.4)); if (band(v, 0.6, 0.64)) return D; if (Math.abs(c) < 0.13 && band(v, 0.4, 0.6) && Math.abs(c) < (0.62 - v) * 0.75) return tone(blue, 0.35 + l * 0.7); if (Math.abs(c) > 0.3) return tone(mail, l * 0.9); if (Math.abs(Math.abs(c) - 0.21) < 0.012) return tone(silver, l * 0.4); return v < 0.08 ? G(l) : SV(l * 1.12); }, { metal: 0.5, n: 24 }));
  m.push(tube(ID.belt, ch, P([5, 7.3, 8.4], [0.4, 7.4, 8.6]), (u, v, l) => { const c = u > 0.5 ? u - 1 : u; if (Math.abs(c) < 0.075) return Math.abs(c) < 0.035 && band(v, 0.3, 0.7) ? D : G(l + 0.1); return v < 0.2 || v > 0.8 ? D : tone(leather, 0.2 + l * 0.7); }, { n: 24, bias: 0.5 }));
  m.push(tube(ID.neck, ch, P([31.5, 4, 4.4, 0.6], [27.5, 5, 6, 0.3], [25, 6.4, 8.4]), (_u, v, l) => (band(v, 0.18, 0.4) ? G(l) : tone(mail, l * 0.8)), { bias: 0.3 }));
  // 青い肩布: 首の後ろから左肩を回って胸の留め具へ
  m.push(tube(ID.scarf, ch, P([28.4, 5.8, 7.6, 0.2, 0.8], [26.8, 7.6, 10.2, 0.4, 1.8], [23.8, 8.9, 12.4, 0.4, 2.2], [21, 9.2, 12.4, 0.2, 2.2], [19.8, 8.4, 11.4, 0, 2.2]), (u, v, l) => { const c = u > 0.7 ? u - 1 : u; if (c < -0.09 || c > 0.62 || v > 1.02 - Math.max(0, 0.05 - c) * 3) return 0; const f = Math.sin((v * 3.1 + c * 1.6) * Math.PI * 2); return tone(blue, l * 1.05 + f * 0.16 + 0.06); }, { n: 26, bias: 1.2 }));
  m.push(ball(ID.brooch, ch, [6.8, -7.6, 26], [2.2, 4.2, 4.2], (u, _v, l) => G(l), { bias: 3 }), ball(ID.brooch, ch, [8.6, -8, 26.2], [1.4, 2.3, 2.3], (_u, _v, l) => tone(sky, l * 1.1), { bias: 4 }));
  m.push(sheet(ID.tassel, [[0, 0], [1, 2.6], [0.4, 5], [-0.4, 7.4]].map(([k, d]) => [-1, 1].map((q) => at(ch, [8.6, -8.4 + q * 1.5 + k * 0.4, 21.6 - d]))), (_u, v, l) => tone(red, 0.9 - v * 0.7 + l * 0.2), { bias: 3.4 }));
  for (const s of ['R', 'L'] as const) {
    const k = s === 'R' ? -1 : 1;
    m.push(tube(ID[`ua${s}`], r[`ua${s}`], P([1, 3.2, 3.2], [-7, 3.1, 3.1], [-15.5, 3, 3]), chain));
    m.push(ball(ID[`pa${s}`], r[`pa${s}`], [0, k * 0.4, s === 'R' ? -1.2 : -2], s === 'R' ? [5.6, 5.2, 5.6] : [4.6, 4.4, 4.6], (_u, v, l) => (band(v, 0.86, 1.1) ? G(l) : band(v, 0.55, 0.6) ? tone(silver, l * 0.4) : SV(l * 0.98)), { metal: 0.45, to: 0.66, bias: s === 'R' ? 0.8 : -3 }), tube(ID[`pa${s}`], r[`pa${s}`], P([-3, 5, 4.6], [-6.6, 4.8, 4.4], [-9.4, 4.1, 3.9]), plate({ trim: [[0.86, 1.1]], seam: [0.45], w: 0.06 }), { metal: 0.4 }));
    m.push(tube(ID[`fa${s}`], r[`fa${s}`], P([2, 2.8, 2.8], [1, 3.9, 3.9], [-3, 4, 3.8], [-10, 3.2, 3.1], [-13, 3.8, 3.7]), plate({ trim: [[0.02, 0.12]], seam: [0.3, 0.86], w: 0.035, k: 1.02 }), { metal: 0.5 }));
    m.push(ball(ID[`ha${s}`], r[`ha${s}`], [0.4, 0, -0.6], [3.1, 3, 3.4], (_u, v, l) => (band(v, 0.5, 0.58) || band(v, 0.7, 0.76) ? D : SV(l * 1.05)), { metal: 0.3, bias: 0.9 }));
  }
  const S = r.sword, bl = (u: number, w: number): V[] => [-1, 0, 1].map((k) => at(S, [0, k * w, -u])), th = (u: number, w: number, d: number): V[] => [at(S, [0, -w, -u]), at(S, [d, 0, -u]), at(S, [0, w, -u]), at(S, [-d, 0, -u]), at(S, [0, -w, -u])]; void bl;
  m.push(sheet(ID.sword, [th(4, 2.9, 1.1), th(12, 2.8, 1.1), th(28, 2.6, 1), th(40, 2.2, 0.8), th(47, 0.2, 0.1)], (u, v, l) => (Math.abs(((u * 4) % 1) - 0.5) > 0.44 && v < 0.9 ? tone(blade, 0.3) : tone(blade, (Math.floor(u * 4) % 2 ? 0.1 : 0.42) + l * 0.75)), { flat: true }));
  m.push(tube(ID.hilt, S, P([7, 1.3, 1.3], [-3, 1.4, 1.4]), (_u, v, l) => (Math.floor(v * 6) % 2 ? D : tone(leather, 0.3 + l * 0.6)), { n: 8 }), ball(ID.hilt, S, [0, 0, 8], [2, 2, 2], (_u, _v, l) => G(l), { bias: 0.2 }), sheet(ID.hilt, [[-8.4, 0.6, -1.4], [-7, 1.8, -0.8], [0, 2, 0], [7, 1.8, -0.8], [8.4, 0.6, -1.4]].map(([l, w, q]) => [0, 1, 2, 3, 4].map((i) => { const a = (i / 4) * 2 * Math.PI + 0.785; return at(S, [Math.cos(a) * w, l, -3.6 + q * -1 + Math.sin(a) * w]); })), (_u, v, l) => (Math.abs(v - 0.5) < 0.06 ? tone(sky, l) : G(l)), { bias: 0.7 }));
  m.push(...shield(r.shield)); return m;
}
const kite = (y: number) => (y > 13 ? 11.2 : y > -2 ? 11.2 : 11.2 * Math.sqrt(Math.max(0, 1 - ((-2 - y) / 22) ** 1.5)));
function shield(b: Bone): Mesh[] {
  const ys = [19.2, 17, 14, 8, 2, -4, -10, -16, -20, -23.6], face = ys.map((y) => { const w = Math.max(0.3, kite(y)); return [-1, -0.7, -0.35, 0, 0.35, 0.7, 1].map((k) => at(b, [2.6 + (1 - k * k) * 2.6, k * w, y > 13 ? y - Math.abs(k) * (y - 13) * 0.85 : y])); });
  const f: Mat = (u, v, l) => { const x = (u - 0.5) * 2, y = 19.2 - v * 0, i = v * 9, j = Math.min(8, Math.floor(i)), yy = ys[j] + (ys[j + 1] - ys[j]) * (i - j), w = Math.max(0.3, kite(yy)); void y; const e = Math.min((1 - Math.abs(x)) * w, (yy + 23.6) * 0.45 + 0.4, (19.4 - yy) * 0.8); if (e < 1.5) return x < -0.2 && yy > 6 ? tone(gold, 0.99) : G(l); if (e < 2.5) return tone(gold, 0.22 + l * 0.3); if (e < 3.3) return hex('1d1e3b'); const X = Math.abs(x) * w; if (X < 1.5 || (Math.abs(yy - 3) < 1.6 && X < 7) || (Math.abs(yy - 3) < 2.8 && X > 5 && X < 7) || (yy < -9 && yy > -12.5 && X < 3)) return tone(gold, 0.35 + l * 0.65); return tone(blue, l * 1.15 + (x < 0 ? 0.12 : -0.1)); };
  return [sheet(ID.shield, face, f, { metal: 0.25, bias: 0.6 }), sheet(ID.shield, ys.map((y) => { const w = Math.max(0.3, kite(y)); return [-1, -0.5, 0, 0.5, 1].map((k) => at(b, [1.6, k * w, y > 13 ? y - Math.abs(k) * (y - 13) * 0.85 : y])); }), (u, v, l) => (Math.abs(u - 0.5) > 0.42 ? G(l * 0.7) : tone(leather, 0.2 + l * 0.6)), { bias: -0.4 })];
}
export const headAt = (r: Rig): V => { const p = proj(r.head.o); return [p[0] + 2.6, p[1], p[2]]; };
