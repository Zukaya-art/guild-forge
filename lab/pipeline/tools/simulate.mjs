// 模擬操作: 「いちばん大きい間違いの真ん中を 1 回タップして正しいパーツを指定する」人をまねて、必要な操作の回数を数える。
//   node tools/simulate.mjs [--write]   --write で、得られたタップを characters/*.json の修正データとして保存する
import { writeFileSync } from 'node:fs'; import { join } from 'node:path'; import { loadCore, readPng, characters, sourceOf, ROOT } from './load.mjs'; import { score } from './score.mjs';
const C = await loadCore(), MAXT = 60, out = {};
for (const c of characters()) {
  if (c.id.startsWith('00')) continue;
  const g = C.ingest(readPng(sourceOf(c)), c.ingest), nat = g.native, ed = { ...c.edits, seeds: [] }, hist = [], auto = score(C, c, nat, C.segment(nat, c.kit).labels).acc;
  const toPart = (T, x, y) => (T === 'arm2' ? (c.kit.shield ? 'arm2_u' : Math.hypot(x - ed.kp.el2[0], y - ed.kp.el2[1]) && (x > ed.kp.el2[0] + 1) ? 'arm2_l' : 'arm2_u') : T);
  let best = null; const banned = new Set();
  for (let t = 0; t <= MAXT; t++) {
    const s = score(C, c, nat, C.segment(nat, c.kit, ed).labels); 
    if (best && s.acc < best.acc - 0.0005) { banned.add(ed.seeds.pop().join()); } else { best = s; hist.push(+(s.acc * 100).toFixed(1)); }
    if (best.acc >= 0.985) break;
    const by = {}; for (const [x, y, T] of best.wrong) (by[T] ??= []).push([x, y]);
    let pick = null;
    for (const [T, px] of Object.entries(by)) { const m = new Uint8Array(nat.w * nat.h); for (const [x, y] of px) m[y * nat.w + x] = 1; for (const comp of C.comps(m, nat.w, nat.h)) { let dp = null, dv = -1; for (const i of comp) { const x = i % nat.w, y = (i / nat.w) | 0; let r = 0; out: for (r = 1; r < 9; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (!m[(y + b) * nat.w + x + a]) break out; const v = r + (C.luma(nat.d[i]) > 60 ? 0.6 : 0); const p = toPart(T, x, y); if (v > dv && !banned.has([x, y, p].join())) { dv = v; dp = [x, y, p]; } } if (dp && (!pick || comp.length > pick.n)) pick = { n: comp.length, dp }; } }
    if (!pick || pick.n < 4) break; ed.seeds.push(pick.dp);
  }
  if (C.segment(nat, c.kit, ed) && score(C, c, nat, C.segment(nat, c.kit, ed).labels).acc < best.acc) ed.seeds.pop();   // 試していない最後の 1 回は数えない
  const at = (v) => { const i = hist.findIndex((h) => h >= v); return i < 0 ? null : i; };
  out[c.id] = { auto: +(auto * 100).toFixed(1), kpEdits: Object.keys(c.edits.kp ?? {}).length, afterKp: hist[0], taps: ed.seeds.length, final: hist.at(-1), tapsTo90: at(90), tapsTo95: at(95), tapsTo97: at(97), iou: best.iou, rejected: banned.size };
  console.log(c.id, JSON.stringify(out[c.id]));
  if (process.argv.includes('--write')) { c.edits = ed; writeFileSync(join(ROOT, 'characters', c.id + '.json'), JSON.stringify(c, null, 1).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)(,\s+"\w+")?\s+\]/g, (_, a, b, d) => `[${a}, ${b}${d ? d.replace(/\s+/, ' ') : ''}]`)); }
}
if (process.argv.includes('--write')) writeFileSync(join(ROOT, 'assets/edit_effort.json'), JSON.stringify(out, null, 1));
