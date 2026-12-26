/* 「ぷはーっ!」アニメーションリグ
 * パーツ画像(parts/)を時刻 t[秒] の純関数として配置・描画する。
 * 座標系は原画ピクセル。ステージは LINE の 320×270 と同じ比率(4.6倍)。 */
(function (root) {
'use strict';
const STAGE = { w: 1472, h: 1242, ox: 55, oy: 54 };
const DURATION = 4.0, FPS = 24, FRAMES = DURATION * FPS;

/* ---- タイムライン(秒) ---- */
const K = {
  lift: 0.25, contact: 0.85,          // STEP2 持ち上げ → 口に接触
  gulps: [0.87, 1.12, 1.37, 1.62, 1.87], gulpLen: 0.25,   // STEP3 グビグビ×5
  drinkEnd: 2.16, land: 2.62,         // STEP4 下げる → 着地
  breath: 2.50,                       // STEP4 終盤から吐息が出始める
  pop: 2.60, popPeak: 2.78, popEnd: 3.02,  // STEP5 文字と親指は同じキーを共有
  fx: 2.72, settle: 3.10,             // STEP6 以降は完全静止
};

/* ---- 数学ヘルパ ---- */
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };
const seg = (t, a, b) => clamp((t - a) / (b - a));
const outCubic = x => 1 - Math.pow(1 - clamp(x), 3);
const rad = d => d * Math.PI / 180;
const rot = (p, c, d) => { const s = Math.sin(rad(d)), k = Math.cos(rad(d)), x = p[0] - c[0], y = p[1] - c[1]; return [c[0] + x * k - y * s, c[1] + x * s + y * k]; };
/* 0→peak→1 のオーバーシュート(文字の 0%→120%→100% と親指の立ち上げで共用) */
function popCurve(t, peak) {
  if (t <= K.pop) return 0;
  if (t < K.popPeak) return peak * outCubic(seg(t, K.pop, K.popPeak));
  return lerp(peak, 1, smooth(seg(t, K.popPeak, K.popEnd)));
}

/* ---- 骨格の基準点(原画座標) ---- */
const NECK = [690, 620];
const LIP = [533, 694];              // ジョッキの飲み口(右端)
const MOUTH = [664, 652];            // 口元の接触点
const HAND = [186, 853];             // 手のひら中心
const SHOULDER = [425, 850];
const FIST = [1010, 835], THUMB = [1036, 742];
/* ジョッキ内側(液体が入る範囲) */
const INNER = [[305,692],[330,703],[370,710],[420,714],[470,713],[509,707],[505,737],[465,1010],[455,1024],[430,1031],[380,1031],[322,1022],[285,1010],[271,995]];
const SPILL = [509, 707];            // 傾けたとき液体が出ていく縁
const FULL = 0.90;                   // 初期の液量(泡を含む面積比)

function areaBelow(poly, y) {        // y より下(重力方向)にある面積
  let a = 0; const o = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    if (p[1] >= y) o.push(p);
    if ((p[1] >= y) !== (q[1] >= y)) { const k = (y - p[1]) / (q[1] - p[1]); o.push([lerp(p[0], q[0], k), y]); }
  }
  for (let i = 0; i < o.length; i++) { const p = o[i], q = o[(i + 1) % o.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return Math.abs(a) / 2;
}
const AREA = areaBelow(INNER, -1e9);
/* 傾き deg のジョッキに、こぼさず入る最大量。飲む=縁まで傾ける、なので残量がそのまま決まる */
const capacity = deg => areaBelow(INNER.map(p => rot(p, LIP, deg)), rot(SPILL, LIP, deg)[1]) / AREA;

/* ---- ポーズ ---- */
const TILT0 = 14, TILT1 = 86;        // 接触時/飲み干し時の追加傾き(原画の約8°に加算)
function mugTilt(t) {
  if (t <= K.lift) return 0;
  if (t < K.contact) return TILT0 * smooth(seg(t, K.lift, K.contact));
  if (t < K.drinkEnd) {
    let g = 0; for (const s of K.gulps) g += smooth(seg(t, s, s + K.gulpLen * 0.8));
    return lerp(TILT0, TILT1, g / K.gulps.length);
  }
  return TILT1 * (1 - smooth(seg(t, K.drinkEnd, K.land - 0.04)));
}
function gulp(t) { for (const s of K.gulps) if (t > s && t < s + K.gulpLen) return Math.sin(Math.PI * (t - s) / K.gulpLen); return 0; }
function beerLeft(t) {
  const c = Math.min(FULL, capacity(mugTilt(Math.min(t, K.gulps[4] + K.gulpLen * 0.8))));
  const last = K.gulps[4];
  return t < K.contact ? FULL : c * (1 - smooth(seg(t, last, last + K.gulpLen * 0.8)));
}

function pose(t) {
  t = clamp(t, 0, DURATION);
  const s = { t };
  const raise = t < K.drinkEnd ? smooth(seg(t, K.lift, K.contact)) : 1 - smooth(seg(t, K.drinkEnd, K.land));
  const g = gulp(t), pop = popCurve(t, 1.2);
  const lean = smooth(seg(t, K.contact - 0.1, K.contact + 0.8)) * (1 - smooth(seg(t, K.drinkEnd, K.land - 0.1)));
  const dip = Math.sin(Math.PI * seg(t, K.land - 0.14, K.pop + 0.06));      // ぷはーっ直前の溜め
  const jump = Math.sin(Math.PI * seg(t, K.pop + 0.02, K.popEnd - 0.05));
  s.headRot = 3.6 * lean + 0.7 * g;
  s.headY = 5 * dip - 7 * jump;
  s.beardY = -3.5 * g;
  // ジョッキ: 飲み口を口元へ運ぶ。軌道は少し膨らませ、着地直前は真上から降ろす
  const m = rot(MOUTH, NECK, s.headRot), k = raise;
  s.tilt = mugTilt(t);
  const arcUp = Math.sin(Math.PI * k) * 26;
  s.mug = [lerp(LIP[0], m[0], k), lerp(LIP[1], m[1] + s.headY, Math.pow(k, 0.8)) - arcUp + 2 * g];
  s.raise = raise;
  s.handAt = mugPoint(s, HAND);
  s.beer = beerLeft(t); s.slosh = 0;
  if (t < K.contact) { const d = 0.02; s.slosh = clamp((mugTilt(t + d) - mugTilt(t - d)) / (2 * d) * 0.10, -5, 5); }
  s.residue = smooth(seg(t, K.gulps[3], K.drinkEnd));
  // 反対側の手: 待機は拳を下げ親指を畳む。文字と同じ pop で立ち上がる
  const up = clamp(popCurve(t, 1.12), 0, 2);
  s.fist = [-4 * (1 - up), 14 * (1 - up) + 9 * dip, 9 * (1 - up)];
  s.thumbUp = up; s.thumbRot = lerp(-88, 0, up); s.thumbLen = lerp(0.8, 1, clamp(up, 0, 1.06)); s.thumbAt = [-16 * (1 - up), 16 * (1 - up)];
  s.text = pop;
  s.textFly = 1 - outCubic(seg(t, K.pop, K.popPeak));
  const b = seg(t, K.breath, K.settle); s.breath = b <= 0 ? 0 : outCubic(b / 0.7) * (1 + 0.10 * Math.sin(Math.PI * clamp((b - 0.35) / 0.65)));
  const f = seg(t, K.fx, K.settle); s.fx = f <= 0 ? 0 : lerp(0.35, 1, outCubic(f / 0.55)) + 0.10 * Math.sin(Math.PI * clamp((f - 0.25) / 0.75));
  s.step = t < K.lift ? 1 : t < K.contact ? 2 : t < K.drinkEnd ? 3 : t < K.pop ? 4 : t < K.settle ? 5 : 6;
  return s;
}
const mugPoint = (s, p) => { const r = rot(p, LIP, s.tilt); return [r[0] + s.mug[0] - LIP[0], r[1] + s.mug[1] - LIP[1]]; };

/* ---- 描画 ---- */
class Rig {
  constructor(meta, images) { this.meta = meta; this.img = images; const c = meta.colors; this.col = {}; for (const k in c) this.col[k] = `rgb(${c[k]})`; }
  static async load(meta, srcOf) {
    const images = {};
    await Promise.all(Object.keys(meta.parts).map(k => new Promise((ok, ng) => { const i = new Image(); i.onload = () => { images[k] = i; ok(); }; i.onerror = () => ng(new Error('load ' + k)); i.src = srcOf(k); })));
    return new Rig(meta, images);
  }
  part(c, k, a = 1) { const p = this.meta.parts[k]; if (a <= 0) return; c.globalAlpha = a; c.drawImage(this.img[k], p.x, p.y); c.globalAlpha = 1; }
  about(c, px, py, dx, dy, deg, sc, fn) { c.save(); c.translate(px + dx, py + dy); c.rotate(rad(deg)); c.scale(sc, sc); c.translate(-px, -py); fn(); c.restore(); }

  /* t の絵を ctx に描く。scale=1 で 1472×1242 */
  draw(ctx, t, scale = 1, opt = {}) {
    const c = ctx, s = pose(t);
    c.save(); c.imageSmoothingQuality = 'high'; c.scale(scale, scale); c.translate(STAGE.ox, STAGE.oy);
    this.part(c, 'tail'); this.part(c, 'body');
    this.about(c, NECK[0], NECK[1], 0, s.headY, s.headRot, 1, () => {
      for (const k of ['head', 'whiskers', 'blush', 'eyes']) this.part(c, k);
      c.translate(0, s.beardY); for (const k of ['mouth', 'nose', 'beard']) this.part(c, k);
    });
    this.part(c, 'arm_r');
    this.armLeft(c, s);
    this.part(c, 'counter'); this.part(c, 'mug_shadow', clamp(1 - s.raise * 6));
    this.mugGroup(c, s);
    this.about(c, FIST[0], FIST[1], s.fist[0], s.fist[1], s.fist[2], 1, () => {
      this.part(c, 'fist_r');
      this.about(c, THUMB[0], THUMB[1], s.thumbAt[0], s.thumbAt[1], s.thumbRot, s.thumbLen, () => this.part(c, 'thumb'));
    });
    if (s.breath > 0) this.about(c, 1080, 600, 0, 0, 0, s.breath, () => this.part(c, 'breath'));
    if (s.fx > 0) {
      this.about(c, 300, 420, 0, 0, 0, s.fx, () => this.part(c, 'fx_left'));
      this.about(c, 1080, 420, 0, 0, 0, s.fx, () => this.part(c, 'fx_right'));
      this.about(c, 1050, 760, 0, 0, 0, s.fx, () => this.part(c, 'fx_thumb'));
    }
    if (s.text > 0) this.about(c, 690, 165, 0, 330 * s.textFly, 0, s.text, () => this.part(c, 'text'));
    if (opt.bones) this.bones(c, s);
    c.restore(); return s;
  }

  armGeom(s) {
    // 置いている間は腕の先端をジョッキの裏に隠し(原画どおり)、持ち上げと同時に手首へ繋ぐ
    const k = smooth(s.raise / 0.35), end = [lerp(330, s.handAt[0], k), lerp(870, s.handAt[1], k)];
    const mx = (SHOULDER[0] + end[0]) / 2, my = (SHOULDER[1] + end[1]) / 2;
    const dx = end[0] - SHOULDER[0], dy = end[1] - SHOULDER[1], L = Math.hypot(dx, dy) || 1;
    const bend = k * lerp(60, 270, clamp((L - 200) / 330));
    return { a: SHOULDER, e: [mx + dy / L * bend, my - dx / L * bend], b: end };
  }
  armLeft(c, s) {
    const g = this.armGeom(s), W = 104, lw = this.meta.lineWidth;
    const path = () => { c.beginPath(); c.moveTo(...g.a); c.quadraticCurveTo(...g.e, ...g.b); };
    c.save(); c.lineCap = 'butt'; c.strokeStyle = '#000'; c.lineWidth = W; path(); c.stroke();
    // 肩側は線端を丸めて体に溶け込ませる(原画の反対側の腕と同じ処理)
    const a = Math.atan2(g.e[1] - g.a[1], g.e[0] - g.a[0]), r = (W - lw) / 2;
    c.strokeStyle = this.col.pink; c.lineWidth = W - 2 * lw; path(); c.stroke();
    c.beginPath(); c.arc(g.a[0], g.a[1], r - lw / 2, 0, 7); c.fillStyle = this.col.pink; c.fill();
    c.fillStyle = '#000'; for (const q of [-1, 1]) { c.beginPath(); c.arc(g.a[0] - Math.sin(a) * r * q, g.a[1] + Math.cos(a) * r * q, lw / 2, 0, 7); c.fill(); }
    c.restore();
  }

  mugGroup(c, s) {
    const inMug = fn => { c.save(); c.translate(s.mug[0], s.mug[1]); c.rotate(rad(s.tilt)); c.translate(-LIP[0], -LIP[1]); fn(); c.restore(); };
    inMug(() => { this.part(c, 'handle'); this.part(c, 'hand_l'); this.part(c, 'mug'); this.part(c, 'mug_residue', s.residue); });
    if (s.beer <= 0.003) return;
    // 液面: 画面座標で水平な線を、ジョッキ内側の面積が残量と一致する高さに置く
    const poly = INNER.map(p => mugPoint(s, p));
    let lo = Math.min(...poly.map(p => p[1])), hi = Math.max(...poly.map(p => p[1])); const bottom = hi, x0 = Math.min(...poly.map(p => p[0])), x1 = Math.max(...poly.map(p => p[0]));
    for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; areaBelow(poly, m) / AREA > s.beer ? lo = m : hi = m; }
    const y = lo, foam = Math.min(lerp(12, 58, clamp(s.beer / FULL)), (bottom - y) * 0.45), cx = (x0 + x1) / 2;
    const N = 18, w = (x1 - x0 + 160) / N, sx = x0 - 80;
    const clip = up => {               // ジョッキ内側 ∩ 液面(up だけ上)より下
      c.save(); c.beginPath(); poly.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.closePath(); c.clip();
      c.translate(cx, y); c.rotate(rad(s.slosh)); c.translate(-cx, -y);
      c.beginPath(); c.rect(x0 - 200, y - up, x1 - x0 + 400, bottom - y + 200); c.clip();
    };
    clip(0);
    c.fillStyle = this.col.beer; c.fillRect(x0 - 200, y, x1 - x0 + 400, bottom - y + 200);
    c.fillStyle = '#fff'; c.beginPath(); c.rect(sx, y, N * w, foam * 0.8);
    for (let i = 0; i < N; i++) { const r = w * (i % 3 === 1 ? 0.66 : 0.56) * clamp(foam / 40, 0.35, 1), px = sx + (i + 0.5) * w; c.moveTo(px + r, y + foam * 0.8); c.arc(px, y + foam * 0.8, r, 0, 7); }
    c.fill();
    c.fillStyle = this.col.beer; c.fillRect(x0 - 200, y, x1 - x0 + 400, 5);
    c.restore();
    // 線・数字・黒猫を液体の手前へ(液体のある範囲だけ。縁がにじまないよう2px広く)
    clip(2);
    c.translate(cx, y); c.rotate(rad(-s.slosh)); c.translate(-cx, -y);
    inMug(() => this.part(c, 'mug_lines'));
    c.restore();
  }

  bones(c, s) {
    const g = this.armGeom(s), p = (q, col) => { c.fillStyle = col; c.beginPath(); c.arc(q[0], q[1], 9, 0, 7); c.fill(); };
    c.strokeStyle = '#06f'; c.lineWidth = 5; c.beginPath(); c.moveTo(...g.a); c.lineTo(...g.e); c.lineTo(...g.b); c.stroke();
    p(g.a, '#06f'); p(g.e, '#06f'); p(s.handAt, '#0a0'); p(s.mug, '#f00'); p([NECK[0], NECK[1] + s.headY], '#f0f'); p([FIST[0] + s.fist[0], FIST[1] + s.fist[1]], '#0a0');
  }
}
root.PuhaaRig = { Rig, pose, STAGE, DURATION, FPS, FRAMES, K, capacity };
})(typeof window === 'undefined' ? globalThis : window);
