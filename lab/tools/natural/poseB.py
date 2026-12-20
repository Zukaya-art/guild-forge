"""方式B: 改良骨格方式のポーズ列を作る (gait の骨格 → compose 用ポーズ)"""
import math, copy
import numpy as np
from gait import Gait, WALK, K
from legs import draw_leg

def _r(v): return int(math.floor(v + 0.5))

def lagged(seq, i, lag, loop=True):
    n = len(seq)
    return seq[(i - lag) % n] if loop else seq[max(0, i - lag)]

def pose_frames(gait, view, frames=None, extra=None):
    """gait の各コマを compose 用ポーズに。view: views.make_views の要素。
    戻り値: [(pose, skeleton)]"""
    mirrored_arm = view['arm'] == "A'"
    front = view['faces'].get('hurt') is not view['faces'].get('normal')
    ysign = 1 if front else -1
    N = gait.N if frames is None else frames
    sk = [gait.frame(f) for f in range(N)]
    bob = [K * s['drop'] for s in sk]               # 画面 px (下が正)
    sw = [s['arm_swing'] for s in sk]
    out = []
    for i, s in enumerate(sk):
        b = _r(bob[i])
        lp = getattr(gait, 'loop', True)
        b_lag = _r(lagged(bob, i, 1, lp))
        b_lag2 = _r(lagged(bob, i, 2, lp))
        a = sw[i]; a_lag = lagged(sw, i, 1, lp); a_lag2 = lagged(sw, i, 2, lp)
        A = gait.arm; E = getattr(gait, 'elbow', 0.0)
        lean = _r(s.get('lean', 0) / 2)
        p = {
            'torso': {'dx': lean, 'dy': b, 'rot': 0},
            # 頭: 胴より 1 コマ遅れて上下 (首で衝撃を吸収) → 結果として揺れが小さく見える
            'head': {'dx': 0, 'dy': max(-1, min(1, b_lag - b)), 'rot': 0},
            # 剣の腕 (奥): 前に振るとき = 負の回転。肘から先と剣は遅れてついてくる (重さ)
            'arm_u': {'dx': 0, 'dy': 0, 'rot': -A * a},
            'arm_l': {'dx': 0, 'dy': 0, 'rot': -A * 0.6 * a_lag + E},
            # 剣は重力で垂れる: 腕の振りを半分打ち消し、さらに遅れて揺れる
            'sword': {'dx': 0, 'dy': 0, 'rot': A * 0.9 * a - 3 * (a_lag2 - a)},
            # 盾の腕 (手前): 剣の腕と逆。重いので振れ幅は小さく、上下は 1 コマ遅れる
            'pauldron': {'dx': _r(-0.6 * a), 'dy': 0, 'rot': 0},
            'shield': {'dx': _r(-0.9 * a_lag), 'dy': max(-1, min(1, b_lag - b)), 'rot': 1.5 * a_lag},
            # マント: 2 コマ遅れの上下動と、進行による後ろへのなびき
            'cape_shear': -0.10 - 0.05 * (b_lag2 - b) - 0.03 * abs(a_lag2),
        }
        if mirrored_arm:
            for k in ('arm_u', 'arm_l', 'sword'):
                p[k]['rot'] = -p[k]['rot']; p[k]['dx'] = -p[k]['dx']
        legs = s['legs']
        def mk(name):
            J = legs[name]
            return lambda canvas, M, layer: draw_leg(canvas, layer, J, ysign, int(round(M[0, 2])), int(round(M[1, 2])))
        p['custom'] = {'leg_b': mk('leg_b'), 'leg_f': mk('leg_f')}
        if extra: extra(p, s, i)
        out.append((p, s))
    return out
