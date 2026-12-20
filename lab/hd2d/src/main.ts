// HD-2D 戦術マップ技術検証: エントリーポイント
import * as THREE from 'three';
import warriorUrl from '../assets/warrior.png';
import knightUrl from '../assets/knight.png';
import { buildWorld } from './terrain';
import { Character, PITCH, PPU } from './character';
import { FX } from './fx';
import { makeBlob, makeFlame, makeSky } from './textures';
import { findPath, pathToAdjacent, tileAt, standable, surfaceY, W, H, type Tile } from './map';
import { PostFX } from './post';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}
function imageData(img: HTMLImageElement) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d')!; g.drawImage(img, 0, 0); return g.getImageData(0, 0, img.width, img.height);
}

const opts = {
  newWalk: true, shadows: true, lights: true, time: 'day' as 'day' | 'evening' | 'night',
  grid: false, slow: false, post: true, follow: true, snap: true, hires: true,
  paused: false, breakOnHit: false, // 自動テスト用
};

async function main() {
  const [wImg, kImg] = await Promise.all([loadImage(warriorUrl), loadImage(knightUrl)]);
  const canvas = $<HTMLCanvasElement>('view');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.info.autoReset = false;
  const maxPR = () => (opts.hires ? Math.min(window.devicePixelRatio || 1, 3) : Math.min(window.devicePixelRatio || 1, 1.5));
  let pr = maxPR();

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 120);

  // --- 光
  const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x6a5a44, 1.1);
  const amb = new THREE.AmbientLight(0xffffff, 0); // ライトOFF比較用のフラット光
  const sun = new THREE.DirectionalLight(0xfff1d8, 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -11; sun.shadow.camera.right = 11; sun.shadow.camera.top = 11; sun.shadow.camera.bottom = -11;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 60;
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.025;
  const center = new THREE.Vector3(W / 2, 0, H / 2);
  sun.target.position.copy(center);
  scene.add(hemi, amb, sun, sun.target);

  const world = buildWorld(scene, makeFlame());
  const fx = new FX(scene, camera);
  const blobTex = makeBlob();

  const player = new Character({ name: '戦士', image: wImg, tint: 0xffffff, silhouette: 0x7fd0ff, tile: [3, 10], facing: [0, -1], hp: 70 }, imageData(wImg));
  const enemy = new Character({ name: '黒騎士', image: kImg, tint: 0xffffff, silhouette: 0xff6a5a, tile: [8, 3], facing: [0, 1], hp: 140 }, imageData(kImg));
  for (const c of [player, enemy]) { c.setBlobTexture(blobTex); scene.add(c.group); }
  const chars = [player, enemy];

  // --- 時間帯
  const skies = {
    day: makeSky('#5ea8e8', '#a8d4f0', '#e6f2e8'),
    evening: makeSky('#3a3868', '#d8826a', '#ffd08a'),
    night: makeSky('#05081a', '#101a3a', '#24325a'),
  };
  const sunDir = new THREE.Vector3();
  function applyTime() {
    const t = opts.time;
    if (t === 'day') {
      sunDir.set(-0.55, 1.0, 0.35).normalize(); sun.color.set(0xfff1d8); sun.intensity = 2.4;
      hemi.color.set(0xcfe6ff); hemi.groundColor.set(0x6a5a44); hemi.intensity = 1.15;
    } else if (t === 'evening') {
      sunDir.set(-1.0, 0.42, -0.25).normalize(); sun.color.set(0xffa860); sun.intensity = 2.3;
      hemi.color.set(0xffb8a0); hemi.groundColor.set(0x403050); hemi.intensity = 0.8;
    } else {
      sunDir.set(0.45, 0.9, -0.6).normalize(); sun.color.set(0x9ab4ff); sun.intensity = 0.8;
      hemi.color.set(0x4a5a98); hemi.groundColor.set(0x1a1a2a); hemi.intensity = 0.75;
    }
    scene.background = skies[t];
    sun.position.copy(center).addScaledVector(sunDir, 30);
    const night = t === 'night';
    for (const tc of world.torches) { tc.light.intensity = night && opts.lights ? 5 : 0; tc.light.userData.on = night; }
    sun.visible = opts.lights; hemi.visible = opts.lights; amb.intensity = opts.lights ? 0 : 2.6;
    sun.castShadow = opts.shadows;
    for (const c of chars) { c.caster.castShadow = opts.shadows; c.blob.visible = opts.shadows; }
    (world.water.material as THREE.MeshLambertMaterial).emissive.set(night ? 0x061428 : 0x0a2a4a);
  }
  applyTime();

  // --- カメラ
  let yaw = Math.PI / 4, yawFrom = yaw, yawTo = yaw, yawT = 1;
  let zoomN = 1; // 1スプライト画素 = zoomN 描画ピクセル
  const target = new THREE.Vector3(player.pos.x, 0.4, player.pos.z);
  let shake = 0;
  const cssPerUnit = () => (zoomN * PPU) / pr;
  function defaultZoom() {
    const short = Math.min(innerWidth, innerHeight);
    zoomN = Math.max(1, Math.round(((short / 12) * pr) / PPU));
  }
  function resize() {
    pr = maxPR();
    renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight, false);
    post.setSize(innerWidth * pr, innerHeight * pr);
  }
  function updateCamera() {
    const s = cssPerUnit();
    camera.left = -innerWidth / 2 / s; camera.right = innerWidth / 2 / s; camera.top = innerHeight / 2 / s; camera.bottom = -innerHeight / 2 / s;
    camera.updateProjectionMatrix();
    const d = 40;
    camera.position.set(target.x + Math.sin(yaw) * Math.cos(PITCH) * d, target.y + Math.sin(PITCH) * d, target.z + Math.cos(yaw) * Math.cos(PITCH) * d);
    camera.lookAt(target);
    if (shake > 0) { camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake; }
    camera.updateMatrixWorld();
    // 回転していないときは画面ピクセルにスナップして、ドットのちらつきを防ぐ
    if (opts.snap && yawT >= 1) {
      const R = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), U = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
      const px = 1 / (s * pr);
      const r = camera.position.dot(R), u = camera.position.dot(U);
      camera.position.addScaledVector(R, Math.round(r / px) * px - r).addScaledVector(U, Math.round(u / px) * px - u);
      camera.updateMatrixWorld();
    }
  }
  function rotate(dir: 1 | -1) {
    yawFrom = yaw; yawTo = Math.round((yawTo - Math.PI / 4) / (Math.PI / 2)) * (Math.PI / 2) + Math.PI / 4 + dir * (Math.PI / 2); yawT = 0;
  }
  const camLabel = () => {
    const k = (((Math.round((yawTo - Math.PI / 4) / (Math.PI / 2)) % 4) + 4) % 4);
    return ['南東', '北東', '北西', '南西'][k];
  };

  const post = new PostFX(renderer);
  defaultZoom(); resize();
  window.addEventListener('resize', () => { resize(); });

  // --- 入力: タップ移動 / ドラッグでパン / ピンチでズーム / 2本指ひねりで回転
  const ray = new THREE.Raycaster();
  const ptrs = new Map<number, { x: number; y: number; sx: number; sy: number }>();
  let drag = false, pinch0 = 0, zoom0 = 1, twist0 = 0, twisted = false;
  const blocked = (who: Character) => (x: number, z: number) => chars.some((c) => c !== who && c.tile[0] === x && c.tile[1] === z);
  const ndc = (x: number, y: number) => new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY });
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); zoom0 = zoomN; twist0 = Math.atan2(b.y - a.y, b.x - a.x); twisted = false; drag = true;
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (ptrs.size === 1) {
      if (!drag && Math.hypot(p.x - p.sx, p.y - p.sy) > 10) drag = true;
      if (drag) {
        const s = cssPerUnit();
        const rx = Math.cos(yaw), rz = -Math.sin(yaw), fx_ = -Math.sin(yaw), fz = -Math.cos(yaw);
        target.x -= (dx / s) * rx; target.z -= (dx / s) * rz;
        target.x += (dy / s / Math.sin(PITCH)) * fx_; target.z += (dy / s / Math.sin(PITCH)) * fz;
        target.x = THREE.MathUtils.clamp(target.x, -1, W + 1); target.z = THREE.MathUtils.clamp(target.z, -1, H + 1);
        setFollow(false);
      }
    } else if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      zoomN = THREE.MathUtils.clamp(zoom0 * (d / pinch0), 0.6, 8);
      let tw = Math.atan2(b.y - a.y, b.x - a.x) - twist0; tw = Math.atan2(Math.sin(tw), Math.cos(tw));
      if (!twisted && Math.abs(tw) > 0.6) { twisted = true; rotate(tw > 0 ? -1 : 1); }
    }
  });
  const end = (e: PointerEvent) => {
    const p = ptrs.get(e.pointerId); ptrs.delete(e.pointerId);
    if (!p) return;
    if (ptrs.size === 0) {
      if (!drag) onTap(e.clientX, e.clientY);
      drag = false;
      if (opts.snap) zoomN = Math.max(1, Math.round(zoomN));
    }
  };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault(); zoomN = THREE.MathUtils.clamp(zoomN * (e.deltaY > 0 ? 0.8 : 1.25), 1, 8); if (opts.snap) zoomN = Math.round(zoomN);
  }, { passive: false });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'q') rotate(-1); if (e.key === 'e') rotate(1);
    if (e.key === '+' || e.key === '=') zoomBy(1); if (e.key === '-') zoomBy(-1);
  });
  const zoomBy = (d: number) => { zoomN = THREE.MathUtils.clamp(Math.round(zoomN) + d, 1, 8); };

  function pickTile(x: number, y: number): { tile: Tile | null; char: Character | null } {
    ray.setFromCamera(ndc(x, y), camera);
    // キャラ (透明部分は無視)
    const hits = ray.intersectObjects(chars.map((c) => c.sprite), false);
    for (const h of hits) {
      const c = h.object.userData.char as Character;
      if (h.uv && c.pickAlpha(h.uv.x, h.uv.y) > 100) return { tile: tileAt(c.tile[0], c.tile[1]), char: c };
    }
    const th = ray.intersectObjects(world.pickables, false)[0];
    if (!th) return { tile: null, char: null };
    const n = th.face!.normal.clone().transformDirection(th.object.matrixWorld);
    const p = th.point.clone().addScaledVector(n, -0.02);
    return { tile: tileAt(Math.floor(p.x), Math.floor(p.z)), char: null };
  }

  function onTap(x: number, y: number) {
    if (demoRunning) return;
    const { tile, char } = pickTile(x, y);
    if (char === enemy || (tile && tile.x === enemy.tile[0] && tile.z === enemy.tile[1])) { commandAttack(); return; }
    if (!tile) return;
    commandMove(tile.x, tile.z);
  }

  function commandMove(x: number, z: number): boolean {
    if (!player.alive || player.busy) return false;
    const t = tileAt(x, z)!;
    const from = player.state === 'walk' && player.path.length > 1 ? player.path[player.seg + 1] : player.tile;
    const path = standable(t) ? findPath(from[0], from[1], x, z, blocked(player)) : null;
    fx.showMarker(x + 0.5, surfaceY(x + 0.5, z + 0.5), z + 0.5, !!path);
    if (!path) { toast(standable(t) ? 'そこへは行けない' : '通れないマス'); return false; }
    // 歩行中なら今の区間を歩き切ってから新しい経路へ
    const full = player.state === 'walk' && player.path.length > 1 ? [player.path[player.seg], ...path] : path;
    const keepT = player.state === 'walk' ? player.segT : 0;
    player.oldWalk = !opts.newWalk;
    player.moveAlong(full, () => { fx.marker.visible = false; fx.clearPath(); });
    player.segT = keepT;
    fx.showPath(full.map(([px, pz]) => new THREE.Vector3(px + 0.5, surfaceY(px + 0.5, pz + 0.5), pz + 0.5)));
    return true;
  }

  let pendingCounter: number | null = null;
  // 戦闘の間合いもスロー時は遅らせる
  const later = (ms: number, fn: () => void) => window.setTimeout(fn, ms / (opts.slow ? 0.25 : 1));
  function commandAttack(): Promise<void> {
    return new Promise((res) => {
      if (!player.alive || player.busy || !enemy.alive) { res(); return; }
      const path = pathToAdjacent(player.tile[0], player.tile[1], enemy.tile[0], enemy.tile[1], blocked(player));
      if (!path) { toast('敵に近づけない'); res(); return; }
      player.oldWalk = !opts.newWalk;
      fx.showMarker(enemy.pos.x, enemy.pos.y, enemy.pos.z, true);
      fx.showPath(path.map(([px, pz]) => new THREE.Vector3(px + 0.5, surfaceY(px + 0.5, pz + 0.5), pz + 0.5)));
      player.moveAlong(path, () => {
        fx.marker.visible = false; fx.clearPath();
        player.face(enemy.pos.x, enemy.pos.z); player.attack();
        attackDone = res;
      });
    });
  }
  let attackDone: (() => void) | null = null;

  const screenAngle = (from: THREE.Vector3, to: THREE.Vector3) => {
    const a = from.clone().project(camera), b = to.clone().project(camera);
    return Math.atan2((b.y - a.y) * innerHeight, (b.x - a.x) * innerWidth);
  };
  const dmgRoll = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));
  let hitStop = 0;

  function resolveHit(att: Character, def: Character, dmg: number) {
    const at = def.pos.clone().add(new THREE.Vector3(0, 0.62, 0));
    fx.sparks(at, att === player ? 0xfff0a0 : 0xffa080);
    def.hurt(dmg, att.pos);
    fx.number(def.pos.clone().add(new THREE.Vector3(0, 1.45, 0)), dmg, def === enemy);
    hitStop = 0.07; shake = 0.06;
    updateHud();
    if (!def.alive) {
      toast(def === enemy ? '黒騎士を倒した！ (3秒後に復活)' : '戦士が倒れた… (3秒後に復活)');
      setTimeout(() => { def.revive(); updateHud(); toast(def === enemy ? '黒騎士が立ち上がった' : '戦士が立ち上がった'); }, 3000);
    }
  }

  const onFrame = (c: Character, anim: string, frame: number) => {
    if (anim !== 'attack') return;
    const foe = c === player ? enemy : player;
    if (frame === 2) {
      const mid = c.pos.clone().lerp(foe.pos, 0.78).add(new THREE.Vector3(0, 0.72, 0));
      const ang = screenAngle(c.pos, foe.pos);
      fx.slash(mid, ang - Math.PI / 2 + 0.3, c.view[1] === 'l');
    }
    if (frame === 3 && opts.breakOnHit) opts.paused = true;
    if (frame === 3) {
      const adj = Math.abs(c.tile[0] - foe.tile[0]) + Math.abs(c.tile[1] - foe.tile[1]) === 1;
      if (adj && foe.alive) {
        resolveHit(c, foe, c === player ? dmgRoll(22, 31) : dmgRoll(9, 15));
        if (c === player && enemy.alive) {
          // 反撃: 向き直ってから斬り返す
          pendingCounter = later(380, () => {
            pendingCounter = null;
            if (!enemy.alive || !player.alive) return finishExchange();
            const go = () => {
              if (!enemy.alive || !player.alive) return finishExchange();
              if (enemy.state !== 'idle') { later(60, go); return; }
              enemy.face(player.pos.x, player.pos.z);
              later(160, () => { if (enemy.alive && player.alive) enemy.attack(); else finishExchange(); });
            };
            go();
          });
        } else if (c === player) later(600, finishExchange);
      } else if (c === player) later(300, finishExchange);
    }
    if (frame === 7 && c === enemy) later(350, finishExchange);
  };
  function finishExchange() { const r = attackDone; attackDone = null; r?.(); }
  player.onFrame = onFrame; enemy.onFrame = onFrame;

  // --- HUD / UI
  const toastEl = $('toast'); let toastTimer = 0;
  function toast(msg: string) { toastEl.textContent = msg; toastEl.classList.add('on'); clearTimeout(toastTimer); toastTimer = window.setTimeout(() => toastEl.classList.remove('on'), 1800); }
  function updateHud() {
    $('hpP').style.width = (100 * player.hp) / player.maxHp + '%'; $('hpE').style.width = (100 * enemy.hp) / enemy.maxHp + '%';
    $('hpPt').textContent = `${player.hp}/${player.maxHp}`; $('hpEt').textContent = `${enemy.hp}/${enemy.maxHp}`;
  }
  updateHud();
  function setFollow(v: boolean) { opts.follow = v; $('bFollow').classList.toggle('on', v); }

  const chip = (id: string, label: () => string, act: () => void, on?: () => boolean) => {
    const el = $(id);
    const refresh = () => { el.textContent = label(); if (on) el.classList.toggle('on', on()); };
    el.addEventListener('click', () => { act(); refresh(); }); refresh();
    return refresh;
  };
  chip('tWalk', () => `歩行: ${opts.newWalk ? '改良' : '旧'}`, () => { opts.newWalk = !opts.newWalk; for (const c of chars) { c.oldWalk = !opts.newWalk; if (c.state === 'walk') c.play(c.oldWalk ? 'walk_old' : 'walk'); } }, () => opts.newWalk);
  chip('tShadow', () => `影: ${opts.shadows ? 'ON' : 'OFF'}`, () => { opts.shadows = !opts.shadows; applyTime(); }, () => opts.shadows);
  chip('tLight', () => `ライト: ${opts.lights ? 'ON' : 'OFF'}`, () => { opts.lights = !opts.lights; applyTime(); }, () => opts.lights);
  chip('tTime', () => `時刻: ${{ day: '昼', evening: '夕', night: '夜' }[opts.time]}`, () => { opts.time = opts.time === 'day' ? 'evening' : opts.time === 'evening' ? 'night' : 'day'; applyTime(); });
  chip('tGrid', () => `グリッド: ${opts.grid ? 'ON' : 'OFF'}`, () => { opts.grid = !opts.grid; world.grid.visible = opts.grid; }, () => opts.grid);
  chip('tSlow', () => `速度: ${opts.slow ? 'スロー' : '通常'}`, () => { opts.slow = !opts.slow; }, () => opts.slow);
  chip('tPost', () => `HD-2D効果: ${opts.post ? 'ON' : 'OFF'}`, () => { opts.post = !opts.post; }, () => opts.post);
  chip('tRes', () => `解像度: ${opts.hires ? '高' : '軽量'}`, () => { const s = cssPerUnit(); opts.hires = !opts.hires; resize(); zoomN = Math.max(1, Math.round((s * pr) / PPU)); }, () => opts.hires);
  $('bRotL').addEventListener('click', () => rotate(-1));
  $('bRotR').addEventListener('click', () => rotate(1));
  $('bZoomIn').addEventListener('click', () => zoomBy(1));
  $('bZoomOut').addEventListener('click', () => zoomBy(-1));
  $('bFollow').addEventListener('click', () => setFollow(!opts.follow)); setFollow(true);
  $('bPanel').addEventListener('click', () => document.body.classList.toggle('panel-closed'));
  $('bDemo').addEventListener('click', () => runDemo());
  $('bAtk4').addEventListener('click', () => runAttack4());

  // --- デモ: 橋 → 丘 → 段差 → 階段 → 城壁上 → 4方向から攻撃
  let demoRunning = false;
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const walkTo = (x: number, z: number) => new Promise<void>((res) => {
    const check = () => (player.state === 'idle' && player.path.length === 0 ? res() : setTimeout(check, 60));
    if (!commandMove(x, z)) res(); else setTimeout(check, 60);
  });
  async function waitIdle() { while (player.busy || enemy.busy || attackDone) await sleep(80); }
  async function runAttack4(inDemo = false) {
    if (demoRunning && !inDemo) return;
    demoRunning = true; setFollow(true);
    const sides: [number, number][] = [[0, 1], [1, 0], [0, -1], [-1, 0]];
    for (const [dx, dz] of sides) {
      await waitIdle();
      if (!enemy.alive) { await sleep(3200); }
      const tx = enemy.tile[0] + dx, tz = enemy.tile[1] + dz;
      await walkTo(tx, tz);
      await waitIdle();
      await commandAttack();
      await waitIdle(); await sleep(300);
    }
    if (!inDemo) demoRunning = false;
  }
  async function runDemo() {
    if (demoRunning) return;
    demoRunning = true; toast('デモ再生中'); setFollow(true);
    const route: [number, number][] = [[2, 10], [2, 7], [6, 7], [9, 10], [7, 7], [7, 6], [6, 5], [8, 7], [8, 4], [10, 4], [10, 1], [10, 5]];
    for (const [x, z] of route) { await walkTo(x, z); await sleep(150); if (x === 9 && z === 10) { rotate(1); await sleep(600); } if (x === 10 && z === 1) { rotate(-1); await sleep(600); } }
    await runAttack4(true);
    demoRunning = false; toast('デモ終了');
  }

  // --- メインループ
  const clock = new THREE.Clock();
  let manualStep = 0;
  let time = 0, frames = 0, fpsT = 0, cpuAcc = 0, sunCheck = 0;
  const statsEl = $('stats');
  const sunYawOf = () => Math.atan2(sunDir.x, sunDir.z);
  const sunRay = new THREE.Raycaster(); sunRay.far = 40;

  function sunVisibility(c: Character) {
    if (!opts.shadows || !opts.lights) return 1;
    let vis = 0; const hs = [0.2, 0.55, 0.9, 1.2];
    for (const h of hs) {
      sunRay.set(new THREE.Vector3(c.pos.x, c.pos.y + h, c.pos.z), sunDir);
      if (sunRay.intersectObjects(world.occluders, false).length === 0) vis++;
    }
    return 0.0 + vis / hs.length;
  }

  function frame() {
    const t0 = performance.now();
    const rdt = Math.min(0.05, clock.getDelta());
    let dt = opts.paused ? manualStep : rdt * (opts.slow ? 0.25 : 1);
    manualStep = 0;
    if (hitStop > 0) { hitStop -= rdt; dt *= 0.08; }
    time += dt;

    if (yawT < 1) {
      yawT = Math.min(1, yawT + rdt / 0.5);
      const e = yawT < 0.5 ? 4 * yawT ** 3 : 1 - (-2 * yawT + 2) ** 3 / 2;
      yaw = yawFrom + (yawTo - yawFrom) * e;
      $('camDir').textContent = camLabel();
    }
    shake = Math.max(0, shake - rdt * 0.4);

    for (const c of chars) c.update(dt, yaw, sunYawOf());
    if ((sunCheck += rdt) > 0.06) { sunCheck = 0; for (const c of chars) c.sunVisTarget = sunVisibility(c); }
    world.update(time);
    fx.update(dt);

    if (opts.follow) {
      const k = Math.min(1, rdt * 4);
      target.x += (player.pos.x - target.x) * k; target.z += (player.pos.z - target.z) * k; target.y += (player.pos.y + 0.4 - target.y) * k;
    }
    updateCamera();

    renderer.info.reset();
    if (opts.post) post.render(scene, camera, time); else { renderer.setRenderTarget(null); renderer.render(scene, camera); }
    const cpu = performance.now() - t0;

    frames++; fpsT += rdt; cpuAcc += cpu;
    if (fpsT >= 0.5) {
      const inf = renderer.info;
      statsEl.textContent = `FPS ${(frames / fpsT).toFixed(0)} · CPU ${(cpuAcc / frames).toFixed(1)}ms · DC ${inf.render.calls} · Tri ${(inf.render.triangles / 1000).toFixed(1)}k · Tex ${inf.memory.textures} · ${renderer.domElement.width}×${renderer.domElement.height}`;
      (window as any).__hd2dStats = { fps: frames / fpsT, cpu: cpuAcc / frames, calls: inf.render.calls, tris: inf.render.triangles, w: renderer.domElement.width, h: renderer.domElement.height };
      frames = 0; fpsT = 0; cpuAcc = 0;
    }
    requestAnimationFrame(frame);
  }
  $('camDir').textContent = camLabel();
  requestAnimationFrame(frame);
  document.body.classList.add('ready');

  // --- 自動テスト用フック
  const project = (x: number, y: number, z: number) => { const v = new THREE.Vector3(x, y, z).project(camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; };
  (window as any).__hd2d = {
    opts, player, enemy, camera, chars, fx,
    state: () => ({
      player: { tile: player.tile, state: player.state, anim: player.anim, frame: player.frame, view: player.view, hp: player.hp, y: player.pos.y, sunVis: player.uSunVis.value },
      enemy: { tile: enemy.tile, state: enemy.state, anim: enemy.anim, view: enemy.view, hp: enemy.hp },
      yaw: THREE.MathUtils.radToDeg(yaw), zoomN, demoRunning,
    }),
    tileScreen: (x: number, z: number) => project(x + 0.5, surfaceY(x + 0.5, z + 0.5), z + 0.5),
    project, rotate, commandMove, commandAttack, runDemo, runAttack4, applyTime, toast,
    setZoom: (n: number) => { zoomN = n; }, setFollow,
    step: (sec: number) => { manualStep = sec; },
    /** 描画せずにキャラの更新だけを進める (テスト用・決定的) */
    sim: (sec: number) => { for (let t = 0; t < sec; t += 1 / 60) for (const c of chars) c.update(1 / 60, yaw, sunYawOf()); },
    yawNow: () => yaw,
    findPath: (a: [number, number], b: [number, number]) => findPath(a[0], a[1], b[0], b[1], blocked(player)),
    setFacing: (c: Character, f: [number, number]) => { c.facing = f; },
    teleport: (x: number, z: number) => { player.tile = [x, z]; player.path = []; player.state = 'idle'; player.placeAtTile(); target.set(player.pos.x, player.pos.y + 0.4, player.pos.z); },
  };
}

main().catch((e) => { document.body.insertAdjacentHTML('beforeend', `<pre style="color:#f88;position:fixed;top:0;left:0;z-index:99">${String(e?.stack || e)}</pre>`); });
