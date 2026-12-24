// TypeScript エンジン (driver: vol3) が Vol.3 の B.png と同じ画素を出すか
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { loadEngine, readPng, ROOT } from './load.mjs';
export async function parity(L) {
  const { set, E } = L ?? await loadEngine(); const B = set('B_vol3');
  const at = readPng(join(ROOT, '../natural/assets/B.png')), meta = JSON.parse(readFileSync(join(ROOT, '../natural/assets/natural.json'), 'utf8')).methods.B;
  let frames = 0, badF = 0, badPx = 0, total = 0; const list = []; let sk = 0;
  for (const v of E.VIEWS) for (const a of E.ANIMS) for (let i = 0; i < meta.anims[a].frames; i++) {
    if (B.info[a].frames !== meta.anims[a].frames) throw new Error('frames ' + a);
    const im = B.frame(v, a, i), r = meta.rows[v][a] + Math.floor(i / 12), c = i % 12; let n = 0; frames++;
    for (let y = 0; y < 88; y++) for (let x = 0; x < 128; x++) { const q = at.d[(r * 88 + y) * at.w + c * 128 + x], p = im.d[y * 128 + x]; if (p) total++; if ((q >>> 24 ? q : 0) !== p) n++; }
    if (n) { badF++; badPx += n; list.push(`${v}/${a}/${i}:${n}`); }
    const s = B.skel(v, a, i), t = meta.anims[a].skel[v][i];
    for (const l of ['leg_f', 'leg_b']) for (const k of ['hip', 'knee', 'ankle', 'toe']) for (const j of [0, 1]) sk = Math.max(sk, Math.abs(s.legs[l][k][j] - t.legs[l][k][j]));
  }
  return { frames, badF, badPx, total, skel: sk, list };
}
if (process.argv[1].endsWith('parity.mjs')) console.log(await parity());
