// 斬撃・火花・ダメージ数字・移動先マーカー
import * as THREE from 'three';
import { makeSlash, makeNumber, makeMarker } from './textures';
import { PPU } from './character';

interface Live { obj: THREE.Object3D; t: number; life: number; tick(k: number, dt: number): void; dispose?(): void }

export class FX {
  live: Live[] = [];
  slashTex = makeSlash();
  marker: THREE.Mesh;
  pathDots: THREE.InstancedMesh;
  constructor(private scene: THREE.Scene, private camera: THREE.Camera) {
    const mtex = makeMarker();
    this.marker = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: mtex, transparent: true, depthWrite: false, color: 0xffffff }));
    this.marker.rotation.x = -Math.PI / 2; this.marker.renderOrder = 4; this.marker.visible = false;
    scene.add(this.marker);
    this.pathDots = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.14, 0.14).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.85, depthWrite: false }), 64);
    this.pathDots.count = 0; this.pathDots.renderOrder = 4; scene.add(this.pathDots);
  }

  showMarker(x: number, y: number, z: number, ok: boolean) {
    this.marker.visible = true; this.marker.position.set(x, y + 0.02, z);
    (this.marker.material as THREE.MeshBasicMaterial).color.set(ok ? 0xffffff : 0xff5040);
    this.marker.userData.t = 0;
  }
  showPath(pts: THREE.Vector3[]) {
    const m = new THREE.Matrix4(); this.pathDots.count = Math.min(64, pts.length);
    pts.slice(0, 64).forEach((p, i) => { m.makeTranslation(p.x, p.y + 0.03, p.z); this.pathDots.setMatrixAt(i, m); });
    this.pathDots.instanceMatrix.needsUpdate = true;
  }
  clearPath() { this.pathDots.count = 0; }

  /** 斬撃: カメラに正対する板を、画面上の攻撃方向に回して 4 コマ再生 */
  slash(at: THREE.Vector3, screenAngle: number, flip: boolean) {
    const tex = this.slashTex.clone(); tex.repeat.set(1 / 4, 1); tex.needsUpdate = true;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(64 / PPU * 1.25, 64 / PPU * 1.25), mat);
    m.position.copy(at); m.renderOrder = 30; this.scene.add(m);
    const cam = this.camera;
    this.live.push({
      obj: m, t: 0, life: 0.26,
      tick: (k) => {
        m.quaternion.copy(cam.quaternion); m.rotateZ(screenAngle); if (flip) m.rotateX(Math.PI);
        tex.offset.x = Math.min(3, Math.floor(k * 5)) / 4;
        mat.opacity = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      },
      dispose: () => { tex.dispose(); mat.dispose(); m.geometry.dispose(); },
    });
  }

  sparks(at: THREE.Vector3, color = 0xfff0a0) {
    const N = 16; const g = new THREE.BufferGeometry(); const pos = new Float32Array(N * 3); const vel: THREE.Vector3[] = [];
    for (let i = 0; i < N; i++) {
      pos.set([at.x, at.y, at.z], i * 3);
      const a = Math.random() * Math.PI * 2, e = Math.random() * 0.9 + 0.2, sp = 1.6 + Math.random() * 2.2;
      vel.push(new THREE.Vector3(Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp + 0.6, Math.sin(a) * Math.cos(e) * sp));
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color, size: 4, sizeAttenuation: false, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending });
    const p = new THREE.Points(g, mat); p.renderOrder = 31; this.scene.add(p);
    this.live.push({
      obj: p, t: 0, life: 0.45,
      tick: (k, dt) => {
        for (let i = 0; i < N; i++) { vel[i].y -= 9 * dt; pos[i * 3] += vel[i].x * dt; pos[i * 3 + 1] += vel[i].y * dt; pos[i * 3 + 2] += vel[i].z * dt; }
        g.attributes.position.needsUpdate = true; mat.opacity = 1 - k; mat.size = 4 * (1 - k * 0.5) * (window.devicePixelRatio > 1 ? 1.5 : 1);
      },
      dispose: () => { g.dispose(); mat.dispose(); },
    });
  }

  number(at: THREE.Vector3, value: number, enemyHit: boolean) {
    const { tex, w, h } = makeNumber(String(value), enemyHit ? [255, 255, 255] : [255, 200, 200], enemyHit ? [255, 214, 92] : [255, 90, 70]);
    const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true });
    const s = new THREE.Sprite(mat); s.renderOrder = 32; const sc = 2.2 / PPU;
    s.scale.set(w * sc, h * sc, 1); s.position.copy(at); this.scene.add(s);
    const base = at.clone();
    this.live.push({
      obj: s, t: 0, life: 1.1,
      tick: (k) => {
        // ポンと跳ねてから上へ消える
        const b = k < 0.25 ? Math.sin(k / 0.25 * Math.PI) * 0.28 : 0;
        s.position.set(base.x, base.y + b + Math.max(0, k - 0.45) * 0.7, base.z);
        mat.opacity = k < 0.75 ? 1 : 1 - (k - 0.75) / 0.25;
        const pop = k < 0.08 ? 1.6 - k / 0.08 * 0.6 : 1; s.scale.set(w * sc * pop, h * sc * pop, 1);
      },
      dispose: () => { tex.dispose(); mat.dispose(); },
    });
  }

  update(dt: number) {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const l = this.live[i]; l.t += dt; const k = Math.min(1, l.t / l.life);
      l.tick(k, dt);
      if (l.t >= l.life) { this.scene.remove(l.obj); l.dispose?.(); this.live.splice(i, 1); }
    }
    if (this.marker.visible) {
      const t = (this.marker.userData.t += dt);
      const s = 0.92 + Math.sin(t * 6) * 0.05; this.marker.scale.set(s, s, 1);
      (this.marker.material as THREE.MeshBasicMaterial).opacity = 0.9;
    }
  }
}
