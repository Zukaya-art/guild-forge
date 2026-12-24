// モーションの記述 (1 コマごとに姿勢と表示時間を持つ) と、コマ列の描画
import { blend, over, REST, type P, type Pose } from './pose'; import { cloth } from './cloth'; import { figure, type Drawn, type Kit } from './figure'; import { hex, H, W } from './raster'; import type { V } from './space';
export interface Fix { x: number; y: number; c: string }                       // c = '' は消す
export interface Frame { ms: number; pose: Pose; name?: string; key?: boolean; fx?: string[]; order?: Record<string, number>; swap?: Record<string, 'B' | 'C'>; fix?: { B?: Fix[]; C?: Fix[] } }
export interface Motion { schema: 'guildforge.motion/1'; id: string; name: string; loop: boolean; pre?: Pose; speed?: number; frames: Frame[] }
/** キーポーズ列 → コマ列。in = 前のキーからの割合と表示時間 (中割りの位置と長さを個別に決める) */
export interface KeyDef { name: string; ms: number; p: P; in?: [number, number, P?][]; fx?: string[]; order?: Record<string, number>; swap?: Record<string, 'B' | 'C'> }
export function expand(base: Pose, keys: KeyDef[]): Frame[] { const o: Frame[] = []; let last: Pose = base; for (const k of keys) { const to = over(base, k.p); for (const [t, ms, q] of k.in ?? []) o.push({ ms, pose: q ? over(blend(last, to, t), q) : blend(last, to, t), ...(k.swap ? { swap: k.swap } : {}) }); o.push({ ms: k.ms, pose: to, name: k.name, key: true, fx: k.fx, order: k.order, swap: k.swap }); last = to; } return o; }
export interface Shot extends Drawn { cape: V[][] }
export function shots(k: Kit, m: Motion, mode: 'B' | 'C'): Shot[] { const c = cloth(m.frames, m.loop, m.pre); return m.frames.map((f, i) => ({ ...frame(k, f, mode, c[i].cape, c[i].tab), cape: c[i].cape })); }
export function frame(k: Kit, f: Frame, mode: 'B' | 'C', cape: V[][], tab: number): Drawn { const d = figure(k, f.pose, mode, { cape, tabard: tab, order: f.order, swap: f.swap }); for (const q of f.fix?.[mode] ?? []) if (q.x >= 0 && q.x < W && q.y >= 0 && q.y < H) d.px[q.y * W + q.x] = q.c ? hex(q.c) : 0; return d; }
export const BASE = REST;
