// 脚の描画 (lab/tools/natural/legs.py の移植)。元の脚の画素を「大腿 / 膝当て / 下腿 / ブーツ」に分け、
// IK の関節位置へ行単位・列単位の整数ずらしで付け直す。接地中は接地している点の画素を固定する (足が滑らない)。
import { pyRound, type Img, type Layer, type Vec } from './rig';
import { BALL, FX, FY, HEEL, K, type LegJ } from './gait';

const KNEE = 52, ANKLE = 56, SOLE = 59, HIP = 47;
export type LegPts = Record<'hip' | 'knee' | 'ankle' | 'heel' | 'ball' | 'toe', Vec>;

const rowX = (im: Img, y: number): [number, number] | null => {
  let a = -1, b = -1; for (let x = 0; x < im.w; x++) if (im.d[y * im.w + x]) { if (a < 0) a = x; b = x; }
  return a < 0 ? null : [a, b];
};
const cx = (im: Img, y: number) => { const r = rowX(im, y); return r ? (r[0] + r[1]) / 2 : null; };
const restCache = new WeakMap<Img, { hip: Vec; knee: Vec; ankle: Vec }>();
function rest(im: Img) {
  let r = restCache.get(im);
  if (!r) { r = { hip: [(cx(im, 49) || cx(im, 50))!, HIP], knee: [cx(im, KNEE)!, KNEE + 0.5], ankle: [cx(im, ANKLE + 1)!, ANKLE] }; restCache.set(im, r); }
  return r;
}
const RH = { hip: (60 - 47) / K, knee: (60 - 52.5) / K, ankle: (60 - 56) / K };
const proj = (r: Vec, rh: number, p: Vec, ys: number): Vec => [r[0] + FX * p[0], r[1] + ys * FY * p[0] - K * (p[1] - rh)];

export function legPoints(L: Layer, J: LegJ, ys: number): LegPts {
  const r = rest(L.img);
  return { hip: proj(r.hip, RH.hip, J.hip, ys), knee: proj(r.knee, RH.knee, J.knee, ys), ankle: proj(r.ankle, RH.ankle, J.ankle, ys),
    heel: proj(r.ankle, RH.ankle, J.heel, ys), ball: proj(r.ankle, RH.ankle, J.ball, ys), toe: proj(r.ankle, RH.ankle, J.toe, ys) };
}

function blitRows(cv: Img, s: Img, r0: number, r1: number, yt: number, yb: number, dt: number, db: number, ox: number, oy: number) {
  const n = yb - yt + 1; if (n <= 0) return;
  for (let i = 0; i < n; i++) {
    const t = i / Math.max(1, n - 1), sr = pyRound(r0 + t * (r1 - r0)), dx = pyRound(dt + (db - dt) * t), Y = yt + i + oy;
    if (Y < 0 || Y >= cv.h) continue;
    for (let x = 0; x < s.w; x++) { const c = s.d[sr * s.w + x], X = x + dx + ox; if (c && X >= 0 && X < cv.w) cv.d[Y * cv.w + X] = c; }
  }
}

export function drawLeg(cv: Img, L: Layer, J: LegJ, ys: number, ox: number, oy: number) {
  const s = L.img, R = rest(s), P = legPoints(L, J, ys), top = L.box[1];
  const hy = pyRound(P.hip[1]); let ky = pyRound(P.knee[1] - 0.5), ay = pyRound(P.ankle[1]);
  const hdx = P.hip[0] - R.hip[0], kdx = P.knee[0] - R.knee[0]; let adx = P.ankle[0] - R.ankle[0];
  ky = Math.max(ky, hy + 2); ay = Math.max(ay, ky + 2);
  let bdx: number, bdy: number;
  if (J.contact === 'heel' || J.contact === 'flat') { bdx = pyRound(P.heel[0] + FX * HEEL - R.ankle[0]); bdy = pyRound(P.heel[1] - 59.5); }
  else if (J.contact === 'toe') { bdx = pyRound(P.ball[0] - FX * BALL - R.ankle[0]); bdy = pyRound(P.ball[1] - 60); }
  else { bdx = pyRound(adx); bdy = ay - ANKLE; }
  ay = ANKLE + bdy; adx = bdx; ky = Math.min(ky, ay - 2);
  const kc0 = KNEE - 2, tt = hy - (HIP - top);
  if (kc0 - 1 >= top) blitRows(cv, s, top, kc0 - 1, tt, ky - 3, hdx, kdx, ox, oy);
  blitRows(cv, s, kc0, KNEE, ky - 2, ky, kdx, kdx, ox, oy);
  const n = ay - 1 - ky, sh = [KNEE + 1, KNEE + 2, KNEE + 3];
  const rows = n <= 1 ? [sh[0]] : n === 2 ? [sh[0], sh[2]] : [sh[0], ...Array(n - 2).fill(sh[1]), sh[2]];
  rows.forEach((r, i) => { const t = (i + 1) / (rows.length + 1), d = kdx + (adx - kdx) * t; blitRows(cv, s, r, r, ky + 1 + i, ky + 1 + i, d, d, ox, oy); });
  let x0 = 99, x1 = -1;
  for (let y = ANKLE; y <= SOLE; y++) { const r = rowX(s, y); if (r) { x0 = Math.min(x0, r[0]); x1 = Math.max(x1, r[1]); } }
  if (x1 < 0) return;
  const k = Math.tan((Math.abs(J.theta) * Math.PI) / 180) * 0.55;
  for (let y = ANKLE; y <= SOLE; y++) for (let x = x0; x <= x1; x++) {
    const c = s.d[y * s.w + x]; if (!c) continue;
    const d = J.theta > 0 ? x1 - 2 - x : J.theta < 0 ? x - (x0 + 1) : 0, lift = d > 0 ? pyRound(k * d) : 0;
    const X = x + bdx + ox, Y = y + bdy - lift + oy;
    if (X >= 0 && X < cv.w && Y >= 0 && Y < cv.h) cv.d[Y * cv.w + X] = c;
  }
}
