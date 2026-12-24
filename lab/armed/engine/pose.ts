// 骨格 (gait) + プロファイル → 1 コマの絵。
import { CH, CW, OX, OY, R, T, clamp, flipX, mul, newImg, pyRound, r05, render, shiftRows, type Img, type Mat, type RigView, type Vec } from './rig';
import { FX, FY, K, type LegName, type Seq, type Skel } from './gait';
import { drawLeg } from './legs';
import type { Profile } from './profile';

const at = <X>(a: X[], i: number, lag: number, loop: boolean) => (loop ? a[(((i - lag) % a.length) + a.length) % a.length] : a[Math.max(0, i - lag)]);
export type Only = LegName | 'sword' | 'arm_l' | 'shield' | null;
const isLeg = (n: string): n is LegName => n === 'leg_b' || n === 'leg_f';

// ---------------- 方式B (Vol.3) の姿勢。poseB.py + anim.compose と画素まで一致させる ----------------
const PARENT: Record<string, string> = { torso: 'root', cape: 'torso', head: 'torso', arm_u: 'torso', arm_l: 'arm_u', pauldron: 'torso', shield: 'pauldron', sword: 'arm_l' };
export function drawVol3(v: RigView, seq: Seq, i: number, only: Only = null): Img {
  const n = seq.N, sk = Array.from({ length: n }, (_, f) => seq.frame(f)), lp = seq.loop, s = sk[i];
  const bob = sk.map((q) => K * q.drop), sw = sk.map((q) => q.swing), A = seq.arm, E = seq.elbow;
  const b = r05(bob[i]), b1 = r05(at(bob, i, 1, lp)), b2 = r05(at(bob, i, 2, lp)), a = sw[i], a1 = at(sw, i, 1, lp), a2 = at(sw, i, 2, lp);
  const m = v.armMirrored ? -1 : 1;
  const P: Record<string, Vec3> = {
    torso: [r05(s.lean / 2), b, 0], head: [0, clamp(b1 - b, -1, 1), 0],
    arm_u: [0, 0, m * -A * a], arm_l: [0, 0, m * (-A * 0.6 * a1 + E)], sword: [0, 0, m * (A * 0.9 * a - 3 * (a2 - a))],
    pauldron: [r05(-0.6 * a), 0, 0], shield: [r05(-0.9 * a1), clamp(b1 - b, -1, 1), 1.5 * a1], cape: [0, 0, 0],
  };
  const shear = -0.1 - 0.05 * (b2 - b) - 0.03 * Math.abs(a2);
  const M: Record<string, Mat> = { root: T(OX, OY) };
  const mat = (k: string): Mat => {
    if (M[k]) return M[k];
    const L = v.layers[k], [dx, dy, rot] = P[k]; let loc = T(dx, dy); if (rot) loc = mul(loc, R(rot, L.pivot[0], L.pivot[1]));
    return (M[k] = mul(mul(mat(PARENT[k]), T(L.offset[0], L.offset[1])), loc));
  };
  const cv = newImg(CW, CH);
  for (const k of v.order) {
    if (only && k !== only) continue;
    const L = v.layers[k];
    if (isLeg(k)) { drawLeg(cv, L, s.legs[k], v.front ? 1 : -1, OX, OY); continue; }
    if (k === 'cape') { const bot = L.box[3], h = bot - 36; render(cv, L.with(shiftRows(L.img, (y) => (y < 36 ? 0 : pyRound(shear * h * Math.min(1, (y - 36) / h) ** 1.5)))), mat(k)); continue; }
    render(cv, L, mat(k));
  }
  return v.mirror ? flipX(cv) : cv;
}
type Vec3 = [number, number, number];

// ---------------- 慣性: ばね + 減衰で「遅れてついてくる」動きを作る ----------------
/** x (コマごとの目標値) を固有振動数 f (Hz)・減衰比 z で追いかける。戻り値は各コマの位置 */
export function follow(x: number[], dt: number, f: number, z: number, loop: boolean, start?: number): number[] {
  const w = 2 * Math.PI * f, n = x.length, out = new Array<number>(n), sub = Math.max(4, Math.ceil(dt * w * 6));
  let y = start ?? x[0], vel = 0;
  const laps = loop ? 8 : 1;
  for (let l = 0; l < laps; l++) for (let i = 0; i < n; i++) {
    out[i] = y; const x0 = x[i], x1 = loop ? x[(i + 1) % n] : x[Math.min(n - 1, i + 1)];
    for (let k = 0; k < sub; k++) {
      const h = dt / sub, tgt = x0 + (x1 - x0) * ((k + 0.5) / sub);
      vel += (w * w * (tgt - y) - 2 * z * w * vel) * h; y += vel * h;
    }
  }
  return out;
}

/** 視点によらない「揺れ」の時系列。値は -1..1 程度 (プロファイルの揺れ幅を掛けて使う) */
export interface Signals { bob: number[]; head: number[]; swing: number[]; swingLag: number[]; weapon: number[]; shield: number[]; cape: number[] }
export interface Steady { sig: Signals; mean: number; amp: number; kW: number; kS: number; kC: number }

function raw(seq: Seq, dt: number, p: Profile, mean: number, amp: number, start?: { w: number; s: number; c: number }) {
  const sk = Array.from({ length: seq.N }, (_, f) => seq.frame(f)), bob = sk.map((q) => K * q.drop), swing = sk.map((q) => q.swing);
  const bn = bob.map((b) => (b - mean) / Math.max(0.35, amp)), I = Math.max(0.15, p.body.inertia);
  const fq = (mass: number) => 3.4 / Math.sqrt(Math.max(0.2, mass) * I);
  // 揺らす力: 腕の振り (1 周期に 1 回) と体の上下動 (1 歩に 1 回)
  const drvW = swing.map((a, i) => 0.6 * a + 0.4 * bn[i]), drvS = swing.map((a, i) => -0.5 * a + 0.5 * bn[i]);
  return {
    bob, swing, head: follow(bob, dt, 5 / Math.sqrt(I), 0.8, seq.loop), swingLag: follow(swing, dt, 3.2 / Math.sqrt(I), 0.7, seq.loop),
    weapon: follow(drvW, dt, fq(p.weapon.mass), 0.55, seq.loop, start?.w), shield: follow(drvS, dt, fq(p.shield.mass), 0.7, seq.loop, start?.s),
    cape: follow(bn, dt, 2.2 / Math.sqrt(I), 0.5, seq.loop, start?.c),
  };
}
const peak = (a: number[]) => Math.max(0.05, ...a.map(Math.abs));
/** 歩行 (周期運動) の定常状態を求め、揺れの大きさを 1 に正規化する係数を決める */
export function steady(seq: Seq, dt: number, p: Profile): Steady {
  const bob = Array.from({ length: seq.N }, (_, f) => K * seq.frame(f).drop);
  const mean = bob.reduce((a, b) => a + b, 0) / bob.length, amp = Math.max(...bob.map((b) => Math.abs(b - mean)));
  const r = raw(seq, dt, p, mean, amp), kW = 1 / peak(r.weapon), kS = 1 / peak(r.shield), kC = 1 / peak(r.cape);
  return { sig: scale(r, kW, kS, kC), mean, amp, kW, kS, kC };
}
const scale = (r: Signals, kW: number, kS: number, kC: number): Signals => ({ ...r, weapon: r.weapon.map((x) => x * kW), shield: r.shield.map((x) => x * kS), cape: r.cape.map((x) => x * kC) });

/** 歩行以外の動作の揺れ。止まり・階段は歩行の揺れの続きから、歩き始めは歩行の揺れへつながるようにする */
export function signals(seq: Seq, dt: number, p: Profile, st: Steady, walkN: number, endPhase = 0): Signals {
  if (seq.name === 'idle') {
    const r = raw(seq, dt, p, st.mean, st.amp), damp = 0.35;
    const bm = r.bob.reduce((a, b) => a + b, 0) / r.bob.length, c = r.bob.map((b) => (b - bm) * damp);
    return { ...r, weapon: r.swing.map((x) => x * damp), shield: c, cape: c };
  }
  const w = st.sig, e = seq.name.startsWith('stairs') ? walkN / 2 : 0;
  if (seq.name === 'start') {
    const r = raw(seq, dt, p, st.mean, st.amp), e0 = Math.round(endPhase * walkN), t = (i: number) => (i / seq.N) ** 1.5;
    const mix = (a: number[]) => r.bob.map((_, i) => t(i) * at(a, e0 - (seq.N - i), 0, true));
    return { ...r, weapon: mix(w.weapon), shield: mix(w.shield), cape: mix(w.cape) };
  }
  const r = scale(raw(seq, dt, p, st.mean, st.amp, { w: w.weapon[e] / st.kW, s: w.shield[e] / st.kS, c: w.cape[e] / st.kC }), st.kW, st.kS, st.kC);
  if (seq.name !== 'stop') return { ...r, weapon: r.weapon.map((x) => clamp(x, -1.2, 1.2)), shield: r.shield.map((x) => clamp(x, -1.2, 1.2)), cape: r.cape.map((x) => clamp(x, -1.5, 1.5)) };
  const fade = (a: number[]) => a.map((x, i) => x * (1 - i / seq.N));       // 静止へ収束させる
  return { ...r, weapon: fade(r.weapon), shield: fade(r.shield), cape: fade(r.cape) };
}

// ---------------- 方式D/E: 装備を考えた姿勢 ----------------
const ROT_STEP = 1.5;            // 回転の刻み (度)。細かすぎる回転はドットのちらつきになるため、画面上で意味のある刻みに丸める
const qrot = (d: number) => Math.round(d / ROT_STEP) * ROT_STEP;
const rad = (d: number) => (d * Math.PI) / 180;
const SHOULDER_HALF = 9, WAIST = 45, HIP_Y = 47;

export interface Joints { shoulder: Vec; elbow: Vec; hand: Vec; tip: Vec; shield: Vec; swordRot: number; shieldRot: number; foreRot: number }
export interface PoseCtx { p: Profile; seq: Seq; sig: Signals; name: string }

const isIdle = (n: string) => n === 'idle';
function leanDeg(c: PoseCtx, i: number) {
  const { body } = c.p; const t = i / c.seq.N;
  if (isIdle(c.name)) return body.leanIdle;
  if (c.name === 'start') return body.leanIdle + (body.lean - body.leanIdle) * t;
  if (c.name === 'stop') return body.lean + (body.leanIdle - body.lean) * Math.min(1, t * 1.4);
  return body.lean + (c.name === 'stairs_up' ? 3 : c.name === 'stairs_down' ? -1.5 : 0);   // 上りは重心を前へ、下りは少し起こす
}

/** 関節の位置 (ネイティブ座標, 整数) と武器・盾の角度。武器の角度は「腕に対する角度」ではなく
 *  ワールド (画面) に対する角度で決めるので、腕を振っても剣先は暴れない = 手首が角度を保つ */
export function armedPose(v: RigView, c: PoseCtx, i: number) {
  const { p, sig } = c, ys = v.front ? 1 : -1, m = v.armMirrored ? -1 : 1, a = sig.swing[i], f = m * a, f1 = m * sig.swingLag[i];
  const b = r05(sig.bob[i]), th = rad(leanDeg(c, i));
  const leanX = (y: number) => FX * (Math.max(0, HIP_Y - y) / K) * Math.sin(th);
  const leanY = (y: number) => ys * FY * (Math.max(0, HIP_Y - y) / K) * Math.sin(th);
  const tw = SHOULDER_HALF * Math.sin(rad(p.body.shoulderTwist));
  const L = v.layers;
  // 剣の腕: 肩 → 肘 → 手 を順運動学で求め、関節を整数画素に置く
  const off = L.arm_u.offset, sh0: Vec = [L.arm_u.pivot[0] + off[0], L.arm_u.pivot[1] + off[1]];
  const shF: Vec = [sh0[0] + leanX(32) + FX * tw * f, sh0[1] + leanY(32) + ys * FY * tw * f + b];
  const dU: Vec = [L.arm_l.pivot[0] - L.arm_u.pivot[0], L.arm_l.pivot[1] - L.arm_u.pivot[1]], dF: Vec = [L.sword.pivot[0] - L.arm_l.pivot[0], L.sword.pivot[1] - L.arm_l.pivot[1]];
  const turn = (d: Vec, deg: number): Vec => { const q = rad(deg), co = Math.cos(q), si = Math.sin(q); return [co * d[0] - si * d[1], si * d[0] + co * d[1]]; };
  const upRot = -(p.arm.upperForward + p.arm.swing * f), foreRot = upRot - p.arm.elbow - p.arm.swing * 0.5 * f1;
  const eU = turn(dU, upRot), elF: Vec = [shF[0] + eU[0], shF[1] + eU[1]], eF = turn(dF, foreRot), haF: Vec = [elF[0] + eF[0], elF[1] + eF[1]];
  const shoulder: Vec = [r05(shF[0]), r05(shF[1])], elbow: Vec = [r05(elF[0]), r05(elF[1])], hand: Vec = [r05(haF[0]), r05(haF[1])];
  const swordRot = m * (p.weapon.hold + p.weapon.sway * sig.weapon[i]);
  // 盾: 体に固定した位置 (前方・上・内側) + 小さな遅れ
  const pa = L.pauldron, ps: Vec = [pa.pivot[0] + pa.offset[0], pa.pivot[1] + pa.offset[1]];
  const pau: Vec = [r05(ps[0] + leanX(32) - FX * tw * f), r05(ps[1] + leanY(32) - ys * FY * tw * f + b)];
  const so: Vec = [L.shield.pivot[0] + pa.offset[0] + L.shield.offset[0], L.shield.pivot[1] + pa.offset[1] + L.shield.offset[1]];
  const S = p.shield, inward = v.armMirrored ? 1 : -1;
  const shX = so[0] + leanX(38) + FX * S.forward + inward * FX * S.inward - FX * tw * f * 0.5 + S.sway * 0.6 * sig.shield[i];
  const shY = so[1] + leanY(38) + ys * FY * S.forward - K * S.up + b + S.sway * 0.8 * sig.shield[i];
  const shieldRot = -m * S.tilt + S.swayTilt * sig.shield[i];
  const tipR = turn([m * -13, 15], qrot(swordRot));
  const J: Joints = { shoulder, elbow, hand, tip: [hand[0] + tipR[0], hand[1] + tipR[1]], shield: [r05(shX), r05(shY)], swordRot: qrot(swordRot), shieldRot: qrot(shieldRot), foreRot: qrot(foreRot) };
  return { J, b, leanX, leanY, pau, upRot: qrot(upRot), th };
}

export function drawArmed(v: RigView, c: PoseCtx, i: number, only: Only = null): Img {
  const { p, sig, seq } = c, s: Skel = seq.frame(i), { J, b, leanX, leanY, pau, upRot } = armedPose(v, c, i), L = v.layers, ys = v.front ? 1 : -1;
  const cv = newImg(CW, CH);
  const place = (pos: Vec, piv: Vec, rot: number): Mat => { const M = T(OX + pos[0] - piv[0], OY + pos[1] - piv[1]); return rot ? mul(M, R(rot, piv[0], piv[1])) : M; };
  let order = v.order;
  if (p.shield.inFront && v.armMirrored && v.front) {   // 盾を体の前に構える: 前左の視点では胴の手前に描く
    order = order.filter((n) => n !== 'shield'); order.splice(order.indexOf('pauldron') + 1, 0, 'shield');
  }
  const lx = (y: number) => r05(leanX(y));
  const pv = FX * 4.5 * Math.sin(rad(p.body.pelvisTwist)) * sig.swingLag[i];
  const skirt = Math.abs(pv) > 0.12 ? Math.sign(pv) : 0;
  for (const n of order) {
    if (only && n !== only) continue;
    const l = L[n];
    if (isLeg(n)) { drawLeg(cv, l, s.legs[n], ys, OX, OY); continue; }
    switch (n) {
      case 'torso': {
        // 前傾: 腰から上を行単位でずらす (画素は変えない)。腰の下端は骨盤の回転に合わせて前に出た脚の側へ 1px
        let im = shiftRows(l.img, (y) => (y < WAIST ? lx(y) : 0));
        if (skirt) im = shiftRows(im, (y) => (y >= 50 && y <= 52 ? skirt : 0), 24, 41);
        render(cv, l.with(im), T(OX, OY + b)); break;
      }
      case 'cape': {
        const bot = l.box[3], N = seq.N, idle = isIdle(c.name), ph = 2 * Math.PI * (i / N) * (idle ? N / 8 : 2);
        const back = -(idle ? 0.4 : 1) * p.cloth.capeTrail - p.cloth.capeSway * sig.cape[i], wv = p.cloth.capeWave * (idle ? 0.5 : 1), y0 = v.front ? 36 : 34;
        const dyc = r05(leanY(32));
        render(cv, l.with(shiftRows(l.img, (y) => { const t = clamp((y - y0) / (bot - y0), 0, 1); return r05(leanX(y) + back * t ** 1.5 + (t > 0.15 ? wv * t * Math.sin(ph - 1.3 * t) : 0)); })), T(OX, OY + b + dyc)); break;
      }
      case 'head': {
        // 頭: 首で上下動を吸収する。headStabilize = 1 なら視線の高さをほぼ保つ
        const lag = sig.head[i] + (c.sig.bob.reduce((x, y) => x + y, 0) / N0(c) - sig.head[i]) * p.body.headStabilize;
        const dy = b + clamp(r05(lag - b), -1, 1) + r05(leanY(24)), look = isIdle(c.name) ? r05(p.body.lookAround * Math.sin((2 * Math.PI * i) / seq.N)) : 0;
        const down = p.cloth.hair > 0 && i > 0 && sig.bob[i] < sig.bob[i - 1] - 0.45 / p.cloth.hair;
        render(cv, down ? v.hairDown : l, T(OX + lx(22) + look, OY + dy)); break;
      }
      case 'pauldron': render(cv, l, place(pau, l.pivot, 0)); break;
      case 'arm_u': render(cv, l, place(J.shoulder, l.pivot, upRot)); break;
      case 'arm_l': render(cv, l, place(J.elbow, l.pivot, J.foreRot)); break;
      case 'sword': render(cv, l, place(J.hand, l.pivot, J.swordRot)); break;
      case 'shield': render(cv, l, place(J.shield, l.pivot, J.shieldRot)); break;
    }
  }
  return v.mirror ? flipX(cv) : cv;
}
const N0 = (c: PoseCtx) => c.sig.bob.length;
