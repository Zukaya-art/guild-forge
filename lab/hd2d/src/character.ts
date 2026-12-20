// 2D ドット絵キャラクターを 3D 空間に置くビルボード。
// ・カメラ方位とキャラの向きから 4 方向 (fr/fl/br/bl) の絵を選ぶ
// ・改良歩行は「移動距離」でコマを進める (足が滑らない)
// ・影は 太陽方向に向けた不可視の影専用板 + 接地の楕円影
// ・地形に隠れたときはディザのシルエットを表示
import * as THREE from 'three';
import { surfaceY, LV, tileAt, edgeH } from './map';
import sprites from '../assets/sprites.json';

export const PPU = 48;               // スプライト 48px = 1 ワールド単位
export const PITCH = THREE.MathUtils.degToRad(35);
/** ビュー空間の深度バイアス (隣接マスの壁面までの奥行き ≈0.29 より小さく) */
const DEPTH_BIAS = 0.2;
type View = 'fr' | 'fl' | 'br' | 'bl';
type Anim = 'idle' | 'walk' | 'walk_old' | 'attack' | 'hurt' | 'ko';
const S = sprites as unknown as {
  frameWidth: number; frameHeight: number; cols: number;
  anims: Record<Anim, { frames: number; durations: number[]; loop: boolean }>;
  rows: Record<View, Record<Anim, number>>; anchor: Record<View, [number, number]>;
  walk: { frameMs: number; stridePx: number; stanceFrames: number };
};
const FW = S.frameWidth, FH = S.frameHeight;

export interface CharOpts { name: string; image: HTMLImageElement; tint: number; silhouette: number; tile: [number, number]; facing: [number, number]; hp: number }

export class Character {
  name: string;
  group = new THREE.Group();     // 足元 = 原点
  bill = new THREE.Group();      // カメラに向く
  sprite: THREE.Mesh; sil: THREE.Mesh; caster: THREE.Mesh; blob: THREE.Mesh;
  tex: THREE.Texture; mat: THREE.MeshLambertMaterial; silMat: THREE.ShaderMaterial;
  uSunVis = { value: 1 };
  tile: [number, number]; facing: [number, number];
  path: [number, number][] = []; seg = 0; segT = 0;
  state: 'idle' | 'walk' | 'turn' | 'attack' | 'hurt' | 'ko' = 'idle';
  anim: Anim = 'idle'; frame = 0; frameT = 0; walkPx = 0;
  view: View = 'fr';
  speed = 1.25;                   // マス/秒
  oldWalk = false;
  hp: number; maxHp: number;
  flash = 0; knock = new THREE.Vector2(); knockT = 0;
  turnT = 0; pendingFacing: [number, number] | null = null;
  onFrame: ((c: Character, anim: Anim, frame: number) => void) | null = null;
  onArrive: (() => void) | null = null;
  sunVisTarget = 1;
  pickAlpha: (u: number, v: number) => number;

  constructor(o: CharOpts, pickData: ImageData) {
    this.name = o.name; this.tile = [...o.tile]; this.facing = [...o.facing]; this.hp = this.maxHp = o.hp;
    const tex = new THREE.Texture(o.image);
    tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
    tex.repeat.set(FW / o.image.width, FH / o.image.height);
    this.tex = tex;

    const geo = new THREE.PlaneGeometry(FW / PPU, FH / PPU);
    // 法線を真上にして、地面の上面と同じ光の当たり方にする (浮いて見えない)
    const n = geo.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);

    // transparent 扱いにして「地形 → シルエット → キャラ」の順で描く (他キャラの後ろでシルエットが出ないように)
    this.mat = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, color: o.tint, transparent: true, depthWrite: true });
    this.mat.polygonOffset = true; this.mat.polygonOffsetFactor = -1; this.mat.polygonOffsetUnits = -4;
    const sunVis = this.uSunVis;
    this.mat.onBeforeCompile = (sh) => {
      sh.uniforms.uSunVis = sunVis;
      // 板ポリが段差や壁にめり込んで欠けないよう、ビュー空間で少しだけカメラ側へ寄せる
      sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\n gl_Position = projectionMatrix * (mvPosition + vec4(0.0, 0.0, ' + DEPTH_BIAS.toFixed(3) + ', 0.0));');
      sh.fragmentShader = 'uniform float uSunVis;\n' + sh.fragmentShader.replace('#include <lights_fragment_end>',
        '#include <lights_fragment_end>\n reflectedLight.directDiffuse *= uSunVis;');
    };
    this.sprite = new THREE.Mesh(geo, this.mat);
    this.sprite.renderOrder = 5; this.sprite.userData.char = this;

    // 遮蔽シルエット: 手前に何かがある部分だけ (GreaterDepth) ディザで描く
    this.silMat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, uvx: { value: new THREE.Vector4() }, color: { value: new THREE.Color(o.silhouette) } },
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

    // 影専用の板: 本体は描かない (colorWrite=false)、シャドウマップにだけ切り抜きで入る
    // (three は影描画時に本体マテリアルの map/alphaTest を影用にコピーするので、本体側に持たせる)
    const cmat = new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.5, colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
    this.caster = new THREE.Mesh(new THREE.PlaneGeometry(FW / PPU, FH / PPU), cmat);
    this.caster.castShadow = true;
    this.caster.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.5, side: THREE.DoubleSide });

    // 接地影 (足元の楕円)
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.42), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.85 }));
    this.blob.rotation.x = -Math.PI / 2; this.blob.renderOrder = 4;

    this.bill.add(this.sprite, this.sil);
    this.group.add(this.bill, this.caster, this.blob);
    this.placeAtTile();

    const iw = o.image.width, ih = o.image.height;
    this.pickAlpha = (u, v) => {
      const px = Math.floor((tex.offset.x + u * tex.repeat.x) * iw), py = Math.floor((1 - (tex.offset.y + v * tex.repeat.y)) * ih);
      if (px < 0 || py < 0 || px >= iw || py >= ih) return 0;
      return pickData.data[(py * iw + px) * 4 + 3];
    };
  }

  setBlobTexture(t: THREE.Texture) { (this.blob.material as THREE.MeshBasicMaterial).map = t; (this.blob.material as THREE.MeshBasicMaterial).needsUpdate = true; }

  placeAtTile() {
    const [x, z] = this.tile; this.group.position.set(x + 0.5, surfaceY(x + 0.5, z + 0.5), z + 0.5);
  }

  get pos() { return this.group.position; }
  get alive() { return this.state !== 'ko'; }
  get busy() { return this.state === 'attack' || this.state === 'hurt' || this.state === 'ko' || this.state === 'turn'; }

  play(a: Anim, restart = true) {
    if (this.anim === a && !restart) return;
    this.anim = a; this.frame = 0; this.frameT = 0;
    this.onFrame?.(this, a, 0);
  }

  moveAlong(path: [number, number][], onArrive?: () => void) {
    if (!this.alive) return;
    this.path = path; this.seg = 0; this.segT = 0; this.onArrive = onArrive ?? null;
    if (path.length < 2) { this.state = 'idle'; this.play('idle', false); this.onArrive?.(); this.onArrive = null; return; }
    this.state = 'walk';
    this.beginSegment();
  }

  private beginSegment() {
    const a = this.path[this.seg], b = this.path[this.seg + 1];
    const f: [number, number] = [b[0] - a[0], b[1] - a[1]];
    if (f[0] === -this.facing[0] && f[1] === -this.facing[1]) {
      // 真後ろへの方向転換は 90° の向きを一瞬はさむ
      this.pendingFacing = f; this.facing = [this.facing[1], -this.facing[0]];
      this.state = 'turn'; this.turnT = 0.07; this.play('idle');
      return;
    }
    this.facing = f;
    if (this.anim !== (this.oldWalk ? 'walk_old' : 'walk')) this.play(this.oldWalk ? 'walk_old' : 'walk');
  }

  face(tx: number, tz: number) {
    const dx = tx - this.pos.x, dz = tz - this.pos.z;
    this.facing = Math.abs(dx) > Math.abs(dz) ? [Math.sign(dx), 0] : [0, Math.sign(dz)];
  }

  attack() { if (!this.alive) return; this.state = 'attack'; this.play('attack'); }
  hurt(dmg: number, from: THREE.Vector3) {
    this.hp = Math.max(0, this.hp - dmg); this.flash = 1;
    const d = new THREE.Vector2(this.pos.x - from.x, this.pos.z - from.z).normalize();
    this.knock.copy(d); this.knockT = 1;
    this.path = []; this.onArrive = null;
    if (this.hp <= 0) { this.state = 'ko'; this.play('ko'); } else { this.state = 'hurt'; this.play('hurt'); }
  }
  revive() { this.hp = this.maxHp; this.state = 'idle'; this.play('idle'); }

  /** カメラ方位 yaw に対するキャラの向きから 4 方向の絵を決める */
  chooseView(yaw: number): View {
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);       // 画面右
    const ax = -Math.sin(yaw), az = -Math.cos(yaw);       // 画面奥
    const sx = this.facing[0] * rx + this.facing[1] * rz;
    const sy = this.facing[0] * ax + this.facing[1] * az;
    const back = sy > 1e-3 || (Math.abs(sy) <= 1e-3 && this.view[0] === 'b');
    const right = sx > 1e-3 || (Math.abs(sx) <= 1e-3 && this.view[1] === 'r');
    return ((back ? 'b' : 'f') + (right ? 'r' : 'l')) as View;
  }

  update(dt: number, yaw: number, sunYaw: number) {
    // --- 移動
    if (this.state === 'turn') {
      this.turnT -= dt;
      if (this.turnT <= 0 && this.pendingFacing) { this.facing = this.pendingFacing; this.pendingFacing = null; this.state = 'walk'; this.play(this.oldWalk ? 'walk_old' : 'walk'); }
    }
    let moved = 0;
    if (this.state === 'walk' && this.path.length > 1) {
      const a = this.path[this.seg], b = this.path[this.seg + 1];
      const ta = tileAt(a[0], a[1])!, tb = tileAt(b[0], b[1])!;
      // 段差を上るときは少しだけ遅く
      const climb = (ta.stair || tb.stair) ? 0.85 : ta.h !== tb.h ? 0.8 : 1;
      let step = this.speed * climb * dt;
      while (step > 0 && this.state === 'walk') {
        const take = Math.min(step, 1 - this.segT);
        this.segT += take; step -= take; moved += take;
        if (this.segT >= 1 - 1e-6) {
          this.tile = [...this.path[this.seg + 1]] as [number, number]; this.seg++; this.segT = 0;
          if (this.seg >= this.path.length - 1) {
            this.path = []; this.state = 'idle'; this.play('idle');
            this.placeAtTile();
            const cb = this.onArrive; this.onArrive = null; cb?.();
            break;
          }
          this.beginSegment();
        }
      }
      if (this.path.length > 1) {
        const a2 = this.path[this.seg], b2 = this.path[this.seg + 1];
        const t = this.segT;
        const x = a2[0] + 0.5 + (b2[0] - a2[0]) * t, z = a2[1] + 0.5 + (b2[1] - a2[1]) * t;
        this.group.position.set(x, this.heightOnSegment(a2, b2, t), z);
      }
    }

    // --- アニメーション
    const A = S.anims[this.anim];
    if (this.anim === 'walk' && !this.oldWalk) {
      // 改良歩行: 画面上の移動距離 (px) で 1 コマ = 歩幅/4 進める → 接地足が地面に固定される
      const fx = this.facing[0], fz = this.facing[1];
      const sx = fx * Math.cos(yaw) - fz * Math.sin(yaw);
      const sy = (fx * Math.sin(yaw) + fz * Math.cos(yaw)) * Math.sin(PITCH);
      const pxPerUnit = Math.hypot(sx, sy) * PPU;
      this.walkPx += moved * pxPerUnit;
      const per = S.walk.stridePx / S.walk.stanceFrames; // 2.5px
      while (this.walkPx >= per) { this.walkPx -= per; this.advanceFrame(A); }
    } else if (this.state !== 'turn') {
      this.frameT += dt * 1000;
      while (this.frameT >= A.durations[this.frame]) {
        this.frameT -= A.durations[this.frame];
        if (this.frame + 1 >= A.frames) {
          if (A.loop) { this.frame = 0; this.onFrame?.(this, this.anim, 0); }
          else { this.frameT = 0; this.endAnim(); break; }
        } else this.advanceFrame(A);
      }
    }

    // --- 見た目の更新
    this.view = this.chooseView(yaw);
    const row = S.rows[this.view][this.anim];
    const img = this.tex.image as HTMLImageElement;
    this.tex.offset.set((this.frame * FW) / img.width, 1 - ((row + 1) * FH) / img.height);
    this.silMat.uniforms.uvx.value.set(this.tex.repeat.x, this.tex.repeat.y, this.tex.offset.x, this.tex.offset.y);

    const [ax, ay] = S.anchor[this.view];
    const ox = (FW / 2 - ax) / PPU, oy = (ay - FH / 2) / PPU;
    // 垂直ビルボード: 見下ろし角で縦が縮むぶん 1/cos(pitch) 伸ばしてドット比を保つ
    this.bill.rotation.y = yaw;
    this.bill.scale.y = 1 / Math.cos(PITCH);
    this.sprite.position.set(ox, oy, 0); this.sil.position.copy(this.sprite.position);
    this.caster.rotation.y = sunYaw;
    this.caster.position.set(Math.cos(sunYaw) * ox, oy, -Math.sin(sunYaw) * ox);

    // ノックバック・被弾フラッシュ
    if (this.knockT > 0) {
      this.knockT = Math.max(0, this.knockT - dt * 5);
      const k = Math.sin(this.knockT * Math.PI) * 0.09;
      this.bill.position.set(this.knock.x * k, 0, this.knock.y * k);
    } else this.bill.position.set(0, 0, 0);
    this.flash = Math.max(0, this.flash - dt * 6);
    const fl = this.flash * this.flash * 0.32; this.mat.emissive.setRGB(fl, fl * 0.9, fl * 0.8);

    // 太陽の可視率 (外側でレイキャストして sunVisTarget を設定) を滑らかに反映
    this.uSunVis.value += (this.sunVisTarget - this.uSunVis.value) * Math.min(1, dt * 10);

    // 接地影は地表にぴったり
    const gy = surfaceY(this.pos.x, this.pos.z);
    this.blob.position.set(0, gy - this.pos.y + 0.012, 0);
    const ko = this.anim === 'ko' ? Math.min(1, this.frame / 3) : 0;
    this.blob.scale.set(1 + ko * 0.7, 1 + ko * 0.2, 1);
    (this.blob.material as THREE.MeshBasicMaterial).opacity = 0.55 + 0.35 * this.uSunVis.value;
  }

  private advanceFrame(A: { frames: number }) {
    this.frame = (this.frame + 1) % A.frames;
    this.onFrame?.(this, this.anim, this.frame);
  }

  private endAnim() {
    if (this.anim === 'attack' || this.anim === 'hurt') { this.state = 'idle'; this.play('idle'); }
    else if (this.anim === 'ko') { this.frame = S.anims.ko.frames - 1; }
  }

  /** 区間 a→b 上の高さ。段差は境界付近で小さく跳ねて上る / 階段は段を踏む */
  heightOnSegment(a: [number, number], b: [number, number], t: number) {
    const ta = tileAt(a[0], a[1])!, tb = tileAt(b[0], b[1])!;
    const x = a[0] + 0.5 + (b[0] - a[0]) * t, z = a[1] + 0.5 + (b[1] - a[1]) * t;
    if (ta.stair || tb.stair) return surfaceY(x, z);
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const ya = (edgeH(ta, dx, dz) ?? ta.h) * LV, yb = (edgeH(tb, -dx, -dz) ?? tb.h) * LV;
    if (Math.abs(ya - yb) < 1e-4) return ya;
    const u = Math.min(1, Math.max(0, (t - 0.36) / 0.28));
    const s = u * u * (3 - 2 * u);
    return ya + (yb - ya) * s + Math.sin(u * Math.PI) * 0.09;
  }
}

export const SPRITES = S;
