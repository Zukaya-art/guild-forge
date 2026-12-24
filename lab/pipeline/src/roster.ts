// 出演者: 1 レーンに 1 体。パーツ交換・調整・背面原画の有無が変わるたびに、その場で作り直す
import { newImg, type Img } from '../../armed/engine/rig';
import { merge, resolve, set } from '../../armed/engine/profile';
import { buildChar, buildViews, compat, swap, type Char, type CharJson, type Slot } from '../core/character';
import { CharMotion, type AnimName, type JobProfile } from '../core/motion';
import type { Part } from '../core/segment';
import { BACK, CHARS, PROFILES } from './assets';
import type { Source } from './walker';
export type SetName = 'walk' | 'guard';
export const WALK_PX = 26.4;
export async function loadImg(url: string): Promise<Img> {
  const i = new Image(); await new Promise((ok, ng) => { i.onload = ok; i.onerror = () => ng(new Error('画像を開けません')); i.src = url; });
  if (i.width * i.height > 4096 * 4096) throw new Error('画像が大きすぎます (最大 4096×4096)');
  const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(i, 0, 0);
  const o = newImg(i.width, i.height); o.d.set(new Uint32Array(g.getImageData(0, 0, i.width, i.height).data.buffer)); for (let k = 0; k < o.d.length; k++) if (o.d[k] >>> 24 < 128) o.d[k] = 0; return o;
}
export const PART_COL: Record<Part, string> = { hair: '#c77dff', cape: '#4361ee', quiver: '#a47148', leg_b: '#ff9f1c', leg_f: '#2ec4b6', torso: '#e71d36', arm2_u: '#ffd6a5', arm2_l: '#fdffb6', head: '#ffafcc', arm_u: '#80ed99', weapon: '#ffffff', arm_l: '#38b000', shield: '#4cc9f0', extra: '#ff5cf4' };
export const colOf = (p: Part) => { const s = PART_COL[p], n = (i: number) => parseInt(s.slice(i, i + 2), 16); return (n(1) | (n(3) << 8) | (n(5) << 16) | (255 << 24)) >>> 0; };
/** 分割表示: 各パーツを 1 色に塗った同じ体 (境目がわかるよう縁は少し暗く) */
function flat(c: Char): Char {
  const parts: Char['parts'] = {}; for (const [p, im] of Object.entries(c.parts)) { const v = colOf(p as Part), dk = (((v & 0xfefefe) >>> 1) | 0xff000000) >>> 0, o = newImg(im!.w, im!.h); im!.d.forEach((q, i) => { if (q) o.d[i] = [i - 1, i + 1, i - im!.w, i + im!.w].some((k) => !im!.d[k]) ? dk : v; }); parts[p as Part] = o; }
  return { ...c, parts, backArt: { head: parts.head!, torso: parts.torso! } };
}
export class Actor {
  base!: Char; char!: Char; tune: Record<SetName, object> = { walk: {}, guard: {} }; swaps: Partial<Record<Slot, string>> = {}; useBack = true; sets!: Record<SetName, CharMotion>; flats: Partial<Record<SetName, CharMotion>> = {}; ms: Record<string, number> = {}; backImg?: Img; colored = false; set: SetName = 'walk';
  constructor(public json: CharJson, public native: Img, public original: string) { this.rebuild(true); }
  get id() { return this.json.id; }
  baseProfile(s: SetName) { return resolve(this.json.profiles![s], PROFILES) as JobProfile; }
  /** 比較のため移動速度をそろえる: 歩幅 = 速度 / 歩調 */
  profile(s: SetName): JobProfile { const p = merge(this.baseProfile(s), this.tune[s]); return set(p, 'gait.stride', WALK_PX / p.gait.cadence) as JobProfile; }
  rebuild(all = false, pool: Actor[] = []) {
    const t0 = performance.now(); if (all) { const r = buildChar(this.json, this.native, this.useBack ? this.backImg : undefined); this.base = r.char; this.ms = r.ms; }
    let c = this.base; for (const [slot, id] of Object.entries(this.swaps)) { const d = pool.find((a) => a.id === id); if (d) c = swap(c, d.base, slot as Slot); }
    this.char = c; this.motions(); this.ms.total = performance.now() - t0;
  }
  motions() { const v = buildViews(this.char); this.sets = { walk: new CharMotion(this.char, this.profile('walk'), v), guard: new CharMotion(this.char, this.profile('guard'), v) }; this.flats = {}; }
  retune(s: SetName) { this.sets[s] = new CharMotion(this.char, this.profile(s), this.sets[s].views); delete this.flats[s]; }
  get motion() { return this.sets[this.set]; }
  source(): Source { const m = this.motion, a = this; return { info: m.info, frame: (v, n, i) => (a.colored ? (a.flats[a.set] ??= new CharMotion(flat(a.char), a.profile(a.set))) : m).frame(v, n as AnimName, i), skel: (v, n, i) => m.skel(v, n as AnimName, i) }; }
  grade(slot: Slot, d: Actor) { return compat(this.base, d.base, slot); }
}
export async function loadActors() {
  const out: Actor[] = []; for (const c of CHARS) { const a = new Actor(structuredClone(c.json), await loadImg(c.native), c.original); if (BACK[a.id]) { a.backImg = await loadImg(BACK[a.id]); a.rebuild(true); } out.push(a); } return out;
}
