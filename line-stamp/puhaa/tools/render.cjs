// rig.js をヘッドレス Chromium で実行し、指定時刻の透過PNGを書き出す
// 使い方: node tools/render.cjs <出力dir> [時刻(秒),カンマ区切り | all]
const fs = require('fs'), path = require('path'), { chromium } = require('playwright');
(async () => {
  const root = path.join(__dirname, '..'), out = process.argv[2], sel = process.argv[3] || 'all';
  const meta = JSON.parse(fs.readFileSync(root + '/parts/parts.json')), src = {};
  for (const k in meta.parts) src[k] = 'data:image/png;base64,' + fs.readFileSync(`${root}/parts/${k}.png`, 'base64');
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch(), p = await b.newPage();
  await p.setContent('<canvas id=c></canvas>'); await p.addScriptTag({ path: root + '/rig.js' });
  const info = await p.evaluate(async ([m, s]) => { window.R = await PuhaaRig.Rig.load(m, k => s[k]); const c = document.getElementById('c'); c.width = PuhaaRig.STAGE.w; c.height = PuhaaRig.STAGE.h; window.X = c.getContext('2d'); return { f: PuhaaRig.FRAMES, fps: PuhaaRig.FPS }; }, [meta, src]);
  // 最終フレームは t=DURATION の静止ポーズと同一
  const times = sel === 'all' ? [...Array(info.f)].map((_, i) => i / info.fps) : sel.split(',').map(Number), log = [];
  for (let i = 0; i < times.length; i++) {
    const [url, pose] = await p.evaluate(t => { X.clearRect(0, 0, 1e4, 1e4); const s = R.draw(X, t); return [X.canvas.toDataURL('image/png'), s]; }, times[i]);
    fs.writeFileSync(`${out}/${String(i + 1).padStart(3, '0')}.png`, Buffer.from(url.split(',')[1], 'base64')); log.push(pose);
  }
  fs.writeFileSync(out + '/poses.json', JSON.stringify(log)); await b.close();
})();
