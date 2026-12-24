// 確認用: node tools/sheet.mjs out.png <動作> <視点,..> <プロファイル,..> [倍率] [コマ間隔]
import { loadEngine, writePng } from './load.mjs';
const [out, anim, views, ids, sc = '3', every = '1'] = process.argv.slice(2);
const L = await loadEngine(), S = +sc, X0 = 20, X1 = 106, Y0 = 10, Y1 = 86, w = X1 - X0, h = Y1 - Y0;
const rows = []; for (const v of views.split(',')) for (const id of ids.split(',')) { const m = L.set(id), r = []; for (let i = 0; i < m.info[anim].frames; i += +every) r.push(m.frame(v, anim, i)); rows.push(r); }
const cols = Math.max(...rows.map((r) => r.length)), W = cols * w * S, H = rows.length * h * S, d = new Uint32Array(W * H).fill(0xff406048);
rows.forEach((r, j) => r.forEach((im, i) => { for (let y = 0; y < h * S; y++) for (let x = 0; x < w * S; x++) { const c = im.d[(Y0 + Math.floor(y / S)) * im.w + X0 + Math.floor(x / S)]; if (c) d[(j * h * S + y) * W + i * w * S + x] = c; } }));
writePng(out, W, H, d);
