// 走り続けられる検証コース。x 方向に 16 マスで繰り返す。ビルド時に pipeline の map.ts の代わりに読み込ませ、
// 地形の生成 (pipeline/src/terrain.ts) は変更せずに使う。
import type { Obstacle, Tile, Kind } from '../../pipeline/src/map';
export type { Kind, Obstacle, Tile };
export const LV = 0.5, W = 16, H = 48;
const G = 'g'.repeat(16), rows: string[] = Array(H).fill(G); const put = (z: number, s: string) => { rows[z] = s; };
put(3, 'gTgggTggggTggTgg'); put(5, 'ggTggggTggggTggg'); put(8, 'WWWWWggBWWWWWBgg'); put(9, 'gggcggggggTggggg'); put(11, 'gTggggggTggggcTg'); put(12, 'ggggRggggggggggg'); put(13, 'wwwwwbbwwwwwwwww');
put(15, 'gggggggggTgggggg'); for (const z of [17, 18, 19]) put(z, 's'.repeat(16)); for (const z of [22, 23, 24]) put(z, 'ggggssssggggssss'); put(26, 'gggggggggggRgggg'); put(33, 'ggRggggggggggggg'); put(38, 'ggggggggRggggggg');
const make = (c: string, x: number, z: number): Tile => { const t = (kind: Kind, h = 0, obstacle: Obstacle = null, wallTop = false): Tile => ({ x, z, kind, h, obstacle, wallTop }); return c === 's' ? t('stone') : c === 'T' ? t('grass', 0, 'tree') : c === 'R' ? t('grass', 0, 'rock') : c === 'c' ? t('grass', 0, 'crate') : c === 'W' ? t('wall', 5, null, true) : c === 'B' ? t('wall', 3) : c === 'w' ? t('water', -1) : c === 'b' ? t('bridge') : t('grass'); };
export const tiles: Tile[][] = rows.map((r, z) => [...r].map((c, x) => make(c, x, z)));
export const tileAt = (x: number, z: number): Tile | null => (z < 0 || z >= H ? null : tiles[z][((x % W) + W) % W]);
export const topY = (t: Tile) => t.h * LV;
export const standable = (t: Tile | null) => !!t && t.kind !== 'water' && t.kind !== 'wall' && !t.obstacle;
export const surfaceY = (x: number, z: number): number => { const t = tileAt(Math.floor(x), Math.floor(z)); return t ? topY(t) : 0; };
/** キャラクターが走る z と、夜に灯る街灯の x (いま走っている道のすぐ奥に 1 列だけ置き、手前でキャラクターを隠さない) */
export const LANES = { grass: 28.1, stone: 18.1, mix: 23.1 } as const; export type Lane = keyof typeof LANES;
export const LAMPS: [number][] = [[3], [11]];
