// エンジン (TypeScript) を Node で読み込む + PNG の読み書き (外部ライブラリなし)
import { build } from 'esbuild';
import { deflateSync, inflateSync, crc32 } from 'node:zlib';
import { readFileSync, readdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export async function loadEngine() {
  const r = await build({ stdin: { contents: "export * from './rig'; export * from './gait'; export * from './legs'; export * from './pose'; export * from './profile'; export * from './motion';", resolveDir: join(ROOT, 'engine'), loader: 'ts' }, bundle: true, write: false, format: 'esm', target: 'es2022' });
  const f = join(mkdtempSync(join(tmpdir(), 'engine-')), 'engine.mjs'); writeFileSync(f, r.outputFiles[0].text);
  const E = await import(pathToFileURL(f).href);
  const rig = E.loadRig(JSON.parse(readFileSync(join(ROOT, 'assets/rig.json'), 'utf8')));
  const profiles = {};
  for (const n of readdirSync(join(ROOT, 'profiles'))) if (n.endsWith('.json') && n !== 'parameters.json') { const p = JSON.parse(readFileSync(join(ROOT, 'profiles', n), 'utf8')); profiles[p.id] = p; }
  return { E, rig, profiles, set: (id, patch) => new E.MotionSet(rig, E.merge(E.resolve(id, profiles), patch)) };
}
export function writePng(file, w, h, d32) {
  const raw = Buffer.alloc((w * 4 + 1) * h), src = Buffer.from(d32.buffer, d32.byteOffset, d32.byteLength);
  for (let y = 0; y < h; y++) src.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  const chunk = (t, b) => { const o = Buffer.alloc(b.length + 12); o.writeUInt32BE(b.length); o.write(t, 4); b.copy(o, 8); o.writeUInt32BE(crc32(o.subarray(4, 8 + b.length)), 8 + b.length); return o; };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w); ih.writeUInt32BE(h, 4); ih.set([8, 6, 0, 0, 0], 8);
  writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]));
}
export function readPng(file) {
  const b = readFileSync(file); let p = 8, w = 0, h = 0; const id = [];
  while (p < b.length) { const n = b.readUInt32BE(p), t = b.toString('latin1', p + 4, p + 8), d = b.subarray(p + 8, p + 8 + n); if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); if (d[8] !== 8 || d[9] !== 6 || d[12]) throw new Error('RGBA8 のみ対応'); } if (t === 'IDAT') id.push(d); p += n + 12; }
  const r = inflateSync(Buffer.concat(id)), o = Buffer.alloc(w * h * 4), S = w * 4;
  for (let y = 0; y < h; y++) { const f = r[y * (S + 1)]; for (let x = 0; x < S; x++) {
    const a = x >= 4 ? o[y * S + x - 4] : 0, u = y ? o[(y - 1) * S + x] : 0, c = x >= 4 && y ? o[(y - 1) * S + x - 4] : 0; let q = 0;
    if (f === 1) q = a; else if (f === 2) q = u; else if (f === 3) q = (a + u) >> 1; else if (f === 4) { const e = a + u - c, pa = Math.abs(e - a), pb = Math.abs(e - u), pc = Math.abs(e - c); q = pa <= pb && pa <= pc ? a : pb <= pc ? u : c; }
    o[y * S + x] = r[y * (S + 1) + 1 + x] + q; } }
  return { w, h, d: new Uint32Array(o.buffer, o.byteOffset, w * h) };
}
