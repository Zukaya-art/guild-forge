// D/E をスプライトアトラス (PNG) と再生データ (JSON) に焼き込む:  npm run bake
//   assets/{D,E}.png / assets/motion.json / assets/metrics.json。プロファイルを指定して別のものも焼ける: node tools/bake.mjs <id> [出力名]
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { loadEngine, writePng, ROOT } from './load.mjs';
import { measure, sway } from './measure.mjs';
import { parity } from './parity.mjs';
const L = await loadEngine(), { E, set } = L, arg = process.argv.slice(2), COLS = 12, CW = 128, CH = 88;
const jobs = arg[0] ? [[arg[1] ?? arg[0], arg[0]]] : [['D', 'D_march'], ['E', 'E_guard']];
const meta = { frameWidth: CW, frameHeight: CH, cols: COLS, note: 'コマ i は (i % cols, rows[視点][動作] + floor(i / cols))。anchor = 足元。adv = そのコマで前へ進む量 (ワールド px, 1 マス = 48)', anchor: { fr: [66.5, 81.5], br: [66.5, 81.5], fl: [61.5, 81.5], bl: [61.5, 81.5] }, characters: {} };
const metrics = { sway: {}, bakeMs: {} };
for (const [name, id] of jobs) {
  const t0 = performance.now(), s = set(id), rows = {}; let R = 0;
  for (const v of E.VIEWS) { rows[v] = {}; for (const a of E.ANIMS) { rows[v][a] = R; R += Math.ceil(s.info[a].frames / COLS); } }
  const W = COLS * CW, d = new Uint32Array(W * R * CH);
  for (const v of E.VIEWS) for (const a of E.ANIMS) for (let i = 0; i < s.info[a].frames; i++) { const im = s.frame(v, a, i).d, x0 = (i % COLS) * CW, y0 = (rows[v][a] + Math.floor(i / COLS)) * CH; for (let y = 0; y < CH; y++) d.set(im.subarray(y * CW, (y + 1) * CW), (y0 + y) * W + x0); }
  metrics.bakeMs[name] = Math.round(performance.now() - t0);
  writePng(join(ROOT, 'assets', name + '.png'), W, R * CH, d);
  meta.characters[name] = { profile: s.p, speedPx: s.speed, rows, anims: s.info };
  metrics[name] = measure(E, s); metrics.sway[name] = Object.fromEntries(E.VIEWS.map((v) => [v, sway(E, s, v)]));
  console.log(name, id, `${W}x${R * CH}`, metrics.bakeMs[name] + 'ms');
}
if (arg[0]) { writeFileSync(join(ROOT, "assets", jobs[0][0] + ".json"), JSON.stringify(meta)); process.exit(0); }
const B = set('B_vol3'); metrics.sway.B = Object.fromEntries(E.VIEWS.map((v) => [v, sway(E, B, v)]));
const p = await parity(L); delete p.list; metrics.parityB = p;
const round = (k, v) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v);
writeFileSync(join(ROOT, 'assets/motion.json'), JSON.stringify(meta, round)); writeFileSync(join(ROOT, 'assets/metrics.json'), JSON.stringify(metrics, null, 1));
console.log(JSON.stringify(metrics.sway, null, 0), p);
for (const c of ['D', 'E']) console.log(c, Object.entries(metrics[c]).filter(([, m]) => m.offPalette || m.legPieces > 1 || m.swordDetached || m.clipped || m.slidePx > 1).map(([k, m]) => k + JSON.stringify(m)).join('\n'));
