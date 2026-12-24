// 6 つの優先モーション。値はすべてこの騎士のために決めたキーポーズ (f = 前, l = 左, u = 上 / 度)
import { over, REST, type P, type Pose } from './pose'; import { expand, type Frame, type Motion } from './motion';
const mk = (id: string, name: string, loop: boolean, frames: Frame[], pre?: Pose, speed?: number): Motion => ({ schema: 'guildforge.motion/1', id, name, loop, frames, ...(pre ? { pre } : {}), ...(speed ? { speed } : {}) });
const FT = { ftR: 'B' as const };
const TAU = Math.PI * 2, sin = (t: number) => Math.sin(t * TAU), cos = (t: number) => Math.cos(t * TAU);
// ---- M1 通常待機: 吸う (短め) → 吐く (長め) を 2 回。2 回目に重心を左足へ移し、まばたきする
function idle(): Motion {
  const ms = [170, 130, 130, 200, 240, 170, 160, 190], br = [0, 0.45, 0.85, 1, 0.8, 0.5, 0.22, 0.05], F: Frame[] = [];
  for (let c = 0; c < 2; c++) for (let i = 0; i < 8; i++) { const b = br[i], g = (c * 8 + i) / 16, w = (1 - cos(g)) / 2, lag = br[(i + 7) % 8]; const [f, l, u] = REST.handR, [f2, l2, u2] = REST.handL;
    F.push({ ms: ms[i], key: i === 0 || i === 3, name: ['吐き終わり', '', '', '吸い終わり'][i] || undefined, pose: over(REST, { root: [w * 0.5, w * 1.7, b * 0.35 - w * 0.4], pelvis: [0, 0, w * 1.6], chest: [-12 + w * 2, -b * 1.6, -w * 2.4], breath: b * 1.5, shR: [0, 0, b * 1.1], shL: [0, 0, b * 1], handR: [f + w * 0.4, l + w * 1, u + lag * 1.3], handL: [f2 + w * 0.4, l2 + w * 1.2, u2 + lag * 1.2], sword: [-118, -57, 0], hair: i === 4 || i === 5 ? 1 : 0, lids: c === 1 && i === 5 ? 0.5 : c === 1 && i === 6 ? 1 : 0, gust: [-20, 25 * sin(g), 0] }) }); }
  const bl = F.findIndex((f) => f.pose.lids === 1), shut = F[bl]; F.splice(bl, 1, { ...shut, ms: 70, name: 'まばたき', key: true }, { ...shut, ms: 90, pose: { ...shut.pose, lids: 0.4 } }); return mk('idle', '通常待機', true, F);
}
// ---- M2 通常歩行: 接地 → 沈む → 通過 → 伸び上がる を左右で。足は接地中、地面と同じ速さで後ろへ流れる
export const WALK = { stride: 25, duty: 0.6, ms: [80, 70, 75, 85, 75, 65] };
function walk(): Motion {
  const N = 12, F: Frame[] = [], tot = WALK.ms.reduce((a, b) => a + b, 0) * 2, at: number[] = []; let t = 0; for (let i = 0; i < N; i++) { at.push(t / tot); t += WALK.ms[i % 6]; }
  const foot = (ph: number, s: number, yaw: number) => { ph = ((ph % 1) + 1) % 1; const S = WALK.stride, d = WALK.duty, y = s * 6.2; if (ph < d) { const k = ph / d, f = S * (0.56 - k), hl = k < 0.16 ? (1 - k / 0.16) * -20 : 0, pk = k > 0.72 ? ((k - 0.72) / 0.28) ** 1.4 * 38 : 0; return { p: [f - 3 - (hl ? 0.6 : 0), y, hl ? Math.sin(-hl / 57.3) * -0.2 : 0] as [number, number, number], pitch: hl + pk, yaw, toe: pk * 0.75 }; } const k = (ph - d) / (1 - d), e = k * k * (3 - 2 * k), f = S * (-0.44 + e), up = Math.sin(Math.min(1, k * 1.08) * Math.PI) ** 0.9 * 5.6; return { p: [f - 3, y * (1 - 0.18 * Math.sin(k * Math.PI)), up] as [number, number, number], pitch: k < 0.55 ? 38 + (4 - 38) * (k / 0.55) : 4 - ((k - 0.55) / 0.45) * 24, yaw, toe: Math.max(0, 1 - k * 3) * 26 }; };
  const nm = ['左足の接地', '沈み込み', '', '通過', '伸び上がり', '蹴り出し', '右足の接地', '沈み込み', '', '通過', '伸び上がり', '蹴り出し'];
  for (let i = 0; i < N; i++) { const q = at[i], h = (q * 2) % 1, dz = -1.3 * cos(h - 0.17) - 0.8, tw = cos(q), sway = sin(q - 0.02), lag = cos(q - 0.1), hz = -1.3 * cos(h - 0.26);
    F.push({ ms: WALK.ms[i % 6], key: !!nm[i] && i % 3 !== 2, name: nm[i] || undefined, pose: over(REST, { root: [0.4 + 0.5 * cos(h - 0.45), sway * 1.7, dz], pelvis: [-tw * 9, 2, sway * -3.2], chest: [-9 + tw * 15, 3, sway * 3.4], head: [6 - tw * 4, -1, 0], breath: 0.3, shR: [tw * 1.2, 0, 0.5 * hz], shL: [-tw * 1.2, 0, 0.5 * hz], handR: [-5 + lag * 5, -20.5 + sway * 0.8, 52.5 + hz * 0.8 + Math.abs(lag)], sword: [-128 + lag * 7, -55 + lag * 5, 0], handL: [13.5 - lag * 2.6, 14 + sway, 52.6 + hz * 0.7], shield: [-lag * 5, 0, sway * 1.5], footL: foot(q, 1, 5), footR: foot(q + 0.5, -1, -9), hair: hz > 0.7 ? -1 : hz < -0.7 ? 1 : 0, lids: 0, gust: [-420, 80 * sway, 40 * cos(h)] }) }); }
  return mk('walk', '通常歩行', true, F, undefined, (WALK.stride / WALK.duty / tot) * 1000);
}
// ---- 戦闘の基本姿勢: 半身で盾を前へ、膝を曲げ、剣先を相手に向ける
const G: P = { root: [-1, -0.5, -5.2], pelvis: [-26, 6, 0], chest: [-16, 7, 0], head: [30, -4, 0], handR: [-6, -20, 62], elR: [-0.8, -0.6, -0.6], sword: [-158, 60, 0], handL: [19, 8, 57], elL: [-0.4, 0.25, -1], shield: [-6, 4, 0], footL: { p: [10, 7.5, 0], yaw: -2 }, footR: { p: [-14, -9, 0], yaw: -52 }, face: 'focus' };
export const GUARD = over(REST, G);
function guard(): Motion {
  const ms = [120, 110, 110, 150, 130, 110, 110, 140], F = ms.map((m, i): Frame => { const t = i / 8, b = (1 - cos(t)) / 2, lag = (1 - cos(t - 0.13)) / 2, s = sin(t); const g = GUARD; return { ms: m, key: i % 4 === 0, name: i === 0 ? '低く構える' : i === 4 ? '吸い終わり' : undefined, pose: over(g, { root: [-1 + s * 0.9, -0.5 + s * 0.3, -5.6 + b * 1.4], chest: [-16 - s * 1.5, 7 - b * 2, 0], breath: b * 1.2, shR: [0, 0, b * 0.9], shL: [0, 0, b * 0.9], handR: [-6 + s * 0.8, -20, 61.4 + lag * 1.8], sword: [-158 - s * 3, 58 + lag * 5, 0], handL: [19 + s * 0.8, 8, 56.4 + lag * 1.4], hair: i === 5 ? 1 : 0, gust: [-40, 0, 0] }) }; }); return mk('guard', '戦闘待機', true, F);
}
// ---- M4 通常攻撃: 右肩の後ろへ引き、左足を踏み込み、腰 → 肩 → 腕 → 刃の順に回して袈裟に斬る
function attack(): Motion { const g = GUARD;
  return mk('attack', '通常攻撃', false, expand(g, [
    { name: '構え', ms: 90, p: {} },
    { name: '沈んで引く', ms: 80, p: { root: [-4.5, -1.5, -7], pelvis: [-32, 6, 0], chest: [-22, 5, -3], head: [44, -3, 0], handR: [-14, -21, 70], sword: [-165, 44, 0], handL: [17, 10, 60], footL: { p: [9, 7.5, 0.4] }, tilt: -1 }, in: [[0.45, 50]] },
    { name: '溜め', ms: 170, p: { root: [-6.5, -2, -7.6], pelvis: [-37, 5, 0], chest: [-27, 0, -6], head: [56, 0, 0], handR: [-16, -17, 84], elR: [-0.6, -1, 0.3], sword: [-188, 24, 0], handL: [18, 7, 62], shield: [-10, 6, 0], footL: { p: [8.5, 7.5, 1.2], pitch: 6 }, face: 'grit', tilt: -1, hair: 0 } },
    { name: '踏み込み', ms: 45, p: { root: [3, -0.5, -5.5], pelvis: [-12, 9, 0], chest: [-38, 6, -4], head: [44, 4, 0], handR: [-11, -16, 88], elR: [-0.4, -1, 0.4], sword: [-200, 40, 0], handL: [19, 11, 58], footL: { p: [21, 7, 4], pitch: -14 }, footR: { p: [-14, -9, 0], pitch: 12, toe: 8 }, face: 'shout', hair: -2 } },
    { name: '着地・振り始め', swap: FT, ms: 34, p: { root: [9.5, 0.5, -9], pelvis: [8, 10, 0], chest: [-14, 12, 0], head: [10, 0, 0], handR: [10, -17, 88], elR: [-0.2, -1, 0.2], sword: [-60, 74, 0], handL: [17, 18, 55], shield: [10, 0, 0], footL: { p: [25, 6.5, 0] }, footR: { p: [-14, -9, 0], pitch: 18, toe: 14, yaw: -40 }, face: 'shout', hair: -2 }, fx: ['dust'] },
    { name: '振り抜き (当たる瞬間)', swap: FT, ms: 55, p: { root: [12, 1, -10.5], pelvis: [16, 10, 0], chest: [14, 15, 4], head: [-22, -2, 0], shR: [3, 0, -1], handR: [34, -5, 62], elR: [-0.2, -1, -0.4], sword: [2, 6, 0], handL: [8, 23, 52], shield: [34, -4, 0], footL: { p: [25, 6.5, 0] }, footR: { p: [-14, -9, 0], pitch: 24, toe: 18, yaw: -30 }, face: 'shout', tilt: 2, hair: -2 }, fx: ['slash', 'spark', 'stop', 'shake', 'flash'] },
    { name: '斬り終わり', swap: FT, ms: 60, p: { root: [12.5, 1.5, -11.5], pelvis: [21, 10, 0], chest: [23, 17, 6], head: [-38, -4, 0], shR: [4, 1, -2], handR: [22, 16, 44], elR: [0.2, -1, -0.5], sword: [72, -30, 0], handL: [-2, 25, 50], shield: [58, -4, 0], footL: { p: [25, 6.5, 0] }, footR: { p: [-14, -9, 0], pitch: 27, toe: 20, yaw: -28 }, face: 'grit', tilt: 2, hair: 1 }, fx: ['slash2'] },
    { name: '余韻', swap: FT, ms: 190, p: { root: [12, 1.5, -12], pelvis: [21, 9, 0], chest: [25, 18, 6], head: [-42, -6, 0], shR: [4, 1, -2], handR: [15, 21, 42], elR: [0.2, -1, -0.5], sword: [104, -38, 0], handL: [-3, 25, 49], shield: [62, -6, 0], footL: { p: [25, 6.5, 0] }, footR: { p: [-14, -9, 0], pitch: 25, toe: 19, yaw: -28 }, face: 'focus', tilt: 1, hair: 2 } },
    { name: '重心を戻す', swap: FT, ms: 85, p: { root: [6, 0.5, -8.5], pelvis: [0, 8, 0], chest: [8, 12, 2], head: [-4, -4, 0], handR: [12, -12, 52], sword: [-20, 10, 0], handL: [11, 18, 54], shield: [20, 0, 0], footL: { p: [22, 7, 1.5], pitch: -8 }, footR: { p: [-14, -9, 0], pitch: 14, toe: 10, yaw: -40 } }, in: [[0.4, 60]] },
    { name: '足を引く', ms: 85, p: { root: [0.5, -0.5, -5.8], pelvis: [-20, 6, 0], chest: [-10, 8, 0], head: [22, -4, 0], handR: [-1, -20, 60], sword: [-120, 52, 0], handL: [18, 9, 58], footL: { p: [12, 7.5, 0.6], pitch: -4 } } },
    { name: '戦闘待機へ', ms: 130, p: { root: [-1.6, -0.5, -5.8], handR: [-6.4, -20, 61], sword: [-160, 57, 0] } },
  ]), g); }
// ---- M5 強攻撃: 深く沈んで剣を背負い、伸び上がってから全体重で叩きつける
function heavy(): Motion { const g = GUARD, plant: P = { footL: { p: [31, 7, 0], yaw: 0 }, footR: { p: [-7, -9.5, 0], pitch: 20, toe: 15, yaw: -26 }, elL: [0.3, 1, -0.2] };
  return mk('heavy', '強攻撃', false, expand(g, [
    { name: '構え', ms: 90, p: {} },
    { name: '剣を下げて沈む', ms: 130, p: { root: [-6, -2, -11], pelvis: [-36, 12, 0], chest: [-24, 14, -4], head: [52, -6, 0], handR: [-17, -21, 44], sword: [-140, -22, 0], handL: [17, 9, 52], shield: [-12, 8, 0], face: 'focus', tilt: 1 }, in: [[0.4, 70]] },
    { name: '背負い上げる', ms: 90, p: { root: [-8, -1.5, -5], pelvis: [-37, 0, 0], chest: [-27, -8, -4], head: [50, 4, 0], handR: [-16, -17, 84], elR: [-0.4, -1, 0.4], sword: [-172, 22, 0], handL: [15, 12, 66], shield: [-6, -8, 0], face: 'grit', tilt: -2, hair: 1 }, in: [[0.5, 70, { handR: [-24, -24, 64], sword: [-160, 6, 0] }]] },
    { name: '大きく溜める', ms: 300, p: { root: [-10, -2, -8.5], pelvis: [-39, -4, 0], chest: [-28, -13, -6], head: [58, 8, 0], shR: [-1, 0, 2], handR: [-15, -12, 90], elR: [-0.3, -1, 0.5], sword: [-184, -14, 0], handL: [16, 9, 68], shield: [-10, -10, 0], footL: { p: [8, 7.5, 2.2], pitch: 14, toe: 10 }, face: 'grit', tilt: -2 }, fx: ['charge'] },
    { name: '踏み出す', ms: 60, p: { root: [3, -0.5, -2], pelvis: [-20, 4, 0], chest: [-36, -8, -2], head: [46, 8, 0], shR: [0, 0, 3], handR: [-8, -11, 95], elR: [0.1, -1, 0.4], sword: [-188, -4, 0], handL: [20, 14, 62], footL: { p: [24, 7, 8], pitch: -16 }, footR: { p: [-14, -9, 0], pitch: 24, toe: 18, yaw: -40 }, face: 'shout', hair: -2 } },
    { name: '頂点', swap: FT, ms: 45, p: { root: [13, 0.5, -2.5], pelvis: [2, 8, 0], chest: [-8, 4, 0], head: [8, 4, 0], shR: [2, 1, 4], handR: [10, -8, 101], elR: [0.3, -1, 0.3], sword: [-176, 64, 0], handL: [15, 21, 56], shield: [18, 0, 0], footL: { p: [30, 7, 3], pitch: -10 }, footR: { p: [-10, -9.5, 0.6], pitch: 36, toe: 28, yaw: -30 }, face: 'shout', hair: -2 } },
    { name: '叩きつけ', swap: FT, ms: 32, p: { root: [18, 1, -10], pelvis: [14, 16, 0], chest: [10, 20, 0], head: [-12, 0, 0], shR: [4, 2, 1], handR: [64, -12, 72], elR: [0.2, -1, -0.2], sword: [2, 40, 0], handL: [26, 29, 42], shield: [10, 6, 0], ...plant, face: 'shout', hair: -2 }, fx: ['slash'] },
    { name: '着弾', swap: FT, ms: 70, p: { root: [20, 1, -17], pelvis: [20, 20, 0], chest: [18, 30, 2], head: [-22, -12, 0], shR: [5, 2, -2], handR: [40, 0, 33], elR: [0.1, -1, 0], sword: [4, -26, 0], handL: [26, 29, 28], shield: [2, 12, 0], ...plant, face: 'shout', tilt: 3, hair: -2 }, fx: ['slash2', 'spark', 'stop', 'shake', 'flash', 'dust', 'crack'] },
    { name: '沈み込み', swap: FT, ms: 90, p: { root: [20, 1, -19.5], pelvis: [21, 22, 0], chest: [20, 34, 2], head: [-24, -10, 0], shR: [5, 2, -3], handR: [39, 1, 29], elR: [0.1, -1, 0.1], sword: [6, -21, 0], handL: [26, 29, 24], shield: [4, 14, 0], ...plant, face: 'grit', tilt: 3, hair: 2 } },
    { name: '余韻', swap: FT, ms: 280, p: { root: [19.5, 1, -18.6], pelvis: [21, 21, 0], chest: [20, 32, 2], head: [-26, -16, 0], shR: [5, 2, -3], handR: [38, 1, 30], elR: [0.1, -1, 0.1], sword: [6, -23, 0], handL: [26, 29, 25], shield: [4, 13, 0], ...plant, face: 'focus', tilt: 2, hair: 1 } },
    { name: '剣を引き抜く', swap: FT, ms: 120, p: { root: [14, 0.5, -13.5], pelvis: [6, 16, 0], chest: [4, 22, 0], head: [-6, -12, 0], handR: [26, -9, 38], sword: [2, -16, 0], handL: [23, 25, 38], shield: [4, 8, 0], ...plant, footR: { p: [-7, -9.5, 0], pitch: 26, toe: 20, yaw: -34 }, face: 'focus', tilt: 1 }, in: [[0.35, 100]] },
    { name: '踏み足を戻す', ms: 110, p: { root: [5, -0.5, -8.5], pelvis: [-14, 9, 0], chest: [-8, 12, 0], head: [16, -7, 0], handR: [4, -18, 52], sword: [-112, 2, 0], handL: [18, 12, 55], shield: [4, 3, 0], footL: { p: [20, 7.5, 3], pitch: -8 }, footR: { p: [-11, -9.2, 0], pitch: 8, toe: 6, yaw: -46 } }, in: [[0.5, 90, { sword: [-62, -38, 0] }]] },
    { name: '息をつく', ms: 150, p: { root: [-0.6, -0.5, -7], chest: [-15, 10, 0], handR: [-5, -20, 58], sword: [-150, 50, 0], handL: [18.5, 7.5, 57], breath: 1, footR: { p: [-13.4, -9, 0], yaw: -51 } } },
    { name: '戦闘待機へ', ms: 130, p: { root: [-1, -0.5, -5.8], handR: [-6, -20, 61.4], sword: [-158, 58, 0] } },
  ]), g); }
// ---- M6 被弾: 盾の外から胸を打たれ、のけぞって右足を引き、踏みとどまる
function hit(): Motion { const g = GUARD;
  return mk('hit', '被弾', false, expand(g, [
    { name: '構え', ms: 80, p: {} },
    { name: '衝撃', ms: 70, p: { root: [-4, -1, -3.8], pelvis: [-22, -4, -2], chest: [-2, -14, -6], head: [10, 16, 0], handR: [-1, -26, 60], sword: [-120, 40, 0], handL: [20, 16, 66], shield: [16, -14, 8], face: 'pain', tilt: -2, hair: 2 }, fx: ['hit', 'stop', 'shake', 'flash'] },
    { name: 'のけぞり', ms: 75, p: { root: [-11, -2.5, -4.5], pelvis: [-18, -12, -5], chest: [6, -24, -10], head: [8, -12, 0], handR: [-10, -33, 66], elR: [-0.6, -1, -0.2], sword: [-104, 14, 0], handL: [9, 24, 70], elL: [-0.6, 0.6, -0.8], shield: [40, -20, 14], footL: { p: [10, 7.5, 0], pitch: -16 }, footR: { p: [-18, -10, 3], pitch: 10 }, face: 'pain', tilt: -5, hair: 2 } },
    { name: '重心が崩れる', ms: 120, p: { root: [-17, -3.5, -9], pelvis: [-16, -10, -6], chest: [8, -16, -12], head: [4, 6, 0], handR: [-19, -34, 56], elR: [-0.6, -1, -0.2], sword: [-104, -18, 0], handL: [2, 24, 58], elL: [-0.6, 0.6, -0.8], shield: [46, -12, 10], footL: { p: [7, 8, 1.4], pitch: -12 }, footR: { p: [-27, -10.5, 0], yaw: -58 }, face: 'pain', tilt: -3, hair: -1 }, fx: ['dust'] },
    { name: '踏みとどまる', ms: 170, p: { root: [-17, -2.5, -14], pelvis: [-26, 10, -2], chest: [-12, 22, -2], head: [22, 0, 0], handR: [-24, -26, 44], sword: [-112, -40, 0], handL: [2, 13, 48], shield: [10, 8, 4], footL: { p: [4, 8, 0] }, footR: { p: [-27, -10.5, 0], yaw: -58 }, face: 'pain', tilt: 3, hair: -1 }, in: [[0.5, 60]] },
    { name: '顔を上げる', ms: 110, p: { root: [-14, -1.5, -11], pelvis: [-26, 9, 0], chest: [-14, 14, 0], head: [28, -8, 0], handR: [-21, -23, 50], sword: [-120, -8, 0], handL: [6, 10, 54], shield: [0, 6, 0], footL: { p: [4, 8, 0] }, footR: { p: [-27, -10.5, 0], yaw: -58 }, face: 'grit', tilt: 1, hair: 1 } },
    { name: '足を戻す', ms: 85, p: { root: [-7, -1, -7.4], chest: [-15, 9, 0], handR: [-12, -21, 57], sword: [-140, 32, 0], handL: [13, 8, 58], footL: { p: [7, 7.8, 0] }, footR: { p: [-19, -9.5, 2.4], yaw: -54, pitch: 10 } } },
    { name: '戦闘待機へ', ms: 140, p: { root: [-1.6, -0.5, -6], handR: [-6.4, -20, 60.6], sword: [-157, 56, 0] } },
  ]), g); }
// ---- 追加: 通常待機 → 戦闘待機、防御
function ready(): Motion { return mk('ready', '待機→戦闘待機', false, [{ ms: 90, pose: REST, name: '通常待機', key: true }, ...expand(REST, [
  { name: '気づいて顔を上げる', ms: 90, p: { root: [0, 0, 0.6], chest: [-14, -3, 0], head: [10, -5, 0], breath: 1, face: 'focus' } },
  { name: '足を開いて沈む', ms: 80, p: { root: [-1, -0.5, -7.4], pelvis: [-20, 9, 0], chest: [-14, 11, 0], head: [24, -2, 0], handR: [-9, -23, 50], sword: [-122, -6, 0], handL: [16, 12, 52], footL: { p: [9, 8, 1.6], yaw: 0 }, footR: { p: [-14, -9, 0], yaw: -52 }, face: 'focus', hair: 1 }, in: [[0.5, 60]] },
]), ...expand(over(REST, G), [{ name: '剣を起こす', ms: 70, p: { root: [-1, -0.5, -6.6], handR: [-7, -21, 58], sword: [-146, 34, 0] } }, { name: '構えきる', ms: 90, p: { root: [-1, -0.5, -4.8], handR: [-6, -20, 63], sword: [-160, 65, 0] } }, { name: '戦闘待機', ms: 120, p: {} }])], REST); }
function block(): Motion { return mk('block', '防御', false, expand(GUARD, [
  { name: '構え', ms: 70, p: {} },
  { name: '盾を上げる', ms: 60, p: { root: [0.5, 0, -7], pelvis: [-20, 8, 0], chest: [-6, 10, 0], head: [16, 4, 0], handL: [22, 4, 68], shield: [-14, 0, 0], handR: [-11, -20, 54], sword: [-150, 40, 0] } },
  { name: '受け止める', ms: 200, p: { root: [-0.5, 0, -10], pelvis: [-24, 12, 0], chest: [-6, 16, 0], head: [18, 6, 0], handL: [21, 3, 65], shield: [-16, -4, 0], handR: [-13, -21, 48], sword: [-140, 26, 0], face: 'grit', footR: { p: [-15, -9.5, 0], pitch: 8, toe: 6 } } },
  { name: '衝撃', ms: 60, p: { root: [-4.5, -0.6, -11], pelvis: [-26, 6, 0], chest: [-8, 8, -2], head: [20, 8, 0], handL: [15, 4, 65], shield: [-16, -14, 0], handR: [-17, -23, 50], sword: [-138, 20, 0], face: 'grit', tilt: -2, hair: 1 }, fx: ['clash', 'stop', 'shake'] },
  { name: '踏ん張る', ms: 190, p: { root: [-5.5, -0.6, -12], pelvis: [-26, 13, 0], chest: [-6, 18, 0], head: [18, 2, 0], handL: [16, 3, 61], shield: [-16, -2, 0], handR: [-18, -23, 46], sword: [-136, 16, 0], face: 'grit', tilt: 1, footR: { p: [-18, -9.6, 0] } }, fx: ['dust'] },
  { name: '押し返す', ms: 90, p: { root: [0.5, 0, -7], chest: [-12, 9, 0], handL: [20, 6, 60], handR: [-10, -21, 56], sword: [-150, 44, 0] } },
  { name: '戦闘待機へ', ms: 130, p: { root: [-1, -0.5, -5.8], handR: [-6, -20, 61.4], sword: [-158, 58, 0] } },
]), GUARD); }
/** 画素の手直し (座標は 264×192 の台紙) */
import FIX from '../motions/fix.json';
type FixFile = Record<string, Record<'B' | 'C', Record<string, [number, number, string][]>>>;
export const MOTIONS = (): Motion[] => [idle(), walk(), guard(), attack(), heavy(), hit(), ready(), block()].map((m) => { const f = (FIX as unknown as FixFile)[m.id]; if (f) for (const md of ['B', 'C'] as const) for (const [i, l] of Object.entries(f[md] ?? {})) { const t = m.frames[+i]; t.fix = { ...t.fix, [md]: l.map(([x, y, c]) => ({ x, y, c })) }; } return m; });
