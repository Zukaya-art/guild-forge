// 地形 (ボクセル柱 + 階段)、小物 (木・岩・木箱・胸壁・橋)、水面、グリッド線を生成する。
// 地形と小物はそれぞれ 1 メッシュ (= 1 ドローコール) にまとめる。
import * as THREE from 'three';
import { C, cellUV, makeAtlas, makeWater, makeSparkleWater, rng } from './textures';
import { tiles, W, H, LV, tileAt, topY, standable, type Tile } from './map';

const BOTTOM = -1;

class GeoBuilder {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; idx: number[] = [];
  quad(p: THREE.Vector3[], n: THREE.Vector3, cell: number, half: 0 | 1 | 2, cols: number[]) {
    const b = this.pos.length / 3; const r = cellUV(cell, half);
    const uvs = [[r.u0, r.v0], [r.u1, r.v0], [r.u1, r.v1], [r.u0, r.v1]];
    for (let i = 0; i < 4; i++) {
      this.pos.push(p[i].x, p[i].y, p[i].z); this.nor.push(n.x, n.y, n.z); this.uv.push(uvs[i][0], uvs[i][1]);
      this.col.push(cols[i], cols[i], cols[i]);
    }
    this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  /** 軸平行の箱 (中心と寸法) */
  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, top: number, side: number, shade = 1, skipBottom = true) {
    const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    this.quad([V(x0, y1, z1), V(x1, y1, z1), V(x1, y1, z0), V(x0, y1, z0)], V(0, 1, 0), top, 0, [shade, shade, shade, shade]);
    const s0 = shade * 0.72, s1 = shade * 0.95;
    this.quad([V(x0, y0, z1), V(x1, y0, z1), V(x1, y1, z1), V(x0, y1, z1)], V(0, 0, 1), side, 0, [s0, s0, s1, s1]);
    this.quad([V(x1, y0, z0), V(x0, y0, z0), V(x0, y1, z0), V(x1, y1, z0)], V(0, 0, -1), side, 0, [s0, s0, s1, s1]);
    this.quad([V(x1, y0, z1), V(x1, y0, z0), V(x1, y1, z0), V(x1, y1, z1)], V(1, 0, 0), side, 0, [s0, s0, s1, s1]);
    this.quad([V(x0, y0, z0), V(x0, y0, z1), V(x0, y1, z1), V(x0, y1, z0)], V(-1, 0, 0), side, 0, [s0, s0, s1, s1]);
    if (!skipBottom) this.quad([V(x0, y0, z0), V(x1, y0, z0), V(x1, y0, z1), V(x0, y0, z1)], V(0, -1, 0), side, 0, [s0 * 0.7, s0 * 0.7, s0 * 0.7, s0 * 0.7]);
  }
  /** 任意ジオメトリを 1 セルのテクスチャで追加 (フラットシェーディング) */
  addGeometry(g: THREE.BufferGeometry, m: THREE.Matrix4, cell: number, shade = 1) {
    const ng = g.index ? g.toNonIndexed() : g.clone(); ng.applyMatrix4(m); ng.computeVertexNormals();
    const p = ng.attributes.position, n = ng.attributes.normal, u = ng.attributes.uv; const r = cellUV(cell);
    const b = this.pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i)); this.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      const uu = u ? u.getX(i) : 0.5, vv = u ? u.getY(i) : 0.5;
      this.uv.push(r.u0 + (r.u1 - r.u0) * (uu % 1), r.v0 + (r.v1 - r.v0) * (vv % 1));
      const s = shade * (0.78 + 0.22 * Math.max(0, n.getY(i)));
      this.col.push(s, s, s); this.idx.push(b + i);
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx); g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

const hash = (x: number, z: number) => { const r = rng(x * 73856093 ^ z * 19349663); r(); return r(); };
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function topCell(t: Tile) {
  const h = hash(t.x, t.z);
  switch (t.kind) {
    case 'grass': return C.grass[Math.floor(h * 4)];
    case 'dirt': return C.dirt[Math.floor(h * 2)];
    case 'stone': case 'stair': return C.stone[Math.floor(h * 3)];
    case 'wall': return C.wallTop;
    case 'water': case 'bridge': return C.bed;
  }
}
function sideCells(t: Tile): [number, number] {
  switch (t.kind) {
    case 'grass': return [C.grassSide, C.dirtSide];
    case 'dirt': return [C.dirtSide, C.dirtSide];
    case 'stone': case 'stair': return [C.stoneSide, C.stoneSide];
    case 'wall': return [C.wallSide, C.wallSide];
    default: return [C.dirtSide, C.dirtSide];
  }
}
/** 柱としての上面 Y (水・橋は川底) */
const colTop = (t: Tile) => (t.kind === 'water' || t.kind === 'bridge' ? -0.5 : topY(t));

const DIR4 = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

export interface World {
  atlas: THREE.Texture;
  terrain: THREE.Mesh; props: THREE.Mesh; water: THREE.Mesh; sparkle: THREE.Mesh; grid: THREE.LineSegments;
  torches: { pos: THREE.Vector3; flame: THREE.Sprite; light: THREE.PointLight }[];
  pickables: THREE.Object3D[]; occluders: THREE.Object3D[];
  update(t: number): void;
}

export function buildWorld(scene: THREE.Scene, flameTex: THREE.Texture): World {
  const atlas = makeAtlas();
  const tb = new GeoBuilder(), pb = new GeoBuilder();

  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    const t = tiles[z][x]; const Y = colTop(t); const tint = 0.95 + hash(x + 7, z + 3) * 0.08;
    // --- 上面 (頂点AO: 隣が高い角を暗く)
    if (!t.stair) {
      const ao = (cx: number, cz: number) => {
        let occ = 0;
        for (const [ox, oz] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) {
          const n = tileAt(cx + ox, cz + oz); if (n && colTop(n) > Y + 0.05) occ++;
        }
        return tint * (occ === 0 ? 1 : occ === 1 ? 0.8 : 0.68);
      };
      tb.quad([V(x, Y, z + 1), V(x + 1, Y, z + 1), V(x + 1, Y, z), V(x, Y, z)], V(0, 1, 0), topCell(t), 0,
        [ao(x, z + 1), ao(x + 1, z + 1), ao(x + 1, z), ao(x, z)]);
    }
    // --- 側面 (0.5 単位で分割。一番上の段は縁のある絵柄)
    const [lip, body] = sideCells(t);
    for (const [dx, dz] of DIR4) {
      const n = tileAt(x + dx, z + dz);
      const nb = n ? colTop(n) : BOTTOM;
      if (nb >= Y - 1e-4) continue;
      const nn = V(dx, 0, dz), cx = x + 0.5 + dx * 0.5, cz = z + 0.5 + dz * 0.5, rx = dz, rz = -dx;
      let k = 0;
      for (let yt = Y; yt > nb + 1e-4; yt -= LV, k++) {
        const yb = Math.max(nb, yt - LV);
        const shade = (y: number) => tint * (0.6 + 0.4 * Math.min(1, (y - nb) / 1.2)) * (n ? 1 : 0.85);
        tb.quad([V(cx - rx * 0.5, yb, cz - rz * 0.5), V(cx + rx * 0.5, yb, cz + rz * 0.5), V(cx + rx * 0.5, yt, cz + rz * 0.5), V(cx - rx * 0.5, yt, cz - rz * 0.5)],
          nn, k === 0 ? lip : body, k % 2 === 0 ? 1 : 2, [shade(yb), shade(yb), shade(yt), shade(yt)]);
      }
    }
    // --- 階段: 4段の箱
    if (t.stair) {
      const s = t.stair; const y0 = s.low * LV, rise = (s.high - s.low) * LV / 4;
      for (let k = 0; k < 4; k++) {
        const along = -0.5 + (k + 0.5) / 4; // タイル中心からの距離 (上り方向)
        const cx = x + 0.5 + s.dx * along, cz = z + 0.5 + s.dz * along;
        const hgt = rise * (k + 1);
        const sx = s.dx !== 0 ? 0.25 : 1, sz = s.dz !== 0 ? 0.25 : 1;
        tb.box(cx, y0 + hgt / 2, cz, sx, hgt, sz, C.stone[k % 3], C.stoneSide, tint * (0.92 + k * 0.03));
      }
    }
    // --- 城壁の胸壁
    if (t.wallTop && (x + z) % 2 === 0) tb.box(x + 0.5, Y + 0.2, z + 0.5, 0.62, 0.4, 0.62, C.wallTop, C.wallSide, tint);
    // --- 小物
    const ty = topY(t);
    if (t.obstacle === 'tree') {
      const r = rng(x * 31 + z * 7);
      pb.box(x + 0.5, ty + 0.45, z + 0.5, 0.22, 0.9, 0.22, C.bark, C.bark, 0.95);
      const big = 0.95 + r() * 0.15;
      pb.box(x + 0.5, ty + 1.05, z + 0.5, big, 0.62, big, C.leaves, C.leaves, 1);
      pb.box(x + 0.5 + (r() - 0.5) * 0.2, ty + 1.52, z + 0.5 + (r() - 0.5) * 0.2, big * 0.7, 0.45, big * 0.7, C.leaves2, C.leaves2, 1.05);
      pb.box(x + 0.5 + (r() < 0.5 ? -0.32 : 0.32), ty + 0.86, z + 0.5 + (r() < 0.5 ? -0.3 : 0.3), 0.45, 0.4, 0.45, C.leaves2, C.leaves, 0.95);
    } else if (t.obstacle === 'rock') {
      const g = new THREE.DodecahedronGeometry(0.34, 0);
      const m = new THREE.Matrix4().compose(V(x + 0.5, ty + 0.16, z + 0.5), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, hash(x, z) * 3, 0.1)), V(1.1, 0.7, 0.95));
      pb.addGeometry(g, m, C.rock, 1);
      const g2 = new THREE.DodecahedronGeometry(0.16, 0);
      pb.addGeometry(g2, new THREE.Matrix4().makeTranslation(x + 0.2, ty + 0.06, z + 0.78), C.rock, 0.95);
    } else if (t.obstacle === 'crate') {
      pb.box(x + 0.5, ty + 0.36, z + 0.5, 0.72, 0.72, 0.72, C.crate, C.crate, 1);
      pb.box(x + 0.68, ty + 0.92, z + 0.42, 0.4, 0.4, 0.4, C.crate, C.crate, 0.96);
    }
    // --- 橋
    if (t.kind === 'bridge') {
      tb.box(x + 0.5, -0.06, z + 0.5, 0.9, 0.12, 1, C.wood, C.wood, 1, false);
      for (const sx of [0.08, 0.92]) {
        pb.box(x + sx, 0.16, z + 0.5, 0.07, 0.07, 1, C.wood, C.wood, 0.9);
        for (const sz of [0.12, 0.88]) pb.box(x + sx, -0.1, z + sz, 0.09, 0.6, 0.09, C.wood, C.wood, 0.85);
      }
    }
  }

  const tmat = new THREE.MeshLambertMaterial({ map: atlas, vertexColors: true });
  const terrain = new THREE.Mesh(tb.build(), tmat);
  terrain.castShadow = true; terrain.receiveShadow = true; terrain.name = 'terrain';
  const props = new THREE.Mesh(pb.build(), tmat);
  props.castShadow = true; props.receiveShadow = true; props.name = 'props';
  scene.add(terrain, props);

  // --- 水面: スクロールする波紋 + 加算のきらめき
  const wpos: number[] = [], widx: number[] = [], wuv: number[] = [];
  for (const row of tiles) for (const t of row) if (t.kind === 'water' || t.kind === 'bridge') {
    const b = wpos.length / 3, y = -0.16;
    wpos.push(t.x, y, t.z + 1, t.x + 1, y, t.z + 1, t.x + 1, y, t.z, t.x, y, t.z);
    wuv.push(t.x / 2, -(t.z + 1) / 2, (t.x + 1) / 2, -(t.z + 1) / 2, (t.x + 1) / 2, -t.z / 2, t.x / 2, -t.z / 2);
    widx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(wpos, 3));
  wg.setAttribute('uv', new THREE.Float32BufferAttribute(wuv, 2));
  wg.setIndex(widx); wg.computeVertexNormals();
  const wtex = makeWater();
  const water = new THREE.Mesh(wg, new THREE.MeshLambertMaterial({ map: wtex, transparent: true, opacity: 0.82, depthWrite: false, emissive: 0x0a2a4a }));
  water.receiveShadow = true; water.renderOrder = 1; water.name = 'water';
  const stex = makeSparkleWater();
  const sparkle = new THREE.Mesh(wg, new THREE.MeshBasicMaterial({ map: stex, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  sparkle.position.y = 0.005; sparkle.renderOrder = 2;
  scene.add(water, sparkle);

  // --- グリッド線
  const gl: number[] = [];
  for (const row of tiles) for (const t of row) {
    if (!standable(t)) continue;
    const e = 0.03, x0 = t.x + e, x1 = t.x + 1 - e, z0 = t.z + e, z1 = t.z + 1 - e;
    const yAt = (x: number, z: number) => {
      if (!t.stair) return topY(t) + 0.015;
      const s = t.stair; const along = (x - (t.x + 0.5)) * s.dx + (z - (t.z + 0.5)) * s.dz + 0.5;
      return (s.low + (s.high - s.low) * Math.min(1, Math.max(0, along))) * LV + 0.03;
    };
    const P = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    for (let i = 0; i < 4; i++) { const a = P[i], b = P[(i + 1) % 4]; gl.push(a[0], yAt(a[0], a[1]), a[1], b[0], yAt(b[0], b[1]), b[1]); }
  }
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gl, 3));
  const grid = new THREE.LineSegments(gg, new THREE.LineBasicMaterial({ color: 0xfff4c8, transparent: true, opacity: 0.38, depthWrite: false }));
  grid.renderOrder = 3; grid.visible = false; scene.add(grid);

  // --- たいまつ (夜に点灯)
  const torchDefs: [number, number, number, number, number][] = [
    [7, 0, 0, 1, 1.0], [9, 0, 0, 1, 1.0], [11, 2, -1, 0, 2.0], [11, 4, -1, 0, 1.0], [3, 4, 1, 0, 0],
  ];
  const torches: World['torches'] = [];
  const bracket = new GeoBuilder();
  for (const [x, z, dx, dz, base] of torchDefs) {
    const px = x + 0.5 + dx * 0.56, pz = z + 0.5 + dz * 0.56, py = base + 0.85;
    bracket.box(px, py - 0.08, pz, 0.08, 0.22, 0.08, C.metal, C.metal, 1);
    bracket.box(px, py + 0.04, pz, 0.14, 0.05, 0.14, C.metal, C.metal, 1);
    const mat = new THREE.SpriteMaterial({ map: flameTex.clone(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    mat.map!.repeat.set(1 / 4, 1); mat.map!.needsUpdate = true;
    const flame = new THREE.Sprite(mat); flame.scale.set(0.2, 0.3, 1); flame.position.set(px, py + 0.19, pz); flame.renderOrder = 4;
    const light = new THREE.PointLight(0xffa040, 0, 4.2, 1.6); light.position.set(px + dx * 0.25, py + 0.25, pz + dz * 0.25);
    scene.add(flame, light);
    torches.push({ pos: V(px, py, pz), flame, light });
  }
  const brMesh = new THREE.Mesh(bracket.build(), tmat); brMesh.castShadow = false; scene.add(brMesh);

  return {
    atlas, terrain, props, water, sparkle, grid, torches,
    pickables: [terrain, props], occluders: [terrain, props],
    update(time: number) {
      wtex.offset.set((time * 0.035) % 1, (time * 0.02) % 1);
      stex.offset.set((-time * 0.05) % 1, (time * 0.031) % 1);
      (sparkle.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.25 * Math.sin(time * 2.1);
      torches.forEach((tc, i) => {
        const f = Math.floor(time * 9 + i * 1.7) % 4; tc.flame.material.map!.offset.x = f / 4;
        tc.flame.visible = tc.light.userData.on !== false;
      });
    },
  };
}
