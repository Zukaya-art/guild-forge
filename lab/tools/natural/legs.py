"""方式B: 元の脚の画素を「大腿+膝 / 下腿 / ブーツ」の 3 片に分け、IK の関節位置へ
行単位のずらし (再サンプリングなし) で付け直す。足の踏み返しは列単位のずらしで表現する。"""
import math
import numpy as np
from gait import FX, FY, K

KNEE_ROW, ANKLE_ROW, SOLE_ROW = 52, 56, 59
HIP_ROW = 47

def _cx(rgba, y):
    xs = np.nonzero(rgba[y, :, 3])[0]
    return (xs.min() + xs.max()) / 2 if len(xs) else None

def rest_joints(layer):
    a = layer.rgba
    return {'hip': np.array([_cx(a, 49) or _cx(a, 50), HIP_ROW]), 'knee': np.array([_cx(a, KNEE_ROW), KNEE_ROW + 0.5]),
            'ankle': np.array([_cx(a, ANKLE_ROW + 1), ANKLE_ROW]), 'sole': SOLE_ROW + 1}

REST_H = {'hip': (60 - 47) / K, 'knee': (60 - 52.5) / K, 'ankle': (60 - 56) / K}

def project(rest_native, rest_h, p, ysign):
    """矢状面の点 p=(s,h) → ネイティブ画素座標 (関節ごとの左右オフセットは rest に含まれる)"""
    s, h = p
    return rest_native + np.array([FX * s, ysign * FY * s - K * (h - rest_h)])

def leg_native(layer, J, ysign):
    R = rest_joints(layer)
    out = {k: project(R[k], REST_H[k], J[k], ysign) for k in ('hip', 'knee', 'ankle')}
    # 足のかかと/つま先/接地点: 足首基準の位置 (足首の rest で投影)
    for k in ('heel', 'ball', 'toe'):
        out[k] = project(R['ankle'], REST_H['ankle'], J[k], ysign)
    return out, R

def _blit_rows(canvas, src, r0, r1, y_top, y_bot, dx_top, dx_bot, ox, oy):
    """src の行 r0..r1 を、画面の行 y_top..y_bot に (行の複製/間引きで) 並べ、x を dx_top→dx_bot へずらす"""
    H, W, _ = canvas.shape
    n = int(y_bot - y_top + 1)
    if n <= 0: return
    for i in range(n):
        t = i / max(1, n - 1)
        sr = int(round(r0 + t * (r1 - r0)))
        row = src[sr]
        xs = np.nonzero(row[:, 3])[0]
        if not len(xs): continue
        dx = int(round(dx_top + (dx_bot - dx_top) * t))
        Y = y_top + i + oy
        if not (0 <= Y < H): continue
        X = xs + dx + ox
        ok = (X >= 0) & (X < W)
        canvas[Y, X[ok]] = row[xs[ok]]

def draw_leg(canvas, layer, J, ysign, ox, oy, forward=1):
    """layer: 脚レイヤー (ネイティブ 63x63), J: gait の 1 本分の関節 (矢状面), ox/oy: root の平行移動"""
    src = layer.rgba
    P, R = leg_native(layer, J, ysign)
    ys = np.nonzero(src[:, :, 3].any(1))[0]
    top = ys.min()
    hip, knee, ankle = P['hip'], P['knee'], P['ankle']
    # 整数化
    hy = int(round(hip[1])); ky = int(round(knee[1] - 0.5)); ay = int(round(ankle[1]))
    hdx = hip[0] - R['hip'][0]; kdx = knee[0] - R['knee'][0]; adx = ankle[0] - R['ankle'][0]
    ky = max(ky, hy + 2); ay = max(ay, ky + 2)
    # 接地中は「接地している点」(踵 / 母指球) の位置で合わせる。足首で合わせると、
    # 足が回るぶん踵やつま先が前後に動いて見える (足滑り) ため
    from gait import HEEL, BALL
    c = J['contact']
    if c in ('heel', 'flat'):
        bdx = int(round(P['heel'][0] + FX * HEEL - R['ankle'][0]))
        bdy = int(round(P['heel'][1] - 59.5))
    elif c == 'toe':
        bdx = int(round(P['ball'][0] - FX * BALL - R['ankle'][0]))
        bdy = int(round(P['ball'][1] - 60.0))
    else:
        bdx = int(round(adx)); bdy = ay - ANKLE_ROW
    # 下腿はブーツの履き口までつなぐ
    ay = ANKLE_ROW + bdy; adx = bdx
    ky = min(ky, ay - 2)
    # 1) 大腿: 膝当てより上の行 (暗い部分) だけを伸縮させ、膝当て 3 行は形を保つ
    kc0 = KNEE_ROW - 2
    thigh_top = hy - (HIP_ROW - top)
    if kc0 - 1 >= top:
        _blit_rows(canvas, src, top, kc0 - 1, thigh_top, ky - 3, hdx, kdx, ox, oy)
    _blit_rows(canvas, src, kc0, KNEE_ROW, ky - 2, ky, kdx, kdx, ox, oy)
    # 2) 下腿: 3 行。長さが変わるときは真ん中の行を複製/間引き
    n = ay - 1 - ky
    shin = [KNEE_ROW + 1, KNEE_ROW + 2, KNEE_ROW + 3]
    if n <= 1: rows = [shin[0]]
    elif n == 2: rows = [shin[0], shin[2]]
    else: rows = [shin[0]] + [shin[1]] * (n - 2) + [shin[2]]
    for i, r in enumerate(rows):
        t = (i + 1) / (len(rows) + 1)
        _blit_rows(canvas, src, r, r, ky + 1 + i, ky + 1 + i, kdx + (adx - kdx) * t, kdx + (adx - kdx) * t, ox, oy)
    # 3) ブーツ: 足首へ平行移動 + 踏み返し (列ずらし)
    th = J['theta']
    boot = src[ANKLE_ROW:SOLE_ROW + 1]
    bys, bxs = np.nonzero(boot[:, :, 3])
    if not len(bxs): return P
    x0, x1 = bxs.min(), bxs.max()
    k = math.tan(math.radians(abs(th))) * 0.55
    H, W, _ = canvas.shape
    for yy, xx in zip(bys, bxs):
        if th > 0:   # 踵が上がる: 母指球より後ろの列を持ち上げ
            piv = x1 - 2 if forward > 0 else x0 + 2
            d = (piv - xx) * forward
            lift = int(round(k * d)) if d > 0 else 0
        elif th < 0:  # つま先が上がる: 踵より前の列を持ち上げ
            piv = x0 + 1 if forward > 0 else x1 - 1
            d = (xx - piv) * forward
            lift = int(round(k * d)) if d > 0 else 0
        else: lift = 0
        X = xx + bdx + ox; Y = ANKLE_ROW + yy + bdy - lift + oy
        if 0 <= X < W and 0 <= Y < H: canvas[Y, X] = boot[yy, xx]
    return P
