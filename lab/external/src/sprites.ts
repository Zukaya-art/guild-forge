// 書き出した素材 (assets/) の読み込み。プレビューはゲームと同じく、ページ画像とコマの位置だけから絵を復元する (その場で生成しない)
import DATA from 'virtual:data';
import type { Img } from '../../armed/engine/rig';
import type { AnimInfo, AnimName, SkelMeta } from '../core/motion';
import type { ViewId } from '../core/figure';
import type { Source } from './walker';
type Rect = [number, number, number, number, number, number, number];
interface Entry { id: string; name: string; k: number; cell: [number, number]; anchor: [number, number]; pages: string[]; frames: Record<string, Rect>; info: Record<string, Record<string, AnimInfo>>; flat: { pages: string[]; frames: Record<string, Rect> }; skel: Record<string, unknown[]>; still: string }
export interface Report { name: string; k: number; method?: string; size?: number[]; colors?: number; frames: number; unique: number; png: number; json: number; vramIndexed: number; vramRGBA: number; raw: number; ms: Record<string, number> }
export interface Pack { entries: Record<string, Entry>; report: Record<string, Report>; originals: Record<string, string>; split: Record<string, { auto: string; first: string; final: string }>; work: { steps: { name: string; auto: string; ai: string }[]; notes: string[] } }
export const PACK = DATA;
export type SetName = 'walk' | 'guard';
const pics = new Map<string, Promise<Img>>();
export function load(url: string): Promise<Img> { let p = pics.get(url); if (!p) { p = new Promise((ok, ng) => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(i, 0, 0); ok({ w: i.width, h: i.height, d: new Uint32Array(g.getImageData(0, 0, i.width, i.height).data.buffer) }); }; i.onerror = () => ng(new Error('画像を開けません')); i.src = url; }); pics.set(url, p); } return p; }
export class Sprite {
  private pages: Img[] = []; private flats: Img[] = []; private cache = new Map<string, Img>();
  constructor(public key: string, public e: Entry) {}
  async open() { [this.pages, this.flats] = await Promise.all([Promise.all(this.e.pages.map(load)), Promise.all(this.e.flat.pages.map(load))]); return this; }
  frame(set: SetName, v: ViewId, a: string, i: number, flat = false): Img {
    const id = `${set}/${v}/${a}/${i}`, ck = (flat ? 'f' : '') + id; let o = this.cache.get(ck); if (o) return o; const [p, x, y, w, h, ox, oy] = (flat ? this.e.flat.frames : this.e.frames)[id], P = (flat ? this.flats : this.pages)[p], [W, H] = this.e.cell; o = { w: W, h: H, d: new Uint32Array(W * H) };
    for (let r = 0; r < h; r++) { const s = (y + r) * P.w + x, t = (oy + r) * W + ox; for (let c = 0; c < w; c++) { const q = P.d[s + c]; if (q >>> 24) o.d[t + c] = q; } } this.cache.set(ck, o); if (this.cache.size > 90) this.cache.delete(this.cache.keys().next().value!); return o;
  }
  skel(set: SetName, v: ViewId, a: string, i: number): SkelMeta { const q = this.e.skel[`${set}/${v}/${a}`][i] as any[], L = (l: any[]) => ({ hip: l[0], knee: l[1], ankle: l[2], toe: l[3], contact: l[4], cpt: l[5] || null, s: l[6] }); return { legs: { leg_b: L(q[0]), leg_f: L(q[1]) }, com: q[2], arm: q[3], arm2: q[4], sword: q[5], shield: q[6] || null, neck: q[7] }; }
  source(set: SetName, flat = false): Source { return { k: this.e.k, w: this.e.cell[0], h: this.e.cell[1], ax: this.e.anchor[0], sole: this.e.anchor[1], info: { ...this.e.info.walk, ...this.e.info[set] }, frame: (v, a, i) => this.frame(a === 'run' ? 'walk' : set, v, a, i, flat), skel: (v, a, i) => this.skel(a === 'run' ? 'walk' : set, v, a, i) }; }
}
const open = new Map<string, Promise<Sprite>>();
export const sprite = (key: string) => { let p = open.get(key); if (!p) open.set(key, (p = new Sprite(key, PACK.entries[key]).open())); return p; };
export type { AnimName };
