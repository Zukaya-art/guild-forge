// 骨格モーション: 歩行/走行の周期・歩き始め・止まり・待機・階段 (lab/tools/natural の gait.py / transitions.py / course.py の移植)。
// Vol.3 方式B の骨格・IK・重心移動・接地制御をそのまま使い、方式D/E 用の調整 (膝の屈伸・上下動・骨盤の回転・構えの足幅) だけを足している。
// 座標: s = 前方, h = 高さ (ワールド px, 1 マス = 48)。
import type { Vec } from './rig';

export const K = 0.819, FX = 0.707, FY = 0.405;
export const L1 = (52.5 - 47) / K, L2 = (56.0 - 52.5) / K, ANK = (60.0 - 56.0) / K;
export const HIP_H = L1 + L2 + ANK;
export const HEEL = 1.5, BALL = 3.4, TOE = 5.0;

export const smooth = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
export const smoother = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * t * (t * (t * 6 - 15) + 10); };
const mod = (a: number, n: number) => ((a % n) + n) % n;

export type Keys = [number, number][];
export function periodicSpline(keys: Keys, u: number) {
  const n = keys.length; u = mod(u, 1);
  for (let i = 0; i < n; i++) {
    const [u0, v0] = keys[i]; let [u1, v1] = keys[(i + 1) % n];
    if (u1 <= u0) u1 += 1;
    const uu = u >= u0 ? u : u + 1;
    if (u0 <= uu && uu < u1) {
      const t = (uu - u0) / (u1 - u0), vm = keys[mod(i - 1, n)][1], vp = keys[(i + 2) % n][1];
      return 0.5 * (2 * v0 + (-vm + v1) * t + (2 * vm - 5 * v0 + 4 * v1 - vp) * t * t + (-vm + 3 * v0 - 3 * v1 + vp) * t ** 3);
    }
  }
  return keys[0][1];
}

export type Contact = 'heel' | 'flat' | 'toe' | 'air';
export type LegName = 'leg_f' | 'leg_b';
export interface LegJ { phi: number; hip: Vec; knee: Vec; ankle: Vec; heel: Vec; ball: Vec; toe: Vec; theta: number; contact: Contact; pivot: Vec | null }
type LegT = Pick<LegJ, 'ankle' | 'theta' | 'contact' | 'pivot'> & { phi?: number };
export interface Skel { phi: number; u: number; legs: Record<LegName, LegJ>; drop: number; swing: number; lean: number; rootS?: number; rootY?: number; ikErr: number }

const rot = (v: Vec, deg: number): Vec => { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return [c * v[0] - s * v[1], s * v[0] + c * v[1]]; };
const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1]];
function footPoints(ankle: Vec, th: number) {
  const P = (dx: number, dh: number) => add(ankle, rot([dx, dh], -th));
  return { heel: P(-HEEL, -ANK + 0.6), ball: P(BALL, -ANK), toe: P(TOE, -ANK + 0.9) };
}
function ankleFromPivot(p: Vec, which: 'heel' | 'ball', th: number): Vec {
  return add(p, rot(which === 'heel' ? [HEEL, ANK - 0.6] : [-BALL, ANK], -th));
}
function ik2(hip: Vec, target: Vec): { knee: Vec; ankle: Vec; err: number } {
  const dx = target[0] - hip[0], dy = target[1] - hip[1], dist = Math.hypot(dx, dy);
  const err = Math.max(0, dist - (L1 + L2) + 1e-6);
  const dc = Math.min(Math.max(dist, Math.abs(L1 - L2) + 1e-4), L1 + L2 - 1e-6);
  const a = Math.atan2(dy, dx);
  const A = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + dc * dc - L2 * L2) / (2 * L1 * dc))));
  const sign = Math.cos(a + A) >= Math.cos(a - A) ? 1 : -1;
  const knee: Vec = [hip[0] + L1 * Math.cos(a + sign * A), hip[1] + L1 * Math.sin(a + sign * A)];
  if (err <= 0) return { knee, ankle: target, err };
  const ex = target[0] - knee[0], ey = target[1] - knee[1], e = Math.max(1e-6, Math.hypot(ex, ey));
  return { knee, ankle: [knee[0] + (L2 * ex) / e, knee[1] + (L2 * ey) / e], err };
}

export interface GaitParams {
  D: number; beta: number; N: number; drop: Keys; lift: number; thetaC: number; thetaOff: number; lean: number; arm: number; elbow: number; hg0?: number;
}
export const WALK_DROP: Keys = [[0, 1.5], [1 / 6, 1.9], [2 / 6, 1.3], [3 / 6, 0.6], [4 / 6, 0.3], [5 / 6, 0.8]];
export const WALK: GaitParams = { D: 20, beta: 0.62, N: 12, drop: WALK_DROP, lift: 3.4, thetaC: -16, thetaOff: 38, lean: 0.6, arm: 7, elbow: 0 };
export const RUN: GaitParams = { D: 44, beta: 0.34, N: 8, drop: [[0, 1.6], [0.2, 3.0], [0.4, 2.6], [0.6, 0.6], [0.8, 0]], lift: 6, thetaC: -12, thetaOff: 48, lean: 2, arm: 12, elbow: -26 };

/** 方式D/E の骨格調整。すべて 0 (scale は 1) なら Vol.3 方式B と同じ */
export interface BodyMod {
  bob: number;        // 上下動の倍率
  flex: number;       // 膝の屈伸: 常に骨盤を下げておく量 (px)
  weight: number;     // 装備の重量感 (1 = 標準): 着地直後の沈み込みが増える
  pelvis: number;     // 骨盤の回転 (度): 前に出る脚の股関節が前へ出る
  stance: number;     // 待機時に前後へ開く足幅の半分 (px)。手前の脚が前
}
export const NO_MOD: BodyMod = { bob: 1, flex: 0, weight: 1, pelvis: 0, stance: 0 };
const PELVIS_HALF = 4.5;   // 骨盤中心から股関節までの幅 (px)

const meanKeys = (k: Keys) => k.reduce((a, [, v]) => a + v, 0) / k.length;
function modDrop(keys: Keys, u: number, m: BodyMod, flexScale = 1) {
  const v = periodicSpline(keys, u);
  if (m === NO_MOD) return v;
  const mean = meanKeys(keys);
  const w = mod(u, 1), hit = Math.exp(-(((w - 0.17) / 0.12) ** 2));
  return Math.max(0, mean + (v - mean) * m.bob + m.flex * flexScale + 0.6 * (m.weight - 1) * m.bob * hit);
}

/** 骨盤の高さを決め (届かない脚があれば下げる = 足は滑らせない)、IK で膝を求める */
function solve(legsT: Record<LegName, LegT>, drop: number, swing: number, m: BodyMod): { legs: Record<LegName, LegJ>; drop: number; ikErr: number } {
  const hs = PELVIS_HALF * Math.sin((m.pelvis * Math.PI) / 180) * swing;
  const hx: Record<LegName, number> = { leg_f: hs, leg_b: -hs };
  let hipH = HIP_H - drop, need = 0;
  const names: LegName[] = ['leg_f', 'leg_b'];
  for (const n of names) {
    const a = legsT[n].ankle, dx = a[0] - hx[n], dist = Math.hypot(dx, a[1] - hipH);
    if (dist > L1 + L2 - 0.05) need = Math.max(need, hipH - (a[1] + Math.sqrt(Math.max(0, (L1 + L2 - 0.05) ** 2 - dx * dx))));
  }
  if (need > 0) { hipH -= need; drop += need; }
  let ikErr = 0; const legs = {} as Record<LegName, LegJ>;
  for (const n of names) {
    const L = legsT[n], hip: Vec = [hx[n], hipH], r = ik2(hip, L.ankle); ikErr = Math.max(ikErr, r.err);
    legs[n] = { phi: L.phi ?? 0, hip, knee: r.knee, ankle: r.ankle, theta: L.theta, contact: L.contact, pivot: L.pivot, ...footPoints(r.ankle, L.theta) };
  }
  return { legs, drop, ikErr };
}

/** 1 つの動作 = コマの列 */
export interface Seq { name: string; loop: boolean; N: number; D: number; arm: number; elbow: number; frame(f: number): Skel }
const memo = (fn: (f: number) => Skel) => { const c = new Map<number, Skel>(); return (f: number) => { let s = c.get(f); if (!s) { s = fn(f); c.set(f, s); } return s; }; };

export interface GaitSeq extends Seq { hg0: number; g: GaitParams }
export function gaitSeq(name: string, g: GaitParams, m: BodyMod = NO_MOD): GaitSeq {
  const { D, beta: b } = g, hg0 = g.hg0 ?? (D * b) / 2 - HEEL + 0.5;
  const leg = (phi: number): LegT => {
    phi = mod(phi, 1); const on = 0.1, off = b - 0.24;
    if (phi < b) {
      const hg = hg0 - D * phi; let th = 0, which: 'heel' | 'ball' = 'heel', pivot: Vec = [hg, 0];
      if (phi < on) th = g.thetaC * (1 - smooth(phi / on));
      else if (phi >= off) { th = g.thetaOff * smooth((phi - off) / (b - off)) ** 1.2; which = 'ball'; pivot = [hg + HEEL + BALL, 0]; }
      return { ankle: ankleFromPivot(pivot, which, th), theta: th, contact: phi < on ? 'heel' : phi < off ? 'flat' : 'toe', pivot, phi };
    }
    const u = (phi - b) / (1 - b), hb = hg0 - D * b;
    const a0 = ankleFromPivot([hb + HEEL + BALL, 0], 'ball', g.thetaOff), a1 = ankleFromPivot([hg0, 0], 'heel', g.thetaC);
    const s = a0[0] + (a1[0] - a0[0]) * smoother(u * 1.05 - 0.02);
    const base = a0[1] + (a1[1] - a0[1]) * smooth(u), bump = g.lift * Math.sin(Math.PI * Math.min(1, u ** 0.8)) ** 1.4;
    const th = g.thetaOff * (1 - smooth(u / 0.55)) + g.thetaC * smooth((u - 0.55) / 0.45);
    return { ankle: [s, base + bump], theta: th, contact: 'air', pivot: null, phi };
  };
  return {
    name, loop: true, N: g.N, D, arm: g.arm, elbow: g.elbow, hg0, g,
    frame: memo((f) => {
      const phi = mod(f / g.N, 1), pb = mod(phi + 0.5, 1), u = mod(2 * phi, 1);
      const swing = Math.cos(2 * Math.PI * (phi - 0.08));
      const r = solve({ leg_f: leg(phi), leg_b: leg(pb) }, modDrop(g.drop, u, m), swing, m);
      return { phi, u, ...r, swing, lean: g.lean };
    }),
  };
}

function stance(px: number, which: 'heel' | 'ball', th: number, root: number, contact: Contact): LegT {
  const p: Vec = [px - root, 0]; return { ankle: ankleFromPivot(p, which, th), theta: th, contact, pivot: p };
}

export interface MoveSeq extends Seq { rootEnd: number; endPhase: number }
/** 静止 → 歩行。両足をそろえて立っていれば手前の脚から (Vol.3 と同じ)、
 *  足を前後に開いて構えていれば後ろの脚 (奥の脚) から踏み出す */
export function startSeq(w: GaitSeq, m: BodyMod = NO_MOD): MoveSeq {
  const back = m.stance > 0;                          // 奥の脚から出る
  const step: LegName = back ? 'leg_b' : 'leg_f', stand: LegName = back ? 'leg_f' : 'leg_b';
  const endF = back ? w.N / 2 : 0, end = w.frame(endF);
  const sS = back ? m.stance : 0, s0 = back ? -m.stance : 0;   // 立っている脚 / 踏み出す脚の足首の位置
  const e = end.legs[stand], ballS = sS + BALL, rootEnd = ballS - e.pivot![0];
  const f = end.legs[step], ankEnd: Vec = [f.ankle[0] + rootEnd, f.ankle[1]];
  const N = back ? Math.max(4, Math.round((rootEnd / (w.D / w.N)) * 2)) : 4;
  return {
    name: 'start', loop: false, N, D: w.D, arm: w.arm, elbow: w.elbow, rootEnd, endPhase: endF / w.N,
    frame: memo((i) => {
      const t = i / N, root = rootEnd * t * t; const L = {} as Record<LegName, LegT>;
      if (t < 0.35) L[stand] = stance(sS - HEEL, 'heel', 0, root, 'flat');
      else L[stand] = stance(ballS, 'ball', e.theta * smooth((t - 0.35) / 0.65), root, 'toe');
      if (t === 0) L[step] = stance(s0 - HEEL, 'heel', 0, root, 'flat');
      else {
        const s = s0 + (ankEnd[0] - s0) * smoother(t);
        const h = ANK + (ankEnd[1] - ANK) * smooth(t) + 2.8 * Math.sin(Math.PI * t) ** 1.3;
        const th = 14 * Math.sin(Math.PI * Math.min(1, t * 1.6)) * (1 - t) + f.theta * smooth((t - 0.5) / 0.5);
        L[step] = { ankle: [s - root, h], theta: th, contact: 'air', pivot: null };
      }
      const drop = m === NO_MOD ? end.drop * smooth(t) * 0.9 : m.flex + (end.drop - m.flex) * smooth(t);
      const swing = end.swing * smooth(t);
      return { phi: 0, u: 0, ...solve(L, drop, swing, m), swing, lean: w.g.lean * t, rootS: root };
    }),
  };
}

/** 歩行 0 コマ目 (手前の脚の踵接地) → 奥の脚を引き寄せて止まる (構えでは stance ぶん後ろに残す) */
export function stopSeq(w: GaitSeq, m: BodyMod = NO_MOD): MoveSeq {
  const N = 8, w0 = w.frame(0), f = w0.legs.leg_f, b = w0.legs.leg_b;
  const heelF = f.pivot![0], ballB = b.pivot![0], rootEnd = heelF + HEEL - m.stance, bEnd = rootEnd - m.stance;
  return {
    name: 'stop', loop: false, N, D: w.D, arm: w.arm, elbow: w.elbow, rootEnd, endPhase: 0,
    frame: memo((i) => {
      const t = i / N, root = rootEnd * (1 - (1 - t) ** 2); const L = {} as Record<LegName, LegT>;
      L.leg_f = stance(heelF, 'heel', f.theta * (1 - smooth(t / 0.3)), root, t < 0.3 ? 'heel' : 'flat');
      if (t < 0.2) L.leg_b = stance(ballB, 'ball', b.theta + 12 * smooth(t / 0.2), root, 'toe');
      else {
        const u = (t - 0.2) / 0.8, uu = Math.min(1, u * 1.25), a0 = ankleFromPivot([ballB, 0], 'ball', b.theta + 12);
        if (u * 1.25 >= 1) L.leg_b = stance(bEnd - HEEL, 'heel', 0, root, 'flat');
        else L.leg_b = {
          ankle: [a0[0] + (bEnd - a0[0]) * smoother(uu) - root, a0[1] + (ANK - a0[1]) * smooth(uu) + 2.4 * Math.sin(Math.PI * uu) ** 1.4],
          theta: (b.theta + 12) * (1 - smooth(Math.min(1, u * 1.6))), contact: 'air', pivot: null };
      }
      const dip = 0.9 * Math.sin(Math.PI * Math.min(1, t * 1.3)) * (1 - t);
      const drop = m === NO_MOD ? w0.drop * (1 - smooth(t)) + dip : m.flex + (w0.drop - m.flex) * (1 - smooth(t)) + dip * m.weight * Math.min(1.5, m.bob);
      const swing = w0.swing * Math.cos(Math.PI * 1.4 * t) * (1 - t) ** 1.5;
      return { phi: 0, u: 0, ...solve(L, drop, swing, m), swing, lean: w.g.lean * (1 - t), rootS: root };
    }),
  };
}

/** 待機: 呼吸で骨盤がわずかに沈む (8 コマで 1 呼吸)。足は固定 */
export function idleSeq(w: GaitSeq, m: BodyMod = NO_MOD, N = 8): Seq {
  return {
    name: 'idle', loop: true, N, D: w.D, arm: 2.5, elbow: w.elbow,
    frame: memo((i) => {
      const ph = (2 * Math.PI * i) / 8, drop = 0.75 * (1 - Math.cos(ph)) * (m === NO_MOD ? 1 : Math.min(1, m.bob)) + m.flex;
      const swing = 0.35 * Math.sin(ph - 0.9);
      const L = { leg_f: stance(m.stance - HEEL, 'heel', 0, 0, 'flat'), leg_b: stance(-m.stance - HEEL, 'heel', 0, 0, 'flat') };
      return { phi: i / N, u: 0, ...solve(L, drop, swing, m === NO_MOD ? m : { ...m, pelvis: 0 }), swing, lean: 0, rootS: 0 };
    }),
  };
}

// ---------------- 階段 (足場計画) ----------------
const TREAD = 12, RISE = 6, HEEL_IN = 6 - 3.25;
export interface CourseSeq extends Seq { x0: number; x1: number; adv: number }
function ramp(x: number, xa: number, ya: number, xb: number, yb: number, soft = 6) {
  let s = 0; for (let i = 0; i < 7; i++) s += ya + (yb - ya) * Math.min(1, Math.max(0, (x + soft * (i / 6 - 0.5) - xa) / (xb - xa)));
  return s / 7;
}
/** stride を渡すと、階段の手前の 1 歩と出た後の 1 歩を平地の歩幅に合わせる (歩幅が違うキャラでも入口・出口で足が滑らない) */
export function stairsSeq(dir: 'up' | 'down', hg: number, m: BodyMod = NO_MOD, stride?: number): CourseSeq {
  const up = dir === 'up', beta = 0.62, thetaC = up ? -8 : 0, thetaOff = 30, lift = up ? 2.6 : 2.0;
  const ks = up ? [-2, -1, 0, 1, 2, 3, 4] : [-1, 0, 1, 2, 3, 4, 5], hs = up ? [0, 0, 6, 12, 18, 24, 24] : [24, 24, 18, 12, 6, 0, 0];
  const F = ks.map((k, i) => ({ leg: (i % 2 === 0 ? 'leg_f' : 'leg_b') as LegName, x: TREAD * k + HEEL_IN, y: hs[i] }));
  if (stride) { F[0].x = F[1].x - stride; F[6].x = F[5].x + stride; }
  const ground = up ? (x: number) => (x < 0 ? 0 : x >= 48 ? 24 : RISE * (Math.floor(x / TREAD) + 1)) : (x: number) => (x < 12 ? 24 : x >= 48 ? 0 : RISE * (4 - Math.floor(x / TREAD)));
  const ry = up ? (x: number) => ramp(x, -6, 0, stride ? Math.min(42, F[6].x - hg - 3) : 42, 24) : (x: number) => ramp(x, 6, 24, stride ? Math.min(54, F[6].x - hg - 3) : 54, 0);
  const dropK: Keys = up ? [[0, 1.8], [1 / 3, 1.2], [2 / 3, 0.3]] : [[0, 2.6], [1 / 3, 1.4], [2 / 3, 0.8]];
  const hl = up ? F.map(() => hg) : [hg, hg, 3.6, 2.6, 2.6, 3.6, hg];
  const Rx = F.map((f, i) => f.x - hl[i]), x0 = Rx[1], x1 = Rx[Rx.length - 1], N = Math.round((x1 - x0) / 2), adv = (x1 - x0) / N, D = ((x1 - x0) / (F.length - 2)) * 2;
  const legAt = (i: number, x: number): LegT => {
    const { x: hx, y: gy } = F[i], nxt = i + 2 < F.length ? i + 2 : null;
    const span = nxt !== null ? Rx[nxt] - Rx[i] : i >= 2 ? Rx[i] - Rx[i - 2] : 2 * D, phi = (x - Rx[i]) / span, on = 0.1, off = beta - 0.24;
    if (phi < beta || nxt === null) {
      let th = 0, which: 'heel' | 'ball' = 'heel', pivot: Vec = [hx, gy], c: Contact = 'flat';
      if (phi < on) { th = thetaC * (1 - smooth(phi / on)); c = 'heel'; }
      else if (!(phi < off || nxt === null)) { th = thetaOff * smooth((phi - off) / (beta - off)) ** 1.2; which = 'ball'; pivot = [hx + HEEL + BALL, gy]; c = 'toe'; }
      return { ankle: ankleFromPivot(pivot, which, th), theta: th, contact: c, pivot, phi: mod(phi, 1) };
    }
    const u = (phi - beta) / (1 - beta), { x: hx2, y: gy2 } = F[nxt];
    const a0 = ankleFromPivot([hx + HEEL + BALL, gy], 'ball', thetaOff), a1 = ankleFromPivot([hx2, gy2], 'heel', thetaC);
    const s = a0[0] + (a1[0] - a0[0]) * smoother(u * 1.05 - 0.02);
    const base = a0[1] + (a1[1] - a0[1]) * (gy2 > gy ? smooth(Math.min(1, u * 1.6)) : smooth(Math.max(0, u * 1.3 - 0.3)));
    let h = base + lift * Math.sin(Math.PI * Math.min(1, u ** 0.8)) ** 1.4;
    const g = Math.max(...[-HEEL, 0, BALL, 5].map((d) => ground(s + d)));
    h = Math.max(h, g + ANK + 1.2 * Math.sin(Math.PI * u));
    return { ankle: [s, h], theta: thetaOff * (1 - smooth(u / 0.55)) + thetaC * smooth((u - 0.55) / 0.45), contact: 'air', pivot: null, phi: mod(beta + u * (1 - beta), 1) };
  };
  return {
    name: 'stairs_' + dir, loop: false, N, D, arm: 5, elbow: 0, x0, x1, adv,
    frame: memo((f) => {
      const x = x0 + f * adv, y = ry(x); const L = {} as Record<LegName, LegT>;
      for (const n of ['leg_f', 'leg_b'] as LegName[]) {
        let idx = 0; F.forEach((q, i) => { if (q.leg === n && Rx[i] <= x + 1e-6) idx = i; });
        const l = legAt(idx, x); l.ankle = [l.ankle[0] - x, l.ankle[1] - y]; if (l.pivot) l.pivot = [l.pivot[0] - x, l.pivot[1] - y];
        L[n] = l;
      }
      let k = 0; Rx.forEach((r, i) => { if (r <= x + 1e-6) k = i; });
      const nk = Math.min(k + 1, Rx.length - 1), u = nk === k ? 0 : (x - Rx[k]) / (Rx[nk] - Rx[k]);
      const phi = L.leg_f.phi!, swing = Math.cos(2 * Math.PI * (phi - 0.08));
      return { phi, u, ...solve(L, modDrop(dropK, u, m, 0.5), swing, m), swing, lean: up ? 1.6 : -0.4, rootS: x, rootY: y };
    }),
  };
}
