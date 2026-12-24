// マント: 骨にぶら下げず、質点の格子として 240Hz で計算する。体と脚に当たり、動きに遅れて付いてくる
import { add, ap, at, dot, len, mul, sub, tr, type Bone, type V } from './space'; import { SIZE, solve, type Pose } from './pose'; import { blend } from './pose';
export const NU = 9, NV = 11, LEN = 63; const HZ = 240, G = 760;
const pin = (c: Bone, i: number): V => { const k = 1 - (i / (NU - 1)) * 2, a = k * 1.25; return at(c, [-1 - Math.cos(a) * 6.8, Math.sin(a) * 11.6, 25.5 - Math.abs(k) * 1.5]); };
export interface Step { ms: number; pose: Pose }
/** 各コマの表示開始時点の布の形と、前垂れの揺れを返す */
export function cloth(fr: Step[], loop: boolean, pre?: Pose): { cape: V[][]; tab: number }[] {
  const out: { cape: V[][]; tab: number }[] = []; const r0 = solve(pre ?? fr[0].pose), P: V[] = [], O: V[] = [], w = (j: number) => 2.8 + j * 0.36, seg = LEN / (NV - 1);
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const p = pin(r0.chest, i), q: V = [p[0] - j * 0.7, p[1] * (1 + j * 0.12), p[2] - j * seg]; P.push(q); O.push([...q]); }
  let tab = 0, tv = 0, lastF = r0.pelvis.o[0]; const D: [number, number, number][] = []; for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const k = j * NU + i; if (i < NU - 1) D.push([k, k + 1, w(j) * 1.12]); if (j < NV - 1) D.push([k, k + NU, seg]); if (i === 0) D.push([k, k + NU - 1, -w(j) * (NU - 1) * 0.95]); if (i < NU - 2) D.push([k, k + 2, -w(j) * 1.7]); if (j < NV - 2) D.push([k, k + 2 * NU, -seg * 1.75]); }
  const step = (p: Pose) => { const r = solve(p), dt = 1 / HZ; for (let j = 1; j < NV; j++) for (let i = 0; i < NU; i++) { const k = j * NU + i, v = mul(sub(P[k], O[k]), 0.972); O[k] = P[k]; P[k] = add(add(P[k], v), mul([p.gust[0], p.gust[1], p.gust[2] - G], dt * dt)); }
    for (let i = 0; i < NU; i++) { P[i] = pin(r.chest, i); O[i] = P[i]; }
    for (let n = 0; n < 6; n++) { for (const [a, b, L] of D) { const d = sub(P[b], P[a]), l = len(d) || 1e-6; if (L < 0 && l > -L) continue; const e = ((l - Math.abs(L)) / l) * (L < 0 ? 0.4 : 0.5), wa = a < NU ? 0 : b < NU ? 2 : 1, wb = b < NU ? 0 : a < NU ? 2 : 1; P[a] = add(P[a], mul(d, e * wa)); P[b] = sub(P[b], mul(d, e * wb)); }
      const hit = (b: Bone, u0: number, u1: number, rf: number, rl: number) => { const inv = tr(b.m); for (let k = NU; k < P.length; k++) { const q = ap(inv, sub(P[k], b.o)); if (q[2] > u0 || q[2] < u1) continue; const e = Math.hypot(q[0] / rf, q[1] / rl); if (e < 1) { if (e < 0.01) q[0] = -0.01; let s = 1 / Math.max(e, 0.05); if (q[0] > -rf * 0.3 && Math.abs(q[1]) < rl * 0.8) { q[0] = -rf * Math.sqrt(1 - (q[1] / rl) ** 2); s = 1; } P[k] = add(b.o, ap(b.m, [q[0] * s, q[1] * s, q[2]])); } } };
      hit(r.chest, 30, -2, 8.6, 11); hit(r.pelvis, 12, -13, 9.8, 12); for (const s of ['R', 'L'] as const) { hit(r[`th${s}`], 2, -SIZE.thigh, 6.6, 6.2); hit(r[`sh${s}`], 2, -SIZE.shin, 5.4, 5.4); } 
      // 背中より前へ回り込まない・肩より上へめくれ上がらない
      const ci = tr(r.chest.m), pi = tr(r.pelvis.m); for (let k = NU; k < P.length; k++) { const j = Math.floor(k / NU); let q = ap(ci, sub(P[k], r.chest.o)); if (q[2] > -8) { const lim = -3 - Math.min(4, j * 0.8); q = [Math.min(q[0], lim), q[1], Math.min(q[2], 24 - j * 2.2)]; P[k] = add(r.chest.o, ap(r.chest.m, q)); } q = ap(pi, sub(P[k], r.pelvis.o)); if (q[2] <= 8 && q[0] > -5) { q[0] = -5; P[k] = add(r.pelvis.o, ap(r.pelvis.m, q)); } if (P[k][2] < 1) P[k] = [P[k][0], P[k][1], 1]; } }
    const f = r.pelvis.o[0], vf = (f - lastF) * HZ; lastF = f; tv += (-tab * 260 - tv * 13 - vf * 1.6 + p.gust[0] * 0.05 + (dot(ap(r.pelvis.m, [0, 0, 1]), [1, 0, 0]) * 40)) * dt; tab += tv * dt * 6; tab = Math.max(-1.2, Math.min(4, tab)); };
  const hold = (p: Pose, ms: number) => { for (let i = 0; i < (ms / 1000) * HZ; i++) step(p); }; hold(pre ?? fr[0].pose, 1100);
  for (let pass = loop ? 0 : 2; pass < 3; pass++) for (let i = 0; i < fr.length; i++) { const nx = fr[i + 1]?.pose ?? (loop ? fr[0].pose : fr[i].pose), N = Math.max(1, Math.round((fr[i].ms / 1000) * HZ)); if (pass === 2) out.push({ cape: Array.from({ length: NV }, (_, j) => P.slice(j * NU, j * NU + NU).map((q) => [...q] as V)), tab }); for (let s = 0; s < N; s++) step(blend(fr[i].pose, nx, (s + 1) / N)); }
  return out;
}
