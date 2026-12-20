// 技術検証: 1枚絵の戦士から生成したアニメーションのプレビュー (ゲーム本体とは独立)
import meta from '../out/warrior.json';
import idleUrl from '../out/idle.png';
import walkUrl from '../out/walk.png';
import attackUrl from '../out/attack.png';
import hurtUrl from '../out/hurt.png';
import koUrl from '../out/ko.png';
import baseUrl from '../out/warrior_base.png';
import naiveUrl from '../out/naive_resize.png';
import mapUrl from '../out/parts_map.png';
import srcUrl from '../source/warrior_original.png';
import * as parts from './parts';
import { appearanceOf, composeCharacter, type Pose } from '../../../src/gfx/character';
import { composeMonster } from '../../../src/gfx/sprites';
import { toCanvas } from '../../../src/gfx/pixel';

type AnimName = 'idle' | 'walk' | 'attack' | 'hurt' | 'ko';
const NAMES: AnimName[] = ['idle', 'walk', 'attack', 'hurt', 'ko'];
const LABEL: Record<AnimName, string> = { idle: '待機', walk: '歩行', attack: '攻撃', hurt: '被弾', ko: '戦闘不能' };
const URLS: Record<AnimName, string> = { idle: idleUrl, walk: walkUrl, attack: attackUrl, hurt: hurtUrl, ko: koUrl };
const FW = meta.frameWidth, FH = meta.frameHeight;
const [AX, AY] = meta.anchor; // 足元の基準点 (コマ内座標)

const loadImg = (src: string) => new Promise<HTMLImageElement>((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = src; });
const sheets = {} as Record<AnimName, HTMLImageElement>;

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
const dpr = () => Math.min(3, window.devicePixelRatio || 1);

/** アニメーションの現在コマ (非ループは最後で止めるか、間を空けて繰り返す) */
function frameAt(name: AnimName, t: number, opts: { repeat?: boolean; gap?: number } = {}) {
  const a = meta.anims[name];
  const total = a.durations.reduce((s, d) => s + d, 0);
  let tt = t;
  if (a.loop) tt = t % total;
  else if (opts.repeat !== false) {
    const cyc = total + (opts.gap ?? 700);
    tt = t % cyc;
  }
  let acc = 0;
  for (let i = 0; i < a.frames; i++) { acc += a.durations[i]; if (tt < acc) return i; }
  return a.frames - 1;
}

function drawFrame(ctx: CanvasRenderingContext2D, name: AnimName, f: number, footX: number, footY: number, s: number, flip = false) {
  const img = sheets[name];
  ctx.save();
  ctx.translate(Math.round(footX), Math.round(footY));
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(img, f * FW, 0, FW, FH, -AX * s, -AY * s, FW * s, FH * s);
  ctx.restore();
}

function shadow(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, s: number) {
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  for (let i = -w; i <= w; i++) {
    const h = Math.round(Math.sqrt(1 - (i / (w + 1)) ** 2) * 2);
    ctx.fillRect(Math.round(x + i * s), Math.round(y - h * s / 2), s, Math.max(1, h) * s);
  }
}

function setupCanvas(c: HTMLCanvasElement, cssW: number, cssH: number) {
  const r = dpr();
  c.width = Math.round(cssW * r); c.height = Math.round(cssH * r);
  c.style.width = cssW + 'px'; c.style.height = cssH + 'px';
  const ctx = c.getContext('2d')!; ctx.imageSmoothingEnabled = false;
  return ctx;
}

// ---------------- 背景 ----------------
type Bg = 'field' | 'dark' | 'check';
function drawBg(ctx: CanvasRenderingContext2D, W: number, H: number, ground: number, bg: Bg, s: number, scroll = 0) {
  if (bg === 'check') {
    const k = 8 * s;
    for (let y = 0; y < H; y += k) for (let x = 0; x < W; x += k) { ctx.fillStyle = ((x + y) / k) % 2 ? '#3a3a44' : '#2c2c34'; ctx.fillRect(x, y, k, k); }
    return;
  }
  if (bg === 'dark') { ctx.fillStyle = '#1b1512'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#2a201a'; ctx.fillRect(0, ground, W, H - ground); return; }
  const g = ctx.createLinearGradient(0, 0, 0, ground);
  g.addColorStop(0, '#5c8fd6'); g.addColorStop(1, '#bfe0f0');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, ground);
  // 山 (ドット)
  ctx.fillStyle = '#7f9fbf';
  for (let x = 0; x < W; x += s) {
    const wx = (x / s + scroll * 0.2) | 0;
    const h = 10 + Math.round(6 * Math.sin(wx * 0.06) + 4 * Math.sin(wx * 0.17));
    ctx.fillRect(x, ground - h * s, s, h * s);
  }
  ctx.fillStyle = '#5f9a45'; ctx.fillRect(0, ground, W, H - ground);
  ctx.fillStyle = '#4a7e34';
  for (let x = 0; x < W; x += s * 2) { const wx = (x / s + scroll) | 0; if ((wx * 7) % 11 < 3) ctx.fillRect(x, ground + s * ((wx % 3) + 1), s, s); }
  ctx.fillStyle = '#7cbf55'; ctx.fillRect(0, ground, W, s);
}

// ---------------- メインプレビュー ----------------
const state = { anim: 'idle' as AnimName, playing: true, speed: 1, flip: false, bg: 'field' as Bg, t: 0, step: -1 };

function buildMain() {
  const tabs = $('#tabs');
  for (const n of NAMES) {
    const b = document.createElement('button');
    b.textContent = LABEL[n]; b.dataset.anim = n;
    b.onclick = () => { state.anim = n; state.t = 0; state.step = -1; state.playing = true; refreshUi(); };
    tabs.appendChild(b);
  }
  $('#play').onclick = () => { state.playing = !state.playing; if (state.playing) state.step = -1; refreshUi(); };
  $('#prev').onclick = () => stepBy(-1);
  $('#next').onclick = () => stepBy(1);
  $('#speed').onclick = () => { state.speed = state.speed === 1 ? 0.5 : state.speed === 0.5 ? 0.25 : 1; refreshUi(); };
  $('#flip').onclick = () => { state.flip = !state.flip; refreshUi(); };
  $('#bg').onclick = () => { state.bg = state.bg === 'field' ? 'dark' : state.bg === 'dark' ? 'check' : 'field'; refreshUi(); };
  refreshUi();
}
function stepBy(d: number) {
  const n = meta.anims[state.anim].frames;
  const cur = state.step >= 0 ? state.step : frameAt(state.anim, state.t);
  state.playing = false; state.step = (cur + d + n) % n; refreshUi();
}
function refreshUi() {
  document.querySelectorAll<HTMLButtonElement>('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.anim === state.anim));
  $('#play').textContent = state.playing ? '❚❚ 停止' : '▶ 再生';
  $('#speed').textContent = `速度 ×${state.speed}`;
  $('#flip').textContent = state.flip ? '向き: 左' : '向き: 右';
  $('#bg').textContent = { field: '背景: 草原', dark: '背景: 室内', check: '背景: 透過' }[state.bg];
  // コマ一覧
  const strip = $('#strip'); strip.innerHTML = '';
  const a = meta.anims[state.anim];
  for (let i = 0; i < a.frames; i++) {
    const c = document.createElement('canvas');
    const ctx = setupCanvas(c, 64, 46);
    ctx.drawImage(sheets[state.anim], i * FW, 0, FW, FH, 0, 0, 64 * dpr(), 46 * dpr());
    const w = document.createElement('div'); w.className = 'fr'; w.dataset.i = String(i);
    w.appendChild(c); const l = document.createElement('span'); l.textContent = `${i + 1} · ${a.durations[i]}ms`; w.appendChild(l);
    w.onclick = () => { state.playing = false; state.step = i; refreshUi(); };
    strip.appendChild(w);
  }
}

let mainCtx: CanvasRenderingContext2D, mainW = 0, mainH = 0;
function layoutMain() {
  const c = $<HTMLCanvasElement>('#stage');
  mainW = Math.min(520, c.parentElement!.clientWidth); mainH = Math.round(mainW * 0.68);
  mainCtx = setupCanvas(c, mainW, mainH);
}
function drawMain(dt: number) {
  if (state.playing) state.t += dt * state.speed;
  const ctx = mainCtx, r = dpr();
  const W = mainW * r, H = mainH * r;
  const s = Math.max(1, Math.floor(Math.min(W / 96, H / 70)));
  const ground = Math.round(H * 0.82);
  const f = state.step >= 0 ? state.step : frameAt(state.anim, state.t, { gap: 800 });
  const scroll = state.anim === 'walk' && state.playing ? state.t / 1000 * 26 * (state.flip ? -1 : 1) : 0;
  drawBg(ctx, W, H, ground, state.bg, s, scroll);
  shadow(ctx, W / 2, ground, 16, s);
  drawFrame(ctx, state.anim, f, W / 2 + (state.flip ? 1 : -1) * 0, ground, s, state.flip);
  document.querySelectorAll<HTMLElement>('#strip .fr').forEach((el) => el.classList.toggle('on', Number(el.dataset.i) === f));
  $('#info').textContent = `${LABEL[state.anim]}  ${f + 1} / ${meta.anims[state.anim].frames}コマ  ·  表示 ${Math.round((s / r) * 10) / 10}倍 (${FW}×${FH}px/コマ)`;
}

// ---------------- 一覧 ----------------
const gridCtx: { ctx: CanvasRenderingContext2D; name: AnimName; w: number; h: number }[] = [];
function buildGrid() {
  const g = $('#grid');
  for (const n of NAMES) {
    const card = document.createElement('div'); card.className = 'gcard';
    const c = document.createElement('canvas'); card.appendChild(c);
    const l = document.createElement('div'); l.textContent = LABEL[n]; card.appendChild(l);
    g.appendChild(card);
    const w = 160, h = 112;
    gridCtx.push({ ctx: setupCanvas(c, w, h), name: n, w, h });
  }
}
function drawGrid(t: number) {
  const r = dpr();
  for (const g of gridCtx) {
    const W = g.w * r, H = g.h * r, s = Math.max(1, Math.floor(H / 80));
    const ground = Math.round(H * 0.88);
    drawBg(g.ctx, W, H, ground, 'dark', s);
    shadow(g.ctx, W / 2, ground, 16, s);
    drawFrame(g.ctx, g.name, frameAt(g.name, t, { gap: 900 }), W / 2, ground, s);
  }
}

// ---------------- 既存キャラクター比較 ----------------
const oldAp = appearanceOf({ id: 'compare-warrior', name: '比較用の戦士', job: 'warrior' });
const OLD_POSES: Record<AnimName, { pose: Pose; frames: number; ms: number }> = {
  idle: { pose: 'idle', frames: 2, ms: 420 }, walk: { pose: 'walk', frames: 4, ms: 150 }, attack: { pose: 'attack', frames: 3, ms: 160 },
  hurt: { pose: 'hurt', frames: 1, ms: 400 }, ko: { pose: 'rest', frames: 1, ms: 400 },
};
const oldCache = new Map<string, HTMLCanvasElement>();
function oldSprite(pose: Pose, f: number) {
  const k = pose + f;
  if (!oldCache.has(k)) oldCache.set(k, toCanvas(composeCharacter(oldAp, pose, f, { weapon: { baseId: 'sword', rarity: 'common' }, armorRarity: null })));
  return oldCache.get(k)!;
}
let cmpCtx: CanvasRenderingContext2D, cmpW = 0, cmpH = 0;
let cmpMode: 'pixel' | 'height' = 'pixel';
let cmpAnim: AnimName = 'attack';
function buildCompare() {
  const c = $<HTMLCanvasElement>('#cmp');
  cmpW = Math.min(520, c.parentElement!.clientWidth); cmpH = Math.round(cmpW * 0.55);
  cmpCtx = setupCanvas(c, cmpW, cmpH);
  const m = $('#cmpmode');
  m.onclick = () => { cmpMode = cmpMode === 'pixel' ? 'height' : 'pixel'; m.textContent = cmpMode === 'pixel' ? '同じドットの大きさ' : '同じ身長にそろえる'; };
  const tabs = $('#cmptabs');
  if (tabs.childElementCount) return;
  for (const n of NAMES) {
    const b = document.createElement('button'); b.textContent = LABEL[n];
    b.onclick = () => { cmpAnim = n; tabs.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); };
    if (n === cmpAnim) b.classList.add('on');
    tabs.appendChild(b);
  }
}
function drawCompare(t: number) {
  const ctx = cmpCtx, r = dpr();
  const W = cmpW * r, H = cmpH * r;
  const ground = Math.round(H * 0.84);
  const sNew = Math.max(1, Math.floor(H / 88));
  drawBg(ctx, W, H, ground, 'field', sNew);
  // 旧: 26x30 のうち身長は約28px / 新: 約60px
  const sOld = cmpMode === 'pixel' ? sNew : Math.max(1, Math.round(sNew * 60 / 28));
  const op = OLD_POSES[cmpAnim];
  const of = Math.floor(t / op.ms) % op.frames;
  const oc = oldSprite(op.pose, of);
  const ox = Math.round(W * 0.27);
  shadow(ctx, ox, ground, 8, sOld);
  ctx.drawImage(oc, Math.round(ox - 13 * sOld), Math.round(ground - 30 * sOld + 1 * sOld), 26 * sOld, 30 * sOld);
  shadow(ctx, W * 0.7, ground, 16, sNew);
  drawFrame(ctx, cmpAnim, frameAt(cmpAnim, t, { gap: 700 }), W * 0.7, ground, sNew);
  ctx.font = `${11 * r}px sans-serif`; ctx.textAlign = 'center';
  const label = (x: number, a: string, b: string) => {
    for (const [txt, y, col] of [[a, 15, '#fff'], [b, 29, '#ffe9a8']] as const) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillText(txt, x + r, y * r + r);
      ctx.fillStyle = col; ctx.fillText(txt, x, y * r);
    }
  };
  label(ox, '既存 (Ver.0.2.0)', `26×30px · ${op.frames}コマ`);
  label(W * 0.7, '今回の検証', `63×63px · ${meta.anims[cmpAnim].frames}コマ`);
}

// ---------------- 戦闘デモ ----------------
const slime = [0, 1].map((f) => toCanvas(composeMonster('slime', f)));
const slimeHit = toCanvas(composeMonster('slime', 0, { flash: true }));
let demoCtx: CanvasRenderingContext2D, demoW = 0, demoH = 0;
const DEMO: { a: AnimName; ms: number; x0: number; x1: number; ev?: string }[] = [
  { a: 'walk', ms: 1500, x0: -0.15, x1: 0.32 },
  { a: 'idle', ms: 700, x0: 0.32, x1: 0.32 },
  { a: 'attack', ms: 960, x0: 0.32, x1: 0.32, ev: 'hit' },
  { a: 'idle', ms: 700, x0: 0.32, x1: 0.32, ev: 'enemyLunge' },
  { a: 'hurt', ms: 700, x0: 0.32, x1: 0.32 },
  { a: 'idle', ms: 500, x0: 0.32, x1: 0.32 },
  { a: 'attack', ms: 960, x0: 0.32, x1: 0.32, ev: 'hit' },
  { a: 'idle', ms: 600, x0: 0.32, x1: 0.32, ev: 'enemyLunge' },
  { a: 'ko', ms: 2600, x0: 0.32, x1: 0.32 },
];
const DEMO_TOTAL = DEMO.reduce((s, d) => s + d.ms, 0);
function buildDemo() {
  const c = $<HTMLCanvasElement>('#demo');
  demoW = Math.min(520, c.parentElement!.clientWidth); demoH = Math.round(demoW * 0.5);
  demoCtx = setupCanvas(c, demoW, demoH);
}
function drawDemo(t: number) {
  const ctx = demoCtx, r = dpr();
  const W = demoW * r, H = demoH * r;
  const s = Math.max(1, Math.floor(H / 90));
  const ground = Math.round(H * 0.86);
  let tt = t % DEMO_TOTAL, i = 0;
  while (tt >= DEMO[i].ms) { tt -= DEMO[i].ms; i++; }
  const seg = DEMO[i];
  const k = tt / seg.ms;
  const x = (seg.x0 + (seg.x1 - seg.x0) * k) * W;
  drawBg(ctx, W, H, ground, 'field', s, seg.a === 'walk' ? t / 1000 * 26 : 0);
  // スライム
  const sx = W * 0.72;
  let lunge = 0, flash = false;
  if (seg.ev === 'enemyLunge') lunge = k > 0.55 ? -Math.sin((k - 0.55) / 0.45 * Math.PI) * 26 * s : 0;
  if (seg.a === 'attack' && seg.ev === 'hit') flash = tt > 300 && tt < 520;
  if (seg.a === 'hurt' && tt < 80) lunge = -20 * s;
  const sf = Math.floor(t / 300) % 2;
  const sImg = flash ? slimeHit : slime[sf];
  const ss = s * 2;
  shadow(ctx, sx + lunge, ground, 9, s);
  ctx.drawImage(sImg, Math.round(sx + lunge - (sImg.width * ss) / 2), Math.round(ground - sImg.height * ss + ss), sImg.width * ss, sImg.height * ss);
  // 戦士
  shadow(ctx, x, ground, 16, s);
  drawFrame(ctx, seg.a, frameAt(seg.a, tt, { repeat: seg.a === 'walk' || seg.a === 'idle' }), x, ground, s);
  // ダメージ数値
  ctx.textAlign = 'center'; ctx.font = `bold ${14 * r}px monospace`;
  if (seg.a === 'attack' && tt > 300 && tt < 900) {
    const p = (tt - 300) / 600;
    ctx.fillStyle = '#000'; ctx.fillText('24', sx + r, ground - 40 * s - p * 14 * s + r);
    ctx.fillStyle = '#ffe36a'; ctx.fillText('24', sx, ground - 40 * s - p * 14 * s);
  }
  if ((seg.a === 'hurt' || seg.a === 'ko') && tt < 600) {
    const p = tt / 600, dmg = seg.a === 'ko' ? '99' : '12';
    ctx.fillStyle = '#000'; ctx.fillText(dmg, x + r, ground - 66 * s - p * 14 * s + r);
    ctx.fillStyle = '#ff7a6a'; ctx.fillText(dmg, x, ground - 66 * s - p * 14 * s);
  }
  if (seg.a === 'ko' && tt > 1100) {
    ctx.font = `bold ${16 * r}px sans-serif`; ctx.fillStyle = '#000'; ctx.fillText('戦闘不能…', W / 2 + r, 24 * r + r);
    ctx.fillStyle = '#fff'; ctx.fillText('戦闘不能…', W / 2, 24 * r);
  }
}

// ---------------- 素材 ----------------
function buildAssets() {
  $<HTMLImageElement>('#a-src').src = srcUrl;
  $<HTMLImageElement>('#a-naive').src = naiveUrl;
  $<HTMLImageElement>('#a-base').src = baseUrl;
  $<HTMLImageElement>('#a-map').src = mapUrl;
  const pl = $('#parts');
  for (const [name, label, url] of parts.LIST) {
    const d = document.createElement('figure');
    const im = new Image(); im.src = url; d.appendChild(im);
    const c = document.createElement('figcaption'); c.textContent = label; d.appendChild(c);
    pl.appendChild(d);
  }
  const pal = $('#palette');
  for (const c of meta.palette) { const i = document.createElement('i'); i.style.background = c; i.title = c; pal.appendChild(i); }
  const dl = $('#downloads');
  for (const n of NAMES) {
    const a = document.createElement('a'); a.href = URLS[n]; a.download = `warrior_${n}.png`; a.textContent = `${LABEL[n]} (${meta.anims[n].frames}コマ)`;
    dl.appendChild(a);
  }
  const a = document.createElement('a'); a.href = baseUrl; a.download = 'warrior_base.png'; a.textContent = '背景透過済み素材 (63×63)'; dl.appendChild(a);
}

// ---------------- 起動 ----------------
async function main() {
  for (const n of NAMES) sheets[n] = await loadImg(URLS[n]);
  buildMain(); buildGrid(); buildCompare(); buildDemo(); buildAssets();
  layoutMain();
  window.addEventListener('resize', () => { layoutMain(); buildCompare(); buildDemo(); });
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let last = performance.now(), t = 0;
  const loop = (now: number) => {
    const dt = Math.max(0, Math.min(100, now - last)); last = now; t += dt;
    drawMain(dt); drawGrid(t); drawCompare(t); drawDemo(t);
    if (!reduce || state.playing) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
main();
