// 全工程を一括実行: 原画 → 分割 → 骨格 → 4 方向 → 動作 → 書き出し。工程ごとの自動処理時間と容量を測る
//   node tools/run.mjs [id,...]
import { mkdirSync, writeFileSync, statSync, rmSync } from 'node:fs'; import { deflateSync, crc32 } from 'node:zlib'; import { join } from 'node:path';
import { loadCore, loadAll, writePng, characters, readPng, sourceOf, profiles, ROOT } from './load.mjs';
const C = await loadCore(), ids = process.argv[2]?.split(','), pr = profiles(), rep = {};
function writeIndexed(file, w, h, d, pal) {
  const raw = Buffer.alloc((w + 1) * h); for (let y = 0; y < h; y++) Buffer.from(d.buffer, d.byteOffset + y * w, w).copy(raw, y * (w + 1) + 1);
  const ch = (t, b) => { const o = Buffer.alloc(b.length + 12); o.writeUInt32BE(b.length); o.write(t, 4); b.copy(o, 8); o.writeUInt32BE(crc32(o.subarray(4, 8 + b.length)), 8 + b.length); return o; }, ih = Buffer.alloc(13); ih.writeUInt32BE(w); ih.writeUInt32BE(h, 4); ih.set([8, 3, 0, 0, 0], 8);
  writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', ih), ch('PLTE', Buffer.from(pal.flatMap((c) => [c & 255, (c >> 8) & 255, (c >> 16) & 255]))), ch('tRNS', Buffer.from([0])), ch('IDAT', deflateSync(raw, { level: 9 })), ch('IEND', Buffer.alloc(0))]));
}
loadAll(C, ['01_swordsman'])[0].sets.walk.frame('fr', 'walk', 0);   // JIT の暖機 (初回だけ遅い分を測らない)
for (const c of characters()) {
  if (ids && !ids.includes(c.id)) continue; const T = (f) => { const t = performance.now(), r = f(); return [r, Math.round((performance.now() - t) * 10) / 10]; };
  const [src, tRead] = T(() => readPng(sourceOf(c))), back = c.back && readPng(join(ROOT, 'source', c.back)), r = C.buildChar(c, src, back), [views, tViews] = T(() => C.buildViews(r.char));
  const [frames, tFrames] = T(() => { const o = []; for (const s of ['walk', 'guard']) { const m = new C.CharMotion(r.char, C.resolve(c.profiles[s], pr), views); r[s] = m; for (const v of C.VIEWS) for (const a of C.ANIMS) for (let i = 0; i < m.info[a].frames; i++) o.push([`${s}_${v}`, `${s}/${v}/${a}/${i}`, m.frame(v, a, i)]); } return o; });
  const [at, tPack] = T(() => C.packAtlas(frames)), dir = join(ROOT, 'assets', c.id); rmSync(dir, { recursive: true, force: true }); mkdirSync(join(dir, 'parts'), { recursive: true });
  let png = 0; const [, tWrite] = T(() => { at.pages.forEach((p, i) => { const n = Object.keys(at.frames).find((k) => at.frames[k].page === i).split('/').slice(0, 2).join('_'), f = join(dir, `sheet_${n}.png`); p.name = `sheet_${n}.png`; writeIndexed(f, p.w, p.h, p.d, at.palette); png += statSync(f).size; }); });
  writePng(join(dir, 'native.png'), r.char.w, r.char.h, r.char.native.d); if (back) { const b = C.ingest(back, c.ingest).native; mkdirSync(join(ROOT, 'assets/originals'), { recursive: true }); writePng(join(ROOT, 'assets/originals', c.id + '_back_native.png'), b.w, b.h, b.d); } let filled = 0, area = 0, pb = 0; for (const [p, im] of Object.entries(r.char.parts)) { const f = join(dir, 'parts', p + '.png'); writePng(f, im.w, im.h, im.d); pb += statSync(f).size; filled += r.char.filled[p].reduce((a, v) => a + v, 0); area += im.d.reduce((a, v) => a + (v ? 1 : 0), 0); }
  const info = (m) => Object.fromEntries(Object.entries(m.info).map(([k, v]) => [k, v]));
  writeFileSync(join(dir, 'atlas.json'), JSON.stringify({ schema: 'guildforge.atlas/1', id: c.id, cell: [C.CW, C.CH], anchor: [C.AX, C.SOLE], pages: at.pages.map((p) => ({ file: p.name, w: p.w, h: p.h })), anims: { walk: info(r.walk), guard: info(r.guard) }, frames: Object.fromEntries(Object.entries(at.frames).map(([k, f]) => [k, [f.page, f.x, f.y, f.w, f.h, f.ox, f.oy]])) }));
  writeFileSync(join(dir, 'rig.json'), JSON.stringify({ schema: 'guildforge.rig/1', id: c.id, size: [r.char.w, r.char.h], kit: c.kit, joints: r.char.kp, order: C.orderOf(c.edits), parts: Object.keys(r.char.parts), palette: r.ing.palette.map((v) => '#' + [v & 255, (v >> 8) & 255, (v >> 16) & 255].map((x) => x.toString(16).padStart(2, '0')).join('')) }, null, 1));
  let bad = 0; for (const [, k, im] of frames) { const u = C.unpack(at, k, C.CW, C.CH); for (let i = 0; i < u.length; i++) if (u[i] !== im.d[i]) bad++; }
  const pix = at.pages.reduce((a, p) => a + p.w * p.h, 0), full = frames.length * C.CW * C.CH * 4, old = frames.length * 128 * 88 * 4, big = Math.max(...at.pages.map((p) => p.w * p.h));
  rep[c.id] = { name: c.name, native: [r.char.w, r.char.h], colors: at.palette.length - 1, frames: frames.length, unique: at.unique, ms: { 読込: tRead, 取込と復元: +r.ms.ingest.toFixed(1), 分割と関節: +r.ms.segment.toFixed(1), 補完: +r.ms.complete.toFixed(1), '4方向': tViews, 動作生成: tFrames, 詰め込み: tPack, 書き出し: tWrite }, inferredPx: filled, partPx: area, bytes: { 従来方式RGBA_128x88: old, 同じ枠のままRGBA: full, 余白削減RGBA: pix * 4, 余白削減と色番号: pix + 1024, 最大ページ: big, PNG: png, パーツPNG: pb, パーツのメモリ: Object.keys(r.char.parts).length * r.char.w * r.char.h * 4 * 65 }, unpackDiff: bad, restDiff: C.restDiff(r.char) };
  const R = rep[c.id]; console.log(c.id, `${R.frames}コマ (重複除き ${R.unique})`, `自動 ${Object.values(R.ms).reduce((a, b) => a + b, 0).toFixed(0)}ms`, JSON.stringify(R.ms), `メモリ ${(old / 2 ** 20).toFixed(1)}MB → RGBA ${(pix * 4 / 2 ** 20).toFixed(2)} → 色番号 ${(pix / 2 ** 20).toFixed(2)}MB`, `PNG ${(png / 1024).toFixed(0)}KB`, `推測 ${filled}px/${area}`, `復元差 ${bad} 原画差 ${R.restDiff}`);
}
if (!ids) writeFileSync(join(ROOT, 'assets/report.json'), JSON.stringify(rep, null, 1));
