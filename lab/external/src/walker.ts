// (lab/pipeline/src/walker.ts の写し。変更点: 解像度の違う絵を同じ表示サイズで描く。移動量・骨格の値は Vol.4 の画素の単位にそろえて受け取る)
// 比較用の歩行キャラクター (方式 A/B/D/E 共通の表示部分 + 方式ごとの動かし方)。
//  A: Vol.2 の改良歩行そのまま (移動距離でコマを進める / 歩き始め・止まりは即座 / 方向転換は 90° を 70ms はさむ)
//  B/D/E: 歩き始め・止まり・方向転換の専用モーション、歩行周期の位相合わせ (止まる位置・階段の入口で接地が合うように)、
//       階段は足場計画で焼き込んだアニメーションを「骨盤の位置」でロックして再生
import * as THREE from 'three';
import { surfaceY, LV } from '../../pipeline/src/map';
import type { Img } from '../../armed/engine/rig';
import { type AnimInfo as Info, type AnimName as Anim, type SkelMeta } from '../core/motion';
import type { ViewId } from '../core/figure';
export type AnimName = Anim | 'stairs_up' | 'stairs_down';
export type AnimInfo = Info & { course?: { x0: number; x1: number; adv: number; rootY: number[] } };

export const PPU = 48;
export const PITCH = THREE.MathUtils.degToRad(35);
const DEPTH_BIAS = 0.2;
export type View = ViewId;
export type Method = string;
/** コマの供給元。A/B = Vol.3 のアトラスをそのまま / D/E = プロファイルからその場で生成 */
export interface Source {
  k: number; w: number; h: number; ax: number; sole: number;   // 絵の細かさ (Vol.4 の 1 画素あたりの画素数) と 1 コマの大きさ
  info: Partial<Record<AnimName, AnimInfo>>;
  frame(v: View, a: AnimName, i: number): Img;
  skel(v: View, a: AnimName, i: number): SkelMeta | null;
}
/** 足元 (接地の基準) のスプライト座標 */
export const anchorOf = (s: Source, v: View): [number, number] => [(v[1] === 'r' ? s.ax : s.w - s.ax) / s.k + (v[1] === 'r' ? 0.5 : -0.5), s.sole / s.k + 1];

/** コースの階段: tile = 階段タイルの x、up = +x 方向に進むと上るか */
export const STAIRS_X = [{ tile: 7, up: 1 }, { tile: 10, up: -1 }];
const WARP_PX = 96;           // 位相合わせを始める距離 (2 マス手前から少しずつ合わせる)

export interface Footprint { x: number; z: number; t: number; method: Method; leg: string }

/** 画素の境目だけを画面 1 画素ぶんなめらかにする。1.5 倍などの半端な倍率でも、画素の太さが不ぞろいにならない */
const SHARP = `
  { vec2 tsz = vec2(textureSize(map, 0)), tp = vMapUv * tsz, tw = max(fwidth(tp), vec2(1e-4)), seam = floor(tp + 0.5);
    if (tw.x < 1.0) tp = seam + clamp((tp - seam) / tw, -0.5, 0.5);
    vec4 sampledDiffuseColor = textureGrad(map, tp / tsz, dFdx(vMapUv) * 0.7, dFdy(vMapUv) * 0.7);
    if (sampledDiffuseColor.a > 0.0) sampledDiffuseColor.rgb /= sampledDiffuseColor.a;
    diffuseColor *= sampledDiffuseColor; }`;
export class Walker {
  method: Method; src: Source;
  image: Img | null = null;      // いま表示しているコマ
  private px: Uint32Array;
  group = new THREE.Group(); bill = new THREE.Group();
  sprite: THREE.Mesh; sil: THREE.Mesh; caster: THREE.Mesh; blob: THREE.Mesh;
  tex: THREE.DataTexture; mat: THREE.MeshLambertMaterial; silMat: THREE.ShaderMaterial;
  uSunVis = { value: 1 }; sunVisTarget = 1;
  lane: number;
  p: number; dir = 1; y = 0;
  facing: [number, number] = [1, 0];
  state: 'idle' | 'turn' | 'start' | 'walk' | 'stop' = 'idle';
  anim: AnimName = 'idle'; frame = 0; frameT = 0;
  phase = 0;            // 歩行周期の位相 (B/C)。0 = 手前の脚の踵接地
  accPx = 0;            // A: 距離駆動の端数
  target: number | null = null; run = false;
  pStart = 0; turnT = 0; pendingDir = 1;
  view: View = 'fr';
  speedPx = 26.4;       // 骨盤の移動速度 (ワールド px/秒)
  inCourse: { k: number; up: boolean; edge: number } | null = null;
  footprints: Footprint[] = [];
  prevContact: Record<string, string> = {};
  onFootstep: ((w: Walker, x: number, z: number, leg: string) => void) | null = null;
  frameChanges = 0;
  maxSlide = 0;         // 接地中の足のワールド位置のずれ (px, 自己計測)
  private plant: Record<string, { x: number; key: string } | null> = { leg_f: null, leg_b: null };

  constructor(method: Method, src: Source, lane: number, x: number) {
    this.method = method; this.src = src; this.lane = lane; this.p = x;
    this.px = new Uint32Array(src.w * src.h); const tex = new THREE.DataTexture(new Uint8Array(this.px.buffer), src.w, src.h, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
    tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
    this.tex = tex;
    const geo = new THREE.PlaneGeometry(src.w / src.k / PPU, src.h / src.k / PPU);
    const n = geo.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
    this.mat = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, transparent: true, depthWrite: true });
    this.mat.polygonOffset = true; this.mat.polygonOffsetFactor = -1; this.mat.polygonOffsetUnits = -4;
    const sunVis = this.uSunVis;
    this.mat.onBeforeCompile = (sh) => {
      sh.uniforms.uSunVis = sunVis;
      sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\n gl_Position = projectionMatrix * (mvPosition + vec4(0.0, 0.0, ' + DEPTH_BIAS.toFixed(3) + ', 0.0));');
      sh.fragmentShader = 'uniform float uSunVis;\n' + sh.fragmentShader.replace('#include <map_fragment>', SHARP).replace('#include <lights_fragment_end>',
        '#include <lights_fragment_end>\n reflectedLight.directDiffuse *= uSunVis;');
    };
    this.sprite = new THREE.Mesh(geo, this.mat); this.sprite.renderOrder = 5;
    this.silMat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, uvx: { value: new THREE.Vector4(1, 1, 0, 0) }, color: { value: new THREE.Color(0x7fd0ff) } },
      vertexShader: 'uniform vec4 uvx; varying vec2 vUv; void main(){ vUv = uv * uvx.xy + uvx.zw; gl_Position = projectionMatrix * (modelViewMatrix * vec4(position,1.0) + vec4(0.0, 0.0, ' + DEPTH_BIAS.toFixed(3) + ', 0.0)); }',
      fragmentShader: `uniform sampler2D map; uniform vec3 color; varying vec2 vUv;
        void main(){ vec4 c = texture2D(map, vUv); if (c.a < 0.5) discard;
          vec2 f = floor(gl_FragCoord.xy / 2.0); if (mod(f.x + f.y, 2.0) > 0.5) discard;
          gl_FragColor = vec4(color, 0.85);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, depthFunc: THREE.GreaterDepth,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
    });
    this.sil = new THREE.Mesh(geo, this.silMat); this.sil.renderOrder = 4.5;
    const cmat = new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.5, colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
    this.caster = new THREE.Mesh(new THREE.PlaneGeometry(src.w / src.k / PPU, src.h / src.k / PPU), cmat);
    this.caster.castShadow = true;
    this.caster.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.5, side: THREE.DoubleSide });
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.42), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.85 }));
    this.blob.rotation.x = -Math.PI / 2; this.blob.renderOrder = 4;
    this.bill.add(this.sprite, this.sil);
    this.group.add(this.bill, this.caster, this.blob);
    this.y = surfaceY(this.p, this.lane + 0.5);
    this.group.position.set(this.p, this.y, this.lane + 0.5);
  }

  setBlobTexture(t: THREE.Texture) { const m = this.blob.material as THREE.MeshBasicMaterial; m.map = t; m.needsUpdate = true; }

  get A(): AnimInfo { return this.src.info[this.anim]!; }
  get skel(): SkelMeta | null { return this.src.skel(this.view, this.anim, this.frame); }
  get busy() { return this.state !== 'idle' || this.target !== null; }

  /** x 座標 tx まで歩く (向きが逆なら方向転換してから) */
  goTo(tx: number, run = false) {
    this.target = tx; this.run = run;
  }

  /** 位置だけを即座に置き直す (テスト・モード切替用) */
  reset(x: number, dir: number) {
    this.p = x; this.dir = dir; this.facing = [dir, 0]; this.target = null; this.state = 'idle';
    this.inCourse = null; this.phase = 0; this.accPx = 0;
    this.play('idle');
    this.y = surfaceY(this.p, this.lane + 0.5);
    this.plant = { leg_f: null, leg_b: null }; this.prevContact = {};
  }

  play(a: AnimName) {
    if (a !== this.anim) this.plant = { leg_f: null, leg_b: null };
    this.anim = a; this.frame = 0; this.frameT = 0; this.frameChanges++;
  }

  /** 平地の歩行/走行の周期 (ワールド px) とコマ数 */
  private gaitAnim(): AnimName { return this.run && this.src.info.run ? 'run' : 'walk'; }
  private cyclePx(a: AnimName) { const m = this.src.info[a]!; return (m.adv ? m.adv[0] : 2) * m.frames; }
  /** 歩行 1 コマあたりの時間 (歩き始め/止まりを同じテンポで再生するため) */
  private walkFrameSec() { const m = this.src.info.walk!; return (m.adv![0]) / this.speedPx; }
  get stopDist() { const m = this.src.info.stop; return m && m.rootS ? m.rootS[m.rootS.length - 1] : 0; }
  get startDist() { const m = this.src.info.start; return m && m.rootS ? m.rootS[m.rootS.length - 1] : 0; }

  /** 進行方向 dir で見た、階段タイルの手前の縁 (ワールド x) と、上りかどうか */
  private stairsAhead() {
    return STAIRS_X.filter(() => !!this.src.info.stairs_up).map((s, k) => ({ k, up: s.up === this.dir, edge: this.dir > 0 ? s.tile : s.tile + 1 }));
  }

  update(dt: number) {
    const before = this.frame + ':' + this.anim;
    if (this.method === 'A') this.updateA(dt); else this.updateRig(dt);
    if (this.frame + ':' + this.anim !== before) { this.frameChanges++; this.trackContacts(); }
  }

  // ---------------- 方式 A (Vol.2 のまま) ----------------
  private updateA(dt: number) {
    if (this.state === 'idle' && this.target !== null) {
      const d = Math.sign(this.target - this.p) || this.dir;
      if (Math.abs(this.target - this.p) < 1e-4) { this.target = null; return this.tickTime(dt); }
      if (d !== this.dir) { this.pendingDir = d; this.state = 'turn'; this.turnT = 0.07; this.facing = [0, d * -1]; this.play('idle'); return; }
      this.state = 'walk'; this.play('walk');
    }
    if (this.state === 'turn') {
      this.turnT -= dt;
      if (this.turnT <= 0) { this.dir = this.pendingDir; this.facing = [this.dir, 0]; this.state = 'walk'; this.play('walk'); }
      return;
    }
    if (this.state === 'walk' && this.target !== null) {
      const remain = (this.target - this.p) * this.dir;
      const step = Math.min(remain, (this.speedPx * dt) / PPU);
      this.p += step * this.dir;
      // 画面上の移動距離 2.5px ごとに 1 コマ (Vol.2 と同じ)
      this.accPx += step * PPU;
      const adv = this.src.info.walk!.adv![0];
      while (this.accPx >= adv) { this.accPx -= adv; this.frame = (this.frame + 1) % this.src.info.walk!.frames; }
      this.y = surfaceY(this.p, this.lane + 0.5);
      if (remain - step <= 1e-6) { this.target = null; this.state = 'idle'; this.play('idle'); }
      return;
    }
    this.tickTime(dt);
  }

  private tickTime(dt: number) {
    const A = this.A;
    if (!A.durations) return;
    this.frameT += dt * 1000;
    while (this.frameT >= A.durations[this.frame]) {
      this.frameT -= A.durations[this.frame];
      this.frame = (this.frame + 1) % A.frames;
    }
  }

  // ---------------- 方式 B / D / E ----------------
  private updateRig(dt: number) {
    if (this.state === 'idle') {
      if (this.target !== null) {
        const d = Math.sign(this.target - this.p) || this.dir;
        if (Math.abs(this.target - this.p) * PPU < this.startDist + this.stopDist) { this.target = null; }
        else if (d !== this.dir) { this.pendingDir = d; this.state = 'turn'; this.turnT = 0.16; this.facing = [0, -d]; return; }
        else { this.state = 'start'; this.pStart = this.p; this.play('start'); return; }
      }
      this.y = surfaceY(this.p, this.lane + 0.5);
      return this.tickTime(dt);
    }
    if (this.state === 'turn') {
      // 方向転換: 止まった姿勢のまま 90° の向きを一瞬見せてから振り向く (足踏みで体の向きを変える間)
      this.turnT -= dt;
      this.tickTime(dt);
      if (this.turnT <= 0) { this.dir = this.pendingDir; this.facing = [this.dir, 0]; this.state = 'start'; this.pStart = this.p; this.play('start'); }
      return;
    }
    if (this.state === 'start' || this.state === 'stop') {
      const A = this.A; const fs = this.walkFrameSec();
      this.frameT += dt;
      while (this.frameT >= fs) {
        this.frameT -= fs;
        if (this.frame + 1 >= A.frames) {
          if (this.state === 'start') {
            this.state = 'walk'; this.phase = A.endPhase ?? 0;   // 構え (E) は奥の脚から踏み出すので位相 0.5 で歩行へ入る
            this.p = this.pStart + (this.dir * this.startDist) / PPU;
            this.anim = this.gaitAnim(); this.frame = Math.floor(this.phase * this.A.frames + 1e-6) % this.A.frames; this.frameT = 0;
            return;
          }
          this.p = this.pStart + (this.dir * this.stopDist) / PPU;
          this.state = 'idle'; this.target = null; this.play('idle'); this.y = surfaceY(this.p, this.lane + 0.5);
          return;
        }
        this.frame++;
      }
      const rs = A.rootS!; const t = Math.min(1, this.frameT / fs);
      const s = rs[this.frame] + (rs[this.frame + 1] - rs[this.frame]) * t;
      this.p = this.pStart + (this.dir * s) / PPU;
      this.y = surfaceY(this.p, this.lane + 0.5);
      return;
    }
    // --- 歩行/走行
    if (this.target === null) return;
    const dist = (this.speedPx * dt);              // ワールド px
    const pStop = this.target - (this.dir * this.stopDist) / PPU;
    let remainStop = (pStop - this.p) * this.dir * PPU;
    const move = Math.min(dist, Math.max(0, remainStop));
    this.p += (this.dir * move) / PPU;
    remainStop -= move;
    // 階段の中: 足場計画のアニメーションを骨盤の位置で選ぶ
    const stairs = this.stairsAhead();
    let inside: typeof this.inCourse = null;
    for (const s of stairs) {
      const c = this.src.info[s.up ? 'stairs_up' : 'stairs_down']!.course!;
      const a = (this.p - s.edge) * this.dir * PPU;
      if (a >= c.x0 && a < c.x1) inside = { k: s.k, up: s.up, edge: s.edge };
    }
    if (inside) {
      const name: AnimName = inside.up ? 'stairs_up' : 'stairs_down';
      const c = this.src.info[name]!.course!;
      const a = (this.p - inside.edge) * this.dir * PPU;
      const fi = Math.min(this.src.info[name]!.frames - 1, Math.floor((a - c.x0) / c.adv));
      const fr = Math.min(1, (a - c.x0) / c.adv - fi);
      if (this.anim !== name) { this.anim = name; }
      this.frame = fi;
      const ry = c.rootY[fi] + ((c.rootY[Math.min(fi + 1, c.rootY.length - 1)] - c.rootY[fi]) * fr);
      this.y = ry / PPU;
      this.inCourse = inside;
      this.phase = 0.5 + ((a - c.x0) / (c.x1 - c.x0)) * 2.5;   // 階段を出たとき位相 0 (手前の脚の踵接地) に戻る
      this.phase %= 1;
    } else {
      if (this.inCourse) { this.phase = 0; this.inCourse = null; }
      const ga = this.gaitAnim();
      const D = this.cyclePx(ga);
      // 次の「接地を合わせたい場所」: 階段の入口 (奥の脚が踵接地 = 位相 0.5) か、止まり始める場所 (位相 0)
      let ev: { e: number; ph: number } | null = null;
      for (const s of stairs) {
        const c = this.src.info[s.up ? 'stairs_up' : 'stairs_down']!.course!;
        const e = c.x0 - (this.p - s.edge) * this.dir * PPU;
        if (e > 0 && (!ev || e < ev.e)) ev = { e, ph: 0.5 };
      }
      if (remainStop > 0 && (!ev || remainStop < ev.e)) ev = { e: remainStop, ph: 0 };
      let dph = move / D;
      if (ev && ev.e < WARP_PX && ev.e > 1e-3) {
        // このまま進んだときの到着時の位相と目標の差を、残りの距離で少しずつ埋める
        const pred = this.phase + (move + ev.e) / D;
        let err = ev.ph - (pred % 1); err -= Math.round(err);
        dph += err * (move / (move + ev.e));
      }
      this.phase = ((this.phase + dph) % 1 + 1) % 1;
      this.anim = ga;
      const N = this.src.info[ga]!.frames;
      this.frame = Math.floor(this.phase * N + 1e-6) % N;
      this.y = surfaceY(this.p, this.lane + 0.5);
      // 上り終えた足が一番上の段 (石畳と同じ高さ) にあるうちに平地の歩行へ戻るので、高さは段の上面に合わせる
      for (const st of stairs) { const a = (this.p - st.edge) * this.dir * PPU; if (this.src.info.stairs_up && st.up && a > 36 && a < 48) this.y = LV; }
    }
    if (remainStop <= 1e-6) {
      // 止まる場所に着いた (位相は 0 に合わせてある) → 止まりのモーション
      this.p = pStop; this.state = 'stop'; this.pStart = this.p; this.play('stop'); this.inCourse = null;
    }
  }

  /** 接地点 (ワールド) を記録: 足跡を置き、接地中の足の移動 (足滑り) を計る */
  private trackContacts() {
    const sk = this.skel; if (!sk) return;
    for (const leg of ['leg_f', 'leg_b']) {
      const L = sk.legs[leg]; if (!L) continue;
      const c = L.contact;
      const grounded = c !== 'air' && L.s !== null;
      if (grounded) {
        const wx = this.p * PPU + this.dir * (L.s as number);
        const key = c === 'toe' ? 'toe' : 'heel';
        const pl = this.plant[leg];
        if (pl && pl.key === key && (this.state === 'walk')) this.maxSlide = Math.max(this.maxSlide, Math.abs(wx - pl.x));
        if (!pl || pl.key !== key) this.plant[leg] = { x: wx, key };
        if ((this.prevContact[leg] ?? 'air') === 'air') {
          const side = leg === 'leg_f' ? 1 : -1;
          this.onFootstep?.(this, wx / PPU, this.lane + 0.5 + side * 0.09 * this.dir, leg);
        }
      } else this.plant[leg] = null;
      this.prevContact[leg] = grounded ? c : 'air';
    }
  }

  chooseView(yaw: number): View {
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const ax = -Math.sin(yaw), az = -Math.cos(yaw);
    const sx = this.facing[0] * rx + this.facing[1] * rz;
    const sy = this.facing[0] * ax + this.facing[1] * az;
    const back = sy > 1e-3 || (Math.abs(sy) <= 1e-3 && this.view[0] === 'b');
    const right = sx > 1e-3 || (Math.abs(sx) <= 1e-3 && this.view[1] === 'r');
    return ((back ? 'b' : 'f') + (right ? 'r' : 'l')) as View;
  }

  /** 表示の更新 (3D) */
  sync(yaw: number, sunYaw: number, dt: number) {
    this.view = this.chooseView(yaw);
    this.upload(this.src.frame(this.view, this.anim, this.frame));
    this.group.position.set(this.p, this.y, this.lane + 0.5);
    const [ax, ay] = anchorOf(this.src, this.view), FW = this.src.w / this.src.k, FH = this.src.h / this.src.k;
    const ox = (FW / 2 - ax) / PPU, oy = (ay - FH / 2) / PPU;
    this.bill.rotation.y = yaw; this.bill.scale.y = 1 / Math.cos(PITCH);
    this.sprite.position.set(ox, oy, 0); this.sil.position.copy(this.sprite.position);
    this.caster.rotation.y = sunYaw;
    this.caster.position.set(Math.cos(sunYaw) * ox, oy, -Math.sin(sunYaw) * ox);
    this.uSunVis.value += (this.sunVisTarget - this.uSunVis.value) * Math.min(1, dt * 10);
    const gy = surfaceY(this.p, this.lane + 0.5);
    this.blob.position.set(0, gy - this.y + 0.012, 0);
    (this.blob.material as THREE.MeshBasicMaterial).opacity = 0.55 + 0.35 * this.uSunVis.value;
  }

  /** コマの画素をテクスチャへ (上下を反転)。同じコマなら何もしない */
  private upload(im: Img) {
    if (im === this.image) return;
    this.image = im;
    const { w, h } = im; for (let y = 0; y < h; y++) this.px.set(im.d.subarray(y * w, (y + 1) * w), (h - 1 - y) * w);
    this.tex.needsUpdate = true;
  }

  dispose() { this.tex.dispose(); this.mat.dispose(); this.silMat.dispose(); this.sprite.geometry.dispose(); this.caster.geometry.dispose(); }
  /** 調整した値に差し替える。歩いている途中でも位置・位相はそのまま */
  setSource(src: Source) {
    this.src = src;
    if (this.frame >= this.A.frames) this.frame = this.A.frames - 1;
    this.plant = { leg_f: null, leg_b: null };
  }
}

export const LV_PX = LV * PPU;
