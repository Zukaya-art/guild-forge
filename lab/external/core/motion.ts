// (lab/pipeline/core/motion.ts の写し。変更点: 画素で書かれた量を解像度倍率 k で拡大 / 枠の大きさを解像度ごとに決定 / 左手の長物 (hold) / 1 枚の袖の腕 / パーツを切り抜いて回転)
// 工程 9・10: 共通骨格 (lab/armed/engine の歩行・IK・慣性) を体型に合わせて使い、装備ごとの腕・武器・布の動きを付ける
import { R, T, clamp, flipX, mul, newImg, pyRound, r05, render, shiftRows, Layer, type Img, type Mat } from '../../armed/engine/rig';
import { BALL, FX, FY, HEEL, K, RUN, WALK, gaitSeq, idleSeq, startSeq, stopSeq, type BodyMod, type LegJ, type LegName, type MoveSeq, type Seq } from '../../armed/engine/gait';
import { signals, steady, type Signals, type Steady } from '../../armed/engine/pose';
import { merge, type Profile } from '../../armed/engine/profile';
import { buildViews, type Figure as Char, type View, type ViewId } from './figure';
import type { Part, Pt } from '../../pipeline/core/segment';

/** k = 1 (64px) のときの枠。解像度 k 倍なら枠も k 倍 */
export const BASE = { w: 176, h: 128, ax: 88, sole: 112 };
export type AnimName = 'idle' | 'walk' | 'run' | 'start' | 'stop';
export const ANIMS: AnimName[] = ['idle', 'walk', 'run', 'start', 'stop'];
export const RUN_SPEED = 76.8;
/** 装備ごとの追加設定 (プロファイルの equip)。書かなければ片手剣と盾 */
export interface Equip { mode: 'carry' | 'plant' | 'raise' | 'bow' | 'hold'; handUp?: number; handForward?: number; tilt?: number; lift?: number; offForward?: number; offUp?: number; draw?: number; hem?: number }
export type JobProfile = Profile & { equip?: Equip };
export interface AnimInfo { frames: number; durations: number[] | null; loop: boolean; adv: number[] | null; rootS?: number[]; endPhase?: number }
export interface SkelMeta { legs: Record<string, { hip: number[]; knee: number[]; ankle: number[]; toe: number[]; contact: string; cpt: number[] | null; s: number | null }>; com: number[]; arm: number[][]; arm2: number[][]; sword: number[][]; shield: number[] | null; neck: number[] }

/** パーツのすき間に開いた、向こうが透ける小さな穴 (n 画素以下) を、まわりで一番暗い色で埋める */
function pinholes(im: Img, n: number): void {
  const { w, h, d } = im, seen = new Uint8Array(w * h); let y0 = h, y1 = 0; for (let i = 0; i < d.length; i++) if (d[i]) { const y = (i / w) | 0; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  for (let i = (y0 + 1) * w; i < y1 * w; i++) { if (d[i] || seen[i]) continue; const q = [i]; seen[i] = 1; for (let k = 0; k < q.length; k++) for (const j of [q[k] - 1, q[k] + 1, q[k] - w, q[k] + w]) if (j >= 0 && j < d.length && !d[j] && !seen[j]) { seen[j] = 1; q.push(j); } if (q.length > n) continue;
    let c = 0, l = 1e9; for (const p of q) for (const j of [p - 1, p + 1, p - w, p + w]) { const v = d[j]; if (!v) continue; const e = (v & 255) * 2 + ((v >> 8) & 255) * 5 + ((v >> 16) & 255); if (e < l) { l = e; c = v; } } for (const p of q) d[p] = c; }
}
const rad = (d: number) => (d * Math.PI) / 180, deg = (r: number) => (r * 180) / Math.PI, STEP = 1.5, qr = (d: number) => Math.round(d / STEP) * STEP;
const isLeg = (p: string): p is LegName => p === 'leg_b' || p === 'leg_f';
const REST_BLADE = 131;                          // 既存戦士の刀身の向き (度)。保持角度はこれを基準に書かれているので、原画ごとの違いを補正する
const wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;

/** 2 本の骨の腕: 肩と手の位置から肘を求める */
function ik(s: Pt, t: Pt, a: number, b: number, bend: number): { el: Pt; ha: Pt } {
  let dx = t[0] - s[0], dy = t[1] - s[1], d = Math.hypot(dx, dy) || 1e-6; const mx = (a + b) * 0.995; if (d > mx) { dx *= mx / d; dy *= mx / d; d = mx; } d = Math.max(d, Math.abs(a - b) + 0.01);
  const A = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1)), th = Math.atan2(dy, dx) + bend * A;
  return { el: [s[0] + a * Math.cos(th), s[1] + a * Math.sin(th)], ha: [s[0] + dx, s[1] + dy] };
}
const ang = (a: Pt, b: Pt) => deg(Math.atan2(b[1] - a[1], b[0] - a[0]));
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

interface Arm { sh: Pt; el: Pt; ha: Pt; up: number; fo: number }
interface Pose { b: number; lx: (y: number) => number; ly: (y: number) => number; arm: Arm; arm2: Arm; hand: Pt; rot: number; shield: Pt | null; shieldRot: number; inFront: boolean }

export class CharMotion {
  readonly seqs: Record<AnimName, Seq>; readonly info: Record<AnimName, AnimInfo>; readonly speed: number; readonly S: number;
  private runP: JobProfile; private sig: Partial<Record<AnimName, Signals>> = {}; private st: Partial<Record<string, Steady>> = {}; private cache = new Map<string, Img>(); private E: Equip;
  readonly views: Record<ViewId, View>; readonly k: number; readonly CW: number; readonly CH: number; readonly AX: number; readonly SOLE: number;
  constructor(readonly char: Char, readonly p: JobProfile, views?: Record<ViewId, View>) {
    this.views = views ?? buildViews(char); const z = (this.k = char.k); this.CW = Math.round(BASE.w * z); this.CH = Math.round(BASE.h * z); this.AX = Math.round(BASE.ax * z); this.SOLE = Math.round(BASE.sole * z); const kp = char.kp, g = p.gait, hip = kp.hip[1], S = (this.S = (kp.soleF[1] - hip) / 13);   // 脚の長さ (戦士 = 13px) の比。骨格の計算はすべてこの倍率で写す
    this.speed = g.cadence * g.stride; this.runP = p.run ? merge(p, p.run) : p; this.E = p.equip ?? { mode: 'carry' };
    const modOf = (q: Profile): BodyMod => ({ bob: q.body.bob, flex: q.gait.kneeFlex, weight: q.body.weight, pelvis: q.body.pelvisTwist, stance: q.stance.footSpread }), mod = modOf(p);
    const walk = gaitSeq('walk', { ...WALK, D: (g.stride * 2) / S, beta: g.stanceRatio, lift: g.footLift / Math.sqrt(S), thetaC: g.heelStrike, thetaOff: g.toeOff }, mod), run = gaitSeq('run', { ...RUN, D: RUN.D / S }, modOf(this.runP));
    const start = startSeq(walk, mod), stop = stopSeq(walk, mod), idle = idleSeq(walk, mod, p.stance.idleFrames); this.seqs = { idle, walk, run, start, stop };
    const cyc = (s: Seq): AnimInfo => ({ frames: s.N, durations: null, loop: true, adv: Array(s.N).fill((s.D * S) / s.N) });
    const mv = (s: MoveSeq): AnimInfo => { const rs = [...Array(s.N).keys()].map((i) => s.frame(i).rootS! * S).concat(s.rootEnd * S); return { frames: s.N, durations: null, loop: false, adv: rs.slice(1).map((x, i) => x - rs[i]), rootS: rs, endPhase: s.endPhase }; };
    this.info = { idle: { frames: idle.N, durations: Array(idle.N).fill(170), loop: true, adv: null }, walk: cyc(walk), run: cyc(run), start: mv(start), stop: mv(stop) };
  }
  private dt(a: AnimName) { return a === 'idle' ? 0.17 : a === 'run' ? this.info.run.adv![0] / (RUN_SPEED * this.k) : this.info.walk.adv![0] / this.speed; }
  private signals(a: AnimName): Signals {
    const k = a === 'run' ? 'run' : 'walk', p = a === 'run' ? this.runP : this.p, st = (this.st[k] ??= steady(this.seqs[k], this.dt(k), p));
    return (this.sig[a] ??= a === k ? st.sig : signals(this.seqs[a], this.dt(a), p, st, this.seqs.walk.N, this.info[a].endPhase));
  }
  /** 握りから石突き (先端の反対側の端) までの長さ */
  private butt = new Map<View, number>();
  buttLen(v: View): number { let n = this.butt.get(v); if (n === undefined) { const w = this.char.parts.weapon!, fk = this.char.kp, f = dist(fk.tip, fk.grip); n = 0; w.d.forEach((q, i) => { if (q) n = Math.max(n!, ((i % w.w) - fk.grip[0]) * (fk.grip[0] - fk.tip[0]) / f + (((i / w.w) | 0) - fk.grip[1]) * (fk.grip[1] - fk.tip[1]) / f); }); this.butt.set(v, n); } return n; }
  /** 杖: 突いている間は地面の 1 点に固定し、浮かせて次の位置へ運ぶ。戻り値 = [前後 px (ワールド), 持ち上げ px] */
  private plant(a: AnimName, i: number): [number, number] {
    const D = this.info.walk.adv![0] * this.seqs.walk.N, at = (ph: number): [number, number] => { ph = ((ph % 1) + 1) % 1; const A = 0.31 * D; if (ph < 0.62) return [A - ph * D, 0]; const t = (ph - 0.62) / 0.38, e = t * t * (3 - 2 * t); return [A - 0.62 * D + 0.62 * D * e, 3 * Math.sin(Math.PI * t)]; };
    const N = this.seqs[a].N; if (a === 'walk') return at(i / N + 0.5); if (a === 'idle' || a === 'run') return [0, a === 'run' ? 5 : 0];
    const t = i / N, e = this.info.start.endPhase ?? 0, w = at((a === 'start' ? e : 0) + 0.5), k = a === 'start' ? t : 1 - Math.min(1, t * 1.3); return [w[0] * k, w[1] * k + 1.5 * Math.sin(Math.PI * Math.min(1, t))];
  }
  private pose(v: View, a: AnimName, i: number): Pose {
    const p = a === 'run' ? this.runP : this.p, E = (a === 'run' && this.runP.equip) || this.E, sg = this.signals(a), seq = this.seqs[a], k = v.kp, S = this.S, ys = v.front ? 1 : -1, m = v.m, t = i / seq.N, U = Math.sqrt(S) * 0.5 + (k.hip[1] - k.neck[1]) / 40;
    const swing = sg.swing[i], f = m * swing, f1 = m * sg.swingLag[i], b = r05(sg.bob[i] * S), bd = p.body, idle = a === 'idle';
    const ld = idle ? bd.leanIdle : a === 'start' ? bd.leanIdle + (bd.lean - bd.leanIdle) * t : a === 'stop' ? bd.lean + (bd.leanIdle - bd.lean) * Math.min(1, t * 1.4) : bd.lean, sn = Math.sin(rad(ld)) / K, hy = k.hip[1];
    const lx = (y: number) => FX * Math.max(0, hy - y) * sn, ly = (y: number) => ys * FY * Math.max(0, hy - y) * sn, tw = 9 * U * Math.sin(rad(bd.shoulderTwist));
    const place = (s: Pt, dir: number): Pt => [s[0] + lx(s[1]) + dir * FX * tw * f, s[1] + ly(s[1]) + dir * ys * FY * tw * f + b];
    const round = (q: Pt): Pt => [r05(q[0]), r05(q[1])], turn = (d: Pt, r: number): Pt => { const c = Math.cos(rad(r)), s = Math.sin(rad(r)); return [c * d[0] - s * d[1], s * d[0] + c * d[1]]; };
    const s1 = place(k.sh, 1), s2 = place(k.sh2, -1), la = dist(k.sh, k.el), lb = dist(k.el, k.ha), lc = dist(k.sh2, k.el2), ld2 = dist(k.el2, k.ha2);
    const solo = (r: [Pt, Pt, Pt]) => !this.char.parts[r === R1 ? 'arm_l' : 'arm2_l'];
    const make = (s: Pt, el: Pt, ha: Pt, r: [Pt, Pt, Pt]): Arm => solo(r) ? rigid(s, wrap(ang(s, ha) - ang(r[0], r[2])), r) : ({ sh: round(s), el: round(el), ha: round(ha), up: qr(wrap(ang(s, el) - ang(r[0], r[1]))), fo: qr(wrap(ang(el, ha) - ang(r[1], r[2]))) });
    const R1: [Pt, Pt, Pt] = [k.sh, k.el, k.ha], R2: [Pt, Pt, Pt] = [k.sh2, k.el2, k.ha2];
    const rigid = (s: Pt, a: number, r: [Pt, Pt, Pt]): Arm => { const e = turn([r[1][0] - r[0][0], r[1][1] - r[0][1]], a), g = turn([r[2][0] - r[0][0], r[2][1] - r[0][1]], a); return { sh: round(s), el: round([s[0] + e[0], s[1] + e[1]]), ha: round([s[0] + g[0], s[1] + g[1]]), up: qr(a), fo: qr(a) }; };
    const fk = (s: Pt, r: [Pt, Pt, Pt], up: number, fo: number): Arm => { if (solo(r)) return rigid(s, (up + fo) / 2, r); const e = turn([r[1][0] - r[0][0], r[1][1] - r[0][1]], up), el: Pt = [s[0] + e[0], s[1] + e[1]], q = turn([r[2][0] - r[1][0], r[2][1] - r[1][1]], fo); return { sh: round(s), el: round(el), ha: round([el[0] + q[0], el[1] + q[1]]), up: qr(up), fo: qr(fo) }; };
    // 右腕 (標準): 肩と肘の角度から。左腕は逆位相で小さく振る
    const up = -(p.arm.upperForward + p.arm.swing * f), fo = up - p.arm.elbow - p.arm.swing * 0.5 * f1; let arm = fk(s1, R1, up, fo), arm2 = fk(s2, R2, p.arm.swing * 0.8 * f, p.arm.swing * 1.1 * f1 - (a === 'run' ? 18 : 0));
    // 武器の向き: 原画の刀身の角度の違いを補正した、画面に対する角度
    const rest = ang(k.grip, k.tip) * (m > 0 ? 1 : -1) + (m > 0 ? 0 : 180), fix = this.char.kit.weapon === 'sword' ? wrap(REST_BLADE - rest) * clamp(Math.abs(p.weapon.hold) / 60, 0, 1) : 0;
    let rot = m * (p.weapon.hold + fix + p.weapon.sway * sg.weapon[i]), hand: Pt = arm.ha, inFront = false;
    const go = (k0: Pt, fwd: number, upw: number): Pt => [k0[0] + FX * fwd, k0[1] + ys * FY * fwd - K * upw];
    if (E.mode === 'hold') {
      const L = this.char.kit.hand === 'L', K0: Pt = L ? k.ha2 : k.ha, up2 = (E.handUp ?? 0) * this.k, fw = (E.handForward ?? 0) * this.k, sw = p.weapon.sway * sg.weapon[i], side = L ? m : m;
      const g0: Pt = [K0[0] + lx(K0[1]) + FX * (fw * side + 0.5 * sw * this.k), K0[1] + ly(K0[1]) + b * 0.6 - K * (up2 + 0.4 * this.k * sw)];
      if (L) { const q = ik(s2, g0, lc, ld2, m > 0 ? -1 : 1); arm2 = make(s2, q.el, q.ha, R2); hand = arm2.ha; } else { const q = ik(s1, g0, la, lb, m > 0 ? 1 : -1); arm = make(s1, q.el, q.ha, R1); hand = arm.ha; }
      rot = m * (E.tilt ?? 0) + sw * 1.2;
    } else if (E.mode === 'plant' || E.mode === 'raise') {
      const [ps, pl] = E.mode === 'plant' ? this.plant(a, i) : [0, 0], w = 0.5 * sg.weapon[i];
      const L = this.buttLen(v), u = dist(k.tip, k.grip), B: Pt = [k.grip[0] + ((k.grip[0] - k.tip[0]) / u) * L, k.grip[1] + ((k.grip[1] - k.tip[1]) / u) * L], Bt = go(B, ps, pl);   // 石突きの位置 (原画 / 今のコマの目標)
      const hx = k.ha[0] + FX * ps * 0.4 + lx(k.ha[1]) * 0.5, g0: Pt = E.mode === 'plant' ? [hx, Bt[1] - Math.sqrt(Math.max(1, L * L - (hx - Bt[0]) ** 2))] : go([k.ha[0] + lx(k.ha[1]), k.ha[1] + ly(k.ha[1]) + b * 0.5], (E.handForward ?? 0) + w, E.handUp ?? 0);
      const r = ik(s1, g0, la, lb, m > 0 ? 1 : -1); arm = make(s1, r.el, r.ha, R1); hand = arm.ha; rot = m * ((E.tilt ?? 0) + p.weapon.sway * sg.weapon[i]);
      if (E.mode === 'plant') rot = clamp(wrap(ang(hand, Bt) - ang(k.grip, B)), -24, 24);   // 石突きを地面の点に合わせ、杖の傾きを手の位置から逆算する
      if (E.offForward || E.offUp) { const r2 = ik(s2, go([k.ha2[0] + lx(k.ha2[1]), k.ha2[1] + b], E.offForward ?? 0, (E.offUp ?? 0) + w), lc, ld2, m > 0 ? -1 : 1); arm2 = make(s2, r2.el, r2.ha, R2); }
    } else if (E.mode === 'bow') {
      // 弓は左手。構え (draw > 0) では弓を体の前に寄せ、右手を弦に添える (両手で 1 つの武器を持つ拘束)
      const n = E.draw ?? 0; const low = n > 0 && m < 0;   // 前左・後右では左肩が奥にあり、弓が顔に重なる。低く寝かせて構える
      rot = (low ? -48 : E.tilt ?? 0) + p.weapon.sway * sg.weapon[i];
      const t2 = go([k.ha2[0] + lx(k.ha2[1]) + (m > 0 ? -(E.offForward ?? 0) : (E.offForward ?? 0) * 1.7), k.ha2[1] + ly(k.ha2[1]) + b], 0, (low ? -5 : E.offUp ?? 0) + 0.4 * sg.weapon[i]), r2 = ik(s2, t2, lc, ld2, m > 0 ? -1 : 1); arm2 = make(s2, r2.el, r2.ha, R2); hand = arm2.ha;
      if (n > 0) { const nock = turn([-(4.5 + 5 * n) * U, 0], rot), r1 = ik(s1, [hand[0] + nock[0], hand[1] + nock[1]], la, lb, -1); arm = make(s1, r1.el, r1.ha, R1); inFront = true; }
    }
    let shield: Pt | null = null, sr = 0; const q = p.shield;
    if (this.char.kit.shield) { const inw = m > 0 ? -1 : 1, h = k.shield; shield = round([h[0] + lx(h[1]) + FX * q.forward * U + inw * FX * q.inward * U - FX * tw * f * 0.5 + q.sway * this.k * 0.6 * sg.shield[i], h[1] + ly(h[1]) + ys * FY * q.forward * U - K * q.up * U + b + q.sway * this.k * 0.8 * sg.shield[i]]); sr = qr(-m * q.tilt + q.swayTilt * sg.shield[i]); }
    return { b, lx, ly, arm, arm2, hand, rot: qr(rot), shield, shieldRot: sr, inFront };
  }

  private legs(v: View, n: LegName, J: LegJ) {   // 骨格 → 画面。足首・膝の高さは脚の長さの比で決める
    const S = this.S, s = n === 'leg_b' ? v.kp.soleB : v.kp.soleF, ys = v.front ? 1 : -1, at = (q: Pt | readonly number[]): Pt => [s[0] + FX * q[0] * S, s[1] + ys * FY * q[0] * S - K * q[1] * S];
    return { hip: at(J.hip), knee: at(J.knee), ankle: at(J.ankle), heel: at(J.heel), ball: at(J.ball) };
  }
  private drawLeg(cv: Img, v: View, n: LegName, J: LegJ, ox: number, oy: number) {
    const L = v.layers[n]!, im = L.img, S = this.S, P = this.legs(v, n, J), so = (n === 'leg_b' ? v.kp.soleB : v.kp.soleF)[1], cx = (n === 'leg_b' ? v.kp.soleB : v.kp.soleF)[0], ANK = Math.round(so - 4 * S) + 1, KN = Math.round(so - 7.5 * S), top = Math.max(L.box[1], Math.round(v.kp.hip[1]) - 2), bot = L.box[3];
    const row = (sr: number, dx: number, Y: number) => { Y += oy; if (Y < 0 || Y >= cv.h || sr < 0 || sr >= im.h) return; for (let x = 0; x < im.w; x++) { const c = im.d[sr * im.w + x], X = x + dx + ox; if (c && X >= 0 && X < cv.w) cv.d[Y * cv.w + X] = c; } };
    // 靴: 接地中は接地している点の画素を固定する
    let bdx: number, bdy: number; const c = J.contact;
    if (c === 'heel' || c === 'flat') { bdx = pyRound(P.heel[0] + FX * HEEL * S - cx); bdy = pyRound(P.heel[1] - so + 0.5 * S); } else if (c === 'toe') { bdx = pyRound(P.ball[0] - FX * BALL * S - cx); bdy = pyRound(P.ball[1] - so); } else { bdx = pyRound(P.ankle[0] - cx); bdy = pyRound(P.ankle[1] - (so - K * ((4 / K) * S))); }
    const hx = P.hip[0] - cx, kx = P.knee[0] - cx, hY = pyRound(P.hip[1]) - (Math.round(v.kp.hip[1]) - top), ay = ANK + bdy, ky = clamp(pyRound(P.knee[1]), hY + 1, ay - 1);
    for (let Y = hY; Y < ky; Y++) { const t = (Y - hY) / Math.max(1, ky - hY); row(pyRound(top + t * (KN - top)), pyRound(hx + (kx - hx) * t), Y); }
    for (let Y = ky; Y < ay; Y++) { const t = (Y - ky) / Math.max(1, ay - ky); row(pyRound(KN + t * (ANK - KN)), pyRound(kx + (bdx - kx) * t), Y); }
    let x0 = 999, x1 = -1; for (let y = ANK; y <= bot; y++) for (let x = 0; x < im.w; x++) if (im.d[y * im.w + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
    const k = Math.tan(rad(Math.abs(J.theta))) * 0.55;
    for (let y = ANK; y <= bot; y++) for (let x = x0; x <= x1; x++) { const q = im.d[y * im.w + x]; if (!q) continue; const d = J.theta > 0 ? x1 - 2 - x : J.theta < 0 ? x - x0 - 1 : 0, X = x + bdx + ox, Y = y + bdy - (d > 0 ? pyRound(k * d) : 0) + oy; if (X >= 0 && X < cv.w && Y >= 0 && Y < cv.h) cv.d[Y * cv.w + X] = q; }
  }

  /** パーツを絵のある範囲だけに切り抜く (回転用の 8 倍画像のメモリを抑える) */
  private static crops = new WeakMap<Layer, { l: Layer; o: Pt }>();
  private crop(l: Layer) { let c = CharMotion.crops.get(l); if (!c) { const [x0, y0, x1, y1] = l.box, w = Math.max(1, x1 - x0 + 3), h = Math.max(1, y1 - y0 + 3), o = newImg(w, h); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) o.d[(y - y0 + 1) * w + x - x0 + 1] = l.img.d[y * l.img.w + x]; c = { l: new Layer(l.name, o, [0, 0]), o: [x0 - 1, y0 - 1] }; CharMotion.crops.set(l, c); } return c; }

  frame(id: ViewId, a: AnimName, i: number, only: Part | null = null): Img {
    const key = `${id}/${a}/${i}/${only ?? ''}`, hit = this.cache.get(key); if (hit) return hit;
    const v = this.views[id], p = a === 'run' ? this.runP : this.p, P = this.pose(v, a, i), sg = this.signals(a), seq = this.seqs[a], sk = seq.frame(i), k = v.kp, S = this.S, cv = newImg(this.CW, this.CH), sole = Math.max(k.soleB[1], k.soleF[1]), OX = Math.round(this.AX - v.ax), OY = Math.round(this.SOLE - sole), E = (a === 'run' && this.runP.equip) || this.E;
    const put = (l: Layer, pos: Pt, piv: Pt, rot: number) => { const cr = this.crop(l); l = cr.l; pos = [pos[0], pos[1]]; piv = [piv[0], piv[1]]; const [cx0, cy0] = cr.o; const q: Pt = [Math.round(piv[0]), Math.round(piv[1])], M: Mat = T(OX + pos[0] - q[0], OY + pos[1] - q[1]); render(cv, l, mul(rot ? mul(M, R(rot, q[0], q[1])) : M, T(cx0, cy0))); };
    const lx = (y: number) => r05(P.lx(y)), idle = a === 'idle', N = seq.N, q = (k.soleF[1] - k.top[1]) / 60, ph = 2 * Math.PI * (i / N) * (idle ? N / 8 : 2);
    let order = v.order; const mv = (ps: Part[], after: Part) => { const mine = ps.filter((x) => order.includes(x)); order = order.filter((x) => !mine.includes(x)); order.splice(order.indexOf(after) + 1, 0, ...mine); };
    if (P.inFront) { if (v.front) mv(['arm_u', 'arm2_u', 'weapon', 'arm2_l', 'arm_l'], 'head'); else { const b4 = ['arm_u', 'arm_l', 'weapon', 'arm2_l', 'arm2_u'] as Part[]; order = [...b4.filter((x) => order.includes(x)), ...order.filter((x) => !b4.includes(x))]; } }
    const cloth = (l: Layer, amp: number, lag: number) => {   // マント・後ろ髪: 根元は体に付き、裾ほど遅れてなびく
      const y0 = k.neck[1], bot = l.box[3], j = ((i - lag) % N + N) % N, c = seq.loop ? sg.cape[j] : sg.cape[Math.max(0, i - lag)], back = -((idle ? 0.4 : 1) * p.cloth.capeTrail + p.cloth.capeSway * c) * amp * this.k, wv = p.cloth.capeWave * (idle ? 0.5 : 1) * amp * this.k;
      return l.with(shiftRows(l.img, (y) => { const t = clamp((y - y0) / Math.max(1, bot - y0), 0, 1); return r05(P.lx(y) + back * t ** 1.5 + (t > 0.15 ? wv * t * Math.sin(ph - 1.3 * t - lag) : 0)); }));
    };
    for (const n of order) {
      if (only && n !== only) continue; const l = v.layers[n]!;
      if (isLeg(n)) { this.drawLeg(cv, v, n, sk.legs[n], OX, OY); continue; }
      switch (n) {
        case 'torso': {
          let im = shiftRows(l.img, lx);
          if (this.char.kit.robe) {   // ローブ: 裾の左右の端を足の動きに合わせて広げる (脚は描かれないので、足の動きは裾で見せる)
            const fx = (['leg_b', 'leg_f'] as LegName[]).map((g) => sk.legs[g].ankle[0] * S * FX), w = E.hem ?? 0.5, lo = Math.min(0, ...fx) * w, hi = Math.max(0, ...fx) * w, y0 = k.hip[1], bot = l.box[3], sw = -((idle ? 0.2 : 0.7) * p.cloth.capeTrail + p.cloth.capeSway * sg.cape[i]) * 0.6 * this.k, src = im; im = newImg(src.w, src.h);
            for (let y = 0; y < src.h; y++) {
              let a0 = -1, a1 = -1; for (let x = 0; x < src.w; x++) if (src.d[y * src.w + x]) { if (a0 < 0) a0 = x; a1 = x; } if (a0 < 0) continue;
              const t = clamp((y - y0) / Math.max(1, bot - y0), 0, 1) ** 1.4, wob = t > 0.2 && !idle ? 0.8 * this.k * t * Math.sin(ph / 2 + (y / this.k) * 0.12) : 0, b0 = a0 + r05(t * (lo + sw) + wob), b1 = a1 + r05(t * (hi + sw * 0.6) + wob);
              for (let x = b0; x <= b1; x++) { const u = a0 + Math.round(((x - b0) * (a1 - a0)) / Math.max(1, b1 - b0)); if (x >= 0 && x < src.w) im.d[y * src.w + x] = src.d[y * src.w + u]; }
            }
          }
          render(cv, l.with(im), T(OX, OY + P.b)); break;
        }
        case 'cape': render(cv, cloth(l, 1, 0), T(OX, OY + P.b + r05(P.ly(k.neck[1])))); break;
        case 'hair': render(cv, cloth(l, 0.9, 1), T(OX, OY + P.b + r05(P.ly(k.neck[1])))); break;
        case 'quiver': render(cv, l, T(OX + lx(k.neck[1]), OY + P.b + r05(P.ly(k.neck[1])))); break;
        case 'extra': case 'head': {
          const mean = sg.bob.reduce((x, y) => x + y, 0) / N, lag = (sg.head[i] + (mean - sg.head[i]) * p.body.headStabilize) * S, look = idle ? r05(this.k * p.body.lookAround * Math.sin((2 * Math.PI * i) / N)) : 0;
          render(cv, l, T(OX + lx(k.neck[1] - 4 * q) + look, OY + P.b + clamp(r05(lag - P.b), -this.k, this.k) + r05(P.ly(k.neck[1])))); break;
        }
        case 'arm_u': put(l, P.arm.sh, k.sh, P.arm.up); break; case 'arm_l': put(l, P.arm.el, k.el, P.arm.fo); break;
        case 'arm2_u': if (this.char.kit.shield) { const s = P.shield!, d: Pt = [r05((s[0] - k.shield[0]) * 0.5), r05((s[1] - k.shield[1]) * 0.6)]; put(l, [Math.round(k.sh2[0]) + d[0], Math.round(k.sh2[1]) + d[1]], k.sh2, 0); } else put(l, P.arm2.sh, k.sh2, P.arm2.up); break;
        case 'arm2_l': put(l, P.arm2.el, k.el2, P.arm2.fo); break;
        case 'weapon': put(l, P.hand, k.grip, P.rot); break;
        case 'shield': if (P.shield) put(l, P.shield, k.shield, P.shieldRot); break;
      }
    }
    if (!only) pinholes(cv, Math.round(3 * this.k)); const out = v.mirror ? flipX(cv) : cv; this.cache.set(key, out); return out;
  }
  skel(id: ViewId, a: AnimName, i: number): SkelMeta {
    const v = this.views[id], P = this.pose(v, a, i), s = this.seqs[a].frame(i), k = v.kp, OX = Math.round(this.AX - v.ax), OY = Math.round(this.SOLE - Math.max(k.soleB[1], k.soleF[1])), pt = (q: Pt) => [v.mirror ? this.CW - (q[0] + OX) : q[0] + OX, q[1] + OY], legs: SkelMeta['legs'] = {};
    for (const n of ['leg_b', 'leg_f'] as LegName[]) { const J = s.legs[n], L = this.legs(v, n, J), c = J.contact; legs[n] = { hip: pt(L.hip), knee: pt(L.knee), ankle: pt(L.ankle), toe: pt(L.ball), contact: c, cpt: c === 'air' ? null : pt(c === 'toe' ? L.ball : L.heel), s: J.pivot ? J.pivot[0] * this.S : null }; }
    const tip: Pt = (() => { const d: Pt = [k.tip[0] - k.grip[0], k.tip[1] - k.grip[1]], c = Math.cos(rad(P.rot)), n = Math.sin(rad(P.rot)); return [P.hand[0] + c * d[0] - n * d[1], P.hand[1] + n * d[0] + c * d[1]]; })();
    return { legs, com: pt([v.ax + P.lx(k.neck[1] + 6), k.hip[1] - 7 * this.S + P.b]), arm: [P.arm.sh, P.arm.el, P.arm.ha].map(pt), arm2: (this.char.kit.shield ? [] : [P.arm2.sh, P.arm2.el, P.arm2.ha]).map(pt), sword: this.char.kit.weapon === 'none' ? [] : [P.hand, tip].map(pt), shield: P.shield && pt(P.shield), neck: pt([k.neck[0] + P.lx(k.neck[1]), k.neck[1] + P.b]) };
  }
  /** 表示中のコマだけを覚えておく (メモリ計測・ツール用) */
  get cached() { return this.cache.size; } clear() { this.cache.clear(); }
}
