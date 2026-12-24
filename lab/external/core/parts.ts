// 自動分割の汎用改善 (Vol.4.1)。Vol.4 の segment() は変更せず、渡す関節点を絵から求め直す。
//  1) 頭身: 顔 (肌色のまとまり) の下端を首とし、そこから下で腰・肩を割り振る  2) 持ち手: 細長い武器がどちら側にあるかを見る。左手なら左右反転して同じ処理に通す
import { flipX, type Img } from '../../armed/engine/rig';
import { luma, rgb } from '../../pipeline/core/ingest';
import { PARTS, comps, estimate, pid, segment, type Edits, type Kit, type KP, type KpName, type Part, type Pt } from '../../pipeline/core/segment';

/** hand: 武器を持つ手 (省略時は右手)。capeTier: 二段マントの上段の長さ (マント全体に対する比) */
export interface Kit2 extends Kit { hand?: 'L' | 'R'; capeTier?: number; /** マントの外側の色。裏地も見えている絵では、どちらが外側かは絵だけから決められないため指定する */ capeColor?: string }
/** 多角形での指定。上から順に塗る。全キャラクター共通の修正手段 (座標は原寸の画素) */
export interface Edits2 extends Edits { poly?: [Part, Pt[]][]; clear?: Pt[]; ink?: Pt[] }
export interface Split { labels: Uint8Array; kp: KP; hand: 'L' | 'R'; why: string[] }

const skin = (c: number) => { const [r, g, b] = rgb(c); return r > 170 && r > g && g > b && r - b > 18 && r - b < 110 && g > r * 0.66; };
/** 顔: 上半分で、左右を暗い線や髪に囲まれた最大の肌色のまとまり */
export function findFace(im: Img): { x: number; y0: number; y1: number; n: number } | null {
  const { w, h } = im, m = Uint8Array.from(im.d, (c, i) => (c && skin(c) && ((i / w) | 0) < h * 0.5 ? 1 : 0)), best = comps(m, w, h).map((c) => { const ys = c.map((i) => (i / w) | 0), xs = c.map((i) => i % w), hw = Math.max(...xs) - Math.min(...xs) + 1, hh = Math.max(...ys) - Math.min(...ys) + 1; return { x: (Math.max(...xs) + Math.min(...xs)) / 2, y0: Math.min(...ys), y1: Math.max(...ys), n: c.length, s: (c.length * c.length) / (hw * hh) }; }).sort((a, b) => b.s - a.s)[0];
  return best && best.n > 12 ? best : null;
}
const MIRROR: Partial<Record<Part, Part>> = { arm_u: 'arm2_u', arm_l: 'arm2_l', arm2_u: 'arm_u', arm2_l: 'arm_l', leg_b: 'leg_f', leg_f: 'leg_b' };
const KMIR: Partial<Record<KpName, KpName>> = { sh: 'sh2', el: 'el2', ha: 'ha2', sh2: 'sh', el2: 'el', ha2: 'ha', soleB: 'soleF', soleF: 'soleB' };
function guess(im: Img, kit: Kit, why: string[]): Partial<KP> {
  const e = estimate(im, kit).kp, f = findFace(im), sole = Math.max(e.soleB[1], e.soleF[1]), kp: Partial<KP> = {}; if (!f) return kp;
  let top = e.top[1]; for (let y = 0; y < im.h; y++) { let n = 0; for (let x = Math.round(f.x - 8); x < f.x + 8; x++) if (im.d[y * im.w + x]) n++; if (n >= 5) { top = y; break; } }
  const ny = f.y1 + 2, B = sole - ny, hy = ny + B * (kit.robe ? 0.42 : 0.53), hd = ny - top, cx = (e.soleB[0] + e.soleF[0]) / 2, nx = (f.x + cx) / 2;
  why.push(`顔の下端 ${f.y1} から首 ${ny} を決定 (${((sole - top) / hd).toFixed(1)} 頭身)`);
  Object.assign(kp, { top: [f.x, top], neck: [nx, ny], hip: [cx, hy], sh: [nx - 0.17 * B, ny + 0.1 * B], sh2: [nx + 0.17 * B, ny + 0.1 * B] });
  if (kit.weapon === 'sword') kp.el = [(kp.sh![0] + e.ha[0]) / 2 - 1, (kp.sh![1] + e.ha[1]) / 2]; return kp;
}
/** 武器の側: 本体の輪郭から外へ出ている細長い部分を左右で比べる */
function weaponSide(im: Img, kit: Kit): 'L' | 'R' { if (kit.weapon !== 'staff') return 'R'; const f = findFace(im), x0 = f ? f.x : im.w / 2; let l = 0, r = 0; for (let y = 0; y < im.h * 0.42; y++) for (let x = 0; x < im.w; x++) if (im.d[y * im.w + x]) { if (x < x0 - im.h * 0.2) l++; if (x > x0 + im.h * 0.2) r++; } const lo = (s: number) => { let n = 0; for (let y = 0; y < im.h * 0.42; y++) for (let x = 0; x < im.w; x++) if (im.d[y * im.w + x] && luma(im.d[y * im.w + x]) > 60 && (s < 0 ? x < x0 - im.h * 0.2 : x > x0 + im.h * 0.2) && y < im.h * 0.25) n++; return n; }; return lo(1) > lo(-1) ? 'L' : 'R'; }
export function autoSplit(im: Img, kit: Kit2): Split {
  const why: string[] = [], hand = kit.hand ?? weaponSide(im, kit); if (kit.weapon === 'staff') why.push(`武器は${hand === 'L' ? '左手 (画面右)' : '右手 (画面左)'}と判断`);
  if (hand === 'R' || kit.weapon === 'bow') { const s = segment(im, kit, { kp: guess(im, kit, why) }); return { labels: s.labels, kp: s.kp, hand, why }; }
  const f = flipX(im), s = segment(f, kit, { kp: guess(f, kit, why) }), L = new Uint8Array(s.labels.length); for (let y = 0; y < im.h; y++) for (let x = 0; x < im.w; x++) { const p = PARTS[s.labels[y * im.w + im.w - 1 - x]] as Part; L[y * im.w + x] = p ? pid(MIRROR[p] ?? p) : 0; }
  const kp = Object.fromEntries(Object.entries(s.kp).map(([n, p]) => [KMIR[n as KpName] ?? n, [im.w - 1 - p[0], p[1]]])) as KP; return { labels: L, kp, hand, why };
}
const inside = (x: number, y: number, P: Pt[]) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [a, b] = P[i], [u, v] = P[j]; if (b > y !== v > y && x < ((u - a) * (y - b)) / (v - b) + a) c = !c; } return c; };
/** 修正を重ねる。changed = 自動の結果から塗り替えた画素の割合 (正解率ではない) */
export function applyEdits(im: Img, s: Split, ed: Edits2): Split & { changed: number } {
  const { w, h, d } = im, L = s.labels.slice(); if (ed.poly) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[y * w + x]) for (const [p, P] of ed.poly) if (inside(x + 0.5, y + 0.5, P)) L[y * w + x] = pid(p);
  // 本体から離れた小さな塗り残しは、まわりで一番多いパーツへ
  if (ed.poly) for (let p = 1; p < PARTS.length; p++) for (const c of comps(Uint8Array.from(L, (v) => (v === p ? 1 : 0)), w, h).slice(1)) { if (c.length > 24) continue; const m = new Map<number, number>(); for (const i of c) for (const k of [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1]) if (L[k] && L[k] !== p) m.set(L[k], (m.get(L[k]) ?? 0) + 1); const q = [...m].sort((a, b) => b[1] - a[1])[0]; if (q) c.forEach((i) => (L[i] = q[0])); }
  let n = 0, t = 0; d.forEach((c, i) => { if (c) { t++; if (L[i] !== s.labels[i]) n++; } }); return { ...s, labels: L, kp: { ...s.kp, ...(ed.kp ?? {}) } as KP, changed: n / t };
}
