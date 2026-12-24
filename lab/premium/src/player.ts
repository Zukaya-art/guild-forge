// 時間 → どのモーションの何コマ目か。3 方式は同じ時計で動く
import { STOP, type Motion } from '../core'; import { DATA, motion, type Mode } from './data';
export interface Now { id: string; i: number; age: number; tail: boolean }
const TAIL = 760; export const custom: Record<string, number[]> = {};
export const durations = (md: Mode, m: Motion, fx: boolean): number[] => { const b = custom[md + m.id] ? custom[md + m.id] : DATA.atlas[md].ms[m.id]; return b.map((d, i) => d + (fx && m.frames[i]?.fx?.includes('stop') ? STOP[m.id] ?? 80 : 0)); };
export const length = (md: Mode, m: Motion, fx: boolean) => durations(md, m, fx).reduce((a, b) => a + b, 0) + (m.loop ? 0 : TAIL);
const pick = (l: number[], t: number) => { let i = 0; while (i < l.length - 1 && t >= l[i]) t -= l[i++]; return { i, age: Math.min(0.999, t / l[i]) }; };
export function at(md: Mode, m: Motion, t: number, fx: boolean): Now { const l = durations(md, m, fx), T = l.reduce((a, b) => a + b, 0); if (m.loop) return { id: m.id, ...pick(l, t % T), tail: false }; t %= T + TAIL; if (t < T) return { id: m.id, ...pick(l, t), tail: false }; const g = motion('guard'), gl = durations(md, g, false); return { id: 'guard', ...pick(gl, (t - T) % gl.reduce((a, b) => a + b, 0)), tail: true }; }
/** コマ i が出る時刻 */
export const startOf = (md: Mode, m: Motion, i: number, fx: boolean) => durations(md, m, fx).slice(0, i).reduce((a, b) => a + b, 0);
