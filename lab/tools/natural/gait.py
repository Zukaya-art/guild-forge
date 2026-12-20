"""人間の歩行周期にもとづく骨格モーション (方式B/C 共通の動きのデータ)。

座標系は「進行方向の矢状面」: s = 前方 (ワールド px, 1 マス = 48), h = 高さ (ワールド px)。
画面 (スプライト) への投影は俯角 35°・斜め 45° 視点:
    画面 dx = 0.707 s,  画面 dy = ±0.405 s - 0.819 h   (± は前向き/後ろ向き)
"""
import math
import numpy as np

K = 0.819            # 高さ → 画面 px (cos 35°)
FX, FY = 0.707, 0.405  # 前方 1px → 画面 (x, y)

# 脚の寸法 (ワールド px)。元絵: 股関節 y=47, 膝 y=52.5, 足首 y=56, 足裏 y=60 (ネイティブ座標)
L1 = (52.5 - 47) / K      # 大腿 6.7
L2 = (56.0 - 52.5) / K    # 下腿 4.3
ANK = (60.0 - 56.0) / K   # 足首の高さ 4.9
HIP_H = L1 + L2 + ANK     # 直立時の股関節の高さ 15.9
HEEL, BALL, TOE = 1.5, 3.4, 5.0   # 足首から かかと(後ろ)/母指球/つま先(前) までの距離


def smooth(t):
    t = min(1.0, max(0.0, t)); return t * t * (3 - 2 * t)


def smoother(t):
    t = min(1.0, max(0.0, t)); return t * t * t * (t * (t * 6 - 15) + 10)


def periodic_spline(keys, u):
    """keys: [(u, v), ...] (u は 0..1 の周期)。Catmull-Rom で滑らかに補間"""
    n = len(keys); u = u % 1.0
    for i in range(n):
        u0, v0 = keys[i]; u1, v1 = keys[(i + 1) % n]
        if u1 <= u0: u1 += 1
        uu = u if u >= u0 else u + 1
        if u0 <= uu < u1:
            t = (uu - u0) / (u1 - u0)
            vm = keys[(i - 1) % n][1]; vp = keys[(i + 2) % n][1]
            return 0.5 * ((2 * v0) + (-vm + v1) * t + (2 * vm - 5 * v0 + 4 * v1 - vp) * t * t + (-vm + 3 * v0 - 3 * v1 + vp) * t ** 3)
    return keys[0][1]


def rot(v, deg):
    a = math.radians(deg); c, s = math.cos(a), math.sin(a)
    return np.array([c * v[0] - s * v[1], s * v[0] + c * v[1]])


def foot_points(ankle, theta):
    """足首位置と足の角度 theta (正 = かかとが上がる) → かかと・母指球・つま先"""
    def P(dx, dh): return ankle + rot(np.array([dx, dh]), -theta)
    return P(-HEEL, -ANK + 0.6), P(BALL, -ANK), P(TOE, -ANK + 0.9)


def ankle_from_pivot(pivot_ground, which, theta):
    """接地している点 (かかと or 母指球) と角度から足首位置を求める"""
    local = np.array([HEEL, ANK - 0.6]) if which == 'heel' else np.array([-BALL, ANK])
    return pivot_ground + rot(local, -theta)


def ik2(hip, target, l1=L1, l2=L2):
    """2 関節 IK。膝は前 (+s) に曲がる。届かない場合は脚を伸ばし切る (err を返す)"""
    d = target - hip; dist = float(np.hypot(*d))
    err = max(0.0, dist - (l1 + l2) + 1e-6)
    dist_c = min(max(dist, abs(l1 - l2) + 1e-4), l1 + l2 - 1e-6)
    a = math.atan2(d[1], d[0])
    cA = (l1 * l1 + dist_c * dist_c - l2 * l2) / (2 * l1 * dist_c)
    A = math.acos(max(-1.0, min(1.0, cA)))
    # 下向きの脚で膝を前へ: 大腿の角度を a から +s 側へ回す
    sign = 1 if math.cos(a + A) >= math.cos(a - A) else -1
    knee = hip + l1 * np.array([math.cos(a + sign * A), math.sin(a + sign * A)])
    ankle = knee + l2 * (target - knee) / max(1e-6, np.hypot(*(target - knee))) if err > 0 else target
    return knee, ankle, err


class Gait:
    loop = True
    """歩行/走行のパラメータ。
    D: 1 周期で進む距離 (ワールド px), beta: 立脚期の割合, N: 1 周期のコマ数
    drop: 骨盤の沈み込み (歩行周期 1 歩ぶん u=0..1 のキー, ワールド px)
    lift: 遊脚の最大持ち上げ, theta_c / theta_off: 接地時のつま先上げ / 蹴り出しの踵上げ (度)
    """
    def __init__(self, D=20.0, beta=0.62, N=12, drop=None, lift=3.4, theta_c=-16, theta_off=38,
                 lean=0.6, flight=0.0, arm=7, ground=None, slope=0.0, elbow=0.0, name='walk', hg0=None):
        self.D, self.beta, self.N = D, beta, N
        self.drop = drop or [(0.0, 1.5), (1 / 6, 1.9), (2 / 6, 1.3), (3 / 6, 0.6), (4 / 6, 0.3), (5 / 6, 0.8)]
        self.lift, self.theta_c, self.theta_off = lift, theta_c, theta_off
        self.lean, self.flight, self.arm = lean, flight, arm
        self.ground = ground or (lambda s: 0.0)
        # 階段: 段の高さ / 奥行き。立脚の足は「段の中心を通る斜線」の高さに平らに置く
        # (骨盤はこの斜線に沿って一定速度で上がるので、骨盤から見ると接地足は斜め後ろ下へ流れる)
        self.slope, self.elbow, self.name = slope, elbow, name
        # 接地した踵の位置 (骨盤からの前方距離): 立脚中期に足首が骨盤の真下にくるように
        self.hg0 = D * beta / 2 - HEEL + 0.5 if hg0 is None else hg0

    def leg(self, phi, hip):
        """1 本の脚の位相 phi (0 = 踵接地) と股関節位置 → 足首目標・足の角度・接地状態"""
        D, b = self.D, self.beta
        phi %= 1.0
        heel_on = 0.10   # 踵着地 → 足裏全体の接地まで
        heel_off = b - 0.24  # 踵が離れ始める
        if phi < b:
            # 立脚: 地面に固定された足 (骨盤から見ると速度 D で後ろへ流れる)
            hg = self.hg0 - D * phi
            gh = self.slope * (hg + 3.25)      # 足の中心が乗る段の高さ
            if phi < heel_on:
                th = self.theta_c * (1 - smooth(phi / heel_on)); which = 'heel'
                pivot = np.array([hg, gh])
            elif phi < heel_off:
                th = 0.0; which = 'heel'; pivot = np.array([hg, gh])
            else:
                th = self.theta_off * smooth((phi - heel_off) / (b - heel_off)) ** 1.2; which = 'ball'
                pivot = np.array([hg + HEEL + BALL, gh])
            ankle = ankle_from_pivot(pivot, which, th)
            contact = 'heel' if phi < heel_on else ('flat' if phi < heel_off else 'toe')
            return ankle, th, contact, pivot
        # 遊脚: 蹴り出した位置から次の踵接地位置へ
        u = (phi - b) / (1 - b)
        hb = self.hg0 - D * b
        a0 = ankle_from_pivot(np.array([hb + HEEL + BALL, self.slope * (hb + 3.25)]), 'ball', self.theta_off)
        a1 = ankle_from_pivot(np.array([self.hg0, self.slope * (self.hg0 + 3.25)]), 'heel', self.theta_c)  # 次の接地 (骨盤基準では hg0)
        s = a0[0] + (a1[0] - a0[0]) * smoother(u * 1.05 - 0.02)
        h0, h1 = a0[1], a1[1]
        base = h0 + (h1 - h0) * smooth(u)
        bump = self.lift * math.sin(math.pi * min(1, u ** 0.8)) ** 1.4
        if self.slope > 0:   # 上り: 段鼻に当たらないよう、前半で早めに高く上げる
            base = h0 + (h1 - h0) * smooth(min(1, u * 1.6))
        th = self.theta_off * (1 - smooth(u / 0.55)) + self.theta_c * smooth((u - 0.55) / 0.45)
        return np.array([s, base + bump]), th, 'air', None

    def frame(self, f, phase0=0.0):
        """コマ f の骨格。戻り値 dict (ワールド矢状面座標)"""
        phi_f = (f / self.N + phase0) % 1.0     # 手前の脚 (leg_f)
        phi_b = (phi_f + 0.5) % 1.0              # 奥の脚 (leg_b)
        u = (2 * phi_f) % 1.0                    # 1 歩の位相 (0 = どちらかの踵接地)
        drop = periodic_spline(self.drop, u)
        out = {'phi': phi_f, 'u': u}
        legs = {}
        hip_h = HIP_H - drop
        for name, phi in (('leg_f', phi_f), ('leg_b', phi_b)):
            hip = np.array([0.0, hip_h])
            ankle, th, contact, pivot = self.leg(phi, hip)
            legs[name] = dict(phi=phi, hip=hip, ankle=ankle, theta=th, contact=contact, pivot=pivot)
        # 届かない脚があれば骨盤を下げる (足を滑らせない)
        need = 0.0
        for L in legs.values():
            d = L['ankle'] - L['hip']; dist = float(np.hypot(*d))
            if dist > L1 + L2 - 0.05:
                # 必要な沈み込み量: hip_h' で dist = L1+L2 になるように
                need = max(need, hip_h - (L['ankle'][1] + math.sqrt(max(0.0, (L1 + L2 - 0.05) ** 2 - d[0] ** 2))))
        if need > 0:
            hip_h -= need; drop += need
        maxerr = 0.0
        for L in legs.values():
            L['hip'] = np.array([0.0, hip_h])
            knee, ankle, err = ik2(L['hip'], L['ankle'])
            L['knee'] = knee; L['ankle'] = ankle; maxerr = max(maxerr, err)
            L['heel'], L['ball'], L['toe'] = foot_points(ankle, L['theta'])
        out['legs'] = legs; out['drop'] = drop; out['ik_err'] = maxerr
        # 上半身: 腕は反対側の脚と逆位相 (手前の脚が前 → 奥の剣の腕が前)
        sw = math.cos(2 * math.pi * (phi_f - 0.08))   # leg_f の接地 (前) で +1。少し遅れて最大
        out['arm_swing'] = sw
        out['lean'] = self.lean
        return out


WALK = Gait()
# 走り: 立脚 38% (両足が浮く時間がある)、歩幅 2.2 倍、前傾、肘を曲げて大きく振る
RUN = Gait(D=44.0, beta=0.34, N=8, drop=[(0.0, 1.6), (0.2, 3.0), (0.4, 2.6), (0.6, 0.6), (0.8, 0.0)],
           lift=6.0, theta_c=-12, theta_off=48, lean=2.0, arm=12, elbow=-26, name='run')
# 階段は周期的な歩行ではなく、足場計画で焼き込む (course.py)
