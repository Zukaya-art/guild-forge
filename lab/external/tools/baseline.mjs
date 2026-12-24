// 初回結果: Vol.4 の工程 (lab/pipeline/core) を 1 行も変えず、人の修正もゼロで外部原画に適用した記録
import { writeFileSync } from 'node:fs'; import { loadCore, readPng, writePng, profiles } from '../../pipeline/tools/load.mjs';
const C = await loadCore(), R = new URL('../', import.meta.url).pathname, pr = profiles(), log = {}, S = 5;
const A = [['k1_royal_knight', { weapon: 'sword', shield: true, cape: true, hair: false, quiver: false, robe: false }, 'sword_walk', 'E_guard_v2'], ['m1_sorceress', { weapon: 'staff', shield: false, cape: true, hair: true, quiver: false, robe: true }, 'staff_walk', 'staff_guard']];
const COL = [0, 0xffff7dc7, 0xffee6143, 0xff48718a, 0xff1c9fff, 0xffb6c42e, 0xff361de7, 0xffa5d6ff, 0xffb6fffd, 0xffccafff, 0xff99ed80, 0xffffffff, 0xff00b038, 0xfff0c94c, 0xffff00ff].map((v) => v >>> 0);
for (const [id, kit, w, g] of A) {
  const src = readPng(R + `source/${id}.png`), r = C.buildChar({ id, name: id, kit, edits: {} }, src), n = r.ing.native, L = r.seg.labels, W = n.w * S * 2, o = new Uint32Array(W * n.h * S).fill(0xff607860);
  for (let y = 0; y < n.h * S; y++) for (let x = 0; x < W; x++) { const k = ((y / S) | 0) * n.w + (((x / S) | 0) % n.w); if (n.d[k]) o[y * W + x] = x < n.w * S ? n.d[k] : COL[L[k]]; }
  for (const k of C.KPS) { const [x, y] = r.seg.kp[k]; for (let u = 0; u < 5; u++) for (let v = 0; v < 5; v++) o[(((y + .5) * S | 0) + u) * W + n.w * S + ((x + .5) * S | 0) + v] = 0xff000000; }
  writePng(R + `baseline/${id}_split.png`, W, n.h * S, o); log[id] = { cell: r.ing.cell, notes: r.ing.notes, native: [n.w, n.h], colors: r.ing.palette.length, kp: r.seg.kp, ms: r.ms, edits: 0 };
  const vw = C.buildViews(r.char), F = 3, fw = C.CW * F, fh = C.CH * F, q = new Uint32Array(fw * 4 * fh * 2).fill(0xff607860); [w, g].forEach((p, j) => { const m = new C.CharMotion(r.char, C.resolve(p, pr), vw); C.VIEWS.forEach((v, k) => { const im = m.frame(v, 'walk', 2); for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) { const c = im.d[((y / F) | 0) * C.CW + ((x / F) | 0)]; if (c) q[(y + j * fh) * fw * 4 + k * fw + x] = c; } }); }); writePng(R + `baseline/${id}_motion.png`, fw * 4, fh * 2, q);
}
writeFileSync(R + 'baseline/log.json', JSON.stringify(log, null, 1)); console.log(JSON.stringify(log));
