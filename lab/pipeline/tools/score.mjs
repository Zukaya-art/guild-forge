// 分割の採点: 自動 (修正なし) と 修正後を、原画制作側の正解と比べる。正解はここでだけ読む
import { join } from 'node:path'; import { existsSync } from 'node:fs'; import { loadCore, readPng, writePng, characters, sourceOf, json, ROOT } from './load.mjs';
const MAP = { hair: 'hair', cape: 'cape', quiver: 'quiver', leg_b: 'leg_b', leg_f: 'leg_f', torso: 'torso', arm2: 'arm2', head: 'head', arm_u: 'arm_u', arm_l: 'arm_l', sword: 'weapon', shield: 'shield' };
export function align(a, b) { let best = [-1, 0, 0]; for (let dy = -8; dy <= 8; dy++) for (let dx = -8; dx <= 8; dx++) { let s = 0; for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) { const X = x + dx, Y = y + dy; if (b.d[y * b.w + x] && X >= 0 && Y >= 0 && X < a.w && Y < a.h && a.d[Y * a.w + X]) s++; } if (s > best[0]) best = [s, dx, dy]; } return best; }
export function score(C, c, nat, labels) {
  const tn = readPng(join(ROOT, `art/truth/${c.id}_native.png`)), names = json('art/truth/names.json'), tl = readPng(join(ROOT, `art/truth/${c.id}.png`)); for (let i = 0; i < tn.d.length; i++) if (tn.d[i] >>> 24 < 128) tn.d[i] = 0;
  const [, dx, dy] = align(nat, tn); let same = 0, n = 0, uni = 0, inter = 0, ce = 0; const per = {}, wrong = [];
  const cnt = (d) => d.reduce((a, v) => a + (v ? 1 : 0), 0);
  for (let y = 0; y < tn.h; y++) for (let x = 0; x < tn.w; x++) { const t = tn.d[y * tn.w + x], X = x + dx, Y = y + dy, a = X >= 0 && Y >= 0 && X < nat.w && Y < nat.h ? nat.d[Y * nat.w + X] : 0; if (t && a) inter++; if (!t || !a) continue; ce += C.cdist(t, a); const T = MAP[names[Math.round((tl.d[y * tn.w + x] & 255) / 20)]]; if (!T) continue; let P = C.PARTS[labels[Y * nat.w + X]]; if (P.startsWith('arm2')) P = 'arm2'; n++; per[T] ??= [0, 0, 0]; per[T][1]++; per[P] ??= [0, 0, 0]; per[P][2]++; if (P === T) { same++; per[T][0]++; } else wrong.push([X, Y, T]); }
  uni = cnt(tn.d) + cnt(nat.d) - inter; const iou = Object.fromEntries(Object.entries(per).map(([k, [a, b, d]]) => [k, +(a / (b + d - a)).toFixed(2)]));
  return { acc: same / n, alphaIoU: inter / uni, colorErr: ce / inter, iou, wrong };
}
const COL = [0, '#c77dff', '#4361ee', '#8d5524', '#ff9f1c', '#2ec4b6', '#e71d36', '#ffd6a5', '#fdffb6', '#ffafcc', '#80ed99', '#ffffff', '#38b000', '#4cc9f0', '#ff00ff'].map((s) => (s ? (parseInt(s.slice(1, 3), 16) | (parseInt(s.slice(3, 5), 16) << 8) | (parseInt(s.slice(5, 7), 16) << 16) | 0xff000000) >>> 0 : 0));
if (process.argv[1].endsWith('score.mjs')) {
  const C = await loadCore(), cs = characters(), S = 5, W = 92 * S, H = 84 * S, im = { w: W * cs.length, h: H * 3, d: new Uint32Array(W * cs.length * H * 3).fill(0xff607860) };
  cs.forEach((c, i) => {
    const t0 = performance.now(), g = C.ingest(readPng(sourceOf(c)), c.ingest), t1 = performance.now(), a = C.segment(g.native, c.kit), t2 = performance.now(), e = C.segment(g.native, c.kit, c.edits);
    console.log(c.id, `${g.native.w}x${g.native.h}`, g.notes.join(' / '), `${(t1 - t0) | 0}ms ${(t2 - t1) | 0}ms`);
    if (existsSync(join(ROOT, `art/truth/${c.id}.png`))) { const A = score(C, c, g.native, a.labels), B = score(C, c, g.native, e.labels); if (process.env.KP) console.log(JSON.stringify(a.kp)); console.log(`   外形IoU ${A.alphaIoU.toFixed(3)} 色差 ${A.colorErr.toFixed(1)}  分割 自動 ${(A.acc * 100).toFixed(1)}% → 修正後 ${(B.acc * 100).toFixed(1)}%`, JSON.stringify(B.iou)); }
    [null, a, e].forEach((s, r) => { for (let y = 0; y < g.native.h * S; y++) for (let x = 0; x < g.native.w * S; x++) { const k = ((y / S) | 0) * g.native.w + ((x / S) | 0); let v = g.native.d[k]; if (!v) continue; if (s) v = COL[s.labels[k]]; im.d[(r * H + y) * im.w + i * W + x] = v; } if (s) for (const k of C.KPS) { const [x, y] = s.kp[k]; for (let u = 0; u < 4; u++) for (let q = 0; q < 4; q++) im.d[(r * H + Math.round(y * S) + u) * im.w + i * W + Math.round(x * S) + q] = 0xff000000; } });
  });
  if (process.argv[2]) writePng(process.argv[2], im.w, im.h, im.d);
}
