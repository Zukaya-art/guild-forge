// C 方式: 原画の画素を立体の表面に 1 つずつ置く。元の姿勢では原画と同じ画素、姿勢が変わると面ごとに向き・奥行きが変わる
import { ap, proj, sub, tr, unproj, type Bone, type V } from './space';
import { AX, SOLE, W, H, type Mesh } from './raster';
import type { Rig } from './pose'; import { ID } from './knight';
export interface Img { w: number; h: number; d: Uint32Array }
export interface Reg { part: string; bone: keyof Rig; ids: number[]; test: (x: number, y: number) => boolean; id: number; flat?: boolean; bias?: number }
const f = (part: string, bone: string, id: number, ids: number[], test: (x: number, y: number) => boolean, bias = 0.5): Reg => ({ part, bone: bone as keyof Rig, id, ids, test, bias });
/** 原画のどの画素が、どの骨・どの面に乗るか (y は原画の行) */
export const REGIONS: Reg[] = [
  f('torso', 'chest', ID.chest, [ID.chest, ID.belt, ID.scarf, ID.neck, ID.brooch], (x, y) => y < (x < 46 ? 46 : 51)),
  f('torso', 'pelvis', ID.skirt, [ID.skirt, ID.fauld], (x, y) => y >= 51 && !(x >= 47 && x <= 56 && y >= 52) || (y >= 46 && x < 46)),
  f('torso', 'pelvis', ID.tabard, [ID.tabard], (x, y) => x >= 47 && x <= 56 && y >= 52, 1.3),
  f('arm_u', 'paR', ID.paR, [ID.paR], (_x, y) => y < 40, 1.2), f('arm_l', 'faR', ID.faR, [ID.faR], (_x, y) => y < 53, 0.8), f('arm_u', 'faR', ID.faR, [ID.faR], (_x, y) => y >= 41, 0.7), f('arm_l', 'haR', ID.haR, [ID.haR], (_x, y) => y >= 53, 1.4),
  f('shield', 'shield', ID.shield, [ID.shield], () => true, 1.2), f('weapon', 'sword', ID.sword, [ID.sword, ID.hilt], () => true, 1),
  ...(['b', 'f'] as const).flatMap((q) => { const s = q === 'b' ? 'R' : 'L', a = q === 'b' ? [66, 77, 88] : [66, 76, 84]; return [f('leg_' + q, 'th' + s, (ID as any)['th' + s], [(ID as any)['th' + s]], (_x, y) => y < a[0]), f('leg_' + q, 'sh' + s, (ID as any)['kn' + s], [(ID as any)['kn' + s], (ID as any)['sh' + s]], (_x, y) => y >= a[0] && y < a[1], 1), f('leg_' + q, 'sh' + s, (ID as any)['sh' + s], [(ID as any)['sh' + s]], (x, y) => y >= a[1] && !(y >= a[2] && !(q === 'f' && x < 56 && y < 86))), f('leg_' + q, 'ft' + s, (ID as any)['ft' + s], [(ID as any)['ft' + s]], (x, y) => y >= a[2] && !(q === 'f' && x < 56 && y < 86))]; }),
];
export interface Patch { bone: keyof Rig; id: number; bias: number; q: { c: number; v: V[] }[]; rest: number[] }
export const OX = AX - 46, OY = SOLE - 95;
/** rest: 元の姿勢の骨。zOf(ids) = 元の姿勢でその面だけを描いた奥行き */
export function buildRelief(parts: Record<string, Img>, rest: Rig, zOf: (ids: number[]) => Float32Array): Patch[] {
  return REGIONS.map((g) => {
    const im = parts[g.part], z = zOf(g.ids), px: [number, number, number][] = [], D = new Map<number, number>();
    for (let y = 0; y < im.h; y++) for (let x = 0; x < im.w; x++) { const c = im.d[y * im.w + x]; if (!c || !g.test(x, y)) continue; /* 隠れた部分を推測で塗った端と、膝当ての上端が胴に混ざった画素は使わない */ if (g.part === 'torso' && g.id === ID.skirt && (x > 59 || (y >= 64 && (c & 255) > 140))) continue; px.push([x, y, c]); }
    // 面からはみ出す画素は最も近い面の奥行きを使い、離れるほど奥へ回す
    const near = (X: number, Y: number) => { let bz = 0, bd = 1e9; for (let r = 0; r < 26 && bd > r * r; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; const xx = X + i, yy = Y + j; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const q = z[yy * W + xx], d = i * i + j * j; if (q > -1e8 && d < bd) { bd = d; bz = q; } } return bz - Math.min(5, Math.sqrt(bd === 1e9 ? 0 : bd)) * 0.5; };
    for (const [x, y] of px) D.set((y + OY) * W + x + OX, near(x + OX, y + OY)); for (let n = 0; n < 2; n++) { const E = new Map(D); for (const k of D.keys()) { let s = 0, m = 0; for (const o of [0, 1, -1, W, -W]) { const v = E.get(k + o); if (v !== undefined) { s += v; m++; } } D.set(k, s / m); } }
    const b = rest[g.bone] as Bone, inv = tr(b.m), loc = (X: number, Y: number): V => { let s = 0, m = 0; for (const [i, j] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) { const v = D.get((Y + j) * W + X + i); if (v !== undefined) { s += v; m++; } } return ap(inv, sub(unproj([X - AX, Y - SOLE, s / m]), b.o)); };
    return { bone: g.bone, id: g.id, bias: g.bias ?? 0, rest: b.m, q: px.map(([x, y, c]) => { const X = x + OX, Y = y + OY; return { c, v: [loc(X, Y), loc(X + 1, Y), loc(X + 1, Y + 1), loc(X, Y + 1)] }; }) };
  });
}
/** 骨の向きが元の姿勢から画面上でどれだけ変わったか (度) */
export function turn(b: Bone, rest: number[]): number { let t = 0; for (let i = 0; i < 9; i++) t += b.m[i] * rest[i]; return (Math.acos(Math.max(-1, Math.min(1, (t - 1) / 2))) * 180) / Math.PI; }
export function reliefMesh(p: Patch, r: Rig, snap: V, bias = 0): Mesh {
  const b = r[p.bone] as Bone, v: V[] = [], uv: [number, number][] = [], t: [number, number, number][] = [], cs: number[] = [];
  p.q.forEach((q, i) => { const k = v.length, w4 = q.v.map((c) => { const w = ap(b.m, c); return [b.o[0] + w[0], b.o[1] + w[1], b.o[2] + w[2]] as V; }); /* 横から見えて引き伸ばされる画素は使わず、下の描き起こしに任せる */ const s4 = w4.map(proj); if (Math.max(...s4.map((a) => a[0])) - Math.min(...s4.map((a) => a[0])) > 2.4 || Math.max(...s4.map((a) => a[1])) - Math.min(...s4.map((a) => a[1])) > 2.4) { cs.push(q.c); return; } for (const w of w4) { v.push(w); uv.push([i + 0.5, 0]); } t.push([k, k + 3, k + 1], [k + 1, k + 3, k + 2]); cs.push(q.c); });
  return { id: p.id, v, uv, t, flat: true, bias: p.bias + bias, snap, mat: (u) => cs[Math.floor(u)] };
}
export const snapOf = (o: V, ref: V): V => { const a = proj(o), b = proj(ref), dx = a[0] - b[0], dy = a[1] - b[1]; return [Math.round(dx) - dx, Math.round(dy) - dy, 0]; };
