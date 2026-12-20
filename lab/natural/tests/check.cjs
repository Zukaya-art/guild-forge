// 比較プレビューの自動チェック (Playwright + Chromium)。 npm test
//   node tests/check.cjs [dist/index.html]
// ※ ここで確かめるのは「仕組みが意図どおりに動いているか」(同期・接地の固定・位相合わせ・階段の足場・UI) まで。
//   見た目が自然かどうかは、実機で人が見て判断する (自動テストの合格は自然さの証明ではない)。
const { chromium, devices } = require('playwright');
const path = require('path');
const fs = require('fs');
const file = 'file://' + path.resolve(__dirname, '..', process.argv[2] || 'dist/index.html');
const results = []; let failed = 0;
const ok = (name, cond, info = '') => { results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`); if (!cond) failed++; };
const note = (name, info) => results.push(`INFO  ${name}  — ${info}`);

async function open(browser, ctxOpts) {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(file);
  await page.waitForFunction(() => window.__nat && document.body.classList.contains('ready'), null, { timeout: 30000 });
  await page.waitForTimeout(500);
  return { page, errors, ctx };
}

/** 一時停止して step 秒刻みで sec 秒シミュレーションし、各刻みの状態を返す */
const trace = (page, sec, step = 1 / 60) => page.evaluate(({ sec, step }) => {
  const h = __nat; h.opts.paused = true; const out = [];
  for (let t = 0; t < sec; t += step) { h.sim(step, step); out.push(h.state()); }
  return out;
}, { sec, step });

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  {
    const { page, errors, ctx } = await open(browser, { viewport: { width: 900, height: 600 } });
    const s0 = await page.evaluate(() => __nat.state());
    ok('起動: 3 体 (A/B/C) が同じ位置に並ぶ', s0.walkers.length === 3 && new Set(s0.walkers.map((w) => w.p.toFixed(3))).size === 1, s0.walkers.map((w) => `${w.m}@${w.p.toFixed(2)}`).join(' '));

    // ---- 平地の往復 (40 秒)
    await page.evaluate(() => { __nat.opts.paused = true; __nat.setTerrain('flat'); });
    const tr = await trace(page, 40);
    const mid = tr.filter((s) => s.walkers.every((w) => w.state === 'walk'));
    const gap = Math.max(...mid.map((s) => Math.abs(s.walkers[1].p - s.walkers[0].p)));
    ok('同じ速度・同じ距離 (歩行中の A と B の位置差)', gap < 0.2, `最大 ${gap.toFixed(3)} マス (B/C は歩き始めの加速ぶん遅れる)`);
    const bc = Math.max(...tr.map((s) => Math.abs(s.walkers[1].p - s.walkers[2].p)));
    ok('B と C は完全に同じ動き (描き方だけが違う)', bc < 1e-9, `差 ${bc}`);
    const last = tr[tr.length - 1];
    ok('往復している (40 秒で 4 回以上出発)', last.trips >= 4, `出発回数 ${last.trips}`);
    const states = (m) => new Set(tr.map((s) => s.walkers.find((w) => w.m === m).state));
    ok('B: 歩き始め → 歩行 → 止まり → 方向転換', ['start', 'walk', 'stop', 'turn', 'idle'].every((k) => states('B').has(k)), [...states('B')].join(','));
    ok('A: 歩き始め・止まりのモーションなし (Vol.2 のまま)', !states('A').has('start') && !states('A').has('stop'), [...states('A')].join(','));
    // 止まり始めた瞬間の歩行の位相 = 0 (手前の脚が踵接地) になっているか
    const stopPh = [];
    for (let i = 1; i < tr.length; i++) { const a = tr[i - 1].walkers[1], b = tr[i].walkers[1]; if (a.state === 'walk' && b.state === 'stop') stopPh.push(a.phase); }
    const phErr = Math.max(...stopPh.map((p) => Math.min(p, 1 - p)));
    ok('止まる位置に合わせた位相合わせ (止まり始めは踵接地)', stopPh.length >= 3 && phErr < 0.03, `誤差 ${phErr.toFixed(3)} 周期 (${stopPh.length} 回)`);
    // 歩き始め: 足が 1 歩目を踏み出す (start → walk のコマ 0)
    const slides = last.walkers.map((w) => `${w.m} ${w.maxSlide.toFixed(2)}px`);
    ok('接地中の足がワールドで動かない (B/C, 骨格データで計測)', last.walkers[1].maxSlide < 1.5 && last.walkers[2].maxSlide < 1.5, slides.join(' / '));
    note('A の接地足のずれ (参考)', `${last.walkers[0].maxSlide.toFixed(2)}px (Vol.2 の設計値。方向転換の直後を含む)`);
    const ch = last.walkers.map((w) => w.changes);
    ok('コマが進む (距離駆動)', ch.every((c) => c > 100), ch.join(' / '));

    // ---- 4 方向
    const views = {};
    for (const v of ['fr', 'fl', 'br', 'bl']) {
      await page.evaluate((v) => { __nat.setView(v); __nat.resetCourse(); }, v);
      await page.evaluate(() => { __nat.opts.paused = false; });
      await page.waitForFunction(() => { const s = __nat.state(); return s.yawDone; }, null, { timeout: 15000 });
      await page.evaluate(() => { __nat.opts.paused = true; for (let i = 0; i < 260; i++) __nat.sim(1 / 60, 1 / 60); });
      views[v] = await page.evaluate(() => __nat.state().walkers.map((w) => w.view + ':' + w.dir));
    }
    ok('4 方向の切り替え (往路の向き = 選んだ向き)', Object.entries(views).every(([v, ws]) => ws.every((x) => x === v + ':1')), JSON.stringify(views));

    // ---- 階段
    await page.evaluate(() => { __nat.setView('fr'); __nat.setTerrain('stairs'); });
    const ts = await trace(page, 52);
    const animsB = new Set(ts.map((s) => s.walkers[1].anim));
    ok('B/C: 階段専用のモーション (上り・下り)', animsB.has('stairs_up') && animsB.has('stairs_down'), [...animsB].join(','));
    let jump = 0; for (let i = 1; i < ts.length; i++) for (let k = 0; k < 3; k++) jump = Math.max(jump, Math.abs(ts[i].walkers[k].y - ts[i - 1].walkers[k].y));
    ok('高さの瞬間移動なし', jump < 0.03, `1/60 秒あたり最大 ${jump.toFixed(4)}`);
    const topY = Math.max(...ts.map((s) => s.walkers[1].y));
    ok('上の段 (一段高い石畳) に上がる', Math.abs(topY - 0.5) < 0.02, `最高 ${topY.toFixed(3)}`);
    // 足跡が階段の踏み面の中央付近にあるか (段の奥行 12px の中で、踵が手前の縁から 2.75px)
    const fp = ts[ts.length - 1].footprints;
    const onStair = (m) => fp.filter((f) => f.m === m && ((f.x > 7 && f.x < 8) || (f.x > 10 && f.x < 11)));
    const offs = (m) => onStair(m).map((f) => { const edge = f.x < 9 ? 7 : 11; const a = Math.abs(f.x - edge) * 48; return a % 12; });
    const bad = (m) => offs(m).filter((o) => !(o > 0.5 && o < 6.5)).length;
    ok('B/C: 足が段の踏み面に乗る (段鼻・蹴上げを踏まない)', onStair('B').length >= 4 && bad('B') === 0 && bad('C') === 0, `B ${offs('B').map((o) => o.toFixed(1)).join(',')}`);
    note('A の階段の足跡 (参考: 段を意識していない)', offs('A').map((o) => o.toFixed(1)).join(',') || 'なし');
    const sl = ts[ts.length - 1].walkers.map((w) => `${w.m} ${w.maxSlide.toFixed(2)}`);
    ok('階段でも接地足が動かない (B/C)', ts[ts.length - 1].walkers[1].maxSlide < 2.5, sl.join(' / ') + ' px (階段の入口の 1 歩は歩幅を 10→12px に合わせる)');

    // ---- 走る
    await page.evaluate(() => { __nat.setTerrain('flat'); __nat.setRun(true); });
    const trR = await trace(page, 10);
    ok('走りモーション (B/C)', trR.some((s) => s.walkers[1].anim === 'run'));
    const vmax = Math.max(...trR.slice(1).map((s, i) => Math.abs(s.walkers[1].p - trR[i].walkers[1].p) * 60));
    ok('走ると速くなる', vmax > 1.4, `${vmax.toFixed(2)} マス/秒`);
    await page.evaluate(() => __nat.setRun(false));

    // ---- 一時停止とコマ送り
    await page.evaluate(() => { __nat.resetCourse(); __nat.opts.paused = true; for (let i = 0; i < 180; i++) __nat.sim(1 / 60, 1 / 60); });
    const f0 = await page.evaluate(() => __nat.state().walkers[1]);
    await page.waitForTimeout(300);
    const f1 = await page.evaluate(() => __nat.state().walkers[1]);
    ok('一時停止', f0.p === f1.p && f0.frame === f1.frame);
    await page.click('#tStep'); await page.waitForTimeout(200);
    const f2 = await page.evaluate(() => __nat.state().walkers[1]);
    const dfr = (f2.frame - f1.frame + 12) % 12;
    ok('コマ送り (B が 1 コマ進む)', f2.p !== f1.p && dfr <= 1, `コマ ${f1.frame}→${f2.frame}`);

    // ---- 表示
    await page.evaluate(() => { __nat.opts.skel = true; __nat.opts.com = true; __nat.setMode('2d'); __nat.opts.paused = false; });
    await page.waitForTimeout(500);
    const px2d = await page.evaluate(() => { const c = document.getElementById('view2d'); const g = c.getContext('2d'); const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 12) if (d[i] > 200 && d[i + 1] > 200 && d[i + 2] < 120) n++; return { n, vis: getComputedStyle(c).display }; });
    ok('2D 表示 (骨格・重心つき)', px2d.vis === 'block' && px2d.n > 0, `黄色系の点 ${px2d.n}`);
    await page.screenshot({ path: path.resolve(__dirname, '..', 'screenshots', 'test_2d.png') });
    await page.evaluate(() => { __nat.setMode('3d'); });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.resolve(__dirname, '..', 'screenshots', 'test_3d.png') });
    ok('HD-2D 表示に戻る', await page.evaluate(() => getComputedStyle(document.getElementById('view')).display === 'block'));

    // ---- 自動デモ
    await page.evaluate(() => { __nat.opts.skel = false; __nat.opts.com = false; __nat.startDemo(); __nat.opts.paused = true; for (let i = 0; i < 60 * 90; i++) __nat.sim(1 / 60, 1 / 60); });
    const dm = await page.evaluate(() => __nat.state());
    ok('自動デモ (向き・地形・表示が順に切り替わる)', dm.trips >= 8, `出発 ${dm.trips} 回, 現在 ${dm.view}/${dm.terrain}/${dm.mode}`);
    await page.evaluate(() => { __nat.stopDemo(); });

    ok('エラーなし (デスクトップ)', errors.length === 0, errors.slice(0, 3).join(' | '));
    await ctx.close();
  }
  // ---------------- スマートフォン (iPhone 13 相当)
  {
    const { page, errors, ctx } = await open(browser, { ...devices['iPhone 13'] });
    await page.waitForTimeout(8000);
    const st = await page.evaluate(() => document.getElementById('stats').textContent);
    note('スマホ相当の表示 (SwiftShader = CPU 描画なので FPS は実機より低い)', st);
    await page.screenshot({ path: path.resolve(__dirname, '..', 'screenshots', 'test_phone.png') });
    await page.tap('#tMode'); await page.waitForTimeout(800);
    ok('スマホ: タップで 2D 表示に切り替え', await page.evaluate(() => __nat.state().mode === '2d'));
    await page.screenshot({ path: path.resolve(__dirname, '..', 'screenshots', 'test_phone_2d.png') });
    ok('エラーなし (スマホ)', errors.length === 0, errors.slice(0, 3).join(' | '));
    await ctx.close();
  }
  // ---------------- 素材の自動計測 (Python の書き出し時に作った metrics.json)
  {
    const m = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'assets', 'metrics.json'), 'utf8'));
    for (const k of ['A', 'B', 'C']) {
      const e = Object.entries(m[k]);
      const off = e.reduce((a, [, v]) => a + v.offPalette, 0);
      const slide = Math.max(...e.filter(([, v]) => v.slidePx !== null).map(([, v]) => v.slidePx));
      ok(`素材 ${k}: 元絵のパレット以外の色なし`, off === 0, `${off} 色`);
      ok(`素材 ${k}: 画素での足滑り ≤ 1px (立脚中, 全方向・全動作)`, slide <= 1.0, `最大 ${slide}px`);
      // 関節の破綻: 脚だけを描いた画像で、1 本の脚が 1 つの塊になっているか (方式 A は元のリグの腰当ての破片が脚レイヤーに残っているので参考値)
      const pieces = Math.max(...e.map(([, v]) => v.legPieces || 0)), stray = Math.max(...e.map(([, v]) => v.legStray || 0));
      if (k === 'A') note('素材 A: 脚レイヤーの塊の数 (参考)', `${pieces} (うち 3px 以下の破片 ${stray}: 腰当ての画素。合成すると胴に隠れる)`);
      else ok(`素材 ${k}: 脚が切れない (どのコマでも 1 本の脚 = 1 つの塊)`, pieces === 1 && stray === 0, `塊 ${pieces}, 破片 ${stray}`);
    }
    note('書き出し時間 (秒, 4 方向 × 全動作)', JSON.stringify(m._renderSeconds));
  }
  await browser.close();
  const out = results.join('\n') + `\n\n${results.filter((r) => r.startsWith('PASS')).length} passed, ${failed} failed`;
  console.log(out);
  fs.writeFileSync(path.resolve(__dirname, 'last_result.txt'), out + '\n');
  process.exit(failed ? 1 : 0);
})();
