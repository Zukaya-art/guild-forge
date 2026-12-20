"""方式C: フレーム個別生成方式のポーズ列。
関節のタイミングは方式B と同じ歩行周期 (gait) を使い、各コマで
  - 脚を描き直す (paintC)
  - 腰の草摺 (スカート) を前に出た脚の側へ 1px 寄せ、遅れて戻す
  - マントの裾を波打たせる (1 行ごとに位相をずらした横揺れ)
  - 前髪/後ろ髪の毛先を上下動から 1 コマ遅れて跳ねさせる
を行う。これらは「パーツを動かす」のではなく「そのコマの絵を直す」処理。"""
import math
import numpy as np
from rig import Layer
from poseB import pose_frames as pose_frames_B, lagged, _r
from paintC import NearLegPainter, FarLegPainter


def _is_near_art(layer):
    xs = np.nonzero(layer.rgba[:, :, 3].any(0))[0]
    return xs.min() >= 34      # 元絵の手前の脚は x=38..47


def _shift_rows(rgba, y0, y1, dx, x_lo=0, x_hi=None):
    """rgba の y0..y1 行 (x_lo..x_hi の範囲) を dx だけ横にずらした新しい配列"""
    out = rgba.copy()
    if dx == 0: return out
    x_hi = rgba.shape[1] if x_hi is None else x_hi
    seg = rgba[y0:y1 + 1, x_lo:x_hi].copy()
    out[y0:y1 + 1, x_lo:x_hi] = 0
    W = rgba.shape[1]
    for j in range(seg.shape[0]):
        for i in range(seg.shape[1]):
            if seg[j, i, 3]:
                X = x_lo + i + dx
                if 0 <= X < W: out[y0 + j, X] = seg[j, i]
    return out


def _wave_rows(rgba, y0, amp, phase):
    """マントの裾: y0 より下の行を、下へいくほど大きく・位相をずらして横に揺らす"""
    out = np.zeros_like(rgba); out[:y0] = rgba[:y0]
    H, W, _ = rgba.shape
    ys = np.nonzero(rgba[:, :, 3].any(1))[0]
    bot = ys.max() if len(ys) else H - 1
    for y in range(y0, H):
        t = (y - y0) / max(1, bot - y0)
        dx = int(round(amp * t * math.sin(phase - 1.3 * t)))
        row = rgba[y]
        xs = np.nonzero(row[:, 3])[0]
        X = xs + dx; ok = (X >= 0) & (X < W)
        out[y, X[ok]] = row[xs[ok]]
    return out


def pose_frames(gait, view, frames=None):
    front = view['faces'].get('hurt') is not view['faces'].get('normal')
    ysign = 1 if front else -1
    L = view['layers']
    painters = {}
    for n in ('leg_b', 'leg_f'):
        painters[n] = NearLegPainter(L[n], ysign) if (front and _is_near_art(L[n])) else FarLegPainter(L[n], ysign)
    base = pose_frames_B(gait, view, frames)
    N = len(base)
    sw = [s['arm_swing'] for _, s in base]
    bob = [p['torso']['dy'] for p, _ in base]
    out = []
    for i, (p, s) in enumerate(base):
        legs = s['legs']
        def mk(name):
            J = legs[name]
            return lambda canvas, M, layer: painters[name].draw(canvas, J, int(round(M[0, 2])), int(round(M[1, 2])))
        p['custom'] = {'leg_b': mk('leg_b'), 'leg_f': mk('leg_f')}
        # 草摺: 手前の脚が前 (sw>0) → 腰の下端 (50..52 行) を前 (画面右) へ。1 コマ遅れ
        lp = getattr(gait, 'loop', True)
        a_lag = lagged(sw, i, 1, lp)
        sk = 1 if a_lag > 0.45 else (-1 if a_lag < -0.45 else 0)
        mirror = 1   # 画面反転は compose が最後に行うので、正準 (右向き) の座標で考えてよい
        layers = dict(L)
        t = L['torso']
        nt = Layer('torso', _shift_rows(t.rgba, 50, 52, sk * mirror, 24, 41), t.pivot); nt.offset = t.offset
        layers['torso'] = nt
        # マントの裾 (前向きは体の後ろ、後ろ向きは背中一面)
        c = L['cape']
        amp = {'run': 1.8, 'idle': 0.7}.get(gait.name, 1.2)
        waves = 1 if gait.name == 'idle' else 2
        ph = 2 * math.pi * (i / N) * waves      # 歩行は 1 歩ごとに 1 往復
        y0 = 40 if front else 36
        nc = Layer('cape', _wave_rows(c.rgba, y0, amp, ph), c.pivot); nc.offset = c.offset
        layers['cape'] = nc
        # 髪: 体が沈んだ 1 コマ後に毛先が下がる (頭の上 0..9 行のうち毛先の画素を 1px 下へ)
        b_now, b_prev = bob[i], lagged(bob, i, 1, lp)
        p['_hair'] = 1 if b_prev - b_now > 0 else 0
        p['_layers'] = layers
        p['_boot'] = None
        out.append((p, s))
    return out


def compose_frame(compose, view, p):
    """poseC のコマを描く (コマ専用のレイヤーを使う)"""
    layers = p.get('_layers', view['layers'])
    faces = view['faces']
    if p.get('_hair'):
        faces = {k: _hair_tips(f) for k, f in faces.items()}
    return compose(layers, p, faces, view['order'], view['mirror'])


_hair_cache = {}
def _hair_tips(face):
    """毛先 (髪の外周の一番外側の画素で、上下に髪の色が続かないもの) を 1px 下げた頭"""
    k = id(face)
    if k in _hair_cache: return _hair_cache[k]
    a = face.rgba
    out = a.copy()
    al = a[:, :, 3] > 0
    H, W = al.shape
    ys, xs = np.nonzero(al)
    top = ys.min()
    for y, x in zip(ys, xs):
        if y > top + 6: continue
        r, g, b = [int(v) for v in a[y, x, :3]]
        hair = r > g > b and r - b > 40
        if not hair: continue
        # 上が空いている毛先だけ下げる
        if y == 0 or not al[y - 1, x]:
            if y + 1 < H and al[y + 1, x]:
                out[y, x] = 0
    nl = Layer(face.name, out, face.pivot); nl.offset = face.offset
    _hair_cache[k] = nl
    return nl
