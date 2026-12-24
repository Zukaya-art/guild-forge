// 工程 13: ゲーム用素材の書き出し。余白を切り落とし、同じ絵は 1 枚にまとめ、(向き × 動作の組) ごとのページに詰める
import type { Img } from '../../armed/engine/rig';
export interface Placed { page: number; x: number; y: number; w: number; h: number; ox: number; oy: number }
export interface Atlas { pages: { w: number; h: number; d: Uint8Array }[]; frames: Record<string, Placed>; palette: number[]; unique: number; total: number }
/** 共通の余白の切り落とし + 重複の統合 + 棚詰め。画素は 1 バイト (色番号) で持つ */
export function packAtlas(frames: [string, string, Img][]): Atlas {   // [ページ名, コマ名, 絵]
  const pal = [0], idx = new Map([[0, 0]]), seen = new Map<string, Placed>(), out: Atlas = { pages: [], frames: {}, palette: pal, unique: 0, total: frames.length }, by = new Map<string, { k: string; w: number; h: number; ox: number; oy: number; d: Uint8Array; hash: string }[]>();
  for (const [pg, k, im] of frames) {
    let x0 = im.w, y0 = im.h, x1 = -1, y1 = -1; for (let i = 0; i < im.d.length; i++) if (im.d[i]) { const x = i % im.w, y = (i / im.w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const w = x1 - x0 + 1, h = y1 - y0 + 1, d = new Uint8Array(w * h); let H = 2166136261; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = im.d[(y + y0) * im.w + x + x0]; let n = idx.get(c); if (n === undefined) { n = pal.length; idx.set(c, n); pal.push(c); } d[y * w + x] = n; H = Math.imul(H ^ n, 16777619); }
    let a = by.get(pg); if (!a) by.set(pg, (a = [])); a.push({ k, w, h, ox: x0, oy: y0, d, hash: `${pg}/${w}x${h}/${H}` });
  }
  if (pal.length > 256) throw new Error('色が 256 を超えました');
  for (const list of by.values()) {
    const uniq = new Map<string, (typeof list)[0]>(); for (const f of list) { const o = uniq.get(f.hash); if (!o || o.d.some((v, i) => v !== f.d[i])) uniq.set(o ? f.hash + f.k : f.hash, f); }
    const U = [...uniq.values()].sort((a, b) => b.h - a.h || b.w - a.w), area = U.reduce((a, f) => a + (f.w + 1) * (f.h + 1), 0); let best: { W: number; H: number; pos: [number, number][] } | null = null;
    for (let W = 64; W <= 2048; W += 4) { if (W < U[0].w + 1 || W * W * 4 < area || W * W > area * 5) continue; let x = 0, y = 0, rh = 0; const pos: [number, number][] = []; for (const f of U) { if (x + f.w + 1 > W) { x = 0; y += rh; rh = 0; } pos.push([x, y]); x += f.w + 1; rh = Math.max(rh, f.h + 1); } const H = Math.ceil((y + rh) / 4) * 4; if (!best || W * H < best.W * best.H) best = { W, H, pos }; }
    const { W, H, pos } = best!, d = new Uint8Array(W * H), page = out.pages.length; out.pages.push({ w: W, h: H, d }); out.unique += U.length;
    U.forEach((f, i) => { const [px, py] = pos[i]; for (let y = 0; y < f.h; y++) d.set(f.d.subarray(y * f.w, (y + 1) * f.w), (py + y) * W + px); seen.set(f.hash, { page, x: px, y: py, w: f.w, h: f.h, ox: 0, oy: 0 }); });
    for (const f of list) out.frames[f.k] = { ...seen.get(f.hash)!, ox: f.ox, oy: f.oy };
  }
  return out;
}
/** 書き出したページからコマを復元 (ゲーム側の読み込みと同じ手順。検証用) */
export function unpack(a: Atlas, k: string, w: number, h: number): Uint32Array { const f = a.frames[k], p = a.pages[f.page], o = new Uint32Array(w * h); for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) o[(y + f.oy) * w + x + f.ox] = a.palette[p.d[(f.y + y) * p.w + f.x + x]]; return o; }
