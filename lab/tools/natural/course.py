"""足場計画 (footstep planning) による階段の上り下り。

周期的な歩行 (gait.Gait) は平地を前提にしている。階段では「どの段のどこに足を置くか」を先に決め、
骨盤の通り道 (前方位置 x と高さ y) から各コマの脚を逆算する:
  - 接地足: ワールドに固定した踵/母指球の位置 − 骨盤の位置 = 骨盤基準の位置 (足は滑らない)
  - 遊脚: 前の足場から次の足場へ。間にある段鼻を越える高さを確保する
  - 骨盤の高さ: 段の中心を結ぶ線 (角は滑らかに) + 歩行周期に合わせた沈み込み
階段 1 つ (段の高さ 6px・奥行 12px・4 段) を「平地の最後の 1 歩 → 階段 4 段 → 平地の最初の 1 歩」まで
1 本のアニメーションとして焼き込み、プレビュー側は骨盤の位置でコマを選ぶ (位置でロックする)。
"""
import math
import numpy as np
from gait import (HIP_H, L1, L2, ANK, HEEL, BALL, smooth, smoother, periodic_spline, ik2, foot_points,
                  ankle_from_pivot)

TREAD, RISE = 12.0, 6.0        # 段の奥行き・高さ (ワールド px)。lab/natural の階段と同じ
HEEL_IN = 6.0 - 3.25           # 段の手前の縁から踵までの距離 (足の中心が段の中心に来る)


class Course:
    """足場の列 [(leg, heel_x, ground_y)] (左右交互) と骨盤の高さの関数から、一定の前進量ごとのコマを作る"""
    loop = False

    def __init__(self, name, footholds, root_y, hg0, N_adv=2.0, beta=0.62, drop=None, lift=3.0,
                 theta_c=-8, theta_off=30, arm=5, lean=1.0, ground=None):
        self.name = name; self.F = footholds; self.root_y = root_y; self.hg0 = hg0
        self.beta, self.lift, self.theta_c, self.theta_off = beta, lift, theta_c, theta_off
        self.arm, self.elbow, self.lean = arm, 0.0, lean
        self.drop = drop or [(0.0, 1.6), (1 / 3, 1.0), (2 / 3, 0.2)]
        self.ground = ground          # x → その位置の地面の高さ (段鼻を越える判定に使う)
        # 骨盤が足場 i に「踵接地」する位置 (骨盤基準の踵の位置 = hg0)
        hl = hg0 if isinstance(hg0, (list, tuple)) else [hg0] * len(footholds)
        self.R = [hx - h for (_, hx, _), h in zip(footholds, hl)]
        self.x0 = self.R[1]; self.x1 = self.R[-1]      # 先頭の足場 (後ろ足) は既に接地済み
        self.adv = N_adv
        self.N = int(round((self.x1 - self.x0) / N_adv))
        self.D = (self.x1 - self.x0) / max(1, len(footholds) - 2) * 2
        self.cache = {}

    def frame(self, f):
        if f not in self.cache: self.cache[f] = self._frame(f)
        return self.cache[f]

    def _leg(self, i, x):
        """足場 i に着いた脚の、骨盤位置 x における状態 (ワールド座標)"""
        F, R = self.F, self.R
        leg, hx, gy = F[i]
        nxt = i + 2 if i + 2 < len(F) else None
        span = (R[nxt] - R[i]) if nxt is not None else (R[i] - R[i - 2] if i >= 2 else 2 * self.D)
        phi = (x - R[i]) / span
        b = self.beta
        heel_on, heel_off = 0.10, b - 0.24
        if phi < b or nxt is None:
            if phi < heel_on:
                th = self.theta_c * (1 - smooth(phi / heel_on)); which, pv = 'heel', (hx, gy); c = 'heel'
            elif phi < heel_off or nxt is None:
                th = 0.0; which, pv = 'heel', (hx, gy); c = 'flat'
            else:
                th = self.theta_off * smooth((phi - heel_off) / (b - heel_off)) ** 1.2
                which, pv = 'ball', (hx + HEEL + BALL, gy); c = 'toe'
            ankle = ankle_from_pivot(np.array(pv, float), which, th)
            return dict(ankle=ankle, theta=th, contact=c, pivot=np.array(pv, float), phi=phi % 1)
        u = (phi - b) / (1 - b)
        _, hx2, gy2 = F[nxt]
        a0 = ankle_from_pivot(np.array([hx + HEEL + BALL, gy]), 'ball', self.theta_off)
        a1 = ankle_from_pivot(np.array([hx2, gy2]), 'heel', self.theta_c)
        s = a0[0] + (a1[0] - a0[0]) * smoother(u * 1.05 - 0.02)
        up = gy2 > gy
        base = a0[1] + (a1[1] - a0[1]) * (smooth(min(1, u * 1.6)) if up else smooth(max(0, u * 1.3 - 0.3)))
        bump = self.lift * math.sin(math.pi * min(1, u ** 0.8)) ** 1.4
        h = base + bump
        if self.ground is not None:
            # つま先が段鼻に当たらないように: 足の下 (踵〜つま先) の地面より 1.2px 以上上に
            g = max(self.ground(s + dx) for dx in (-HEEL, 0.0, BALL, 5.0))
            h = max(h, g + ANK + 1.2 * math.sin(math.pi * u))
        th = self.theta_off * (1 - smooth(u / 0.55)) + self.theta_c * smooth((u - 0.55) / 0.45)
        return dict(ankle=np.array([s, h]), theta=th, contact='air', pivot=None, phi=(b + u * (1 - b)) % 1)

    def _frame(self, f):
        x = self.x0 + f * self.adv
        ry = self.root_y(x)
        # いま各脚が乗っている (または最後に離れた) 足場
        legs = {}
        for name in ('leg_f', 'leg_b'):
            idx = max(i for i, (l, _, _) in enumerate(self.F) if l == name and self.R[i] <= x + 1e-6)
            L = self._leg(idx, x)
            L['ankle'] = L['ankle'] - np.array([x, ry])
            if L['pivot'] is not None: L['pivot'] = L['pivot'] - np.array([x, ry])
            legs[name] = L
        # 1 歩の位相 (直近の踵接地からの進み)
        k = max(i for i in range(len(self.R)) if self.R[i] <= x + 1e-6)
        nk = min(k + 1, len(self.R) - 1)
        u = 0.0 if nk == k else (x - self.R[k]) / (self.R[nk] - self.R[k])
        drop = periodic_spline(self.drop, u)
        hip_h = HIP_H - drop
        need = 0.0
        for L in legs.values():
            d = L['ankle'] - np.array([0.0, hip_h]); dist = float(np.hypot(*d))
            if dist > L1 + L2 - 0.05:
                need = max(need, hip_h - (L['ankle'][1] + math.sqrt(max(0.0, (L1 + L2 - 0.05) ** 2 - d[0] ** 2))))
        if need > 0: hip_h -= need; drop += need
        err = 0.0
        for L in legs.values():
            L['hip'] = np.array([0.0, hip_h])
            knee, ankle, e = ik2(L['hip'], L['ankle'])
            L['knee'] = knee; L['ankle'] = ankle; err = max(err, e)
            L['heel'], L['ball'], L['toe'] = foot_points(ankle, L['theta'])
        phi_f = legs['leg_f']['phi']
        return {'phi': phi_f, 'u': u, 'legs': legs, 'drop': drop, 'ik_err': err,
                'arm_swing': math.cos(2 * math.pi * (phi_f - 0.08)), 'lean': self.lean,
                'root_s': x, 'root_y': ry}


def _ramp(x, xa, ya, xb, yb, soft=6.0):
    """xa→xb で ya→yb の直線。両端の角を soft px ぶん丸める"""
    def lin(t): return ya + (yb - ya) * min(1, max(0, (t - xa) / (xb - xa)))
    if soft <= 0: return lin(x)
    n = 7; return sum(lin(x + soft * (i / (n - 1) - 0.5)) for i in range(n)) / n


def stairs_course(direction='up', hg0=5.2):
    """階段タイルの手前の縁を x=0 とする。上り: 地面 0 → 段 6,12,18,24 → 上の平地 24。
    下り: 上の平地 24 (段 0 は平地と同じ高さ) → 18,12,6 → 地面 0"""
    feet = []
    if direction == 'up':
        # 足場 k の踵: 段 k の手前の縁 + HEEL_IN。k=-2,-1 は地面、0..3 は段、4 は上の平地
        hs = {-2: 0, -1: 0, 0: 6, 1: 12, 2: 18, 3: 24, 4: 24}
        ks = list(range(-2, 5))
        legs = ['leg_f', 'leg_b'] * 4
        ground = lambda x: 0.0 if x < 0 else (24.0 if x >= 48 else RISE * (math.floor(x / TREAD) + 1))
        ry = lambda x: _ramp(x, -6.0, 0.0, 42.0, 24.0)
        drop = [(0.0, 1.8), (1 / 3, 1.2), (2 / 3, 0.3)]
        lean = 1.6
    else:
        hs = {-1: 24, 0: 24, 1: 18, 2: 12, 3: 6, 4: 0, 5: 0}
        ks = list(range(-1, 6))
        legs = ['leg_f', 'leg_b'] * 4
        ground = lambda x: 24.0 if x < 12 else (0.0 if x >= 48 else RISE * (4 - math.floor(x / TREAD)))
        ry = lambda x: _ramp(x, 6.0, 24.0, 54.0, 0.0)
        drop = [(0.0, 2.6), (1 / 3, 1.4), (2 / 3, 0.8)]
        lean = -0.4
    for i, k in enumerate(ks):
        feet.append((legs[i], TREAD * k + HEEL_IN, float(hs[k])))
    # 最後の足場が手前の脚 (leg_f) の踵接地 = 平地の歩行の 0 コマ目に戻る
    if feet[-1][0] != 'leg_f':
        feet = [(('leg_b' if l == 'leg_f' else 'leg_f'), x, y) for l, x, y in feet]
    # 下りは前の足を体の近くに下ろす (踵の位置を骨盤の真下寄りに)。入口・出口の 1 歩は平地の歩行と同じ
    if direction == 'down': hg0 = [hg0, hg0, 3.6, 2.6, 2.6, 3.6, hg0]
    return Course('stairs_' + direction, feet, ry, hg0, drop=drop, lean=lean,
                  lift=2.6 if direction == 'up' else 2.0, theta_c=-8 if direction == 'up' else 0,
                  ground=ground)


STAIRS_UP_COURSE = stairs_course('up')
STAIRS_DOWN_COURSE = stairs_course('down')
