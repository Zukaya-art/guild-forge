// 自動チェック: npm test  (エンジン → ブラウザ)。合格は「仕組みが意図どおり」の確認であり、自然に見えることの証明ではない
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { ROOT } from '../tools/load.mjs';
import { run } from './engine.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const PART = process.argv[2];
if (!PART) {   // 5 つに分けて同時に実行し、結果をまとめる
  const run1 = (p) => new Promise((done) => { let o = ''; const t0 = Date.now(); const c = spawn(process.execPath, [fileURLToPath(import.meta.url), p]); c.stdout.on('data', (d) => { o += d; }); c.stderr.on('data', (d) => { o += d; }); c.on('close', (code) => done({ p: `${p} ${Math.round((Date.now() - t0) / 1000)}秒`, o: o.trim(), code })); });
  const rs = await Promise.all(['engine', 'motion', 'ui', 'phone', 'small'].map(run1)), all = rs.map((r) => `[${r.p}]\n${r.o}`).join('\n\n');
  const n = (k) => all.split('\n').filter((l) => l.startsWith(k)).length, bad = n('FAIL') + rs.filter((r) => r.code && !/^FAIL/m.test(r.o)).length;
  const out = `${all}\n\n${n('PASS')} passed, ${bad} failed`; console.log(out); writeFileSync(join(ROOT, 'tests/last_result.txt'), out + '\n'); process.exit(bad ? 1 : 0);
}
const res = []; let failed = 0;
const ok = (n, c, i = '') => { res.push(`${c ? 'PASS' : 'FAIL'}  ${n}${i ? '  — ' + i : ''}`); if (!c) failed++; };
const note = (n, i) => res.push(`INFO  ${n}  — ${i}`);
const finish = () => { console.log(res.join('\n')); process.exit(failed ? 1 : 0); };
if (PART === 'engine') { await run(ok, note); finish(); }
const file = 'file://' + join(ROOT, 'dist/index.html'), shot = (n) => join(ROOT, 'screenshots', n);
const br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
async function open(o) {
  const c = await br.newContext(o), p = await c.newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.goto(file); await p.waitForFunction(() => window.__nat && document.body.classList.contains('ready'), null, { timeout: 30000 }); return { c, p, errs };
}
const trace = (p, sec) => p.evaluate((sec) => { __nat.opts.paused = true; const o = []; for (let t = 0; t < sec; t += 1 / 60) { __nat.sim(1 / 60, 1 / 60); o.push(__nat.state()); } return o; }, sec);
const W = (s, m) => s.walkers.find((w) => w.m === m);
if (PART === 'motion') {
  const { c, p, errs } = await open({ viewport: { width: 1000, height: 680 } });
  const tr = await trace(p, 40), last = tr.at(-1), mid = tr.filter((s) => s.walkers.every((w) => w.state === 'walk'));
  ok('4 体 (A/B/D/E) が同じ速度・同じ距離で往復', last.trips >= 4 && Math.max(...mid.map((s) => Math.max(...s.walkers.map((w) => w.p)) - Math.min(...s.walkers.map((w) => w.p)))) < 0.25, `出発 ${last.trips} 回, 位置の差 最大 ${Math.max(...mid.map((s) => Math.max(...s.walkers.map((w) => w.p)) - Math.min(...s.walkers.map((w) => w.p)))).toFixed(3)} マス`);
  for (const m of ['B', 'D', 'E']) ok(`${m}: 待機 → 歩き始め → 歩行 → 止まり → 方向転換`, ['idle', 'start', 'walk', 'stop', 'turn'].every((k) => tr.some((s) => W(s, m).state === k)));
  ok('接地中の足がワールドで動かない (B/D/E)', ['B', 'D', 'E'].every((m) => W(last, m).maxSlide < 1), ['A', 'B', 'D', 'E'].map((m) => `${m} ${W(last, m).maxSlide.toFixed(2)}px`).join(' / '));
  let jp = 0; for (let i = 1; i < tr.length; i++) for (const m of ['D', 'E']) jp = Math.max(jp, Math.abs(W(tr[i], m).p - W(tr[i - 1], m).p) * 48); ok('位置の瞬間移動なし (歩き始め・止まりを含む)', jp < 0.9, `1/60 秒で最大 ${jp.toFixed(2)}px`);
  for (const v of ['fr', 'fl', 'br', 'bl']) { await p.evaluate((v) => { __nat.setView(v); __nat.resetCourse(); __nat.opts.paused = true; }, v); await p.waitForFunction(() => __nat.state().yawDone, null, { timeout: 20000 }); await p.evaluate(() => __nat.sim(3)); await p.waitForTimeout(300); const s = await p.evaluate(() => __nat.state()); ok(`向き ${v}: 4 体とも同じ向き`, s.walkers.every((w) => w.view === v)); }
  await p.evaluate(() => { __nat.setView('fr'); __nat.setTerrain('stairs'); });
  const ts = await trace(p, 52); let jy = 0; for (let i = 1; i < ts.length; i++) for (const m of ['D', 'E']) jy = Math.max(jy, Math.abs(W(ts[i], m).y - W(ts[i - 1], m).y));
  ok('階段: D/E も専用モーションで上り下り、高さが飛ばない', ['stairs_up', 'stairs_down'].every((a) => ['D', 'E'].every((m) => ts.some((s) => W(s, m).anim === a))) && jy < 0.01, `1/60 秒で最大 ${jy.toFixed(3)}`);
  for (const m of ['D', 'E']) { const o = ts.at(-1).footprints.filter((f) => f.m === m && ((f.x > 7 && f.x < 8) || (f.x > 10 && f.x < 11))).map((f) => Math.abs(f.x - (f.x < 9 ? 7 : 11)) * 48).map((a) => (a >= 36 ? 3 : a % 12));   // 一番上の段は石畳と同じ高さなので、どこに乗ってもよい
    ok(`階段: ${m} の足が踏み面に乗る`, o.length >= 4 && o.every((x) => x > 0.5 && x < 6.5), o.map((x) => x.toFixed(1)).join(',')); }
  ok('階段: 接地足のずれが B より悪化しない (入口・出口を含む)', ['D', 'E'].every((m) => W(ts.at(-1), m).maxSlide <= W(ts.at(-1), 'B').maxSlide), ['B', 'D', 'E'].map((m) => `${m} ${W(ts.at(-1), m).maxSlide.toFixed(2)}px`).join(' / '));
  ok('エラーなし (動きの確認中)', errs.length === 0, errs.slice(0, 2).join(' | ')); await c.close();
}
if (PART === 'ui') {
  const { c, p, errs } = await open({ viewport: { width: 1000, height: 680 } });
  await p.evaluate(() => { __nat.setTerrain('flat'); __nat.opts.paused = true; __nat.sim(3); });
  await p.click('#tabTune');
  const px = () => p.evaluate(() => { const w = __nat.walkers[2], s = __nat.sets.D; let h = 0; for (let i = 0; i < 12; i++) for (const c of s.frame('fr', 'walk', i).d) h = (h * 31 + c) >>> 0; return { h, p: w.p }; });
  const slide = (id, v) => p.evaluate(([id, v]) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, [id, v]);
  const a0 = await px(); let prev = a0.h, moved = true; const names = [];
  for (const [k, v] of [['arm.swing', 15], ['weapon.sway', 14], ['shield.sway', 5], ['body.bob', 2.2], ['gait.cadence', 3.3], ['body.lean', 14], ['cloth.capeSway', 5]]) { await slide('q:' + k, v); const q = await px(); if (q.h === prev) { moved = false; names.push(k); } prev = q.h; }
  ok('調整: 必須 7 項目すべてで絵がすぐ変わる', moved, names.join(',') || '腕・剣・盾・上下動・歩調・前傾・マント');
  const gm = await p.evaluate(() => __nat.genMs); ok('調整: 反映が 1 コマ (16ms) 以内', gm < 16, `${gm.toFixed(1)}ms`);
  ok('調整: 歩いている位置は変わらない', (await px()).p === a0.p);
  const spd = await p.evaluate(() => ({ s: __nat.sets.D.speed, st: __nat.sets.D.p.gait.stride })); ok('調整: 歩調を変えても「同じ速度」なら歩幅が自動で合う', Math.abs(spd.s - 26.4) < 1e-6 && Math.abs(spd.st - 8) < 0.01, `歩幅 ${spd.st.toFixed(2)}px`);
  await p.waitForTimeout(400); await p.screenshot({ path: shot('test_tune.png') });
  await p.click('#bJson'); const js = await p.inputValue('#jText'), J = JSON.parse(js);
  ok('JSON 出力: 単独で使える完全な設定', J.schema === 'guildforge.motion-profile/1' && J.arm.swing === 15 && !('extends' in J) && J.gait.stride === 8);
  await p.click('#jClose'); await p.click('#bReset'); ok('初期値へのリセット', (await px()).h === a0.h);
  await p.click('#bJson'); await p.fill('#jText', js); await p.click('#jLoad'); ok('JSON の読み込み (出力した内容に戻る)', (await px()).h === prev);
  await p.click('#bJson'); await p.fill('#jText', '{"schema":"x"}'); await p.click('#jLoad'); ok('壊れた JSON は理由を出して拒否', (await p.textContent('#jMsg')).includes('schema') && (await px()).h === prev); await p.click('#jClose');
  await p.reload(); await p.waitForFunction(() => window.__nat); ok('再読み込みしても調整値が残る', (await px()).h === prev);
  await p.click('#tabTune'); await p.click('#bReset'); await p.selectOption('#preset', 'draft_heavy_knight'); ok('職業の試案を読み込める', (await p.evaluate(() => __nat.sets.D.p.body.weight)) === 2.2); await p.click('#bReset');
  await p.click('#tabView'); await p.click('#tSame'); const own = await trace(p, 0.1); void own; await p.evaluate(() => __nat.tuner.setValue('gait.stride', 12)); ok('「同じ速度」を切ると歩調 × 歩幅が速度になる', Math.abs((await p.evaluate(() => __nat.sets.D.speed)) - 30) < 1e-6); await p.evaluate(() => __nat.tuner.reset('D')); await p.click('#tSame');
  // 表示
  await p.click('#tabPlay'); await p.evaluate(() => { __nat.opts.paused = true; __nat.sim(3); __nat.refresh(); });
  const q0 = W(await p.evaluate(() => __nat.state()), 'D'); await p.waitForTimeout(300); const q1 = W(await p.evaluate(() => __nat.state()), 'D'); ok('一時停止', q0.p === q1.p);
  await p.click('#tStep'); await p.waitForTimeout(300); const q2 = W(await p.evaluate(() => __nat.state()), 'D'); ok('コマ送り (D が 1 コマ進む)', (q2.frame - q1.frame + q1.frames) % q1.frames === 1, `${q1.frame} → ${q2.frame}`);
  await p.click('#tSolo'); ok('個別表示', await p.evaluate(() => Object.values(__nat.opts.show).filter(Boolean).length === 1)); await p.click('#sE'); ok('個別表示の切り替え', await p.evaluate(() => __nat.opts.show.E && !__nat.opts.show.D)); await p.click('#tSolo');
  await p.click('#tMode'); await p.evaluate(() => { __nat.opts.skel = __nat.opts.com = __nat.opts.contact = true; }); await p.waitForTimeout(400); await p.screenshot({ path: shot('test_2d_skeleton.png') });
  ok('2D 表示・骨格/重心/接地点', await p.evaluate(() => { const c = document.getElementById('view2d'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let a = 0, b = 0; for (let i = 0; i < d.length; i += 4) { if (d[i] === 0x7d && d[i + 1] === 255 && d[i + 2] === 0x8a) a++; if (d[i] === 80 && d[i + 1] === 220 && d[i + 2] === 255) b++; } return a > 20 && b > 20; }));
  await p.click('#tMode'); await p.evaluate(() => { __nat.opts.skel = __nat.opts.com = __nat.opts.contact = false; __nat.startDemo(); __nat.opts.paused = true; for (let i = 0; i < 60 * 80; i++) __nat.sim(1 / 60, 1 / 60); }); const dm = await p.evaluate(() => __nat.state()); ok('自動デモが進む', dm.trips >= 8, `${dm.view}/${dm.terrain}/${dm.mode}`);
  await p.evaluate(() => { __nat.stopDemo(); __nat.setSolo(null); __nat.setMode('3d'); __nat.setView('fr'); __nat.setTerrain('stairs'); __nat.sim(6.2); }); await p.waitForTimeout(4000); await p.screenshot({ path: shot('test_stairs.png') });
  ok('エラーなし (デスクトップ)', errs.length === 0, errs.slice(0, 2).join(' | ')); await c.close();
}
if (PART === 'phone' || PART === 'small') for (const [name, vp] of [['iPhone 13', { ...devices['iPhone 13'] }], ['幅 360px', { ...devices['Galaxy S9+'], viewport: { width: 360, height: 640 } }]].filter(([n]) => (n === 'iPhone 13') === (PART === 'phone'))) {
  const { c, p, errs } = await open(vp), tag = PART;
  await p.evaluate(() => { __nat.sim(3); }); await p.waitForTimeout(4000); await p.screenshot({ path: shot(`test_${tag}.png`) });
  const bad = []; for (const t of ['Play', 'View', 'Tune']) { await p.tap('#tab' + t); bad.push(...await p.evaluate(() => [...document.querySelectorAll('.page.on button, .page.on select, .tabs button')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.height < 40 || r.width < 40 || r.right > innerWidth + 1); }).map((e) => e.id))); }
  ok(`${name}: 横はみ出しなし・ボタンが 40px 以上`, bad.length === 0 && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), bad.join(','));
  const vis = await p.evaluate(() => { const h = innerHeight - document.getElementById('panel').offsetHeight; return Math.round((100 * h) / innerHeight); }); ok(`${name}: 調整中もキャラが見える (画面の 45% 以上)`, vis >= 45, `${vis}%`);
  const b = await (await p.$('[id="q:weapon.sway"]')).boundingBox(); await p.touchscreen.tap(b.x + b.width * 0.8, b.y + b.height / 2); ok(`${name}: スライダーをタップで調整`, (await p.evaluate(() => __nat.sets.D.p.weapon.sway)) > 10);
  await p.waitForTimeout(1500); await p.screenshot({ path: shot(`test_${tag}_tune.png`) });
  ok(`${name}: エラーなし`, errs.length === 0, errs.slice(0, 2).join(' | ')); await c.close();
}
await br.close();
finish();
