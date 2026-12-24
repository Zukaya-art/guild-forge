// 1 コマを描く: B = すべて描き起こし / C = 原画の画素を立体に貼り、隠れていた面と向きが大きく変わった部位だけ描き起こし
import { solve, REST, type Pose, type Rig } from './pose'; import { body, headAt, ID, type Opt } from './knight';
import { AX, buf, draw, finish, H, SOLE, W, type Buf } from './raster'; import { setThin } from './shapes';
import { buildRelief, reliefMesh, snapOf, turn, type Img, type Patch } from './relief'; import type { Bone, V } from './space'; 
import { drawHead } from './head';
export interface Kit { parts: Record<string, Img>; rest: Rig; relief: Patch[] }
export function kit(parts: Record<string, Img>): Kit { const rest = solve(REST), ms = body(rest); return { parts, rest, relief: buildRelief(parts, rest, (ids) => { const b = buf(); for (const m of ms) if (ids.includes(m.id)) draw(b, m); return b.z; }) }; }
const BONE: Partial<Record<keyof typeof ID, keyof Rig>> = { thR: 'thR', knR: 'shR', shR: 'shR', ftR: 'ftR', thL: 'thL', knL: 'shL', shL: 'shL', ftL: 'ftL', skirt: 'pelvis', tabard: 'pelvis', fauld: 'pelvis', chest: 'chest', belt: 'chest', scarf: 'chest', neck: 'chest', brooch: 'chest', tassel: 'chest', paR: 'paR', faR: 'faR', haR: 'haR', sword: 'sword', hilt: 'sword', shield: 'shield' };
export const LIMIT = { chest: 62, pelvis: 48, limb: 66, flat: 74, blade: -1, foot: 44, shin: 66 };
/** 本体から離れて残った小さなかけらを消す */
function islands(px: Uint32Array): void { const seen = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) { if (!px[i] || seen[i]) continue; const q = [i]; seen[i] = 1; for (let n = 0; n < q.length; n++) for (const k of [-1, 1, -W, W, -W - 1, -W + 1, W - 1, W + 1]) { const j = q[n] + k; if (j >= 0 && j < W * H && px[j] && !seen[j]) { seen[j] = 1; q.push(j); } } if (q.length < 24) for (const j of q) px[j] = 0; } }
export interface Drawn { px: Uint32Array; b: Buf; rig: Rig; redrawn: string[]; hd: V }
export function figure(k: Kit, p: Pose, mode: 'B' | 'C', o: Opt & { order?: Record<string, number>; swap?: Record<string, 'B' | 'C'> } = {}): Drawn {
  const r = solve(p), b = buf(), ang: Partial<Record<string, number>> = {}, redrawn: string[] = []; for (const q of k.relief) ang[q.bone] = turn(r[q.bone] as Bone, q.rest);
  const lim = (n: string) => (n === 'chest' || n === 'pelvis' ? LIMIT.chest : n === 'sword' ? LIMIT.blade : n === 'shield' ? LIMIT.flat : n.startsWith('ft') ? LIMIT.foot : n === 'shL' || n === 'shR' ? LIMIT.shin : LIMIT.limb), name = (id: number) => BONE[(Object.keys(ID) as (keyof typeof ID)[]).find((x) => ID[x] === id)!];
  const near = (n: string) => (o.swap?.[n] ? o.swap[n] === 'C' : ang[n]! <= lim(n));
  if (mode === 'C') setThin((id) => { const n = name(id); if (!n || ang[n] === undefined) return 1; const a = ang[n]!; return !near(n) ? 1 : 0.8 + 0.12 * Math.min(1, a / lim(n)); });
  const ms = body(r, o); if (o.order) for (const m of ms) m.bias = (m.bias ?? 0) + (o.order[name(m.id) ?? 'cape'] ?? 0); setThin(() => 1);
  for (const m of ms) { const n = name(m.id); if (mode === 'C' && n && ang[n] !== undefined && near(n)) { if ([ID.sword, ID.shield, ID.brooch, ID.tassel, ID.tabard, ID.scarf, ID.fauld, ID.belt, ID.neck, ID.ftR, ID.ftL].includes(m.id as never)) continue; m.bias = (m.bias ?? 0) - 1.6; } draw(b, m); }
  if (mode === 'C') for (const q of k.relief) { if (!near(q.bone)) { redrawn.push(q.bone); continue; } const R = k.rest[q.bone] as Bone; draw(b, reliefMesh(q, ang[q.bone]! < 2.4 ? { ...r, [q.bone]: { o: (r[q.bone] as Bone).o, m: R.m } } : r, snapOf((r[q.bone] as Bone).o, R.o), o.order?.[q.bone] ?? 0)); }
  const px = finish(b, 2.2, true), h = headAt(r); drawHead(k.parts.head, px, b, [Math.round(h[0]) + AX, Math.round(h[1]) + SOLE, h[2]], p); islands(px);
  return { px, b, rig: r, redrawn, hd: h };
}
