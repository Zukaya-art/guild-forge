// 工程 7・8・11: 分割結果 → 骨格つきパーツ (隠れた部分の補完) → 4 方向の素材
import { flipX, newImg, type Img, type Layer as L0 } from '../../armed/engine/rig';
import { Layer } from '../../armed/engine/rig';
import { cdist, ingest, luma, rgb, type Ingested, type IngestOpts } from './ingest';
import { PARTS, axisOf, comps, pid, segment, type Edits, type Kit, type KP, type Part, type Pt, type Segmented } from './segment';

export interface CharJson { schema: 'guildforge.character/1'; id: string; name: string; job: string; source?: string; kit: Kit; ingest?: IngestOpts; edits: Edits; profiles?: { walk: string; guard: string }; back?: string }
/** 前右向きの素材 1 体ぶん。パーツ交換はこの単位で行う */
export interface Char { json: CharJson; w: number; h: number; native: Img; parts: Partial<Record<Part, Img>>; filled: Partial<Record<Part, Uint8Array>>; kp: KP; labels: Uint8Array; kit: Kit; backHead?: Pt; backArt?: { head: Img; torso: Img; cape?: Img } }
export type ViewId = 'fr' | 'fl' | 'br' | 'bl';
export const VIEWS: ViewId[] = ['fr', 'fl', 'br', 'bl'];

/** 奥 → 手前 (原画の重なり)。利用者が並べ替えられる */
export const ORDER: Part[] = ['quiver', 'cape', 'hair', 'leg_b', 'leg_f', 'torso', 'arm2_u', 'head', 'arm_u', 'weapon', 'arm_l', 'arm2_l', 'shield', 'extra'];
export const orderOf = (e: Edits) => e.order ?? ORDER;

function hull(px: number[], w: number): Pt[] {
  const P = px.map((i): Pt => [i % w, (i / w) | 0]).sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (Q: Pt[]) => { const o: Pt[] = []; for (const p of Q) { while (o.length > 1 && cr(o[o.length - 2], o[o.length - 1], p) <= 0) o.pop(); o.push(p); } o.pop(); return o; };
  return P.length < 3 ? P : [...half(P), ...half(P.reverse())];
}
const inPoly = (x: number, y: number, P: Pt[]) => { for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; if ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) < -1e-6) return false; } return P.length > 2; };
const segD = (x: number, y: number, a: Pt, b: Pt) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t); };

/** 隠れた部分の補完: 手前のパーツに覆われた画素のうち「そのパーツがありそうな形」の範囲を、自分の近い色で埋める */
export function complete(im: Img, S: Segmented, kit: Kit, ed: Edits) {
  const { w, h, d } = im, { labels: L, kp } = S, order = orderOf(ed), parts: Char['parts'] = {}, filled: Char['filled'] = {}, H = kp.soleF[1] - kp.top[1], q = H / 60;
  order.forEach((p, oi) => {
    const id = pid(p), px: number[] = []; for (let i = 0; i < w * h; i++) if (L[i] === id) px.push(i); if (!px.length) return;
    const o = newImg(w, h), F = new Uint8Array(w * h); px.forEach((i) => (o.d[i] = d[i]));
    const front = new Set(order.slice(oi + 1).map(pid)), hp = ['torso', 'cape', 'hair', 'quiver'].includes(p) ? hull(px, w) : [];
    // 脚: 見えている一番上の幅のまま、股関節の高さまで伸ばす
    let lx0 = 0, lx1 = -1; if (p === 'leg_b' || p === 'leg_f') { const s = p === 'leg_b' ? kp.soleB : kp.soleF, ys = px.map((i) => (i / w) | 0), t = Math.min(...ys), rows = px.filter((i) => ((i / w) | 0) >= Math.min(t + 3, s[1] - 4) && ((i / w) | 0) <= t + 7).map((i) => i % w); const c = s[0], hw = Math.max(3.2 * q, Math.min(5.2 * q, rows.length ? (Math.max(...rows) - Math.min(...rows)) / 2 : 4 * q)); lx0 = Math.round(c - hw); lx1 = Math.round(c + hw - 1); }
    const arms = (a: Part, b: Part, s: Pt, e: Pt, t: Pt) => { let n = 0; for (let i = 0; i < w * h; i++) if (L[i] === pid(a) || L[i] === pid(b)) n++; return Math.max(2.6 * q, (n / (Math.hypot(e[0] - s[0], e[1] - s[1]) + Math.hypot(t[0] - e[0], t[1] - e[1]) + 5 * q)) * 0.46); }, r1 = arms('arm_u', 'arm_l', kp.sh, kp.el, kp.ha), r2 = kit.shield ? 3 * q : arms('arm2_u', 'arm2_l', kp.sh2, kp.el2, kp.ha2);
    const shape = (x: number, y: number): boolean => {
      switch (p) {
        case 'torso': return inPoly(x, y, hp) || (segD(x, y, [kp.sh[0] + 5 * q, kp.sh[1]], [kp.sh2[0] - 5 * q, kp.sh2[1]]) < 2.5 * q && y > kp.neck[1]) || (Math.abs(x - kp.hip[0]) < 8 * q && y > kp.neck[1] - 1 && y < kp.hip[1] + 3 * q);
        case 'cape': case 'hair': case 'quiver': return inPoly(x, y, hp) || segD(x, y, [kp.neck[0] - 3 * q, kp.neck[1]], [px.reduce((a, i) => a + (i % w), 0) / px.length, kp.hip[1] - 4 * q]) < 5 * q;
        case 'leg_b': case 'leg_f': return x >= lx0 && x <= lx1 && y >= (kit.robe ? kp.soleF[1] - 6 * q : kp.hip[1] - 2) && y <= kp.soleF[1];
        case 'arm_u': return segD(x, y, kp.sh, kp.el) < r1; case 'arm_l': return segD(x, y, kp.el, kp.ha) < r1 * 0.92;
        case 'arm2_u': return segD(x, y, kp.sh2, kit.shield ? [(kp.sh2[0] + kp.shield[0]) / 2, (kp.sh2[1] + kp.shield[1]) / 2] : kp.el2) < r2; case 'arm2_l': return segD(x, y, kp.el2, kp.ha2) < r2 * 0.92;
        case 'head': return segD(x, y, [kp.neck[0], kp.neck[1] - 4 * q], kp.neck) < 4 * q;
        case 'weapon': return kit.weapon === 'bow' ? segD(x, y, [kp.grip[0], kp.grip[1] - 5 * q], [kp.grip[0], kp.grip[1] + 5 * q]) < 1.6 : segD(x, y, kp.grip, kp.tip) < 1.2 * q && Math.hypot(x - kp.grip[0], y - kp.grip[1]) < 6 * q;
        default: return false;
      }
    };
    // 近い自分の画素の色を、輪になって広げる (暗い輪郭線の色は使わない)
    const src = new Int32Array(w * h).fill(-1); let ring = px.filter((i) => luma(d[i]) > 48); if (!ring.length) ring = px; ring.forEach((i) => (src[i] = i)); px.forEach((i) => { if (src[i] < 0) src[i] = -2; });
    while (ring.length) { const nx: number[] = []; for (const i of ring) for (const k of [i - 1, i + 1, i - w, i + w]) if (k >= 0 && k < w * h && src[k] < 0) { const own = src[k] === -2; src[k] = src[i]; if (own || (front.has(L[k]) && shape(k % w, (k / w) | 0))) nx.push(k); else src[k] = -3; } ring = nx; }
    const dark = px.reduce((a, i) => (luma(d[i]) < luma(a) ? d[i] : a), d[px[0]]);
    for (let i = 0; i < w * h; i++) if (!o.d[i] && src[i] >= 0 && front.has(L[i]) && shape(i % w, (i / w) | 0)) { o.d[i] = d[src[i]]; F[i] = 1; }
    for (let i = 0; i < w * h; i++) if (F[i] && [i - 1, i + 1, i - w, i + w].some((k) => !o.d[k])) o.d[i] = dark;   // 補った部分の縁は輪郭線にする
    parts[p] = o; filled[p] = F;
  });
  return { parts, filled };
}

export function buildChar(json: CharJson, src: Img, backSrc?: Img): { char: Char; ing: Ingested; seg: Segmented; ms: Record<string, number> } {
  const now = () => performance.now(), t0 = now(), ing = ingest(src, json.ingest), t1 = now(), seg = segment(ing.native, json.kit, json.edits), t2 = now(), c = complete(ing.native, seg, json.kit, json.edits), t3 = now();
  const char: Char = { json, w: ing.native.w, h: ing.native.h, native: ing.native, parts: c.parts, filled: c.filled, kp: seg.kp, labels: seg.labels, kit: json.kit, backHead: json.edits.backHead };
  if (backSrc) {   // 背面の原画があるとき: 左右を反転すると前向きと同じ輪郭になる約束 (原画仕様書) なので、同じ関節点・同じ分割がそのまま使える
    const b = ingest(backSrc, json.ingest).native, f = flipX(b), m = Math.min(f.w, char.w), n = Math.min(f.h, char.h), g = newImg(char.w, char.h); for (let y = 0; y < n; y++) for (let x = 0; x < m; x++) g.d[y * char.w + x] = f.d[y * f.w + x];
    const mask = (p: Part) => { const o = newImg(char.w, char.h), q = c.parts[p]; if (q) o.d.forEach((_, i) => { if (q.d[i] && g.d[i] && (p === 'torso' ? c.filled.torso![i] || seg.labels[i] === pid('torso') : seg.labels[i] === pid(p))) o.d[i] = g.d[i]; else if (q.d[i] && p === 'torso') o.d[i] = q.d[i]; }); return o; };
    char.backArt = { head: mask('head'), torso: mask('torso') };
  }
  return { char, ing, seg, ms: { ingest: t1 - t0, segment: t2 - t1, complete: t3 - t2 } };
}

// ---------------- 背面の自動生成 (推測) ----------------
const isSkin = (c: number) => { const [r, g, b] = rgb(c); return r > 90 && r > g * 1.12 && g > b * 1.05 && r - b > 45 && r - b < 150 && g > r * 0.52 && b > r * 0.3; };
/** 面の丸みから陰影を作り、色の段 ramp で塗る */
function shade(m: Uint8Array, w: number, h: number, ramp: number[], paint: (i: number) => boolean, out: Img, tex: 'hair' | 'flat') {
  let x0 = w, x1 = 0, y0 = h, y1 = 0; m.forEach((v, i) => { if (v) { const x = i % w, y = (i / w) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } });
  const cx = x0 + (x1 - x0) * 0.42, cy = y0 + (y1 - y0) * 0.3, rx = (x1 - x0) * 0.72 + 1, ry = (y1 - y0) * 0.85 + 1, n = ramp.length;
  m.forEach((v, i) => { if (!v || !paint(i)) return; const x = i % w, y = (i / w) | 0; let t = 1 - Math.hypot((x - cx) / rx, (y - cy) / ry) * 0.95; if (tex === 'hair') t = t * 0.9 + (Math.sin((x - cx) * 1.15 + (y - y0) * 0.12 * Math.sign(x - cx)) > 0.72 ? -0.2 : 0); out.d[i] = ramp[Math.max(0, Math.min(n - 1, Math.floor(t * n)))]; });
}
const ramp = (cs: number[], n = 4) => { const cnt = new Map<number, number>(); cs.forEach((c) => cnt.set(c, (cnt.get(c) ?? 0) + 1)); return [...cnt].sort((a, b) => b[1] - a[1]).slice(0, n).map((e) => e[0]).sort((a, b) => luma(a) - luma(b)); };
/** 似た色相の色だけを集める (基準色 c) */
const family = (cs: number[], c: number) => { const [r, g, b] = rgb(c), s = r + g + b + 1; return cs.filter((x) => { const [p, q, t] = rgb(x), u = p + q + t + 1; return luma(x) > 40 && Math.hypot(p / u - r / s, q / u - g / s, t / u - b / s) < 0.085; }); };

const nb4 = (i: number, w: number) => [i - 1, i + 1, i - w, i + w];
export function backHead(c: Char): Img {
  if (c.backArt) return c.backArt.head;
  const src = c.parts.head!, { w, h } = src, o: Img = { w, h, d: src.d.slice() }, px: number[] = []; src.d.forEach((v, i) => { if (v) px.push(i); });
  const m = new Uint8Array(w * h), rim = new Uint8Array(w * h); px.forEach((i) => (m[i] = 1)); px.forEach((i) => { if (nb4(i, w).some((k) => !m[k])) rim[i] = 1; });
  const cx = c.kp.neck[0], q = (c.kp.soleF[1] - c.kp.top[1]) / 60;
  // 後ろ頭の色: 頭頂のすぐ内側 (髪・兜・帽子は必ず頭頂を覆っている)。人が 1 点タップして変えることもできる
  let key = c.backHead ? src.d[Math.round(c.backHead[1]) * w + Math.round(c.backHead[0])] : 0;
  if (!key) { const up: number[] = []; for (let x = Math.round(cx - 9 * q); x <= cx + 9 * q; x++) { let y = 0; while (y < h && !m[y * w + x]) y++; for (let k = 2; k < 6; k++) { const v = src.d[(y + k) * w + x]; if (v && luma(v) > 45) up.push(v); } } key = ramp(up.length ? up : px.map((i) => src.d[i]), 1)[0]; }
  const cols = px.map((i) => src.d[i]);
  // 顔の色: 頭の中央〜下に多い肌色。金髪と肌のように近い色は「どちらの色相に近いか」で分ける
  const face = px.filter((i) => Math.abs((i % w) - cx) < 10 * q && ((i / w) | 0) > c.kp.top[1] + (c.kp.neck[1] - c.kp.top[1]) * 0.35 && isSkin(src.d[i])).map((i) => src.d[i]), fk = face.length > 20 ? ramp(face, 1)[0] : 0;
  const chroma = (a: number, b: number) => { const p = rgb(a), r = rgb(b), s = p[0] + p[1] + p[2] + 1, t = r[0] + r[1] + r[2] + 1; return Math.hypot(p[0] / s - r[0] / t, p[1] / s - r[1] / t, p[2] / s - r[2] / t); };
  const famC = family(cols, key).filter((v) => !fk || fk === key || chroma(v, key) <= chroma(v, fk)), R = ramp(famC), fam = new Set(famC); if (!R.length) return o;
  // 正面だけにある物: 顔 (中央の肌色) は必ず消す。目・面頬・額の飾りなど、外周に触れていない別の色のまとまりも消す
  const mask = (f: (i: number) => boolean) => m.map((v, i) => (v && f(i) ? 1 : 0)) as Uint8Array, kill = new Uint8Array(w * h), cen = (cc: number[]) => Math.abs(cc.reduce((a, i) => a + (i % w), 0) / cc.length - cx) < 9 * q;
  if (fk) for (const cc of comps(mask((i) => isSkin(src.d[i]) && !fam.has(src.d[i])), w, h)) if (cen(cc)) cc.forEach((i) => (kill[i] = 1));
  for (const cc of comps(mask((i) => !rim[i] && !fam.has(src.d[i]) && luma(src.d[i]) >= 45 && !kill[i]), w, h)) if (cen(cc) && cc.filter((i) => nb4(i, w).some((k) => rim[k])).length / Math.sqrt(cc.length) < 1.1) cc.forEach((i) => (kill[i] = 1));
  for (let r = 0; r < 2; r++) { const add: number[] = []; px.forEach((i) => { if (!kill[i] && !rim[i] && (luma(src.d[i]) < 45 || r === 0) && nb4(i, w).filter((k) => kill[k]).length >= (r ? 2 : 1)) add.push(i); }); add.forEach((i) => (kill[i] = 1)); }
  if (R.length < 3) { const e = R[R.length - 1], [a, b, d] = rgb(e); R.unshift((((a * 0.72) | 0) | (((b * 0.72) | 0) << 8) | (((d * 0.76) | 0) << 16) | (255 << 24)) >>> 0); }
  shade(m, w, h, R, (i) => !!kill[i] && !(rim[i] && luma(src.d[i]) < 45), o, 'hair'); return o;
}
export function backTorso(c: Char): Img {
  if (c.backArt) return c.backArt.torso;
  const src = c.parts.torso!, { w, h } = src, o: Img = { w, h, d: src.d.slice() }, m = Uint8Array.from(src.d, (v) => (v ? 1 : 0)), ax = c.kp.hip[0], q = (c.kp.soleF[1] - c.kp.top[1]) / 60;
  const own = [...c.parts.torso!.d].filter((v, i) => v && luma(v) > 45 && Math.abs((i % w) - ax) < 10 * q), key = ramp(own, 1)[0], fam = new Set(family(own, key)), R = ramp(family(own, key));
  // 正面の飾り (紋章・留め金) = 胴の中央にある小さな別の色のまとまり。帯やすそ飾りのように横に長い物は背中にもあるとみなして残す
  const odd = m.map((v, i) => (v && !fam.has(src.d[i]) && luma(src.d[i]) > 45 && nb4(i, w).every((k) => m[k]) ? 1 : 0)) as Uint8Array, kill = new Uint8Array(w * h);
  for (const cc of comps(odd, w, h)) { const xs = cc.map((i) => i % w), ys = cc.map((i) => (i / w) | 0), wd = Math.max(...xs) - Math.min(...xs) + 1, ht = Math.max(...ys) - Math.min(...ys) + 1, mx = (Math.max(...xs) + Math.min(...xs)) / 2; if (cc.length < 3 || wd > 11 * q || Math.abs(mx - ax) > 6 * q || (wd > 3.5 * ht)) continue; cc.forEach((i) => (kill[i] = 1)); }
  const grow = kill.slice(); for (let r = 0; r < 2; r++) { const add: number[] = []; grow.forEach((v, i) => { if (!v && m[i] && Math.abs((i % w) - ax) < 7 * q && (!fam.has(src.d[i]) || luma(src.d[i]) < 60) && nb4(i, w).some((k) => grow[k])) add.push(i); }); add.forEach((i) => (grow[i] = 1)); }
  for (let i = 0; i < w * h; i++) if (grow[i]) { let l = i, r = i; while (grow[l] && l % w) l--; while (grow[r] && r % w < w - 1) r++; const y = i % w - l % w < r % w - i % w ? src.d[l] : src.d[r]; o.d[i] = fam.has(y) && luma(y) > 60 ? y : R[Math.max(0, R.length - 2)]; }
  return o;
}
/** マント・長い髪の背面: 原画では体に隠れて端しか見えないので、首から裾まで広がる形を同じ色で作る (推測) */
export function backCloth(c: Char, p: 'cape' | 'hair'): Img {
  const src = c.parts[p]!, { w, h } = src, px: number[] = []; src.d.forEach((v, i) => { if (v) px.push(i); }); const q = (c.kp.soleF[1] - c.kp.top[1]) / 60, bot = Math.max(...px.map((i) => (i / w) | 0)), cols = px.filter((i) => luma(src.d[i]) > (p === 'cape' ? 28 : 45)).map((i) => src.d[i]), R = ramp(cols, 4), dark = px.reduce((a, i) => (luma(src.d[i]) < luma(a) ? src.d[i] : a), src.d[px[0]]), o = newImg(w, h), m = new Uint8Array(w * h);
  const cx = (c.kp.hip[0] + c.kp.neck[0]) / 2 - q, y0 = Math.round(c.kp.neck[1] - (p === 'hair' ? 5 * q : 0)), a = (p === 'hair' ? 8 : 7.5) * q, b = (p === 'hair' ? 7 : 11) * q;
  for (let y = y0; y <= bot; y++) { const t = (y - y0) / Math.max(1, bot - y0), hw = a + (b - a) * t ** 0.7; for (let x = Math.round(cx - hw); x <= cx + hw; x++) if (x >= 0 && x < w && y < bot - (Math.sin((x - cx) * 0.9 / q) > 0.2 ? 0 : 1.6 * q)) m[y * w + x] = 1; }
  m.forEach((v, i) => { if (!v) return; const x = i % w, y = (i / w) | 0, t = (y - y0) / Math.max(1, bot - y0), u = Math.sin(((x - cx) / (a + (b - a) * t ** 0.7)) * 7 + 0.6); const k = clampI(Math.floor((0.62 - 0.12 * t + 0.4 * u - 0.12 * ((x - cx) / a)) * R.length), R.length); o.d[i] = nb4(i, w).some((n) => !m[n] && !(p === 'hair' && y === y0 && n === i - w)) ? dark : R[k]; });
  return o;
}
const clampI = (v: number, n: number) => Math.max(0, Math.min(n - 1, v));
/** 盾の裏: 同じ輪郭を木の板と持ち手で塗る */
export function backShield(im: Img): Img {
  const { w, h } = im, o: Img = { w, h, d: im.d.slice() }, m = Uint8Array.from(im.d, (v) => (v ? 1 : 0)), rim = m.map((v, i) => (v && [i - 1, i + 1, i - w, i + w].some((k) => !m[k]) ? 1 : 0)), W = [0xff20385a, 0xff30547f, 0xff3f6a99].map((v) => v >>> 0);
  let sx = 0, sy = 0, n = 0; m.forEach((v, i) => { if (v) { sx += i % w; sy += (i / w) | 0; n++; } }); sx /= n; sy /= n;
  m.forEach((v, i) => { if (!v || rim[i]) return; const x = i % w, y = (i / w) | 0; o.d[i] = (x - Math.round(sx) + 40) % 5 === 0 ? W[0] : W[1 + (y < sy ? 1 : 0)]; if (Math.abs(y - sy) < 1.6 && Math.abs(x - sx) < 5) o.d[i] = 0xff1a2440; });
  return o;
}

// ---------------- 4 方向 ----------------
export interface View { id: ViewId; front: boolean; mirror: boolean; equipFlip: boolean; order: Part[]; layers: Partial<Record<Part, Layer>>; kp: KP; m: 1 | -1; ax: number }
export const flipPt = (p: Pt, ax: number): Pt => [2 * ax - p[0], p[1]];
/** 軸 ax を中心に左右反転 (画素は整数のまま) */
function flipAbout(im: Img, ax2: number): Img { const o = newImg(im.w, im.h); for (let y = 0; y < im.h; y++) for (let x = 0; x < im.w; x++) { const c = im.d[y * im.w + x], X = ax2 - x; if (c && X >= 0 && X < im.w) o.d[y * im.w + X] = c; } return o; }
const EQUIP: Part[] = ['arm_u', 'arm_l', 'weapon', 'arm2_u', 'arm2_l', 'shield'];
const EQKP: (keyof KP)[] = ['sh', 'el', 'ha', 'sh2', 'el2', 'ha2', 'grip', 'tip', 'shield'];
export const PAD = 16;   // 反転や盾の移動ではみ出さないための余白
const pad = (im: Img): Img => { const o = newImg(im.w + PAD * 2, im.h); for (let y = 0; y < im.h; y++) o.d.set(im.d.subarray(y * im.w, (y + 1) * im.w), y * o.w + PAD); return o; };

/** 前右の素材 1 枚から 4 方向を組み立てる。利き腕と装備の左右は入れ替わらない:
 *  前左 = 体だけを反転し、装備は反転せず奥/手前を入れ替える。後左 = 前右を裏側のカメラから見た形、後右 = 前左を裏側から見た形 */
export function buildViews(c: Char): Record<ViewId, View> {
  const P: Partial<Record<Part, Img>> = {}; for (const [k, v] of Object.entries(c.parts)) P[k as Part] = pad(v!);
  const kp = Object.fromEntries(Object.entries(c.kp).map(([k, p]) => [k, [p[0] + PAD, p[1]]])) as KP, ax2 = Math.round(axisOf(kp) * 2), ax = ax2 / 2, base = orderOf(c.json.edits).filter((p) => P[p]);
  const bh = P.head && pad(backHead(c)), bt = P.torso && pad(backTorso(c)), out = {} as Record<ViewId, View>, bow = c.kit.weapon === 'bow';
  const sw = kp.shield[0] * 2;
  for (const id of VIEWS) {
    const front = id[0] === 'f', eq = id === 'fl' || id === 'br', L: Partial<Record<Part, Img>> = { ...P };
    if (!front) { if (bh) L.head = bh; if (bt) L.torso = bt; for (const p of ['cape', 'hair'] as const) if (P[p]) L[p] = pad(backCloth(c, p)); }
    if (P.shield) { if (id === 'br') L.shield = backShield(P.shield); if (id === 'bl') L.shield = flipAbout(P.shield, Math.round(sw)); }
    const k = { ...kp }; if (eq) { for (const p of EQUIP) if (L[p]) L[p] = flipAbout(L[p]!, ax2); for (const n of EQKP) k[n] = flipPt(kp[n], ax); }
    if (eq && bow && L.weapon) { const g2 = Math.round(k.grip[0] * 2); L.weapon = flipAbout(L.weapon, g2); k.tip = flipPt(k.tip, k.grip[0]); }   // 弓は進行方向へ向けるもの: 体と同じ側へ向け直す
    // 重なり: 体の軸から見て手前の腕と奥の腕を決める。剣の腕が手前 = 前右・後右、盾 (左腕) が手前 = 前左・後左
    const near: Part[] = id === 'fr' || id === 'br' ? ['arm_u', 'weapon', 'arm_l'] : bow ? ['arm2_u', 'weapon', 'arm2_l'] : ['arm2_u', 'arm2_l', 'shield'], far = (['arm_u', 'arm_l', 'weapon', 'arm2_u', 'arm2_l', 'shield'] as Part[]).filter((p) => !near.includes(p));
    const nearW = id === 'fr' || id === 'br' ? !bow : bow, nr = nearW || (id === 'fl' || id === 'bl') ? near : near.filter((p) => p !== 'weapon');
    let order: Part[];
    if (id === 'fr') order = base;
    else {
      const farO: Part[] = bow ? (id === 'br' ? ['weapon', 'arm2_l', 'arm2_u'] : ['arm_l', 'arm_u']) : id === 'br' ? ['shield', 'arm2_l', 'arm2_u'] : ['weapon', 'arm_l', 'arm_u'], back: Part[] = ['quiver', 'cape', 'hair'];
      order = front ? [...back, ...farO, 'leg_b', 'leg_f', 'torso', 'head', ...nr] : [...farO, 'leg_f', 'leg_b', 'torso', 'cape', 'head', ...nr, 'hair', 'quiver']; void far;
      order.push('extra'); order = order.filter((p) => L[p]);
    }
    const layers: View['layers'] = {}; const piv: Partial<Record<Part, Pt>> = { arm_u: k.sh, arm_l: k.el, weapon: k.grip, arm2_u: k.sh2, arm2_l: k.el2, shield: k.shield };
    for (const p of order) layers[p] = new Layer(p, L[p]!, piv[p] ?? [0, 0]);
    out[id] = { id, front, mirror: id === 'fl' || id === 'bl', equipFlip: eq, order, layers, kp: k, m: eq ? -1 : 1, ax };
  }
  return out;
}

/** 元絵の再現: 補完前のパーツを重ねると原画と 1 画素も違わないこと */
export function restDiff(c: Char) { const o = newImg(c.w, c.h); for (const p of orderOf(c.json.edits)) c.parts[p]?.d.forEach((v, i) => { if (v) o.d[i] = v; }); let n = 0; o.d.forEach((v, i) => { if (v !== c.native.d[i]) n++; }); return n; }
export type { L0 }; export { cdist as _cd, PARTS as _parts };

// ---------------- パーツ交換 ----------------
export const SLOTS = { head: { name: '頭・髪型', parts: ['head', 'hair'], from: 'neck' }, torso: { name: '胴', parts: ['torso'], from: 'neck' }, arms: { name: '腕', parts: ['arm_u', 'arm_l', 'arm2_u', 'arm2_l'], from: 'sh' }, legs: { name: '脚', parts: ['leg_b', 'leg_f'], from: 'hip' }, weapon: { name: '武器', parts: ['weapon'], from: 'grip' }, shield: { name: '盾', parts: ['shield'], from: 'shield' }, back: { name: 'マント・矢筒', parts: ['cape', 'quiver'], from: 'neck' } } as const;
export type Slot = keyof typeof SLOTS;
/** a の slot を b の物に取り替える。接続点 (首・肩・腰・握り) どうしを合わせるだけで、大きさは変えない */
export function swap(a: Char, b: Char, slot: Slot): Char {
  const S = SLOTS[slot], M = 40, W = a.w + M * 2, HH = a.h + M, grow = (im: Img, dx: number, dy: number) => { const o = newImg(W, HH); for (let y = 0; y < im.h; y++) for (let x = 0; x < im.w; x++) { const v = im.d[y * im.w + x], X = x + dx, Y = y + dy; if (v && X >= 0 && X < W && Y >= 0 && Y < HH) o.d[Y * W + X] = v; } return o; };
  const parts: Char['parts'] = {}, kp = Object.fromEntries(Object.entries(a.kp).map(([k, p]) => [k, [p[0] + M, p[1] + M]])) as KP, kit = { ...a.kit };
  const drop = new Set<Part>(S.parts as readonly Part[]); for (const [p, im] of Object.entries(a.parts)) if (!drop.has(p as Part)) parts[p as Part] = grow(im!, M, M);
  const move = (p: Part, from: keyof KP, to: Pt, also: (keyof KP)[] = []) => { const dx = Math.round(to[0] - b.kp[from][0]), dy = Math.round(to[1] - b.kp[from][1]); if (b.parts[p]) parts[p] = grow(b.parts[p]!, dx, dy); for (const k of also) kp[k] = [b.kp[k][0] + dx, b.kp[k][1] + dy]; };
  if (slot === 'arms') { const g0: Pt = kp.ha, h0: Pt = kp.ha2, s0: Pt = kp.shield; move('arm_u', 'sh', kp.sh, ['el', 'ha']); move('arm_l', 'sh', kp.sh); move('arm2_u', 'sh2', kp.sh2, ['el2', 'ha2']); if (!b.kit.shield) move('arm2_l', 'sh2', kp.sh2); const bow = kit.weapon === 'bow', n = bow ? kp.ha2 : kp.ha, o = bow ? h0 : g0, dx = Math.round(n[0] - o[0]), dy = Math.round(n[1] - o[1]); if (parts.weapon) { parts.weapon = shift(parts.weapon, dx, dy); kp.grip = [kp.grip[0] + dx, kp.grip[1] + dy]; kp.tip = [kp.tip[0] + dx, kp.tip[1] + dy]; } void s0; }
  else if (slot === 'legs') { const dy = Math.round(kp.hip[1] - b.kp.hip[1]); for (const [p, k] of [['leg_b', 'soleB'], ['leg_f', 'soleF']] as [Part, 'soleB' | 'soleF'][]) move(p, k, [kp[k][0], b.kp[k][1] + dy], [k]); }
  else if (slot === 'torso') { move('torso', 'neck', kp.neck); kit.robe = b.kit.robe; }
  else if (slot === 'weapon') { if (b.parts.weapon) { move('weapon', 'grip', kit.weapon === 'bow' ? kp.ha2 : b.kit.weapon === 'bow' ? kp.ha2 : kp.ha, ['tip']); kp.grip = [...(b.kit.weapon === 'bow' ? kp.ha2 : kp.ha)] as Pt; } kit.weapon = b.kit.weapon; }
  else if (slot === 'shield') { if (b.parts.shield) move('shield', 'shield', a.kit.shield ? kp.shield : [kp.ha2[0] + 1, kp.ha2[1] - 1], ['shield']); kit.shield = b.kit.shield; }
  else if (slot === 'head') { move('head', 'neck', kp.neck, ['top']); move('hair', 'neck', kp.neck); kit.hair = b.kit.hair; }
  else { move('cape', 'neck', kp.neck); move('quiver', 'neck', kp.neck); kit.cape = b.kit.cape; kit.quiver = b.kit.quiver; }
  const out: Char = { ...a, w: W, h: HH, parts, filled: {}, kp, kit, backArt: undefined, json: { ...a.json, kit }, backHead: slot === 'head' ? undefined : a.backHead && [a.backHead[0] + M, a.backHead[1] + M] };
  if (slot === 'head' && b.backHead) out.backHead = [b.backHead[0] + Math.round(kp.neck[0] - b.kp.neck[0]), b.backHead[1] + Math.round(kp.neck[1] - b.kp.neck[1])];
  const nat = newImg(W, HH), lab = new Uint8Array(W * HH); for (const p of orderOf(a.json.edits)) parts[p]?.d.forEach((v, i) => { if (v) { nat.d[i] = v; lab[i] = pid(p); } }); out.native = nat; out.labels = lab; return out;
}
const shift = (im: Img, dx: number, dy: number): Img => { const o = newImg(im.w, im.h); for (let y = 0; y < im.h; y++) for (let x = 0; x < im.w; x++) { const v = im.d[y * im.w + x], X = x + dx, Y = y + dy; if (v && X >= 0 && X < im.w && Y >= 0 && Y < im.h) o.d[Y * im.w + X] = v; } return o; };
/** 交換の相性: つなぎ目の隙間・大きさの違い・色の数を数字で出す */
export function compat(a: Char, b: Char, slot: Slot) {
  if (!(SLOTS[slot].parts as readonly Part[]).some((p) => b.parts[p])) return { ok: false, grade: 'なし' as const, islands: 0, ratio: 0 };
  const s = swap(a, b, slot), m = Uint8Array.from(s.native.d, (v) => (v ? 1 : 0)), big = comps(m, s.w, s.h).filter((c) => c.length > 12).length, base = comps(Uint8Array.from(a.native.d, (v) => (v ? 1 : 0)), a.w, a.h).filter((c) => c.length > 12).length;
  const H = (c: Char) => c.kp.soleF[1] - c.kp.neck[1], ratio = H(b) / H(a), wp = slot === 'weapon' && (a.kit.weapon === 'bow') !== (b.kit.weapon === 'bow'), islands = big - base, hidden = slot === 'arms' && a.kit.shield !== b.kit.shield;
  const robe = (slot === 'legs' || slot === 'torso') && a.kit.robe !== b.kit.robe, rt = Math.max(ratio, 1 / ratio), grade = islands > 0 || wp || robe || hidden || (rt > 1.25 && slot !== 'weapon' && slot !== 'shield') ? '要修正' : rt > 1.1 && slot !== 'weapon' && slot !== 'shield' ? '微調整' : 'そのまま';
  return { ok: true, grade, islands, ratio };
}
