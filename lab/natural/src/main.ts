// Vol.3 Natural Character Motion: 方式 A/B/C を同じコース・同じ速度・同じカメラで並べて比較するプレビュー
import * as THREE from 'three';
import urlA from '../assets/A.png';
import urlB from '../assets/B.png';
import urlC from '../assets/C.png';
import { buildWorld } from './terrain';
import { makeBlob, makeFlame, makeSky } from './textures';
import { surfaceY, W, H } from './map';
import { PostFX } from './post';
import { Walker, PPU, PITCH, META, type Method, type View, type SkelMeta } from './walker';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const loadImage = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

const WALK_PX = 26.4;    // 歩行 0.55 マス/秒 (1 マス = 48px)
const RUN_PX = 76.8;     // 走行 1.6 マス/秒
const RANGES = { flat: [0.6, 6.2], stairs: [3.6, 14.4] } as const;
const YAW: Record<View, number> = { fr: Math.PI / 4, fl: (3 * Math.PI) / 4, br: -Math.PI / 4, bl: (5 * Math.PI) / 4 };
const VIEW_NAME: Record<View, string> = { fr: '前右', fl: '前左', br: '後右', bl: '後左' };
const METHOD_NAME: Record<Method, string> = { A: 'A 既存', B: 'B 骨格', C: 'C 個別' };
const METHOD_COL: Record<Method, string> = { A: '#ff7a6a', B: '#6ad8ff', C: '#ffd84a' };
const FWD: Record<View, [number, number]> = { fr: [0.707, 0.405], fl: [-0.707, 0.405], br: [0.707, -0.405], bl: [-0.707, -0.405] };

const opts = {
  mode: '3d' as '3d' | '2d', view: 'fr' as View, terrain: 'flat' as 'flat' | 'stairs', run: false, speed: 1,
  slow: false, paused: false, skel: false, com: false, contact: true, post: true, demo: false,
  show: { A: true, B: true, C: true } as Record<Method, boolean>,
};

async function main() {
  const imgs = await Promise.all([loadImage(urlA), loadImage(urlB), loadImage(urlC)]);
  const canvas = $<HTMLCanvasElement>('view');
  const ov = $<HTMLCanvasElement>('overlay'); const og = ov.getContext('2d')!;
  const c2 = $<HTMLCanvasElement>('view2d'); const g2 = c2.getContext('2d')!;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.info.autoReset = false;
  let pr = Math.min(window.devicePixelRatio || 1, 3);
  const scene = new THREE.Scene();
  scene.background = makeSky('#5ea8e8', '#a8d4f0', '#e6f2e8');
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 120);
  const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x6a5a44, 1.15);
  const sun = new THREE.DirectionalLight(0xfff1d8, 2.4);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 60 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.025;
  const center = new THREE.Vector3(W / 2, 0, H / 2);
  const sunDir = new THREE.Vector3(-0.55, 1.0, 0.35).normalize();
  sun.position.copy(center).addScaledVector(sunDir, 30); sun.target.position.copy(center);
  scene.add(hemi, sun, sun.target);
  const world = buildWorld(scene, makeFlame());
  const blobTex = makeBlob();

  const methods: Method[] = ['A', 'B', 'C'];
  const walkers = methods.map((m, i) => new Walker(m, imgs[i], 1 + i * 2, RANGES.flat[0]));
  for (const w of walkers) { w.setBlobTexture(blobTex); scene.add(w.group); }
  // 2D 表示用にアトラス画像を保持
  const atlas: Record<Method, HTMLImageElement> = { A: imgs[0], B: imgs[1], C: imgs[2] };

  // --- 足跡 (接地位置の可視化)
  interface FP { mesh: THREE.Mesh; t: number; m: Method; x: number; z: number }
  const fps: FP[] = [];
  const fpGeo = new THREE.PlaneGeometry(0.1, 0.06); fpGeo.rotateX(-Math.PI / 2);
  const footprint = (w: Walker, x: number, z: number) => {
    const mat = new THREE.MeshBasicMaterial({ color: METHOD_COL[w.method], transparent: true, opacity: 0.9, depthWrite: false });
    const mesh = new THREE.Mesh(fpGeo, mat); mesh.renderOrder = 3.5;
    mesh.position.set(x, surfaceY(x, z) + 0.02, z); mesh.visible = opts.contact;
    scene.add(mesh); fps.push({ mesh, t: 0, m: w.method, x, z });
    while (fps.length > 90) { const f = fps.shift()!; scene.remove(f.mesh); (f.mesh.material as THREE.Material).dispose(); }
  };
  for (const w of walkers) w.onFootstep = (ww, x, z) => footprint(ww, x, z);

  // --- カメラ
  let yaw = YAW.fr, yawFrom = yaw, yawTo = yaw, yawT = 1;
  let zoomN = 1;
  const target = new THREE.Vector3(3, 0.3, 3);
  const cssPerUnit = () => (zoomN * PPU) / pr;
  function defaultZoom() { zoomN = Math.max(1, Math.round(((Math.min(innerWidth, innerHeight) / 4.6) * pr) / PPU)); }
  const post = new PostFX(renderer);
  function resize() {
    pr = Math.min(window.devicePixelRatio || 1, 3);
    renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight, false);
    post.setSize(innerWidth * pr, innerHeight * pr);
    for (const c of [ov, c2]) { c.width = Math.round(innerWidth * pr); c.height = Math.round(innerHeight * pr); }
  }
  function updateCamera() {
    const s = cssPerUnit();
    camera.left = -innerWidth / 2 / s; camera.right = innerWidth / 2 / s; camera.top = innerHeight / 2 / s; camera.bottom = -innerHeight / 2 / s;
    camera.updateProjectionMatrix();
    const d = 40;
    camera.position.set(target.x + Math.sin(yaw) * Math.cos(PITCH) * d, target.y + Math.sin(PITCH) * d, target.z + Math.cos(yaw) * Math.cos(PITCH) * d);
    camera.lookAt(target); camera.updateMatrixWorld();
    if (yawT >= 1) {
      const R = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), U = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
      const px = 1 / (s * pr);
      const r = camera.position.dot(R), u = camera.position.dot(U);
      camera.position.addScaledVector(R, Math.round(r / px) * px - r).addScaledVector(U, Math.round(u / px) * px - u);
      camera.updateMatrixWorld();
    }
  }
  defaultZoom(); resize();
  addEventListener('resize', () => { resize(); });

  // --- 往復の制御: 3 体そろって止まったら、同じ目標へ同時に出発させる
  let waitT = 0.6; let trips = 0; let leg = 0;
  const speedPx = () => (opts.run ? RUN_PX : WALK_PX) * opts.speed;
  function resetCourse() {
    const [a] = RANGES[opts.terrain];
    for (const w of walkers) w.reset(a, 1);
    for (const f of fps) { scene.remove(f.mesh); (f.mesh.material as THREE.Material).dispose(); }
    fps.length = 0; waitT = 0.6; leg = 0;
    for (const w of walkers) w.maxSlide = 0;
  }
  function control(dt: number) {
    if (walkers.some((w) => w.busy)) return;
    waitT -= dt; if (waitT > 0) return;
    const [a, b] = RANGES[opts.terrain];
    const tx = leg % 2 === 0 ? b : a; leg++;
    for (const w of walkers) w.goTo(tx, opts.run);
    waitT = 0.6; trips++;
  }

  // --- UI
  const chip = (id: string, label: () => string, on: () => boolean, fn: () => void) => {
    const el = $(id); const upd = () => { el.textContent = label(); el.classList.toggle('on', on()); };
    el.addEventListener('click', () => { fn(); refresh(); }); upd(); return upd;
  };
  const ups: (() => void)[] = [];
  const refresh = () => { ups.forEach((u) => u()); };
  ups.push(chip('tMode', () => (opts.mode === '3d' ? '表示: HD-2D' : '表示: 2D'), () => opts.mode === '2d', () => { opts.mode = opts.mode === '3d' ? '2d' : '3d'; applyMode(); }));
  ups.push(chip('tView', () => `向き: ${VIEW_NAME[opts.view]}`, () => false, () => { const vs: View[] = ['fr', 'fl', 'bl', 'br']; setView(vs[(vs.indexOf(opts.view) + 1) % 4]); }));
  ups.push(chip('tTerrain', () => (opts.terrain === 'flat' ? '地形: 平地' : '地形: 階段'), () => opts.terrain === 'stairs', () => { opts.terrain = opts.terrain === 'flat' ? 'stairs' : 'flat'; resetCourse(); }));
  ups.push(chip('tRun', () => (opts.run ? '走る' : '歩く'), () => opts.run, () => { opts.run = !opts.run; }));
  ups.push(chip('tSlow', () => (opts.slow ? 'スロー 1/4' : '通常速度'), () => opts.slow, () => { opts.slow = !opts.slow; }));
  ups.push(chip('tPause', () => (opts.paused ? '▶ 再生' : '⏸ 一時停止'), () => opts.paused, () => { opts.paused = !opts.paused; }));
  ups.push(chip('tStep', () => 'コマ送り ▸', () => false, () => { opts.paused = true; stepReq = true; }));
  ups.push(chip('tSkel', () => '骨格', () => opts.skel, () => { opts.skel = !opts.skel; }));
  ups.push(chip('tCom', () => '重心', () => opts.com, () => { opts.com = !opts.com; }));
  ups.push(chip('tContact', () => '接地', () => opts.contact, () => { opts.contact = !opts.contact; for (const f of fps) f.mesh.visible = opts.contact; }));
  ups.push(chip('tPost', () => (opts.post ? 'HD-2D効果 ON' : 'HD-2D効果 OFF'), () => opts.post, () => { opts.post = !opts.post; }));
  ups.push(chip('bDemo', () => (opts.demo ? '■ デモ停止' : '▶ 自動デモ'), () => opts.demo, () => { opts.demo ? stopDemo() : startDemo(); }));
  for (const m of methods) ups.push(chip('s' + m, () => METHOD_NAME[m], () => opts.show[m], () => { opts.show[m] = !opts.show[m]; }));
  const spd = $<HTMLInputElement>('speed'); const spdL = $('speedL');
  const onSpeed = () => { opts.speed = Number(spd.value) / 100; spdL.textContent = `${spd.value}%`; };
  spd.addEventListener('input', onSpeed); onSpeed();
  $('bZoomIn').addEventListener('click', () => { zoomN = Math.min(12, zoomN + 1); });
  $('bZoomOut').addEventListener('click', () => { zoomN = Math.max(1, zoomN - 1); });
  $('bPanel').addEventListener('click', () => document.body.classList.toggle('panel-closed'));
  let stepReq = false;

  function setView(v: View) {
    opts.view = v; yawFrom = yaw; yawTo = YAW[v];
    let d = yawTo - yawFrom; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI; yawTo = yawFrom + d; yawT = 0;
    refresh();
  }
  function applyMode() {
    const is2d = opts.mode === '2d';
    canvas.style.display = is2d ? 'none' : 'block'; c2.style.display = is2d ? 'block' : 'none';
  }
  applyMode();

  const toastEl = $('toast'); let toastT = 0;
  const toast = (s: string) => { toastEl.textContent = s; toastEl.classList.add('on'); toastT = 2.2; };

  // --- 自動デモ: 向き・地形・歩き/走りを順に切り替えながら往復させる
  const DEMO: { view: View; terrain: 'flat' | 'stairs'; run: boolean; mode: '3d' | '2d'; skel: boolean; slow: boolean; trips: number; msg: string }[] = [
    { view: 'fr', terrain: 'flat', run: false, mode: '3d', skel: false, slow: false, trips: 2, msg: '平地を歩く (前右 → 後左)' },
    { view: 'fl', terrain: 'flat', run: false, mode: '3d', skel: false, slow: false, trips: 2, msg: '平地を歩く (前左 → 後右)' },
    { view: 'fr', terrain: 'flat', run: false, mode: '2d', skel: true, slow: true, trips: 1, msg: '2D 表示・骨格と重心・スロー' },
    { view: 'br', terrain: 'flat', run: true, mode: '3d', skel: false, slow: false, trips: 2, msg: '走る' },
    { view: 'fr', terrain: 'stairs', run: false, mode: '3d', skel: false, slow: false, trips: 2, msg: '階段を上り下りする' },
    { view: 'bl', terrain: 'stairs', run: false, mode: '3d', skel: false, slow: false, trips: 2, msg: '階段 (後左 → 前右)' },
  ];
  let demoIdx = 0, demoTrips0 = 0;
  function applyDemo() {
    const d = DEMO[demoIdx];
    opts.mode = d.mode; opts.run = d.run; opts.skel = d.skel; opts.com = d.skel; opts.slow = d.slow;
    if (opts.terrain !== d.terrain) { opts.terrain = d.terrain; resetCourse(); }
    setView(d.view); applyMode(); toast(d.msg); demoTrips0 = trips; refresh();
  }
  function startDemo() { opts.demo = true; demoIdx = 0; applyDemo(); }
  function stopDemo() { opts.demo = false; refresh(); }

  // --- 骨格・重心・接地の重ね描き (3D でも 2D でも同じ関数)
  function drawOverlay(g: CanvasRenderingContext2D, w: Walker, axS: number, ayS: number, s: number) {
    const sk: SkelMeta | null = w.skel;
    const [ax, ay] = META.anchor[w.view];
    const P = (p: number[]) => [axS + (p[0] - ax) * s, ayS + (p[1] - ay) * s];
    g.lineWidth = Math.max(1.5, s * 0.45); g.lineCap = 'round';
    if (sk && opts.skel) {
      for (const [leg, col] of [['leg_b', '#ffa040'], ['leg_f', '#50dcff']] as const) {
        const L = sk.legs[leg]; if (!L) continue;
        const pts = [L.hip, L.knee, L.ankle, L.toe].filter((p): p is number[] => !!p).map(P);
        g.strokeStyle = col; g.beginPath(); pts.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.stroke();
        g.fillStyle = col; for (const q of pts) { g.beginPath(); g.arc(q[0], q[1], Math.max(2, s * 0.7), 0, 7); g.fill(); }
      }
    }
    if (sk && opts.com && sk.com) {
      const c = P(sk.com);
      g.strokeStyle = 'rgba(255,240,80,.75)'; g.lineWidth = Math.max(1, s * 0.3);
      g.beginPath(); g.moveTo(c[0], c[1]); g.lineTo(c[0], ayS); g.stroke();
      g.fillStyle = '#ffee44'; g.beginPath(); g.arc(c[0], c[1], Math.max(3, s * 1.1), 0, 7); g.fill();
      g.strokeStyle = '#000'; g.lineWidth = 1; g.stroke();
    }
    if (sk && opts.contact) {
      for (const leg of ['leg_b', 'leg_f']) {
        const L = sk.legs[leg]; if (!L || !L.cpt) continue;
        const q = P(L.cpt); const r = Math.max(3, s * 1.2);
        g.fillStyle = L.contact === 'toe' ? '#ff4fd0' : '#ff3030';
        g.fillRect(q[0] - r, q[1] - r * 0.5, r * 2, r);
      }
    }
    if (!sk && (opts.skel || opts.com) && w.method === 'A') {
      g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(axS - 30, ayS + 4, 60, 14);
      g.fillStyle = '#fff'; g.font = `${10}px sans-serif`; g.textAlign = 'center'; g.fillText('骨格なし', axS, ayS + 15);
    }
    // ラベル
    const lx = axS, ly = ayS - 64 * s;
    g.font = `bold ${Math.round(11 * Math.min(2.2, Math.max(1, s / 2)))}px sans-serif`; g.textAlign = 'center';
    g.lineWidth = 3; g.strokeStyle = '#000'; g.strokeText(METHOD_NAME[w.method], lx, ly);
    g.fillStyle = METHOD_COL[w.method]; g.fillText(METHOD_NAME[w.method], lx, ly);
  }

  // --- 2D 表示: 3 体を横 (縦長画面では縦) に並べ、それぞれの骨盤を中心に地面を流す
  function draw2D() {
    const Wd = c2.width, Hd = c2.height;
    g2.imageSmoothingEnabled = false;
    g2.fillStyle = '#2f4a32'; g2.fillRect(0, 0, Wd, Hd);
    const shown = walkers.filter((w) => opts.show[w.method]);
    const portrait = false;   // 縦長でも横に 3 体並べる (同じ高さで足元を見比べやすい)
    const n = Math.max(1, shown.length);
    const pw = portrait ? Wd : Wd / n, ph = portrait ? Hd / n : Hd;
    const scale = Math.max(1, Math.floor(Math.min(pw / 66, (Hd * 0.5) / 66)));
    shown.forEach((w, i) => {
      const ox = portrait ? 0 : i * pw, oy = portrait ? i * ph : 0;
      g2.save(); g2.beginPath(); g2.rect(ox, oy, pw, ph); g2.clip();
      g2.fillStyle = i % 2 ? '#3a5a3c' : '#36553a'; g2.fillRect(ox, oy, pw, ph);
      const cx = Math.round(ox + pw / 2), cy = Math.round(Hd * (Hd > Wd ? 0.5 : 0.66));
      const [fx, fy] = FWD[w.view];
      const lx = fx, ly = -fy; // 横方向の地面の軸
      const z = w.lane + 0.5;
      // 地面: 12px ごとの線 (階段の段の縁と一致)。高さは地形から
      const S = (wx: number, lat: number, h: number) => {
        const s = (wx - w.p) * PPU * w.dir;
        return [cx + (fx * s + lx * lat) * scale, cy + (fy * s + ly * lat - 0.819 * (h - w.y) * PPU) * scale];
      };
      const x0 = Math.floor(w.p * 4 - 30) / 4, x1 = x0 + 15;
      for (let k = 0; k <= 60; k++) {
        const a = x0 + k / 4, b = a + 0.25;
        const h = surfaceY(a + 0.125, z);
        const q = [S(a, -70, h), S(b, -70, h), S(b, 70, h), S(a, 70, h)];
        g2.fillStyle = k % 2 ? 'rgba(120,150,100,.55)' : 'rgba(100,130,86,.55)';
        if (h > 0.01) g2.fillStyle = k % 2 ? 'rgba(170,165,150,.8)' : 'rgba(150,146,134,.8)';
        g2.beginPath(); q.forEach((p, j) => (j ? g2.lineTo(p[0], p[1]) : g2.moveTo(p[0], p[1]))); g2.closePath(); g2.fill();
        const h2 = surfaceY(b + 0.01, z);
        if (Math.abs(h2 - h) > 0.01) {  // 蹴上げ
          const r = [S(b, -70, h), S(b, 70, h), S(b, 70, h2), S(b, -70, h2)];
          g2.fillStyle = 'rgba(90,84,76,.9)';
          g2.beginPath(); r.forEach((p, j) => (j ? g2.lineTo(p[0], p[1]) : g2.moveTo(p[0], p[1]))); g2.closePath(); g2.fill();
        }
        if (b > x1) break;
      }
      // 足跡
      if (opts.contact) for (const f of fps) if (f.m === w.method) {
        const q = S(f.x, (f.z - z) * PPU * 0.9, surfaceY(f.x, f.z));
        g2.fillStyle = METHOD_COL[w.method]; g2.globalAlpha = Math.max(0, 1 - f.t / 6);
        g2.fillRect(q[0] - scale * 2, q[1] - scale, scale * 4, scale * 2); g2.globalAlpha = 1;
      }
      // 影とキャラ
      g2.fillStyle = 'rgba(0,0,0,.35)'; g2.beginPath(); g2.ellipse(cx, cy, 13 * scale, 5 * scale, 0, 0, 7); g2.fill();
      const r = w.atlasRect(); const [ax, ay] = META.anchor[w.view];
      g2.drawImage(atlas[w.method], r.sx, r.sy, r.w, r.h, cx - ax * scale, cy - ay * scale, r.w * scale, r.h * scale);
      drawOverlay(g2, w, cx, cy, scale);
      g2.restore();
    });
  }

  // --- メインループ
  const clock = new THREE.Clock();
  let time = 0, frames = 0, fpsT = 0, cpuAcc = 0;
  const statsEl = $('stats');
  const v3 = new THREE.Vector3();
  function simulate(dt: number) {
    for (const w of walkers) w.speedPx = speedPx();
    control(dt);
    for (const w of walkers) w.update(dt);
    for (const f of fps) { f.t += dt; (f.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 - f.t / 7); }
    time += dt;
    if (opts.demo && trips - demoTrips0 >= DEMO[demoIdx].trips * 2 && !walkers.some((w) => w.busy)) { demoIdx = (demoIdx + 1) % DEMO.length; applyDemo(); }
  }
  function frame() {
    const t0 = performance.now();
    const rdt = Math.min(0.05, clock.getDelta());
    if (stepReq) { stepReq = false; simulate(walkers[1].A.adv ? (walkers[1].A.adv![0] / speedPx()) : 1 / 15); }
    else if (!opts.paused) simulate(rdt * (opts.slow ? 0.25 : 1));
    if (yawT < 1) {
      yawT = Math.min(1, yawT + rdt / 0.6);
      const e = yawT < 0.5 ? 4 * yawT ** 3 : 1 - (-2 * yawT + 2) ** 3 / 2;
      yaw = yawFrom + (yawTo - yawFrom) * e;
    }
    const sunYaw = Math.atan2(sunDir.x, sunDir.z);
    for (const w of walkers) { w.sync(yaw, sunYaw, rdt); w.group.visible = opts.show[w.method]; }
    // カメラは 3 体の中心を追う
    let mx = 0, my = 0, mz = 0; for (const w of walkers) { mx += w.p; my += w.y; mz += w.lane + 0.5; }
    const k = Math.min(1, rdt * 3);
    target.x += (mx / 3 - target.x) * k; target.y += (my / 3 + 0.35 - target.y) * k; target.z += (mz / 3 - target.z) * k;
    updateCamera();
    world.update(time);
    og.clearRect(0, 0, ov.width, ov.height);
    if (opts.mode === '3d') {
      renderer.info.reset();
      if (opts.post) post.render(scene, camera, time); else { renderer.setRenderTarget(null); renderer.render(scene, camera); }
      const s = zoomN; // 描画ピクセル / スプライト画素
      for (const w of walkers) if (opts.show[w.method]) {
        v3.copy(w.group.position).project(camera);
        const sx = (v3.x * 0.5 + 0.5) * ov.width, sy = (-v3.y * 0.5 + 0.5) * ov.height;
        drawOverlay(og, w, sx, sy, s);
      }
    } else draw2D();
    cpuAcc += performance.now() - t0; frames++; fpsT += rdt;
    if (fpsT > 0.5) {
      const inf = renderer.info;
      const fr = walkers.map((w) => `${w.method}:${w.anim} ${w.frame + 1}/${w.A.frames}`).join(' · ');
      statsEl.textContent = `FPS ${(frames / fpsT).toFixed(0)} · CPU ${(cpuAcc / frames).toFixed(1)}ms · DC ${opts.mode === '3d' ? inf.render.calls : 0} · ${fr}`;
      frames = 0; fpsT = 0; cpuAcc = 0;
    }
    if (toastT > 0 && (toastT -= rdt) <= 0) toastEl.classList.remove('on');
    requestAnimationFrame(frame);
  }
  document.body.classList.add('ready');
  requestAnimationFrame(frame);

  // --- 自動テスト用フック
  (window as unknown as { __nat: unknown }).__nat = {
    opts, walkers, META,
    state: () => ({
      yaw, yawDone: yawT >= 1, zoomN, mode: opts.mode, view: opts.view, terrain: opts.terrain, trips,
      walkers: walkers.map((w) => ({ m: w.method, p: w.p, y: w.y, dir: w.dir, state: w.state, anim: w.anim, frame: w.frame, view: w.view, phase: w.phase, maxSlide: w.maxSlide, changes: w.frameChanges })),
      footprints: fps.map((f) => ({ m: f.m, x: f.x, z: f.z })),
    }),
    sim: (sec: number, step = 1 / 60) => { for (let t = 0; t < sec; t += step) simulate(step); },
    setView, setTerrain: (t: 'flat' | 'stairs') => { opts.terrain = t; resetCourse(); refresh(); },
    setRun: (r: boolean) => { opts.run = r; refresh(); },
    setMode: (m: '3d' | '2d') => { opts.mode = m; applyMode(); refresh(); },
    setZoom: (z: number) => { zoomN = z; },
    resetCourse, startDemo, stopDemo,
    project: (x: number, y: number, z: number) => { v3.set(x, y, z).project(camera); return [(v3.x * 0.5 + 0.5) * innerWidth, (-v3.y * 0.5 + 0.5) * innerHeight]; },
    refresh,
  };
}
main();
