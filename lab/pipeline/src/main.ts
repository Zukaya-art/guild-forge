// Vol.4 Character Production Pipeline: 同じ工程で作った 6 体 (検証用 5 体 + 既存戦士) を HD-2D マップで比べ、分割・骨格・交換・調整を試すプレビュー
import * as THREE from 'three';
import { get, merge, resolve } from '../../armed/engine/profile';
import { newImg, type Img } from '../../armed/engine/rig';
import { SLOTS, type CharJson, type Slot } from '../core/character';
import { AX, CH, CW, RUN_SPEED, SOLE, type JobProfile } from '../core/motion';
import { GROUPS, PROFILES, type Param } from './assets';
import { H, W, surfaceY } from './map';
import { PostFX } from './post';
import { Actor, WALK_PX, loadActors, type SetName } from './roster';
import { buildWorld } from './terrain';
import { makeBlob, makeFlame, makeSky } from './textures';
import { Tool } from './tool';
import { ANCHOR, PITCH, PPU, Walker, type View } from './walker';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const RANGE = [0.8, 6.2], YAW: Record<View, number> = { fr: Math.PI / 4, fl: (3 * Math.PI) / 4, br: -Math.PI / 4, bl: (5 * Math.PI) / 4 };
const VIEW_NAME: Record<View, string> = { fr: '前右', fl: '前左', br: '後右', bl: '後左' }, VIEW_ORDER: View[] = ['fr', 'fl', 'bl', 'br'];
const COL = ['#ffd84a', '#ff8f7f', '#ff9be8', '#b8c4d8', '#b89bff', '#8fe08a'], FWD: Record<View, [number, number]> = { fr: [0.707, 0.405], fl: [-0.707, 0.405], br: [0.707, -0.405], bl: [-0.707, -0.405] };
type Move = 'walk' | 'guard' | 'run'; const MOVE_NAME: Record<Move, string> = { walk: '通常歩行', guard: '戦闘歩行', run: '走行' };
const opts = { mode: '3d' as '3d' | '2d', view: 'fr' as View, move: 'walk' as Move, speed: 1, slow: false, paused: false, skel: false, com: false, contact: false, post: true, demo: false, parts: false, orig: false, solo: false, sel: 1, show: [true, true, true, true, true, true] };

async function main() {
  const actors = await loadActors(), canvas = $<HTMLCanvasElement>('view'), ov = $<HTMLCanvasElement>('overlay'), og = ov.getContext('2d')!, c2 = $<HTMLCanvasElement>('view2d'), g2 = c2.getContext('2d')!;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.info.autoReset = false;
  let pr = Math.min(window.devicePixelRatio || 1, 3); const scene = new THREE.Scene(); scene.background = makeSky('#5ea8e8', '#a8d4f0', '#e6f2e8'); const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 120);
  const sun = new THREE.DirectionalLight(0xfff1d8, 2.4); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 60 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.025;
  const center = new THREE.Vector3(W / 2, 0, H / 2), sunDir = new THREE.Vector3(-0.55, 1.0, 0.35).normalize(); sun.position.copy(center).addScaledVector(sunDir, 30); sun.target.position.copy(center); scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x6a5a44, 1.15), sun, sun.target);
  const world = buildWorld(scene, makeFlame()), blobTex = makeBlob(), walkers = actors.map((a, i) => new Walker(a.id, a.source(), 1 + i * 2, RANGE[0])); for (const w of walkers) { w.setBlobTexture(blobTex); scene.add(w.group); }
  const vis = () => walkers.filter((_, i) => opts.show[i]), setOf = (): SetName => (opts.move === 'guard' ? 'guard' : 'walk');
  const feed = (i: number) => { const a = actors[i]; a.set = setOf(); a.colored = opts.parts; walkers[i].setSource(a.source()); }, feedAll = () => actors.forEach((_, i) => feed(i));

  // --- 足跡
  const fps: { mesh: THREE.Mesh; t: number; m: string; x: number; z: number }[] = [], fpGeo = new THREE.PlaneGeometry(0.1, 0.06); fpGeo.rotateX(-Math.PI / 2);
  const drop = (f: (typeof fps)[0]) => { scene.remove(f.mesh); (f.mesh.material as THREE.Material).dispose(); };
  walkers.forEach((w, i) => (w.onFootstep = (_, x, z) => { const mesh = new THREE.Mesh(fpGeo, new THREE.MeshBasicMaterial({ color: COL[i], transparent: true, opacity: 0.9, depthWrite: false })); mesh.renderOrder = 3.5; mesh.position.set(x, surfaceY(x, z) + 0.02, z); mesh.visible = opts.contact; scene.add(mesh); fps.push({ mesh, t: 0, m: w.method, x, z }); while (fps.length > 90) drop(fps.shift()!); }));

  // --- カメラ
  let yaw = YAW.fr, yawFrom = yaw, yawTo = yaw, yawT = 1, zoomN = 1, zoom2 = 1, userZoom = false; const target = new THREE.Vector3(3, 0.3, H / 2), panel = $('panel'), freeH = () => Math.max(120, innerHeight - panel.offsetHeight), post = new PostFX(renderer);
  function defaultZoom() { const v = vis(), n = v.length, span = n > 1 ? (Math.max(...v.map((w) => w.lane)) - Math.min(...v.map((w) => w.lane))) : 0, u = Math.min(innerWidth / (n > 1 ? span * 0.707 + 2 : 3), (freeH() - 60) / (n > 1 ? span * 0.41 + 2.2 : 2.7)); zoomN = Math.max(1, Math.floor((u * pr) / PPU + 0.25)); zoom2 = 1; userZoom = false; }
  function resize() { pr = Math.min(window.devicePixelRatio || 1, 3); renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight, false); post.setSize(innerWidth * pr, innerHeight * pr); for (const c of [ov, c2]) { c.width = Math.round(innerWidth * pr); c.height = Math.round(innerHeight * pr); } }
  function updateCamera() {
    const s = (zoomN * PPU) / pr, off = (innerHeight - freeH()) / 2; camera.left = -innerWidth / 2 / s; camera.right = innerWidth / 2 / s; camera.top = (innerHeight / 2 - off) / s; camera.bottom = -(innerHeight / 2 + off) / s; camera.updateProjectionMatrix();
    camera.position.set(target.x + Math.sin(yaw) * Math.cos(PITCH) * 40, target.y + Math.sin(PITCH) * 40, target.z + Math.cos(yaw) * Math.cos(PITCH) * 40); camera.lookAt(target); camera.updateMatrixWorld();
    if (yawT >= 1) { const R = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), U = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1), px = 1 / (s * pr), r = camera.position.dot(R), u = camera.position.dot(U); camera.position.addScaledVector(R, Math.round(r / px) * px - r).addScaledVector(U, Math.round(u / px) * px - u); camera.updateMatrixWorld(); }
  }

  // --- 往復
  let waitT = 0.6, trips = 0, leg = 0;
  function resetCourse() { for (const w of walkers) { w.reset(RANGE[0], 1); w.maxSlide = 0; } fps.splice(0).forEach(drop); waitT = 0.6; leg = 0; }
  function control(dt: number) { if (walkers.some((w) => w.busy)) return; waitT -= dt; if (waitT > 0) return; const tx = leg++ % 2 === 0 ? RANGE[1] : RANGE[0]; for (const w of walkers) w.goTo(tx, opts.move === 'run'); waitT = 0.6; trips++; }

  // --- UI
  const ups: (() => void)[] = [], refresh = () => ups.forEach((u) => u());
  const chip = (id: string, label: () => string, on: () => boolean, fn: () => void) => { const el = $(id); el.addEventListener('click', () => { fn(); refresh(); }); ups.push(() => { el.textContent = label(); el.classList.toggle('on', on()); el.setAttribute('aria-pressed', String(on())); }); };
  let stepReq = false;
  const setView = (v: View) => { opts.view = v; yawFrom = yaw; let d = YAW[v] - yaw; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI; yawTo = yaw + d; yawT = 0; refresh(); };
  const applyMode = () => { const d = opts.mode === '2d'; canvas.style.display = d ? 'none' : 'block'; c2.style.display = d ? 'block' : 'none'; };
  const setMove = (m: Move) => { opts.move = m; feedAll(); for (const w of walkers) w.run = m === 'run'; if (m === 'run' || walkers.some((w) => w.anim === 'run')) resetCourse(); syncTune(); refresh(); };
  const setSolo = (i: number | null) => { opts.solo = i !== null; if (i !== null) select(i); opts.show = actors.map((_, k) => i === null || k === i); defaultZoom(); refresh(); };
  chip('tSolo', () => (opts.solo ? '1 体だけ' : '並べて比較'), () => opts.solo, () => setSolo(opts.solo ? null : opts.sel));
  chip('tView', () => `向き: ${VIEW_NAME[opts.view]}`, () => false, () => setView(VIEW_ORDER[(VIEW_ORDER.indexOf(opts.view) + 1) % 4]));
  chip('tMode', () => (opts.mode === '3d' ? 'HD-2D' : '2D'), () => opts.mode === '2d', () => { opts.mode = opts.mode === '3d' ? '2d' : '3d'; applyMode(); });
  chip('tMove', () => MOVE_NAME[opts.move], () => opts.move !== 'walk', () => setMove(opts.move === 'walk' ? 'guard' : opts.move === 'guard' ? 'run' : 'walk'));
  chip('tPause', () => (opts.paused ? '▶ 再生' : '⏸ 停止'), () => opts.paused, () => { opts.paused = !opts.paused; }); chip('tStep', () => 'コマ送り', () => false, () => { opts.paused = true; stepReq = true; });
  chip('tSlow', () => 'スロー', () => opts.slow, () => { opts.slow = !opts.slow; }); chip('bDemo', () => (opts.demo ? 'デモ停止' : '自動デモ'), () => opts.demo, () => (opts.demo ? stopDemo() : startDemo()));
  chip('tOrig', () => '原画と比べる', () => opts.orig, () => { opts.orig = !opts.orig; drawCompare(); }); chip('tParts', () => 'パーツ分割', () => opts.parts, () => { opts.parts = !opts.parts; feedAll(); }); chip('tSkel', () => '骨格', () => opts.skel, () => { opts.skel = !opts.skel; });
  chip('tCom', () => '重心', () => opts.com, () => { opts.com = !opts.com; }); chip('tContact', () => '接地点', () => opts.contact, () => { opts.contact = !opts.contact; fps.forEach((f) => (f.mesh.visible = opts.contact)); }); chip('tPost', () => 'HD-2D 効果', () => opts.post, () => { opts.post = !opts.post; });
  chip('tBack', () => (actors[4].useBack ? '魔法使いの背面: 専用の原画' : '魔法使いの背面: 1 枚から推測'), () => !actors[4].useBack, () => { actors[4].useBack = !actors[4].useBack; actors[4].rebuild(true, actors); feed(4); });
  actors.forEach((a, i) => { const b = document.createElement('button'); b.className = 'who'; b.id = 's' + i; b.style.setProperty('--c', COL[i]); b.addEventListener('click', () => { if (opts.solo) setSolo(i); else if (!opts.show[i]) { opts.show[i] = true; select(i); } else if (vis().length > 1) opts.show[i] = false; if (!opts.solo) defaultZoom(); refresh(); }); $('who').append(b); ups.push(() => { b.textContent = a.json.name; b.classList.toggle('on', opts.show[i]); b.setAttribute('aria-pressed', String(opts.show[i])); }); });
  function select(i: number) { opts.sel = i; syncTune(); syncSwap(); drawCompare(); }
  const spd = $<HTMLInputElement>('speed'), onSpeed = () => { opts.speed = Number(spd.value) / 100; $('speedL').textContent = `${spd.value}%`; }; spd.addEventListener('input', onSpeed); onSpeed();
  $('bZoomIn').addEventListener('click', () => { userZoom = true; zoomN = Math.min(16, zoomN + 1); zoom2 = Math.min(4, zoom2 * 1.25); }); $('bZoomOut').addEventListener('click', () => { userZoom = true; zoomN = Math.max(1, zoomN - 1); zoom2 = Math.max(0.5, zoom2 / 1.25); });
  const TABS = ['Play', 'View', 'Tune', 'Swap'], setTab = (t: string) => { for (const k of TABS) { $('tab' + k).classList.toggle('on', k === t); $('pg' + k).classList.toggle('on', k === t); } panel.classList.remove('closed'); $('bFold').textContent = '▾'; if (!userZoom) defaultZoom(); }; for (const k of TABS) $('tab' + k).addEventListener('click', () => setTab(k));
  $('bFold').addEventListener('click', () => { $('bFold').textContent = panel.classList.toggle('closed') ? '▴' : '▾'; if (!userZoom) defaultZoom(); });
  const toastEl = $('toast'); let toastT = 0; const toast = (s: string) => { toastEl.textContent = s; toastEl.classList.add('on'); toastT = 2.4; };

  // --- 原画と生成結果の比較
  function drawCompare() { const a = actors[opts.sel]; $('compare').classList.toggle('on', opts.orig); $<HTMLImageElement>('cOrig').src = a.original; const c = $<HTMLCanvasElement>('cGen'), im = a.sets.walk.frame('fr', 'idle', 0), g = c.getContext('2d')!, t = document.createElement('canvas'); t.width = CW; t.height = CH; t.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(im.d.buffer as ArrayBuffer), CW, CH), 0, 0); g.clearRect(0, 0, 96, 96); g.drawImage(t, AX - 48, SOLE - 86, 96, 96, 0, 0, 96, 96); }

  // --- 調整
  const rows: { p: Param; el: HTMLElement; input: HTMLInputElement; out: HTMLElement }[] = []; let genMs = 0;
  const setParam = (path: string, v: number) => { const a = actors[opts.sel], s = setOf(), [g, k] = path.split('.'), t0 = performance.now(); a.tune[s] = merge(a.tune[s], { [g]: { [k]: v } }); a.retune(s); feed(opts.sel); const w = walkers[opts.sel]; w.src.frame(w.view, w.anim, w.frame); genMs = performance.now() - t0; syncTune(); };
  const mk = (p: Param, host: HTMLElement, pre: string) => { const el = document.createElement('label'); el.className = 'prow'; el.title = p.help; el.innerHTML = '<span class="pn"></span><output></output><input type="range">'; el.querySelector('.pn')!.textContent = p.name; const input = el.querySelector('input')!; Object.assign(input, { min: String(p.min), max: String(p.max), step: String(p.step), id: pre + p.path }); input.addEventListener('input', () => setParam(p.path, Number(input.value))); host.append(el); rows.push({ p, el, input, out: el.querySelector('output')! }); };
  for (const g of GROUPS) { const d = document.createElement('details'), s = document.createElement('summary'); s.textContent = g.name; d.append(s); $('params').append(d); for (const p of g.params) { if (p.quick) mk(p, $('quick'), 'q:'); mk(p, d, 'p:'); } }
  const tw = $<HTMLSelectElement>('tuneWho'), sw = $<HTMLSelectElement>('swWho'); actors.forEach((a, i) => { tw.append(new Option(a.json.name, String(i))); sw.append(new Option(a.json.name, String(i))); });
  for (const s of [tw, sw]) s.addEventListener('change', () => { select(Number(s.value)); if (opts.solo) setSolo(opts.sel); else if (!opts.show[opts.sel]) { opts.show[opts.sel] = true; } refresh(); });
  $('tuneSet').addEventListener('click', () => setMove(opts.move === 'guard' ? 'walk' : 'guard')); $('bReset').addEventListener('click', () => { const a = actors[opts.sel], s = setOf(); a.tune[s] = {}; a.retune(s); feed(opts.sel); syncTune(); toast('初期値に戻しました'); });
  function syncTune() { tw.value = String(opts.sel); $('tuneSet').textContent = setOf() === 'guard' ? '戦闘の動き' : '通常の動き'; const a = actors[opts.sel], cur = a.profile(setOf()), b = a.baseProfile(setOf()); for (const r of rows) { const lock = r.p.path === 'gait.stride', v = get(cur, r.p.path); r.input.value = String(v); r.input.disabled = lock; r.out.textContent = `${Number(v.toFixed(2))}${r.p.unit ? ' ' + r.p.unit : ''}${lock ? ' (自動)' : ''}`; r.el.classList.toggle('ch', !lock && Math.abs(v - get(b, r.p.path)) > 1e-6); } $('bReset').toggleAttribute('disabled', !Object.keys(a.tune[setOf()]).length); }
  $('bJson').addEventListener('click', () => { const a = actors[opts.sel], { extends: _e, ...p } = a.profile(setOf()) as JobProfile & { extends?: string }; $<HTMLTextAreaElement>('jText').value = JSON.stringify(p, (_, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v), 1); $('jTitle').textContent = `${a.json.name}・${p.name}`; $('jMsg').textContent = ''; $('json').dataset.kind = 'profile'; $('json').classList.add('on'); });
  $('jClose').addEventListener('click', () => $('json').classList.remove('on')); $('jCopy').addEventListener('click', async () => { const t = $<HTMLTextAreaElement>('jText'); try { await navigator.clipboard.writeText(t.value); toast('コピーしました'); } catch { t.select(); $('jMsg').textContent = '自動でコピーできませんでした。選択中の文字を長押しでコピーしてください'; } });
  $('jLoad').addEventListener('click', () => { try { const s = $<HTMLTextAreaElement>('jText').value; if ($('json').dataset.kind === 'char') tool.importJson(s); else { const j = JSON.parse(s); if (j.schema !== 'guildforge.motion-profile/1') throw new Error('schema が guildforge.motion-profile/1 ではありません'); const a = actors[opts.sel], b = a.baseProfile(setOf()), t: Record<string, Record<string, number>> = {}; for (const g of GROUPS) for (const q of g.params) { const [x, k] = q.path.split('.'), v = j[x]?.[k]; if (typeof v === 'number' && Number.isFinite(v) && Math.abs(v - get(b, q.path)) > 1e-3) (t[x] ??= {})[k] = Math.min(q.max, Math.max(q.min, v)); } a.tune[setOf()] = t; a.retune(setOf()); feed(opts.sel); syncTune(); } $('json').classList.remove('on'); toast('読み込みました'); } catch (e) { $('jMsg').textContent = '読み込めません: ' + (e as Error).message; } });

  // --- パーツ交換
  const slotSel: Partial<Record<Slot, [HTMLSelectElement, HTMLElement]>> = {};
  for (const [k, s] of Object.entries(SLOTS)) { const d = document.createElement('label'); d.className = 'row'; const n = document.createElement('span'), e = document.createElement('select'), g = document.createElement('span'); n.textContent = s.name; n.style.width = '92px'; e.className = 'grow'; e.id = 'slot_' + k; g.className = 'note'; g.style.width = '66px'; d.append(n, e, g); $('slots').append(d); slotSel[k as Slot] = [e, g]; e.addEventListener('change', () => doSwap(k as Slot, e.value)); }
  function doSwap(slot: Slot, id: string) { const a = actors[opts.sel]; if (id) a.swaps[slot] = id; else delete a.swaps[slot]; const t0 = performance.now(); a.rebuild(false, actors); feed(opts.sel); genMs = performance.now() - t0; syncSwap(); drawCompare(); }
  function syncSwap() { const a = actors[opts.sel]; sw.value = String(opts.sel); for (const [k, [e, g]] of Object.entries(slotSel) as [Slot, [HTMLSelectElement, HTMLElement]][]) { e.textContent = ''; e.append(new Option('そのまま', '')); for (const d of actors) if (d !== a) { const c = a.grade(k, d); if (c.ok) e.append(new Option(`${d.json.name} (${c.grade})`, d.id)); } e.value = a.swaps[k] ?? ''; const d = actors.find((x) => x.id === a.swaps[k]), c = d && a.grade(k, d); g.textContent = c ? c.grade : ''; g.className = 'note ' + (c ? (c.grade === '要修正' ? 'bad' : 'good') : ''); } $('swReset').toggleAttribute('disabled', !Object.keys(a.swaps).length); }
  $('swReset').addEventListener('click', () => { const a = actors[opts.sel]; a.swaps = {}; a.rebuild(false, actors); feed(opts.sel); syncSwap(); drawCompare(); });

  // --- 制作ツール
  const tool = new Tool((a: Actor, json: CharJson, src: Img, isNew: boolean) => {
    const i = isNew ? 0 : actors.indexOf(a), t = isNew ? actors[0] : a; if (isNew) { t.original = $<HTMLImageElement>('orig').src; t.native = src; t.backImg = undefined; json.id = t.id; } t.json = json; t.swaps = {}; t.tune = { walk: {}, guard: {} }; t.rebuild(true, actors); feed(i); tw.options[i].text = sw.options[i].text = json.name; setSolo(i); select(i);
  }, toast, (j, s) => { const p = resolve(j.profiles![s], PROFILES) as JobProfile; return { ...p, gait: { ...p.gait, stride: WALK_PX / p.gait.cadence } }; });
  $('bTool').addEventListener('click', () => tool.open(actors[opts.sel])); $('mix').addEventListener('input', () => tool.draw());

  // --- 自動デモ
  const DEMO: { view: View; move: Move; mode: '3d' | '2d'; solo: number | null; parts?: boolean; skel?: boolean; trips: number; msg: string }[] = [
    { view: 'fr', move: 'walk', mode: '3d', solo: null, trips: 1, msg: '同じ工程で作った 6 体: 通常歩行' }, { view: 'fl', move: 'guard', mode: '3d', solo: null, trips: 1, msg: '戦闘歩行 (前左)' }, { view: 'br', move: 'walk', mode: '3d', solo: null, trips: 1, msg: '背面は原画から推測して生成' },
    { view: 'fr', move: 'walk', mode: '2d', solo: null, parts: true, trips: 1, msg: '自動分割 + 修正後のパーツ' }, { view: 'fr', move: 'walk', mode: '3d', solo: 4, trips: 1, msg: '魔法使い: 杖を突いて歩く' }, { view: 'fl', move: 'guard', mode: '3d', solo: 5, trips: 1, msg: '弓兵: 両手で弓を構える' }, { view: 'fr', move: 'walk', mode: '3d', solo: 3, skel: true, trips: 1, msg: '重装騎士: 共通骨格を体型に合わせて使用' }, { view: 'fr', move: 'run', mode: '3d', solo: null, trips: 1, msg: '走行' }];
  let demoI = 0, demoT = 0; const applyDemo = () => { const d = DEMO[demoI]; opts.mode = d.mode; opts.parts = !!d.parts; opts.skel = !!d.skel; applyMode(); setMove(d.move); setSolo(d.solo); setView(d.view); resetCourse(); demoT = trips; toast(d.msg); refresh(); };
  const startDemo = () => { opts.demo = true; opts.paused = false; demoI = 0; applyDemo(); }, stopDemo = () => { opts.demo = false; opts.parts = false; opts.skel = false; feedAll(); refresh(); };

  // --- 重ね描き
  function overlay(g: CanvasRenderingContext2D, i: number, x0: number, y0: number, s: number, labelY: number) {
    const w = walkers[i], sk = w.skel, [ax, ay] = ANCHOR[w.view], P = (p: number[]) => [x0 + (p[0] - ax) * s, y0 + (p[1] - ay) * s], line = (pts: number[][], c: string) => { if (!pts.length) return; g.strokeStyle = c; g.beginPath(); pts.map(P).forEach((q, k) => (k ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.stroke(); g.fillStyle = c; pts.map(P).forEach((q) => { g.beginPath(); g.arc(q[0], q[1], Math.max(2, s * 0.6), 0, 7); g.fill(); }); }; g.lineWidth = Math.max(1.5, s * 0.45); g.lineCap = 'round';
    if (sk && opts.skel) { for (const [l, c] of [['leg_b', '#ffa040'], ['leg_f', '#50dcff']]) { const L = sk.legs[l]; line([L.hip!, L.knee!, L.ankle!, L.toe!], c); } line(sk.arm!, '#7dff8a'); line(sk.arm2, '#ffe08a'); line(sk.sword!, '#ffffff'); line([sk.neck, sk.com!], '#ff9be8'); if (sk.shield) { const q = P(sk.shield); g.strokeStyle = '#ff9be8'; g.strokeRect(q[0] - s * 1.5, q[1] - s * 1.5, s * 3, s * 3); } }
    if (sk && opts.com) { const c = P(sk.com!); g.strokeStyle = 'rgba(255,240,80,.75)'; g.beginPath(); g.moveTo(c[0], c[1]); g.lineTo(c[0], y0); g.stroke(); g.fillStyle = '#ffee44'; g.beginPath(); g.arc(c[0], c[1], Math.max(3, s), 0, 7); g.fill(); }
    if (sk && opts.contact) for (const l of ['leg_b', 'leg_f']) { const L = sk.legs[l]; if (!L.cpt) continue; const q = P(L.cpt), r = Math.max(3, s * 1.2); g.fillStyle = L.contact === 'toe' ? '#ff4fd0' : '#ff3030'; g.fillRect(q[0] - r, q[1] - r / 2, r * 2, r); }
    const n = actors[i].json.name; g.font = `bold ${Math.round(11 * pr)}px sans-serif`; g.textAlign = 'center'; g.lineWidth = 3 * pr; g.strokeStyle = '#000'; g.lineJoin = 'round'; g.strokeText(n, x0, labelY); g.fillStyle = COL[i]; g.fillText(n, x0, labelY);
  }
  const spr = document.createElement('canvas'); spr.width = CW; spr.height = CH; const sg = spr.getContext('2d')!, idata = sg.createImageData(CW, CH);
  function draw2D() {
    const Wd = c2.width, Hd = Math.round(freeH() * pr), top0 = Math.round(54 * pr), sh = walkers.map((w, i) => [w, i] as const).filter(([, i]) => opts.show[i]), n = sh.length; g2.imageSmoothingEnabled = false; g2.fillStyle = '#2f4a32'; g2.fillRect(0, 0, Wd, c2.height);
    let best = [1, 0]; for (let c = 1; c <= n; c++) { const r = Math.ceil(n / c), s = Math.min(Wd / c / 96, (Hd - top0) / r / 100); if (s > best[1]) best = [c, s]; } const nc = best[0], nr = Math.ceil(n / nc), pw = Wd / nc, ph = (Hd - top0) / nr, S = Math.max(1, Math.floor(best[1] * zoom2 * 1.02));
    sh.forEach(([w, i], k) => { const ox = (k % nc) * pw, oy = top0 + Math.floor(k / nc) * ph, cx = Math.round(ox + pw / 2), cy = Math.round(oy + ph / 2 + 40 * S), [fx, fy] = FWD[w.view]; g2.save(); g2.beginPath(); g2.rect(ox, oy, pw, ph); g2.clip();
      for (let q = -24; q < 24; q++) { const a = Math.floor(w.p * 4) + q, G = (e: number, lat: number) => { const d = (e / 4 - w.p) * PPU * w.dir; return [cx + (fx * d + fx * lat) * S, cy + (fy * d - fy * lat) * S]; }; g2.fillStyle = ((a % 2) + 2) % 2 ? '#3a5a3c' : '#42643f'; g2.beginPath(); [G(a, -110), G(a + 1, -110), G(a + 1, 110), G(a, 110)].forEach((p, j) => (j ? g2.lineTo(p[0], p[1]) : g2.moveTo(p[0], p[1]))); g2.fill(); }
      g2.fillStyle = 'rgba(0,0,0,.35)'; g2.beginPath(); g2.ellipse(cx, cy, 14 * S, 5 * S, 0, 0, 7); g2.fill(); if (w.image) { const [ax, ay] = ANCHOR[w.view]; idata.data.set(new Uint8ClampedArray(w.image.d.buffer as ArrayBuffer)); sg.putImageData(idata, 0, 0); g2.drawImage(spr, Math.round(cx - ax * S), cy - ay * S, CW * S, CH * S); } overlay(g2, i, cx, cy, S, oy + 16 * pr); g2.strokeStyle = '#0006'; g2.lineWidth = 2; g2.strokeRect(ox, oy, pw, ph); g2.restore(); });
  }

  // --- メインループ
  const clock = new THREE.Clock(), statsEl = $('stats'), v3 = new THREE.Vector3(); let time = 0, frames = 0, fpsT = 0, cpu = 0;
  const speedPx = () => (opts.move === 'run' ? RUN_SPEED : WALK_PX) * opts.speed;
  function simulate(dt: number) { for (const w of walkers) w.speedPx = speedPx(); control(dt); for (const w of walkers) w.update(dt); for (const f of fps) { f.t += dt; (f.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 - f.t / 7); } time += dt; if (opts.demo && trips - demoT >= DEMO[demoI].trips * 2 && !walkers.some((w) => w.busy)) { demoI = (demoI + 1) % DEMO.length; applyDemo(); } }
  const stepSec = () => { const w = walkers[opts.sel]; return w.A.adv ? Math.max(0.02, w.A.adv[w.frame] / w.speedPx) : 1 / 15; };
  function frame() {
    const t0 = performance.now(), rdt = Math.min(0.05, clock.getDelta()); if (tool.active) { tool.tick(rdt); requestAnimationFrame(frame); return; }
    if (stepReq) { stepReq = false; simulate(stepSec()); } else if (!opts.paused) simulate(rdt * (opts.slow ? 0.25 : 1));
    if (yawT < 1) { yawT = Math.min(1, yawT + rdt / 0.6); const e = yawT < 0.5 ? 4 * yawT ** 3 : 1 - (-2 * yawT + 2) ** 3 / 2; yaw = yawFrom + (yawTo - yawFrom) * e; }
    const sy = Math.atan2(sunDir.x, sunDir.z); walkers.forEach((w, i) => { w.group.visible = opts.show[i]; if (opts.show[i]) w.sync(yaw, sy, rdt); });
    let mx = 0, mz = 0; const vs = vis(); for (const w of vs) { mx += w.p / vs.length; mz += (w.lane + 0.5) / vs.length; } const k = Math.min(1, rdt * (opts.solo ? 8 : 4)); target.x += (mx - target.x) * k; target.y += (0.6 - target.y) * k; target.z += (mz - target.z) * k; updateCamera(); world.update(time); og.clearRect(0, 0, ov.width, ov.height);
    if (opts.mode === '3d') { renderer.info.reset(); let a = 1, b = 0; for (const w of vs) for (const h of [0, 1.9]) { v3.copy(w.group.position); v3.y += h; v3.project(camera); a = Math.min(a, v3.y * 0.5 + 0.5); b = Math.max(b, v3.y * 0.5 + 0.5); } post.mat.uniforms.focus.value.set((a + b) / 2, (b - a) / 2 + 0.02); if (opts.post) post.render(scene, camera, time); else { renderer.setRenderTarget(null); renderer.render(scene, camera); }
      walkers.forEach((w, i) => { if (!opts.show[i]) return; v3.copy(w.group.position).project(camera); const x = (v3.x * 0.5 + 0.5) * ov.width, y = (-v3.y * 0.5 + 0.5) * ov.height, tall = actors[i].char.kp.soleF[1] - actors[i].char.kp.top[1] + 9; overlay(og, i, x, y, zoomN, Math.max(66 * pr, y - tall * zoomN)); }); } else draw2D();
    if (toastT > 0 && (toastT -= rdt) <= 0) toastEl.classList.remove('on'); cpu += performance.now() - t0; frames++; fpsT += rdt; if (fpsT > 0.5) { statsEl.textContent = `${Math.round(frames / fpsT)} FPS ・ 描画 ${(cpu / frames).toFixed(1)}ms ・ 生成 ${genMs.toFixed(1)}ms`; frames = 0; fpsT = 0; cpu = 0; }
    requestAnimationFrame(frame);
  }
  resize(); setTab('Play'); applyMode(); syncTune(); syncSwap(); refresh(); if (innerWidth < 600) { opts.show = [false, true, true, true, true, true]; refresh(); } defaultZoom(); addEventListener('resize', () => { resize(); if (!userZoom) defaultZoom(); if (tool.active) tool.draw(); });
  document.body.classList.add('ready'); requestAnimationFrame(frame); void newImg;
  (window as unknown as { __pipe: unknown }).__pipe = { opts, actors, walkers, tool, feedAll, setView, setMove, setSolo, setParam, doSwap, select, resetCourse, startDemo, stopDemo, refresh, get genMs() { return genMs; }, state: () => ({ trips, demoI, yawDone: yawT >= 1, walkers: walkers.map((w) => ({ id: w.method, p: w.p, state: w.state, anim: w.anim, frame: w.frame, frames: w.A.frames, view: w.view, slide: w.maxSlide })) }), sim: (s: number, d = 1 / 60) => { for (let t = 0; t < s; t += d) simulate(d); } };
}
main().catch((e) => { $('loading').textContent = '起動できませんでした: ' + (e as Error).message; });
