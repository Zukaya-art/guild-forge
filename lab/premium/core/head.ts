// 頭: 原画の頭を基に、表情・視線・まばたき・傾き・髪の遅れを画素単位で描き分ける (画像の回転はしない)
import { hex, W, type Buf } from './raster'; import type { Face, Pose } from './pose'; import type { Img } from './relief'; import type { V } from './space'; import { ID } from './knight';
type E = [number, number, string]; const row = (y: number, x: number, s: string): E[] => s.split(' ').map((c, i) => [x + i, y, c]);
const brow: E[] = [...row(20, 46, '2c1f21 1b1618 1b1618 1b1618 624239'), ...row(20, 52, '624239 1b1618 1b1618'), [50, 21, 'dcac78']];
const FACE: Record<Face, E[]> = {
  calm: [], focus: brow,
  grit: [...brow, ...row(25, 49, '906654 f9f7f4 f9f7f4'), ...row(24, 49, 'dcac78 a16f56 a16f56')],
  shout: [...brow, ...row(24, 49, 'dcac78 764d3e 8c312f 764d3e'), ...row(25, 49, 'a16f56 8c312f ba4c40 906654')],
  pain: [...row(20, 47, 'dcac78 624239 543935'), ...row(21, 47, '2c1f21 1b1618 dcac78'), ...row(22, 47, 'fce4c9 2c1f21 1b1618'), ...row(20, 53, '3b2a29 dcac78'), ...row(21, 52, '3b2a29 1b1618 f0cc92'), ...row(22, 53, 'dcac78'), ...row(24, 50, '764d3e 764d3e'), ...row(25, 50, '8c312f f9f7f4')],
};
const HALF: E[] = [...row(20, 47, 'dcac78 a16f56 906654'), ...row(20, 53, '906654 dcac78'), ...row(21, 47, '2c1f21 1b1618 1b1618'), ...row(21, 53, '1b1618 dcac78')];
const SHUT: E[] = [...row(20, 47, 'e7bc82 e7bc82 dcac78'), ...row(20, 53, 'e7bc82 dcac78'), ...row(21, 47, 'fce4c9 fce4c9 fce4c9'), ...row(21, 53, 'fce4c9 f0cc92'), ...row(22, 47, '543935 1b1618 1b1618'), ...row(22, 53, '1b1618 dcac78')];
const LOOK: Record<number, E[]> = { 1: [...row(21, 47, 'f9f7f4 f9f7f4 1d1e3b'), ...row(21, 53, 'f9f7f4 3c447e'), [48, 22, 'fce4c9'], [50, 22, '5a6bb0'], [53, 22, 'fce4c9']], [-1]: [...row(21, 47, '1d1e3b 2d3262 f9f7f4'), [47, 22, '5a6bb0'], [49, 22, 'fce4c9']] };
export function headImage(im: Img, p: Pose): Uint32Array { const d = im.d.slice(), put = (e: E[]) => { for (const [x, y, c] of e) d[y * im.w + x] = hex(c); }; const lk = Math.max(-1, Math.min(1, Math.round(p.look))); if (lk && LOOK[lk]) put(LOOK[lk]); put(FACE[p.face]); if (p.lids >= 0.75) put(SHUT); else if (p.lids >= 0.3) put(HALF); return d; }
export function drawHead(im: Img, px: Uint32Array, b: Buf, o: V, p: Pose): void {
  const d = headImage(im, p), drop = p.head[1] + p.chest[1] * 0.6, cut = drop > 26 ? [6, 12, 15] : drop > 13 ? [6, 12] : drop > 6 ? [6] : []; // うつむくと頭頂側の行が詰まる
  for (let y = 0; y < im.h; y++) { if (cut.includes(y)) continue; const up = cut.filter((c) => c > y).length, sway = Math.round((p.tilt * (27 - y)) / 27) + (y < 18 ? Math.round((p.hair * (18 - y)) / 18) : 0);
    for (let x = 0; x < im.w; x++) { const c = d[y * im.w + x]; if (!c) continue; const back = y >= 14 && x < 40 ? Math.round(p.hair * 0.6) : 0, X = x - 49 + o[0] + sway + (y >= 18 ? back : 0), Y = y - 28 + o[1] + up, i = Y * W + X; if (X < 0 || X >= W || Y < 0 || b.z[i] > o[2] + 8) continue; px[i] = c; b.id[i] = ID.head; b.z[i] = o[2]; } }
}
