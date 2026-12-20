"""歩き始め・止まり・待機の骨格。周期的な歩行 (gait.Gait) とは違い、
足の接地点をワールド座標で固定して「骨盤 (root) の移動」から骨盤基準の位置を求める。
そのため止まる/歩き出す途中でも、接地している足は滑らない。"""
import math
import numpy as np
from gait import (WALK, HIP_H, L1, L2, ANK, HEEL, BALL, smooth, smoother, ik2, foot_points, ankle_from_pivot)


def _finish(legs, drop, arm_swing, lean, root_s, phi=0.0):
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
        L.setdefault('phi', phi)
    return {'phi': phi, 'u': 0.0, 'legs': legs, 'drop': drop, 'ik_err': err, 'arm_swing': arm_swing, 'lean': lean,
            'root_s': root_s}


def _stance(pivot_w, which, theta, root, contact):
    p = np.array(pivot_w, float) - np.array([root, 0.0])
    return dict(ankle=ankle_from_pivot(p, which, theta), theta=theta, contact=contact, pivot=p)


class _Seq:
    loop = False
    def __init__(self, g, N, name):
        self.g, self.N, self.name = g, N, name
        self.arm, self.elbow, self.D = g.arm, g.elbow, g.D
        self.cache = {}
    def frame(self, f):
        if f not in self.cache: self.cache[f] = self._frame(f)
        return self.cache[f]


class Start(_Seq):
    """静止 → 歩行の 0 コマ目 (手前の脚の踵接地) の直前まで。奥の脚は立ったまま、手前の脚を踏み出す"""
    def __init__(self, g=WALK, N=4):
        super().__init__(g, N, 'start')
        w0 = g.frame(0)
        self.end = w0
        b = w0['legs']['leg_b']
        self.ball_b = 0.0 + BALL               # 奥の脚の母指球 (ワールド): 直立時の位置のまま
        self.root_end = self.ball_b - b['pivot'][0]
        self.th_b = b['theta']
        f = w0['legs']['leg_f']
        self.ank_f_end = f['ankle'] + np.array([self.root_end, 0.0])
        self.th_f_end = f['theta']

    def _frame(self, i):
        t = i / self.N
        root = self.root_end * t * t            # 加速しながら出る (最後のコマで歩行の速度に一致)
        legs = {}
        # 奥の脚: 前半は足裏全体、後半は踵が上がる
        if t < 0.35:
            legs['leg_b'] = _stance((-HEEL, 0.0), 'heel', 0.0, root, 'flat')
        else:
            th = self.th_b * smooth((t - 0.35) / 0.65)
            legs['leg_b'] = _stance((self.ball_b, 0.0), 'ball', th, root, 'toe')
        # 手前の脚: 直立位置から次の踵接地位置へ振り出す
        a0 = np.array([0.0, ANK]); a1 = self.ank_f_end
        if t == 0:
            legs['leg_f'] = _stance((-HEEL, 0.0), 'heel', 0.0, root, 'flat')
        else:
            u = t
            s = a0[0] + (a1[0] - a0[0]) * smoother(u)
            h = a0[1] + (a1[1] - a0[1]) * smooth(u) + 2.8 * math.sin(math.pi * u) ** 1.3
            th = 14 * math.sin(math.pi * min(1, u * 1.6)) * (1 - u) + self.th_f_end * smooth((u - 0.5) / 0.5)
            legs['leg_f'] = dict(ankle=np.array([s - root, h]), theta=th, contact='air', pivot=None)
        drop = self.end['drop'] * smooth(t) * 0.9
        return _finish(legs, drop, self.end['arm_swing'] * smooth(t), self.g.lean * t, root)


class Stop(_Seq):
    """歩行の 0 コマ目 (手前の脚が踵接地) から、奥の脚を引き寄せて両足をそろえて止まる"""
    def __init__(self, g=WALK, N=8):
        super().__init__(g, N, 'stop')
        w0 = g.frame(0); self.w0 = w0
        f = w0['legs']['leg_f']; b = w0['legs']['leg_b']
        self.heel_f = f['pivot'][0]             # ワールド (歩行 0 コマ目の骨盤 = 0)
        self.th_f0 = f['theta']
        self.ball_b = b['pivot'][0]; self.th_b0 = b['theta']
        self.root_end = self.heel_f + HEEL       # 手前の足首の真上で止まる
        self.ank_b0 = b['ankle'].copy()

    def _frame(self, i):
        t = i / self.N
        root = self.root_end * (1 - (1 - t) ** 2)   # 減速
        legs = {}
        # 手前の脚: 踵接地 → 足裏全体 (以後固定)
        th = self.th_f0 * (1 - smooth(t / 0.3))
        legs['leg_f'] = _stance((self.heel_f, 0.0), 'heel', th, root, 'heel' if t < 0.3 else 'flat')
        # 奥の脚: もう一度蹴ってから前へ引き寄せ、手前の足の横にそろえる
        if t < 0.2:
            th_b = self.th_b0 + 12 * smooth(t / 0.2)
            legs['leg_b'] = _stance((self.ball_b, 0.0), 'ball', th_b, root, 'toe')
        else:
            u = (t - 0.2) / 0.8
            a0 = ankle_from_pivot(np.array([self.ball_b, 0.0]), 'ball', self.th_b0 + 12)
            a1 = np.array([self.root_end, ANK])
            s = a0[0] + (a1[0] - a0[0]) * smoother(min(1, u * 1.25))
            h = a0[1] + (a1[1] - a0[1]) * smooth(min(1, u * 1.25)) + 2.4 * math.sin(math.pi * min(1, u * 1.25)) ** 1.4
            thb = (self.th_b0 + 12) * (1 - smooth(min(1, u * 1.6)))
            done = u * 1.25 >= 1
            legs['leg_b'] = dict(ankle=np.array([s - root, h]), theta=thb, contact='flat' if done else 'air', pivot=None)
            if done:
                legs['leg_b'] = _stance((self.root_end - HEEL, 0.0), 'heel', 0.0, root, 'flat')
        # 沈み込み: 止まる瞬間に少し沈んでから戻る
        drop = self.w0['drop'] * (1 - smooth(t)) + 0.9 * math.sin(math.pi * min(1, t * 1.3)) * (1 - t)
        # 腕: 振りが減衰しながら 1 回揺り戻す
        arm = self.w0['arm_swing'] * math.cos(math.pi * 1.4 * t) * (1 - t) ** 1.5
        return _finish(legs, drop, arm, self.g.lean * (1 - t), root)


class Idle(_Seq):
    """待機: 呼吸に合わせて骨盤がわずかに沈み (足は固定なので膝が少し曲がる)、腕と頭が遅れてついてくる"""
    loop = True
    def __init__(self, g=WALK, N=8):
        super().__init__(g, N, 'idle')
        self.arm = 2.5
    def _frame(self, i):
        ph = 2 * math.pi * i / self.N
        drop = 0.75 * (1 - math.cos(ph))      # 0 → 1.5 → 0
        legs = {'leg_f': _stance((-HEEL, 0.0), 'heel', 0.0, 0.0, 'flat'),
                'leg_b': _stance((-HEEL, 0.0), 'heel', 0.0, 0.0, 'flat')}
        return _finish(legs, drop, 0.35 * math.sin(ph - 0.9), 0.0, 0.0, phi=i / self.N)
