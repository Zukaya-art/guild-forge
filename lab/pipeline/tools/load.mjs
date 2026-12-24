import { build } from 'esbuild'; import { mkdtempSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs'; import { join, dirname } from 'node:path'; import { tmpdir } from 'node:os'; import { fileURLToPath, pathToFileURL } from 'node:url'; import { inflateSync } from 'node:zlib';
export { writePng } from '../../armed/tools/load.mjs';
export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export async function loadCore() {
  const mods = readdirSync(join(ROOT, 'core')).filter((f) => f.endsWith('.ts')).map((f) => `export * from './${f.slice(0, -3)}';`).join('');
  const r = await build({ stdin: { contents: mods + "export { newImg, flipX } from '../../armed/engine/rig'; export { resolve, merge } from '../../armed/engine/profile';", resolveDir: join(ROOT, 'core'), loader: 'ts' }, bundle: true, write: false, format: 'esm', target: 'es2022' });
  const f = join(mkdtempSync(join(tmpdir(), 'pipe-')), 'core.mjs'); writeFileSync(f, r.outputFiles[0].text); return import(pathToFileURL(f).href);
}
/** RGB / RGBA / グレースケール (8bit) の PNG */
export function readPng(file) {
  const b = readFileSync(file); let p = 8, w = 0, h = 0, ct = 6; const id = [];
  while (p < b.length) { const n = b.readUInt32BE(p), t = b.toString('latin1', p + 4, p + 8), d = b.subarray(p + 8, p + 8 + n); if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ct = d[9]; if (d[8] !== 8 || d[12] || ![0, 2, 6].includes(ct)) throw new Error('8bit の RGB/RGBA/グレーのみ'); } if (t === 'IDAT') id.push(d); p += n + 12; }
  const B = ct === 6 ? 4 : ct === 2 ? 3 : 1, S = w * B, r = inflateSync(Buffer.concat(id)), o = Buffer.alloc(S * h), out = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) { const f = r[y * (S + 1)]; for (let x = 0; x < S; x++) { const a = x >= B ? o[y * S + x - B] : 0, u = y ? o[(y - 1) * S + x] : 0, c = x >= B && y ? o[(y - 1) * S + x - B] : 0; let q = 0; if (f === 1) q = a; else if (f === 2) q = u; else if (f === 3) q = (a + u) >> 1; else if (f === 4) { const e = a + u - c, pa = Math.abs(e - a), pb = Math.abs(e - u), pc = Math.abs(e - c); q = pa <= pb && pa <= pc ? a : pb <= pc ? u : c; } o[y * S + x] = r[y * (S + 1) + 1 + x] + q; } }
  for (let i = 0; i < w * h; i++) { const k = i * B, g = o[k]; out[i] = (g | ((B > 1 ? o[k + 1] : g) << 8) | ((B > 1 ? o[k + 2] : g) << 16) | ((B === 4 ? o[k + 3] : 255) << 24)) >>> 0; }
  return { w, h, d: out };
}
export const json = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
export const sourceOf = (c) => join(ROOT, 'source', c.source ?? `${c.id}.png`);
export function characters() { return existsSync(join(ROOT, 'characters')) ? readdirSync(join(ROOT, 'characters')).filter((f) => f.endsWith('.json')).sort().map((f) => json(`characters/${f}`)) : []; }
export function profiles() { const o = {}; for (const d of ['../armed/profiles', 'profiles']) for (const f of readdirSync(join(ROOT, d))) if (f.endsWith('.json') && f !== 'parameters.json') { const p = json(`${d}/${f}`); o[p.id] = p; } return o; }
export function loadAll(C, ids) { const pr = profiles(); return characters().filter((c) => !ids || ids.includes(c.id)).map((c) => { const back = c.back ? readPng(join(ROOT, 'source', c.back)) : undefined, r = C.buildChar(c, readPng(sourceOf(c)), back), views = C.buildViews(r.char); return { c, ...r, views, sets: { walk: new C.CharMotion(r.char, C.resolve(c.profiles.walk, pr), views), guard: new C.CharMotion(r.char, C.resolve(c.profiles.guard, pr), views) } }; }); }
