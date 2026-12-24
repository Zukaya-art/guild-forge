// 目視確認用: node tools/sheet.mjs out.png <ids|all> <set/anim,...> <views,> [scale] [every]
import { loadCore, loadAll, writePng } from './load.mjs';
const [out, ids, an, vs, sc = 3, ev = 2] = process.argv.slice(2), C = await loadCore(), S = +sc, chars = loadAll(C, ids === 'all' ? null : ids.split(','));
const rows = []; for (const c of chars) for (const a of an.split(',')) for (const v of vs.split(',')) { const [s, n] = a.split('/'), m = c.sets[s], N = m.info[n].frames, r = []; for (let i = 0; i < N; i += +ev) r.push(m.frame(v, n, i)); rows.push(r); }
const X0 = 22, X1 = 154, Y0 = 8, Y1 = 122, w = (X1 - X0) * S, h = (Y1 - Y0) * S, cols = Math.max(...rows.map((r) => r.length)), wrap = process.env.WRAP ? +process.env.WRAP : 1, W = w * cols * wrap, H = h * Math.ceil(rows.length / wrap), o = new Uint32Array(W * H).fill(0xff607860);
rows.forEach((r, j) => r.forEach((im, i) => { const ox = ((j % wrap) * cols + i) * w, oy = Math.floor(j / wrap) * h; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = im.d[(Y0 + ((y / S) | 0)) * C.CW + X0 + ((x / S) | 0)]; if (c) o[(oy + y) * W + ox + x] = c; else if (Y0 + ((y / S) | 0) === C.SOLE) o[(oy + y) * W + ox + x] = 0xff506850; } }));
writePng(out, W, H, o);
