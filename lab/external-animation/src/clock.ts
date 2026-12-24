// 再生と移動の計算 (描画に依存しない)。1 周期で進む距離は固定で、周期だけが変わる
import DATA from 'virtual:data';
export const ANIM = DATA.anim, PRE = DATA.presets, [FW, FH] = ANIM.frame_size, [PX, PY] = ANIM.pivot_px, PPU = 216;   // 1 マス = 216 画素 (Vol.4.2 の騎士 72 画素/マス のちょうど 3 倍)
export type PresetId = 'A' | 'B' | 'C'; export const anim = (motion: 'walk' | 'run', weapon: boolean) => ANIM.animations.find((a) => a.motion === motion && a.weapon === weapon)!;
/** 作画の前提: 進行方向は画面の奥行きから 47.7°。画面右への成分が sin になるカメラの水平角 */
export const HEADING = Math.asin(PRE.distance_per_cycle.screen_px.x / PRE.distance_per_cycle.ground_px), YAW = Math.PI / 2 - HEADING;
/** 作画の見下ろし角 (約 13.8°) */
export const DRAWN_PITCH = Math.asin(PRE.distance_per_cycle.screen_px.y / (PRE.distance_per_cycle.ground_px * Math.cos(HEADING)));
export const preset = (id: PresetId) => PRE.presets.find((p) => p.id === id)!;
export const cycleMs = (m: 'walk' | 'run', p: PresetId) => (m === 'run' ? preset(p).cycle_ms : anim('walk', false).cycle_ms);
export const groundPx = (m: 'walk' | 'run') => (m === 'run' ? PRE.distance_per_cycle : PRE.walk_reference.distance_per_cycle).ground_px;
/** 地面に沿った速度 (マス/秒)。表示サイズと同じ倍率をかける */
export const speed = (m: 'walk' | 'run', p: PresetId, size: number, trim: number) => (groundPx(m) / (cycleMs(m, p) / 1000) / PPU) * size * trim;
export function frameAt(a: AnimJson, cycle: number, t: number): number { const k = cycle / a.cycle_ms; t = ((t % cycle) + cycle) % cycle; let i = 0; for (; i < a.frames - 1; i++) { const d = a.frame_duration_ms[i] * k; if (t < d - 1e-6) break; t -= d; } return i; }
/** 1 周期で、地面の動きと絵の足の動きが画面上で何画素ずれるか (原画の画素) */
export function slip(m: 'walk' | 'run', pitch: number, trim: number): { x: number; y: number; len: number } { const d = (m === 'run' ? PRE.distance_per_cycle : PRE.walk_reference.distance_per_cycle), x = d.ground_px * Math.sin(HEADING) * trim - d.screen_px.x, y = d.ground_px * Math.cos(HEADING) * Math.sin(pitch) * trim - d.screen_px.y; return { x, y, len: Math.hypot(x, y) }; }
/** その視点で、ずれが最も小さくなる移動速度の倍率 */
export function bestTrim(pitch: number): number { const d = PRE.distance_per_cycle, vx = d.ground_px * Math.sin(HEADING), vy = d.ground_px * Math.cos(HEADING) * Math.sin(pitch); return (vx * d.screen_px.x + vy * d.screen_px.y) / (vx * vx + vy * vy); }
