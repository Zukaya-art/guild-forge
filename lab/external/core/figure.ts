// 分割済みの原画 → 指定解像度の人物 (補完・背面・4 方向)。補完・盾の裏は Vol.4 の関数をそのまま使う
import { Layer, newImg, type Img } from '../../armed/engine/rig';
import { cdist, luma, rgb } from '../../pipeline/core/ingest';
import { backShield, complete, flipPt, orderOf, type View, type ViewId, VIEWS } from '../../pipeline/core/character';
import { pid, type KP, type Part, type Pt } from '../../pipeline/core/segment';
import { importArt, rescale, type Art, type Method, type Scaled } from './artwork';
import { applyEdits, autoSplit, findFace, type Edits2, type Kit2, type Split } from './parts';
export type { View, ViewId }; export { VIEWS };
export type Res = 64 | 96 | 128;
export interface ArtJson { schema: 'guildforge.external/1'; id: string; name: string; /** 本体の頭頂と足裏 (原寸の行) */ body: [number, number]; kit: Kit2; ingest?: { cell?: number; colors?: number }; edits: Edits2; profiles: { walk: string; guard: string }; back?: string; /** 解像度別の画素の手直し [x, y, #rrggbb] */ face?: [number, number, number, number]; touch?: Record<string, [number, number, string][]> }
/** 1 解像度ぶんの人物。k = 本体の高さ / 64 */
export interface Figure { json: ArtJson; res: Res; k: number; w: number; h: number; native: Img; parts: Partial<Record<Part, Img>>; filled: Partial<Record<Part, Uint8Array>>; kp: KP; labels: Uint8Array; kit: Kit2; face: { x: number; y0: number; y1: number } | null; /** 原寸の絵 (配色はどの解像度でも原寸から決める) */ src: { im: Img; labels: Uint8Array }; method: Method; back?: Partial<Record<Part, Img>> }
export interface Source0 { art: Art; auto: Split; split: Split & { changed: number }; ms: Record<string, number> }

/** 原寸での作業 (1 回だけ): 取り込み → 自動分割 → 修正 */
export function prepare(json: ArtJson, src: Img): Source0 {
  const t0 = performance.now(), art = importArt(src, json.ingest), d = art.native.d, w = art.native.w; for (const [x, y] of json.edits.clear ?? []) d[y * w + x] = 0;
  if (json.edits.ink?.length) { const dark = [...new Set(d)].filter(Boolean).sort((a, b) => luma(a) - luma(b))[0]; for (const [x, y] of json.edits.ink) if (d[y * w + x]) d[y * w + x] = dark; }
  const t1 = performance.now(), auto = autoSplit(art.native, json.kit), t2 = performance.now(), split = applyEdits(art.native, auto, json.edits); return { art, auto, split, ms: { ingest: t1 - t0, segment: performance.now() - t1, auto: t2 - t1 } };
}
const hex = (s: string) => (parseInt(s.slice(1, 3), 16) | (parseInt(s.slice(3, 5), 16) << 8) | (parseInt(s.slice(5, 7), 16) << 16) | (255 << 24)) >>> 0;
/** 指定解像度へ。分割は「どの画素から来たか」をたどって引き継ぐ */
export function figure(json: ArtJson, s: Source0, res: Res, force?: Method): Figure & { ms: Record<string, number> } {
  const t0 = performance.now(), body = json.body[1] - json.body[0] + 1, im0 = s.art.native, z: Scaled = rescale(im0, body, res, force), im: Img = { w: z.im.w, h: z.im.h, d: z.im.d.slice() }, pal = s.art.palette, near = (c: number) => pal.reduce((a, b) => (cdist(b, c) < cdist(a, c) ? b : a)), labels = Uint8Array.from(z.from, (i, j) => (i >= 0 && im.d[j] ? s.split.labels[i] : 0));
  for (const [x, y, c] of json.touch?.[res] ?? []) if (im.d[y * im.w + x]) im.d[y * im.w + x] = near(hex(c));
  const kx = im.w / im0.w, ky = im.h / im0.h, kp = Object.fromEntries(Object.entries(s.split.kp).map(([n, p]) => [n, [Math.round((p[0] + 0.5) * kx * 2 - 1) / 2, Math.round((p[1] + 0.5) * ky * 2 - 1) / 2]])) as KP, t1 = performance.now();
  const bot = (p: Part) => { let y = 0; labels.forEach((v, i) => { if (v === pid(p)) y = Math.max(y, (i / im.w) | 0); }); return y; }; for (const [p, n] of [['leg_b', 'soleB'], ['leg_f', 'soleF']] as const) kp[n] = [kp[n][0], bot(p)];   // 足裏は変換後の一番下の行に合わせる
  const c = complete(im, { labels, kp, auto: kp }, json.kit, json.edits), f: Figure = { json, res, k: res / 64, w: im.w, h: im.h, native: im, parts: c.parts, filled: c.filled, kp, labels, kit: json.kit, method: z.method, src: { im: im0, labels: s.split.labels }, face: json.face ? { x: ((json.face[0] + json.face[2]) / 2) * kx, y0: json.face[1] * ky, y1: json.face[3] * ky } : findFace(im) }; refill(f); shaft(f); return { ...f, ms: { rescale: t1 - t0, complete: performance.now() - t1 } };
}

/** 隠れていた部分の塗りを、同じパーツの模様を手本にして塗り直す (Vol.4 の補完は最も近い色で埋めるだけで、細かい絵では帯状の色むらになる) */
function refill(f: Figure): void {
  for (const [p, im0] of Object.entries(f.parts) as [Part, Img][]) { const m = f.filled[p]; if (!m || !m.some((v) => v)) continue; const im: Img = { w: im0.w, h: im0.h, d: im0.d.slice() }, w = im.w, hole = Uint8Array.from(m, (v, i) => (v && im.d[i] ? 1 : 0)), from = Uint8Array.from(im.d, (c, i) => (c && !hole[i] ? 1 : 0)); hole.forEach((v, i) => { if (v) im.d[i] = 0; }); exemplar(im, hole, from); const dark = darkest(im); hole.forEach((v, i) => { if (v && n4(i, w).some((k) => !im0.d[k])) im.d[i] = dark; }); f.parts[p] = im; }
}

/** 握った手に隠れている長物の柄を補う: 見えている端の画素を、握りの位置まで軸に沿って延ばす (手の下になる画素だけ。静止画は変わらない) */
function shaft(f: Figure): void {
  const im = f.parts.weapon, q = f.k; if (!im || f.kit.weapon !== 'staff') return; const { w } = im, px: Pt[] = []; im.d.forEach((c, i) => { if (c) px.push([i % w, (i / w) | 0]); }); const by = Math.max(...px.map((p) => p[1])), mean = (a: number, b: number): Pt => { const s = px.filter((p) => p[1] >= a && p[1] <= b); return [s.reduce((n, p) => n + p[0], 0) / s.length, s.reduce((n, p) => n + p[1], 0) / s.length]; };
  const a = mean(by - 8 * q, by - 5 * q), b = mean(by - 2 * q, by), l = Math.hypot(b[0] - a[0], b[1] - a[1]), u: Pt = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], end = f.kp.grip[1] + q, o: Img = { w, h: im.h, d: im.d.slice() };
  for (let y = by - Math.round(q); y <= end; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (im.d[i] || !f.native.d[i]) continue; const t = (x - b[0]) * u[0] + (y - b[1]) * u[1]; if (Math.abs((x - b[0]) * u[1] - (y - b[1]) * u[0]) > 1.6 * q) continue; for (let e = 1; e < t + 6 * q; e++) { const c = im.d[Math.round(y - u[1] * e) * w + Math.round(x - u[0] * e)]; if (c) { o.d[i] = c; break; } } } f.parts.weapon = o;
}

// ---------------- 背面 (推測) ----------------
const n4 = (i: number, w: number) => [i - 1, i + 1, i - w, i + w];
/** 見本による塗り: 穴のまわりの模様に最もよく似た場所を同じ絵の中から探し、1 画素ずつ内側へ写す */
export function exemplar(im: Img, hole: Uint8Array, from: Uint8Array): void {
  const { w, h, d } = im, R = 2, src: number[] = []; for (let y = R; y < h - R; y++) for (let x = R; x < w - R; x++) if (from[y * w + x]) src.push(y * w + x); if (!src.length) return;
  const left = new Set<number>(); hole.forEach((v, i) => { if (v) left.add(i); }); let seed = 11; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff), step = Math.max(1, Math.floor(src.length / 700));
  while (left.size) {
    const ring = [...left].map((i) => { let n = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const k = i + a * w + b; if (d[k] && !left.has(k)) n++; } return [n, i]; }).filter((e) => e[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, Math.max(1, left.size >> 4)); if (!ring.length) { left.forEach((i) => (d[i] = d[src[0]])); return; }
    for (const [, i] of ring) { const N: [number, number][] = []; for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) { const k = i + a * w + b; if ((a || b) && k >= 0 && k < w * h && d[k] && !left.has(k)) N.push([a * w + b, d[k]]); }
      let best = 1e18, bi = src[0]; for (let s = Math.floor(rnd() * step); s < src.length; s += step) { const p = src[s]; let e = 0; for (const [o, c] of N) { const q = d[p + o]; e += q ? cdist(q, c) : 160; if (e >= best) break; } if (e < best) { best = e; bi = p; } } d[i] = d[bi]; left.delete(i); }
  }
}
const darkest = (im: Img) => { let b = 0, l = 999; for (const c of im.d) if (c && luma(c) < l) { l = luma(c); b = c; } return b; };
const sat = (c: number) => { const r = rgb(c); return Math.max(...r) - Math.min(...r); };
const hue = (c: number) => { const [r, g, b] = rgb(c); return Math.atan2(1.732 * (g - b), 2 * r - g - b); };
const hd = (a: number, b: number) => { const d = Math.abs(hue(a) - hue(b)); return Math.min(d, 2 * Math.PI - d); };
/** 一番広い色相の色だけを、暗い順に n 段 */
function mainRamp(col: number[], n: number, minSat: number, minLum = 20, win = 0.6, given = 0): { ramp: number[]; key: number } {
  const t = new Map<number, number>(); for (const c of col) if (luma(c) > minLum) t.set(c, (t.get(c) ?? 0) + 1); let cs = [...t.keys()].filter((c) => sat(c) > minSat); if (!cs.length) cs = [...t.keys()]; const area = (a: number) => cs.reduce((m, c) => m + (hd(a, c) < win ? t.get(c)! : 0), 0), key = given || cs.reduce((a, b) => (area(b) > area(a) ? b : a));
  const f = cs.filter((c) => hd(key, c) < win).sort((a, b) => luma(a) - luma(b)), all: number[] = []; f.forEach((c) => { for (let i = 0; i < t.get(c)!; i++) all.push(c); }); const ramp = [...new Set(Array.from({ length: n }, (_, i) => all[Math.round(((i + 0.35) / n) * (all.length - 1))]))]; return { ramp, key };
}
const pick = (R: number[], v: number) => R[Math.max(0, Math.min(R.length - 1, Math.floor(v * R.length)))];
/** 髪の束: つむじ (cx, cy) から流れる筋。u は束を横切る向き、t は根元 0 → 毛先 1 */
const strand = (u: number, t: number) => { const a = Math.sin(u * 5.2 + 1.3 * Math.sin(u * 1.7 + 0.6) + 0.9 * Math.sin(t * 2.6 + u)), b = Math.sin(u * 13 + 2.1 * Math.sin(t * 2.2 + u * 0.8)); return 0.66 * a + 0.34 * b; };
const hairRamp = (f: Figure) => { const { im, labels } = f.src, z = im.h / f.h, fc = f.face!, c: number[] = []; im.d.forEach((v, i) => { const x = i % im.w, y = (i / im.w) | 0; if (v && labels[i] === pid('head') && y < (fc.y0 - 1.5 * f.k) * z && Math.abs(x - fc.x * z) < 10 * f.k * z) c.push(v); }); const vivid = (v: number) => sat(v) / (luma(v) + 1); const v = c.map(vivid).sort((a, b) => a - b), md = v[v.length >> 1]; return mainRamp(c.filter((q) => Math.abs(vivid(q) - md) < 0.2), 6, 8, 34).ramp; };
/** 後ろ頭: 顔とその内側をすべて髪の束で描き直す。輪郭・頭頂の毛・髪飾りは原画のまま */
export function backHead(f: Figure): Img {
  const src = f.parts.head!, { w, h } = src, q = f.k, face = f.face; const o: Img = { w, h, d: src.d.slice() }; if (!face) return o;
  const m = Uint8Array.from(src.d, (c) => (c ? 1 : 0)), R = hairRamp(f), dark = darkest(src), cx = face.x - 1.5 * q, cy = face.y0 - 8 * q, y1 = face.y1 + 1.5 * q, top = face.y0 - 4 * q, skinL = 160, long = !!f.parts.hair;
  const shade = (x: number, y: number) => { const a = Math.atan2(x - cx, Math.max(0.5, y - cy + 3 * q)), r = Math.hypot(x - cx, y - cy) / (y1 - cy), s = strand(a * 3.1, r * 1.6), lit = 0.78 - 0.34 * r - 0.16 * Math.max(0, (x - cx) / (10 * q)) + (long ? 0.12 : 0); return s < -0.62 ? pick(R, lit - 0.5) : pick(R, lit + 0.24 * s); };
  for (let i = 0; i < w * h; i++) if (m[i]) {
    const x = i % w, y = (i / w) | 0, rim = n4(i, w).some((k) => !m[k]), u = (x - face.x) / (10.5 * q), inside = y > top + 2.2 * q * Math.sin(x * 0.9 / q) && y <= y1 + q && Math.abs(u) < 1, c = src.d[i], skin = luma(c) > skinL && y >= face.y0 - 2 * q && Math.abs(x - face.x) < 13 * q && sat(c) > 40;
    if (rim && luma(c) < 70) continue; if (inside || (skin && y < y1 + 2 * q)) o.d[i] = rim ? dark : shade(x, y);
  }
  if (!long) for (let y = Math.round(face.y1 - q); y <= face.y1 + 3.8 * q; y++) { const t = (y - face.y1 + q) / (4.8 * q), hw = (5.4 - 3 * t) * q; for (let x = Math.round(cx + q - hw); x <= cx + q + hw; x++) { const i = y * w + x; if (m[i] && y < face.y1 && luma(o.d[i]) > 45) continue; o.d[i] = Math.abs(x - cx - q) > hw - 1 || t > 0.9 ? dark : pick(R, 0.22 + 0.2 * strand((x - cx) / (3 * q), 1)); } }   // えり足 (かがんだときも襟とのすき間が出ないように下へ続ける)
  return o;
}
interface ClothOpt { top: number; bottom: number; wTop: number; wBot: number; cx: number; hem: boolean }
const edgeRamp = (col: number[], key: number) => { const e = col.filter((c) => hd(c, key) > 1 && luma(c) > 100 && sat(c) > 55); return e.length > 6 ? mainRamp(e, 3, 50, 100).ramp : []; };
/** 布の背面: 外側の色 (一番多い色相) の濃淡で、首元から広がるひだを描く。見えている裾に別色の縁があれば、裾まで続ける */
function clothBack(im: Img, f: Figure, o: ClothOpt): Img {
  const { w, h } = im, q = f.k, out = newImg(w, h), col = [...f.src.im.d].filter((_, i) => f.src.labels[i] === pid('cape')).filter((c) => luma(c) > 14), { ramp: R, key } = mainRamp(col, 5, 18, 14, 0.35, f.kit.capeColor ? hex(f.kit.capeColor) : 0), edge = [...new Set(edgeRamp(col, key))], dark = darkest(im), m = new Uint8Array(w * h), H = o.bottom - o.top, width = (t: number) => (o.wTop + (o.wBot - o.wTop) * t ** 0.7) * Math.min(1, 0.55 + 0.45 * Math.sqrt((t * H) / (4 * q)));
  for (let y = Math.round(o.top); y <= o.bottom; y++) { const t = (y - o.top) / H, hw = width(t); for (let x = Math.round(o.cx - hw); x <= o.cx + hw; x++) if (x >= 0 && x < w && y >= 0 && y < h && y < o.bottom - q * (1.4 + 1.6 * Math.cos(((x - o.cx) / o.wBot) * 9))) m[y * w + x] = 1; }
  m.forEach((v, i) => {
    if (!v) return; const x = i % w, y = (i / w) | 0, t = (y - o.top) / H, hw = width(t), u = (x - o.cx) / hw; if (n4(i, w).some((k) => !m[k])) { out.d[i] = dark; return; }
    const fold = Math.sin(u * 8.5 + 0.7 + 0.5 * Math.sin(t * 3)) * (0.35 + 0.65 * t), lit = 0.6 - 0.28 * Math.abs(u + 0.25) - 0.1 * t + 0.3 * fold; out.d[i] = fold < -0.78 && t > 0.25 ? R[0] : R[Math.max(0, Math.min(R.length - 1, Math.floor(lit * R.length)))];
    if (o.hem && edge.length) { let dn = 1; while (dn < 5 * q && m[i + dn * w]) dn++; if (dn >= 1.2 * q && dn < 3.1 * q) out.d[i] = edge[fold > 0.2 ? edge.length - 1 : fold < -0.5 ? 0 : Math.min(1, edge.length - 1)]; }
  });
  return out;
}
/** 背面用の素材。1 枚の原画だけのときはすべて推測 */
export function backParts(f: Figure): Partial<Record<Part, Img>> {
  const q = f.k, kp = f.kp, out: Partial<Record<Part, Img>> = {}, bottom = (im: Img) => { let y = 0; im.d.forEach((c, i) => { if (c) y = Math.max(y, (i / im.w) | 0); }); return y; }; if (f.parts.head) out.head = backHead(f);
  const mid = (kp.sh[0] + kp.sh2[0]) / 2;
  if (f.parts.cape) { const b = bottom(f.parts.cape), c = clothBack(f.parts.cape, f, { top: kp.neck[1] + q, bottom: b, wTop: 7.5 * q, wBot: (f.kit.robe ? 15 : 12.5) * q, cx: mid, hem: true });
    if (f.kit.capeTier) { const t = clothBack(f.parts.cape, f, { top: kp.neck[1] - q, bottom: kp.neck[1] + (b - kp.neck[1]) * f.kit.capeTier, wTop: 6 * q, wBot: 11 * q, cx: mid, hem: true }); t.d.forEach((v, i) => { if (v) c.d[i] = v; }); } out.cape = c; }
  if (f.parts.hair) {   // 長い髪: 首の後ろから下へ。見えている毛束はそのまま残し、体の後ろに隠れた分を同じ髪の模様で足す
    const im = f.parts.hair, { w, h } = im, o: Img = { w, h, d: im.d.slice() }, b = bottom(im), top = kp.neck[1] - 5 * q, hole = new Uint8Array(w * h), R = hairRamp(f), dark = darkest(im);
    const T0 = f.face ? f.face.y0 : top; for (let y = Math.round(T0); y < b; y++) { const t = (y - T0) / (b - T0), hw = (8.2 + 1.1 * Math.sin(t * 6)) * q * (1 - 0.5 * t ** 4); for (let x = Math.round(mid - hw); x <= mid + hw; x++) if (y < b - q * (3 + 3 * Math.sin((x - mid) * 0.75 / q + 1)) && y > T0 + q * (2 + 2 * Math.sin(x * 0.9 / q))) hole[y * w + x] = 1; }
    const all = (i: number) => hole[i] || im.d[i]; hole.forEach((v, i) => { if (!v) return; const x = i % w, y = (i / w) | 0, t = (y - T0) / (b - T0), u = (x - mid) / (9 * q), s = strand(u * 1.9, 0.6 + t * 1.5), lit = 0.72 - 0.38 * t - 0.12 * Math.abs(u); o.d[i] = y > top + 3 * q && n4(i, w).some((k) => !all(k)) ? dark : s < -0.62 ? pick(R, lit - 0.5) : pick(R, lit + 0.24 * s); }); out.hair = o;
  }
  if (f.parts.torso) { const t: Img = { w: f.w, h: f.h, d: f.parts.torso.d.slice() }; out.torso = t; for (let k = 0; k < 6; k++) { const rm: number[] = []; t.d.forEach((c, i) => { if (c && [...n4(i, f.w), i - f.w - 1, i - f.w + 1, i + f.w - 1, i + f.w + 1].filter((n) => t.d[n]).length <= 2) rm.push(i); }); rm.forEach((i) => (t.d[i] = 0)); } }
  return out;
}

// ---------------- 4 方向 ----------------
const EQUIP: Part[] = ['arm_u', 'arm_l', 'weapon', 'arm2_u', 'arm2_l', 'shield'], EQKP: (keyof KP)[] = ['sh', 'el', 'ha', 'sh2', 'el2', 'ha2', 'grip', 'tip', 'shield'];
const flipAbout = (im: Img, a2: number): Img => { const o = newImg(im.w, im.h); for (let y = 0; y < im.h; y++) for (let x = 0; x < im.w; x++) { const c = im.d[y * im.w + x], X = a2 - x; if (c && X >= 0 && X < im.w) o.d[y * im.w + X] = c; } return o; };
/** 正面の重ね順。左手の武器は左手の指の奥 */
function baseOrder(f: Figure): Part[] { const o = orderOf(f.json.edits).filter((p) => f.parts[p]); if (f.kit.weapon === 'bow' || f.kit.hand === 'L') { const i = o.indexOf('weapon'); if (i >= 0) { o.splice(i, 1); o.splice(o.indexOf('arm2_u'), 0, 'weapon'); } } return o; }
/** Vol.4 と同じ規則 (体だけ反転・装備は元の手)。変更点: 装備を反転する軸を足元ではなく両肩の中央にする / 左手の長物 / 盾の側の肩を手前の肩の反転で補う */
export function buildViews(f: Figure): Record<ViewId, View> {
  const PAD = Math.round(24 * f.k), pad = (im: Img) => { const o = newImg(im.w + PAD * 2, im.h); for (let y = 0; y < im.h; y++) o.d.set(im.d.subarray(y * im.w, (y + 1) * im.w), y * o.w + PAD); return o; };
  const P: Partial<Record<Part, Img>> = {}; for (const [k, v] of Object.entries(f.parts)) P[k as Part] = pad(v!);
  const kp = Object.fromEntries(Object.entries(f.kp).map(([k, p]) => [k, [p[0] + PAD, p[1]]])) as KP, ax = Math.round(kp.soleB[0] + kp.soleF[0]) / 2, sh2x = Math.round(kp.sh[0] + kp.sh2[0]), left = f.kit.weapon === 'bow' || f.kit.hand === 'L', B = f.back ?? backParts(f), base = baseOrder(f), out = {} as Record<ViewId, View>;
  for (const id of VIEWS) {
    const front = id[0] === 'f', eq = id === 'fl' || id === 'br', L: Partial<Record<Part, Img>> = { ...P }; if (!front) for (const [p, im] of Object.entries(B)) if (L[p as Part]) L[p as Part] = pad(im!);
    if (P.shield) { if (id === 'br') L.shield = backShield(P.shield); if (id === 'bl') L.shield = flipAbout(P.shield, Math.round(kp.shield[0] * 2)); }
    const k = { ...kp }; if (eq) { for (const p of EQUIP) if (L[p]) L[p] = flipAbout(L[p]!, sh2x); for (const n of EQKP) k[n] = flipPt(kp[n], sh2x / 2); }
    if (eq && P.shield && P.arm_u && !P.arm2_u) { L.arm2_u = P.arm_u; k.sh2 = kp.sh; }   // 盾の側の肩 (原画では隠れている) = 手前の肩の写し
    const nearR = id === 'fr' || id === 'br', R: Part[] = left ? ['arm_u', 'arm_l'] : ['arm_u', 'weapon', 'arm_l'], Lh: Part[] = left ? ['weapon', 'arm2_u', 'arm2_l'] : ['arm2_u', 'arm2_l', 'shield'], near = nearR ? R : Lh, far = nearR ? [...Lh].reverse() : left ? ['arm_l', 'arm_u'] as Part[] : ['weapon', 'arm_l', 'arm_u'] as Part[];
    let order: Part[] = id === 'fr' ? base : front ? ['quiver', 'cape', 'hair', ...far, 'leg_b', 'leg_f', 'torso', 'head', ...near] : [...far, 'leg_f', 'leg_b', 'torso', 'cape', ...near, 'head', 'hair', 'quiver']; order = [...order, 'extra' as Part].filter((p, i, a) => L[p] && a.indexOf(p) === i);
    const piv: Partial<Record<Part, Pt>> = { arm_u: k.sh, arm_l: k.el, weapon: k.grip, arm2_u: k.sh2, arm2_l: k.el2, shield: k.shield }, layers: View['layers'] = {}; for (const p of order) layers[p] = new Layer(p, L[p]!, piv[p] ?? [0, 0]);
    out[id] = { id, front, mirror: id === 'fl' || id === 'bl', equipFlip: eq, order, layers, kp: k, m: eq ? -1 : 1, ax };
  }
  return out;
}
export function restDiff(f: Figure) { const o = newImg(f.w, f.h); for (const p of baseOrder(f)) f.parts[p]?.d.forEach((v, i) => { if (v) o.d[i] = v; }); let n = 0; o.d.forEach((v, i) => { if (v !== f.native.d[i]) n++; }); return n; }
