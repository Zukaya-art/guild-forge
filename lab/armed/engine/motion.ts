// プロファイル 1 つぶんの全モーション。コマは必要になったときに描いて覚えておくので、
// 値を変えてもすぐに (次の 1 コマから) 反映される。
import { CW, OX, OY, VIEWS, type Img, type Rig, type RigView, type Vec, type ViewId } from './rig';
import { FX, FY, K, NO_MOD, RUN, WALK, gaitSeq, idleSeq, stairsSeq, startSeq, stopSeq, type BodyMod, type CourseSeq, type GaitSeq, type LegName, type MoveSeq, type Seq } from './gait';
import { legPoints } from './legs';
import { armedPose, drawArmed, drawVol3, signals, steady, type Only, type PoseCtx, type Signals, type Steady } from './pose';
import { merge, speedOf, type Profile } from './profile';

export type AnimName = 'idle' | 'walk' | 'run' | 'start' | 'stop' | 'stairs_up' | 'stairs_down';
export const ANIMS: AnimName[] = ['idle', 'walk', 'run', 'start', 'stop', 'stairs_up', 'stairs_down'];
export const RUN_SPEED = 76.8;
export interface LegMeta { hip?: number[]; knee?: number[]; ankle?: number[]; toe?: number[]; contact: string; cpt: number[] | null; s: number | null }
export interface SkelMeta { legs: Record<string, LegMeta>; com?: number[]; bob?: number; arm?: number[][]; sword?: number[][]; shield?: number[] }
export interface AnimInfo {
  frames: number; durations: number[] | null; loop: boolean; adv: number[] | null; cycle?: number;
  rootS?: number[]; endPhase?: number; course?: { x0: number; x1: number; adv: number; rootY: number[] };
}
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r2 = (v: number) => Math.round(v * 100) / 100;

export class MotionSet {
  readonly seqs: Record<AnimName, Seq>;
  readonly info: Record<AnimName, AnimInfo>;
  readonly speed: number;
  private ctx: Partial<Record<AnimName, PoseCtx>> = {};
  private st: Partial<Record<'walk' | 'run', Steady>> = {};
  private frames = new Map<string, Img>();
  private runP: Profile;

  constructor(readonly rig: Rig, readonly p: Profile) {
    const g = p.gait, armed = p.driver === 'armed';
    this.speed = speedOf(p); this.runP = p.run ? merge(p, p.run) : p;
    const modOf = (q: Profile): BodyMod => ({ bob: q.body.bob, flex: q.gait.kneeFlex, weight: q.body.weight, pelvis: q.body.pelvisTwist, stance: q.stance.footSpread });
    const mod = armed ? modOf(p) : NO_MOD;
    const walk = gaitSeq('walk', { ...WALK, D: g.stride * 2, beta: g.stanceRatio, lift: g.footLift, thetaC: g.heelStrike, thetaOff: g.toeOff }, mod);
    const run = gaitSeq('run', RUN, armed ? modOf(this.runP) : NO_MOD);
    const start = startSeq(walk, mod), stop = stopSeq(walk, mod), idle = idleSeq(walk, mod, armed ? p.stance.idleFrames : 8);
    const up = stairsSeq('up', walk.hg0, mod, armed ? g.stride : undefined), down = stairsSeq('down', walk.hg0, mod, armed ? g.stride : undefined);
    this.seqs = { idle, walk, run, start, stop, stairs_up: up, stairs_down: down };
    const cyc = (s: GaitSeq): AnimInfo => ({ frames: s.N, durations: null, loop: true, adv: Array(s.N).fill(s.D / s.N), cycle: s.D });
    const mv = (s: MoveSeq): AnimInfo => { const rs = [...Array(s.N).keys()].map((i) => s.frame(i).rootS!).concat(s.rootEnd); return { frames: s.N, durations: null, loop: false, adv: rs.slice(1).map((x, i) => x - rs[i]), rootS: rs, endPhase: s.endPhase }; };
    const cs = (s: CourseSeq): AnimInfo => ({ frames: s.N, durations: null, loop: false, adv: Array(s.N).fill(s.adv), course: { x0: s.x0, x1: s.x1, adv: s.adv, rootY: [...Array(s.N).keys()].map((i) => s.frame(i).rootY!) } });
    this.info = { idle: { frames: idle.N, durations: Array(idle.N).fill(170), loop: true, adv: null }, walk: cyc(walk), run: cyc(run), start: mv(start), stop: mv(stop), stairs_up: cs(up), stairs_down: cs(down) };
  }

  /** 1 コマの秒数 (この歩調で歩いたとき) */
  dt(a: AnimName) {
    const s = this.seqs[a];
    if (a === 'idle') return 0.17;
    if (a === 'run') return s.D / s.N / RUN_SPEED;
    if (a.startsWith('stairs')) return 2 / this.speed;
    return this.seqs.walk.D / this.seqs.walk.N / this.speed;
  }
  private context(a: AnimName): PoseCtx {
    let c = this.ctx[a];
    if (!c) {
      const key = a === 'run' ? 'run' : 'walk', p = a === 'run' ? this.runP : this.p;
      const st = (this.st[key] ??= steady(this.seqs[key], this.dt(key), p));
      const sig: Signals = a === key ? st.sig : signals(this.seqs[a], this.dt(a), p, st, this.seqs.walk.N, this.info[a].endPhase);
      c = this.ctx[a] = { p, seq: this.seqs[a], sig, name: a };
    }
    return c;
  }
  frame(view: ViewId, a: AnimName, i: number, only: Only = null): Img {
    const key = `${view}/${a}/${i}/${only ?? ''}`; let im = this.frames.get(key);
    if (!im) { const v = this.rig[view]; im = this.p.driver === 'vol3' ? drawVol3(v, this.seqs[a], i, only) : drawArmed(v, this.context(a), i, only); this.frames.set(key, im); }
    return im;
  }
  joints(view: ViewId, a: AnimName, i: number) { return this.p.driver === 'armed' ? armedPose(this.rig[view], this.context(a), i).J : null; }

  /** 骨格・重心・接地点 (スプライト座標) */
  skel(view: ViewId, a: AnimName, i: number): SkelMeta {
    const v: RigView = this.rig[view], s = this.seqs[a].frame(i), ys = v.front ? 1 : -1, out: SkelMeta = { legs: {} };
    const pt = (p: Vec) => [r2(v.mirror ? CW - (p[0] + OX) : p[0] + OX), r2(p[1] + OY)];
    const hips: Vec[] = [];
    for (const n of ['leg_b', 'leg_f'] as LegName[]) {
      const J = s.legs[n], P = legPoints(v.layers[n], J, ys), c = J.contact; hips.push(P.hip);
      out.legs[n] = { hip: pt(P.hip), knee: pt(P.knee), ankle: pt(P.ankle), toe: pt(P.ball), contact: c, cpt: c === 'air' ? null : pt(c === 'toe' ? P.ball : P.heel), s: J.pivot ? r3(J.pivot[0]) : null };
    }
    const hc: Vec = [(hips[0][0] + hips[1][0]) / 2, (hips[0][1] + hips[1][1]) / 2];
    out.bob = r2(K * s.drop);
    if (this.p.driver === 'armed') {
      const { J, leanX, leanY } = armedPose(v, this.context(a), i);
      out.com = pt([hc[0] + leanX(36), hc[1] - 5.5 + leanY(36)]);
      out.arm = [J.shoulder, J.elbow, J.hand].map(pt); out.sword = [J.hand, J.tip].map(pt); out.shield = pt([J.shield[0] + (v.armMirrored ? -4 : 4), J.shield[1] + 8]);
    } else out.com = pt([hc[0] + FX * s.lean * 0.5, hc[1] - 5.5]);
    return out;
  }
}
export { VIEWS, FX, FY, K };
