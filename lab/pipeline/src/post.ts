// HD-2D 風の後処理 (1 パス): ティルトシフト被写界深度 + 弱いブルーム + ビネット
import * as THREE from 'three';

export class PostFX {
  rt: THREE.WebGLRenderTarget;
  quad: THREE.Mesh; scene = new THREE.Scene(); cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  mat: THREE.ShaderMaterial;
  constructor(private renderer: THREE.WebGLRenderer) {
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, depthBuffer: true });
    this.mat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: this.rt.texture }, res: { value: new THREE.Vector2(1, 1) }, strength: { value: 1 }, focus: { value: new THREE.Vector2(0.5, 0.3) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        uniform sampler2D tDiffuse; uniform vec2 res; uniform float strength; uniform vec2 focus; varying vec2 vUv;
        const vec2 P[12] = vec2[12](vec2(-0.326,-0.406),vec2(-0.840,-0.074),vec2(-0.696,0.457),vec2(-0.203,0.621),
          vec2(0.962,-0.195),vec2(0.473,-0.480),vec2(0.519,0.767),vec2(0.185,-0.893),vec2(0.507,0.064),
          vec2(0.896,0.412),vec2(-0.322,-0.933),vec2(-0.792,-0.598));
        void main(){
          vec4 base = texture2D(tDiffuse, vUv);
          // 画面の上下ほどボケる (ティルトシフト)
          float d = abs(vUv.y - focus.x);   // focus = (ピントの中心, ぼけない範囲): 比較するキャラには必ずピントを合わせる
          float r = smoothstep(focus.y, focus.y + 0.33, d) * 9.0 * strength * (res.y / 1400.0 + 0.4);
          vec3 acc = base.rgb; float wsum = 1.0; vec3 bright = vec3(0.0);
          for (int i = 0; i < 12; i++) {
            vec3 c = texture2D(tDiffuse, vUv + P[i] * r / res).rgb; acc += c; wsum += 1.0;
            vec3 cb = texture2D(tDiffuse, vUv + P[i] * 7.0 / res * (res.y / 900.0 + 0.5)).rgb;
            bright += max(cb - 0.72, 0.0);
          }
          vec3 col = acc / wsum;
          col += bright / 12.0 * 0.55;               // 明部のにじみ (炎・水のきらめき)
          vec2 q = (vUv - 0.5) * vec2(1.0, 0.85);
          col *= mix(0.72, 1.0, smoothstep(0.78, 0.25, length(q)));   // ビネット
          col = mix(vec3(dot(col, vec3(0.299, 0.587, 0.114))), col, 1.08); // わずかに彩度
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
      depthTest: false, depthWrite: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.quad.frustumCulled = false; this.scene.add(this.quad);
  }
  setSize(w: number, h: number) {
    this.rt.setSize(Math.floor(w), Math.floor(h)); this.mat.uniforms.res.value.set(Math.floor(w), Math.floor(h));
  }
  render(scene: THREE.Scene, camera: THREE.Camera, _t: number) {
    this.renderer.setRenderTarget(this.rt); this.renderer.render(scene, camera);
    this.renderer.setRenderTarget(null); this.renderer.render(this.scene, this.cam);
  }
}
