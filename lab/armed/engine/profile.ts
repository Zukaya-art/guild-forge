// モーションプロファイル: 共通骨格に渡す設定値 (JSON)。値の意味・範囲は profiles/parameters.json にまとめてある。
export interface Profile {
  schema: 'guildforge.motion-profile/1';
  id: string; name: string; description?: string; extends?: string; status?: string;
  /** 'vol3' = Vol.3 方式B の計算式をそのまま使う (比較・非回帰用) / 'armed' = 装備を考えた姿勢制御 */
  driver: 'vol3' | 'armed';
  gait: { cadence: number; stride: number; stanceRatio: number; footLift: number; heelStrike: number; toeOff: number; kneeFlex: number };
  body: { bob: number; lean: number; leanIdle: number; shoulderTwist: number; pelvisTwist: number; headStabilize: number; lookAround: number; weight: number; inertia: number };
  arm: { swing: number; upperForward: number; elbow: number };
  weapon: { hold: number; sway: number; mass: number };
  shield: { forward: number; up: number; inward: number; tilt: number; sway: number; swayTilt: number; mass: number; inFront: boolean };
  cloth: { capeTrail: number; capeSway: number; capeWave: number; hair: number };
  stance: { footSpread: number; idleFrames: number };
  /** 走りのときだけ上書きする値 */
  run?: DeepPartial<Omit<Profile, 'run' | 'schema' | 'id' | 'name' | 'driver'>>;
}
export type DeepPartial<T> = { [P in keyof T]?: T[P] extends object ? DeepPartial<T[P]> : T[P] };
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

export function merge<T>(a: T, b: unknown): T {
  if (!isObj(b)) return a;
  const o: Obj = { ...(a as Obj) };
  for (const [k, v] of Object.entries(b)) o[k] = isObj(v) && isObj(o[k]) ? merge(o[k], v) : isObj(v) ? merge({}, v) : v;
  return o as T;
}
/** extends をたどって 1 つの完全なプロファイルにする */
export function resolve(id: string, all: Record<string, unknown>, seen: string[] = []): Profile {
  const p = all[id] as Obj | undefined;
  if (!p) throw new Error(`profile not found: ${id}`);
  if (seen.includes(id)) throw new Error(`profile extends loop: ${[...seen, id].join(' → ')}`);
  if (!p.extends) return merge({} as Profile, p);
  const base = { ...(resolve(p.extends as string, all, [...seen, id]) as unknown as Obj) };
  delete base.extends; delete base.status; delete base.description;
  return merge(base, p) as unknown as Profile;
}
export const get = (p: Profile, path: string) => path.split('.').reduce<unknown>((o, k) => (o as Obj)[k], p) as number;
export function set(p: Profile, path: string, v: number): Profile {
  const [g, k] = path.split('.'); return merge(p, { [g]: { [k]: v } });
}
/** 骨盤の移動速度 (ワールド px/秒) = 歩調 × 歩幅 */
export const speedOf = (p: Profile) => p.gait.cadence * p.gait.stride;
