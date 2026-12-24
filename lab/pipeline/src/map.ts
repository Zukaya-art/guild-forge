// 12x12 の戦術マップ定義、高さ、通行判定、A* 経路探索。
// 高さは「段」(1段 = 0.5 ワールド単位) で持つ。
export const LV = 0.5;
export const W = 16, H = 13;

export type Kind = 'grass' | 'dirt' | 'stone' | 'wall' | 'water' | 'bridge' | 'stair';
export type Obstacle = 'tree' | 'rock' | 'crate' | null;
export interface Tile {
  x: number; z: number; kind: Kind; h: number; obstacle: Obstacle;
  stair?: { dx: number; dz: number; low: number; high: number };
  wallTop?: boolean;
}

// 比較用コース (16×13)。z=1,3,5,7,9,11 の 6 レーンに 1 体ずつ並べて同時に歩かせる。
//  x=0..6 平地 (土の道) / x=7 上り階段 (4 段, 1 段 6px) / x=8,9 一段高い石畳 / x=10 下り階段 / x=11.. 平地
//  g 草 / d 土 / S 階段 / l 一段高い石畳 / T 木 / R 岩
const TYPES = [
  'TggggggSllSggggT',
  'dddddddSllSddddd',
  'gggggggSllSggggg',
  'dddddddSllSddddd',
  'gggggggSllSggggg',
  'dddddddSllSddddd',
  'gggggggSllSggggg',
  'dddddddSllSddddd',
  'gggggggSllSggggg',
  'dddddddSllSddddd',
  'gggggggSllSggggg',
  'dddddddSllSddddd',
  'gRgggggSllSgggTg',
];
const STAIRS: Record<string, { dx: number; dz: number; low: number; high: number }> = {};
for (let z = 0; z < 13; z++) { STAIRS[`7,${z}`] = { dx: 1, dz: 0, low: 0, high: 1 }; STAIRS[`10,${z}`] = { dx: -1, dz: 0, low: 0, high: 1 }; }
const BROKEN: Record<string, number> = {};

export const tiles: Tile[][] = [];
for (let z = 0; z < H; z++) {
  const row: Tile[] = [];
  for (let x = 0; x < W; x++) {
    const ch = TYPES[z][x];
    let t: Tile;
    switch (ch) {
      case 'g': t = { x, z, kind: 'grass', h: 0, obstacle: null }; break;
      case 'T': t = { x, z, kind: 'grass', h: 0, obstacle: 'tree' }; break;
      case 'R': t = { x, z, kind: 'grass', h: 0, obstacle: 'rock' }; break;
      case 'm': t = { x, z, kind: 'grass', h: 1, obstacle: null }; break;
      case 'd': t = { x, z, kind: 'dirt', h: 0, obstacle: null }; break;
      case 's': t = { x, z, kind: 'stone', h: 2, obstacle: null }; break;
      case 'l': t = { x, z, kind: 'stone', h: 1, obstacle: null }; break;
      case 'r': t = { x, z, kind: 'stone', h: 4, obstacle: null }; break;
      case 'c': t = { x, z, kind: 'stone', h: 2, obstacle: 'crate' }; break;
      case 'W': t = { x, z, kind: 'wall', h: 5, obstacle: null, wallTop: true }; break;
      case 'B': t = { x, z, kind: 'wall', h: BROKEN[`${x},${z}`] ?? 4, obstacle: null }; break;
      case 'w': t = { x, z, kind: 'water', h: -1, obstacle: null }; break;
      case 'b': t = { x, z, kind: 'bridge', h: 0, obstacle: null }; break;
      case 'S': { const s = STAIRS[`${x},${z}`]; t = { x, z, kind: 'stair', h: s.low, obstacle: null, stair: s }; break; }
      default: throw new Error('map ' + ch);
    }
    row.push(t);
  }
  tiles.push(row);
}

export const inside = (x: number, z: number) => x >= 0 && z >= 0 && x < W && z < H;
export const tileAt = (x: number, z: number): Tile | null => (inside(x, z) ? tiles[z][x] : null);

/** 上面の Y (階段は下端) */
export const topY = (t: Tile) => t.h * LV;

/** そのマスに立てるか (障害物・水・壁を除く) */
export const standable = (t: Tile | null) => !!t && t.kind !== 'water' && t.kind !== 'wall' && !t.obstacle;

/** マス t の (dx,dz) 側の辺の高さ (段)。階段の横からは入れない = null */
export function edgeH(t: Tile, dx: number, dz: number): number | null {
  if (!t.stair) return t.h;
  const s = t.stair;
  if (dx === s.dx && dz === s.dz) return s.high;
  if (dx === -s.dx && dz === -s.dz) return s.low;
  return null;
}

/** a から隣の b へ移動できるか (段差 1 段まで / 階段は上下端からのみ) */
export function canStep(a: Tile, b: Tile): boolean {
  if (!standable(b)) return false;
  const dx = b.x - a.x, dz = b.z - a.z;
  const ea = edgeH(a, dx, dz), eb = edgeH(b, -dx, -dz);
  if (ea === null || eb === null) return false;
  return Math.abs(ea - eb) <= 1;
}

const smooth = (e0: number, e1: number, x: number) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

/** 階段の上での接地高さ: 段鼻を一段ずつ踏む形 (0..1 → 0..1) */
export function stairProfile(s: number) {
  let f = 0;
  for (let k = 0; k < 4; k++) f += 0.25 * smooth(k / 4 + 0.01, k / 4 + 0.2, s);
  return f;
}

/** ワールド座標 (x,z) の地表高さ */
export function surfaceY(x: number, z: number): number {
  const t = tileAt(Math.floor(x), Math.floor(z));
  if (!t) return 0;
  if (!t.stair) return topY(t);
  const s = t.stair;
  const along = (x - (t.x + 0.5)) * s.dx + (z - (t.z + 0.5)) * s.dz + 0.5;
  return (s.low + (s.high - s.low) * stairProfile(Math.min(1, Math.max(0, along)))) * LV;
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** A* (4近傍)。blocked は敵などが立っているマス */
export function findPath(sx: number, sz: number, gx: number, gz: number, blocked: (x: number, z: number) => boolean): [number, number][] | null {
  const start = tileAt(sx, sz), goal = tileAt(gx, gz);
  if (!start || !goal || !standable(goal) || blocked(gx, gz)) return null;
  const key = (x: number, z: number) => z * W + x;
  const g = new Map<number, number>([[key(sx, sz), 0]]);
  const came = new Map<number, number>();
  const open: { k: number; f: number }[] = [{ k: key(sx, sz), f: 0 }];
  const closed = new Set<number>();
  while (open.length) {
    let bi = 0; for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
    const { k } = open.splice(bi, 1)[0];
    if (closed.has(k)) continue; closed.add(k);
    const x = k % W, z = Math.floor(k / W);
    if (x === gx && z === gz) {
      const path: [number, number][] = []; let c: number | undefined = k;
      while (c !== undefined) { path.push([c % W, Math.floor(c / W)]); c = came.get(c); }
      return path.reverse();
    }
    const a = tiles[z][x];
    for (const [dx, dz] of DIRS) {
      const b = tileAt(x + dx, z + dz); if (!b || !canStep(a, b) || blocked(b.x, b.z)) continue;
      const nk = key(b.x, b.z);
      const cost = (g.get(k) ?? 0) + 1 + 0.35 * Math.abs((edgeH(b, -dx, -dz) ?? 0) - (b.stair ? (edgeH(b, dx, dz) ?? 0) : b.h)) + (a.h !== b.h && !a.stair && !b.stair ? 0.4 : 0);
      if (cost < (g.get(nk) ?? Infinity)) {
        g.set(nk, cost); came.set(nk, k);
        open.push({ k: nk, f: cost + Math.abs(b.x - gx) + Math.abs(b.z - gz) });
      }
    }
  }
  return null;
}

/** 攻撃のために target に隣接して立てるマスのうち、一番近いものまでの経路 */
export function pathToAdjacent(sx: number, sz: number, tx: number, tz: number, blocked: (x: number, z: number) => boolean) {
  const target = tileAt(tx, tz)!;
  let best: [number, number][] | null = null;
  for (const [dx, dz] of DIRS) {
    const n = tileAt(tx + dx, tz + dz);
    if (!n || !standable(n)) continue;
    // 隣のマスから敵のマスへ「踏み込める」高さ関係であること (= 近接攻撃が届く)
    const ea = edgeH(n, -dx, -dz), eb = edgeH(target, dx, dz);
    if (ea === null || eb === null || Math.abs(ea - eb) > 1) continue;
    if (n.x === sx && n.z === sz) return [[sx, sz]] as [number, number][];
    const p = findPath(sx, sz, n.x, n.z, blocked);
    if (p && (!best || p.length < best.length)) best = p;
  }
  return best;
}
