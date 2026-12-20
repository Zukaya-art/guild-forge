// ブラウザ実機相当の自動チェック (Playwright + Chromium)。 npm test
//   node tests/check.cjs [dist/index.html]
const { chromium, devices } = require('playwright');
const path = require('path');
const file = 'file://' + path.resolve(__dirname, '..', process.argv[2] || 'dist/index.html');
const results = []; let failed = 0;
const ok = (name, cond, info = '') => { results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`); if (!cond) failed++; };

async function open(browser, ctxOpts) {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(file);
  await page.waitForFunction(() => window.__hd2d && window.__hd2dStats, null, { timeout: 30000 });
  return { page, errors, ctx };
}

/** 画面のスクリーンショットから、指定色に近いピクセル数を数える */
async function countColor(page, rect, rgb, tol = 40) {
  const buf = await page.screenshot({ clip: rect });
  return page.evaluate(async ({ b64, rgb, tol }) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data;
    let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - rgb[0]) < tol && Math.abs(d[i + 1] - rgb[1]) < tol && Math.abs(d[i + 2] - rgb[2]) < tol) n++;
    return n;
  }, { b64: buf.toString('base64'), rgb, tol });
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  // ---------------- デスクトップ
  {
    const { page, errors, ctx } = await open(browser, { viewport: { width: 800, height: 560 } });
    const st = await page.evaluate(() => window.__hd2dStats);
    ok('起動・WebGL描画', st.calls > 5 && st.tris > 1000, `DC ${st.calls}, Tri ${st.tris}`);

    // 4方向の絵: カメラ yaw 45° でキャラの 4 向き → 4 種類の絵
    const views = await page.evaluate(() => {
      const h = __hd2d, p = h.player; const out = {};
      for (const f of [[0, 1], [1, 0], [0, -1], [-1, 0]]) { p.facing = f; out[f.join(',')] = p.chooseView(Math.PI / 4); }
      return out;
    });
    ok('向き→4方向の絵', new Set(Object.values(views)).size === 4, JSON.stringify(views));
    // カメラを回すと同じ向きでも絵が変わる (向き +x 固定で yaw を 4 方向)
    const camViews = await page.evaluate(() => { const p = __hd2d.player; p.facing = [1, 0]; return [0, 1, 2, 3].map((k) => p.chooseView(Math.PI / 4 + k * Math.PI / 2)); });
    ok('カメラ回転→絵が切り替わる', new Set(camViews).size === 4, camViews.join(' '));

    // 左向きは右向きの単純反転ではない (アトラスの fl と 反転した fr を比較)
    const diff = await page.evaluate(async () => {
      const img = __hd2d.player.tex.image; const c = document.createElement('canvas'); c.width = 128; c.height = 88; const g = c.getContext('2d');
      const grab = (row, flip) => { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 128, 88); if (flip) g.setTransform(-1, 0, 0, 1, 128, 0); g.drawImage(img, 0, row * 88, 128, 88, 0, 0, 128, 88); return g.getImageData(0, 0, 128, 88).data; };
      const fr = grab(0, true), fl = grab(6, false); let n = 0, tot = 0;
      for (let i = 3; i < fr.length; i += 4) { if (fr[i] > 0 || fl[i] > 0) tot++; if (fr[i] !== fl[i] || fr[i - 1] !== fl[i - 1] || fr[i - 3] !== fl[i - 3]) n++; }
      return { n, tot };
    });
    ok('FL ≠ 反転FR (剣は常に右手)', diff.n > diff.tot * 0.15, `${diff.n}/${diff.tot} px が異なる`);

    // 経路探索: 水・壁・障害物は不可、階段は横から入れない
    const pf = await page.evaluate(() => {
      const h = __hd2d; return {
        water: h.findPath([3, 10], [4, 8]), wall: h.findPath([3, 10], [3, 4]), tree: h.findPath([3, 10], [5, 10]),
        stairSide: h.findPath([7, 6], [8, 6]), rampart: h.findPath([3, 10], [10, 1]),
      };
    });
    ok('水には入れない', pf.water === null); ok('壁には入れない', pf.wall === null); ok('木のマスには入れない', pf.tree === null);
    ok('階段は横から入れない (回り込む)', pf.stairSide && pf.stairSide.length > 2, JSON.stringify(pf.stairSide));
    ok('城壁上(高さ4段)まで経路あり', !!pf.rampart && pf.rampart.some(([x, z]) => x === 8 && z === 6) && pf.rampart.some(([x, z]) => x === 10 && z === 3), `${pf.rampart && pf.rampart.length} マス`);

    // 移動: 決定的シミュレーションで階段・段差を登り切る
    const mv = await page.evaluate(() => {
      const h = __hd2d, p = h.player; h.opts.paused = true;
      h.teleport(3, 10); h.commandMove(10, 1);
      const ys = []; let stairYs = [];
      for (let i = 0; i < 1200 && p.state !== 'idle'; i++) { h.sim(1 / 30); ys.push(p.pos.y); const t = [Math.floor(p.pos.x), Math.floor(p.pos.z)]; if (t[0] === 8 && t[1] === 6) stairYs.push(p.pos.y); }
      let maxJump = 0; for (let i = 1; i < ys.length; i++) maxJump = Math.max(maxJump, Math.abs(ys[i] - ys[i - 1]));
      h.opts.paused = false;
      return { tile: p.tile, y: p.pos.y, maxJump, stairMin: Math.min(...stairYs), stairMax: Math.max(...stairYs), n: stairYs.length };
    });
    ok('タップ移動で城壁上に到着', mv.tile[0] === 10 && mv.tile[1] === 1 && Math.abs(mv.y - 2) < 1e-6, `tile ${mv.tile} y ${mv.y}`);
    ok('階段で高さが連続的に変化', mv.n > 5 && mv.stairMin < 0.2 && mv.stairMax > 0.8, `stair y ${mv.stairMin.toFixed(2)}→${mv.stairMax.toFixed(2)}`);
    ok('高さの瞬間移動がない', mv.maxJump < 0.12, `1/30秒あたり最大 ${mv.maxJump.toFixed(3)}`);

    await page.reload(); await page.waitForFunction(() => window.__hd2d && window.__hd2dStats);
    // 歩行同期: 1マス進むあいだのコマ送り数 = 画面移動px / (歩幅10px/4)
    const ws = await page.evaluate(() => {
      const h = __hd2d, p = h.player; h.opts.paused = true; h.opts.newWalk = true; p.oldWalk = false;
      h.teleport(2, 7); h.commandMove(6, 7); h.sim(0.4);
      let frames = 0; const x0 = p.pos.x;
      p.onFrame = (c, a) => { if (a === 'walk') frames++; };
      while (p.pos.x - x0 < 2 && p.state === 'walk') h.sim(1 / 60);
      const dist = p.pos.x - x0; const n = frames; h.sim(5); h.opts.paused = false;
      return { frames: n, dist };
    });
    const expect = ws.dist * Math.hypot(Math.cos(Math.PI / 4), Math.sin(Math.PI / 4) * Math.sin(35 * Math.PI / 180)) * 48 / 2.5;
    ok('改良歩行: 移動距離とコマ送りが一致 (足滑りなし)', Math.abs(ws.frames - expect) <= 1.01, `${ws.dist.toFixed(2)}マスで ${ws.frames}コマ (理論値 ${expect.toFixed(1)})`);
    await page.reload(); await page.waitForFunction(() => window.__hd2d && window.__hd2dStats);

    // 遮蔽シルエット: 崩れた壁の裏 (2,4) に立つと、壁越しに水色のディザが見える
    await page.evaluate(() => { const h = __hd2d; h.opts.post = false; h.setZoom(3); h.teleport(2, 4); h.setFollow(true); });
    await page.waitForTimeout(1500);
    const pp = await page.evaluate(() => __hd2d.tileScreen(2, 4));
    const rect = { x: Math.max(0, pp.x - 70), y: Math.max(0, pp.y - 150), width: 140, height: 160 };
    const silOn = await countColor(page, rect, [127, 208, 255], 30);
    await page.evaluate(() => { __hd2d.player.sil.visible = false; }); await page.waitForTimeout(300);
    const silOff = await countColor(page, rect, [127, 208, 255], 30);
    await page.evaluate(() => { __hd2d.player.sil.visible = true; });
    ok('壁の裏でシルエット表示', silOn > 150 && silOn > silOff * 4, `シルエット色 ${silOn}px (非表示時 ${silOff}px)`);
    

    // 影: 壁の陰に入るとキャラも暗くなる
    const sv = await page.evaluate(async () => { const h = __hd2d; h.teleport(4, 4); await new Promise((r) => setTimeout(r, 800)); const a = h.player.uSunVis.value; h.teleport(9, 7); await new Promise((r) => setTimeout(r, 800)); return [a, h.player.uSunVis.value]; });
    ok('日陰判定 (壁の陰 / 日なた)', sv[0] < 0.3 && sv[1] > 0.9, `陰 ${sv[0].toFixed(2)} / 日なた ${sv[1].toFixed(2)}`);

    // 戦闘: 接近→攻撃→被弾→反撃
    const cb = await page.evaluate(async () => {
      const h = __hd2d; h.teleport(8, 6); const e0 = h.enemy.hp, p0 = h.player.hp;
      await h.commandAttack(); await new Promise((r) => setTimeout(r, 400));
      return { e0, e1: h.enemy.hp, p0, p1: h.player.hp, tile: h.player.tile, facing: h.player.facing };
    });
    ok('接近して攻撃 (敵HP減少)', cb.e1 < cb.e0 && cb.tile[0] === 8 && cb.tile[1] === 4, `敵 ${cb.e0}→${cb.e1}, 位置 ${cb.tile}`);
    ok('攻撃方向を向く', cb.facing[0] === 0 && cb.facing[1] === -1, JSON.stringify(cb.facing));
    ok('敵の反撃 (自分HP減少)', cb.p1 < cb.p0, `${cb.p0}→${cb.p1}`);
    const ko = await page.evaluate(async () => {
      const h = __hd2d; h.enemy.hp = 1; h.player.hp = h.player.maxHp; await h.commandAttack(); const s = h.enemy.state, a = h.enemy.anim;
      await new Promise((r) => setTimeout(r, 3400)); return { s, a, after: h.enemy.state, hp: h.enemy.hp };
    });
    ok('敵KO→復活', ko.s === 'ko' && ko.a === 'ko' && ko.after === 'idle' && ko.hp > 100, JSON.stringify(ko));

    // 4方向攻撃 (カメラ固定) で 4 種類の絵で攻撃している
    const a4 = await page.evaluate(async () => {
      const h = __hd2d; h.teleport(8, 6); h.player.hp = h.player.maxHp; h.enemy.hp = 999; h.enemy.maxHp = 999;
      const seen = new Set(); const orig = h.player.onFrame;
      h.player.onFrame = (c, a, f) => { if (a === 'attack' && f === 3) seen.add(c.view); orig(c, a, f); };
      await h.runAttack4(); h.player.onFrame = orig; return [...seen];
    });
    ok('4方向から攻撃 (fr/fl/br/bl すべて)', a4.length === 4, a4.join(' '));

    // トグル全部押す
    for (const id of ['tWalk', 'tShadow', 'tLight', 'tTime', 'tTime', 'tTime', 'tGrid', 'tSlow', 'tPost', 'tRes', 'bRotL', 'bRotR', 'bZoomIn', 'bZoomOut', 'bFollow']) await page.click('#' + id);
    await page.waitForTimeout(800);
    ok('全トグル操作でエラーなし', errors.length === 0, errors.slice(0, 3).join(' | '));
    await ctx.close();
  }
  // ---------------- スマホ (iPhone 13 エミュレーション: タッチ)
  {
    const { page, errors, ctx } = await open(browser, { ...devices['iPhone 13'] });
    await page.evaluate(() => { __hd2d.opts.post = false; });
    const y0 = await page.evaluate(() => __hd2d.yawNow());
    await page.tap('#bRotR'); await page.waitForFunction(() => Math.abs(__hd2d.yawNow() - Math.PI * 0.75) < 1e-6, null, { timeout: 20000 }).catch(() => {});
    const y1 = await page.evaluate(() => __hd2d.yawNow());
    ok('スマホ: 回転ボタン (90°)', Math.abs(y1 - y0 - Math.PI / 2) < 1e-3, `${(y0 * 180 / Math.PI).toFixed(0)}° → ${(y1 * 180 / Math.PI).toFixed(0)}°`);
    await page.tap('#bRotL'); await page.waitForFunction(() => Math.abs(__hd2d.yawNow() - Math.PI * 0.25) < 1e-6, null, { timeout: 20000 }).catch(() => {}); await page.waitForTimeout(1500);
    const sp = await page.evaluate(() => __hd2d.tileScreen(4, 10));
    await page.touchscreen.tap(sp.x, sp.y);
    await page.waitForTimeout(1500);
    const s = await page.evaluate(() => __hd2d.state());
    ok('スマホ: マスをタップで移動開始', s.player.state === 'walk' || (s.player.tile[0] !== 3 || s.player.tile[1] !== 10), `state ${s.player.state} tile ${s.player.tile}`);
    const st = await page.evaluate(() => window.__hd2dStats);
    ok('スマホ: 高解像度描画 (devicePixelRatio 3)', st.w === 390 * 3, `${st.w}×${st.h}`);
    ok('スマホ: エラーなし', errors.length === 0, errors.slice(0, 3).join(' | '));
    await ctx.close();
  }
  await browser.close();
  console.log(results.join('\n'));
  console.log(failed ? `\n${failed} 件失敗` : `\n全 ${results.length} 件 PASS`);
  process.exit(failed ? 1 : 0);
})();
