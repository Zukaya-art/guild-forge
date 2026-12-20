"""方式C: フレーム個別生成方式の脚の描画。

方式B は元の脚の画素を「ずらす」だけだが、方式C はコマごとに脚を描き直す:
  - ブーツ: 接地状態と足の角度に応じて、手描きの差分 (元絵のパレットで ASCII で作画) を選ぶ
  - 膝当て: 膝の曲がり具合で「伸び」「曲げ」の 2 種類の絵を使い分ける
  - 下腿・大腿: 関節の位置から 1 行ずつ描き直し、段差が 2px 以上あくところは輪郭をつなぐ
  - 仕上げ: 孤立した画素の除去、1px の穴埋め、地面側の輪郭の補強
足の置き場所は「接地している点 (かかと/母指球) の画素」を基準に決めるので、立脚中に足が滑らない。
"""
import math
import numpy as np
from legs import leg_native, KNEE_ROW, ANKLE_ROW, SOLE_ROW
from gait import FX, HEEL, BALL

# 元絵 (手前の脚 leg_f) のパレット
PAL = {'a': '201920', 'b': '514850', 'c': 'a16f3f', 'd': 'dda962', 'e': '835039', 'g': '4b2f28', 'h': '505166',
       'i': '84838d', 'j': '9b9ba3', 'k': '312c3e', 'l': '6d6b78', 'm': 'd7d5d2', 'n': '565d7c', 'o': 'b6b3b1',
       'q': '252133', 'r': '3d3a50', 't': 'ad7c4a', 'u': '915d3f', 'v': '734736', 'w': '382523', 'x': '816c5e'}
RGB = {k: np.array([int(v[i:i + 2], 16) for i in (0, 2, 4)] + [255], np.uint8) for k, v in PAL.items()}

# ---- 手前の脚のブーツ差分 (列 0 = 元絵の x=40, 行 0 = 足首の行 56) ----
# (行の配列, 先頭行の番号, 接地点の種類, 接地点の列, 接地点の行)
NEAR_BOOTS = {
    'flat': (["bllbkr..",
              "bbbimlr.",
              "bbximmj.",
              "rrlijojh"], 0, 'heel', 0, 3),
    # 踵接地: つま先が上がる
    'heel': (["bllbkr...",
              "bbbimlrjh",
              "bbximmoj.",
              "rrlijr..."], 0, 'heel', 0, 3),
    # 踵が上がり始め: 母指球で支える
    'push': (["bllbk...",
              "bbbimkr.",
              "rbximlr.",
              ".rlimmjh",
              "...rlojh"], -1, 'ball', 5, 3),
    # 蹴り出し: 踵が高く上がり、つま先だけが地面に残る
    'toe': (["bll....",
             "bbbkr..",
             "rbimlr.",
             ".bximr.",
             "..rimjh",
             "...rojh"], -2, 'ball', 4, 3),
    # 遊脚: 力が抜けてつま先がやや下がる
    'swing': (["bllbkr..",
               "bbbimlr.",
               "rbximmj.",
               ".rlijoh."], 0, 'ankle', 3, 0),
}

# 膝当て (列 0 = x=38, 行 0 = 50)。曲げると金具が前へ回り込み、裏に影が入る
NEAR_KNEE = {
    'straight': ["krktd..",
                 ".quceu.",
                 ".vgecgw"],
    'bent':     ["krkktd.",
                 ".qquceu",
                 "..vgecg"],
}
NEAR_SHIN = "rhllib"     # 下腿の断面 (左→右): 輪郭, 影, 中間, 中間, 光, 輪郭
NEAR_THIGH = "aaaaaaa"


def _put(canvas, X, Y, col):
    H, W, _ = canvas.shape
    if 0 <= X < W and 0 <= Y < H: canvas[Y, X] = col


def _stamp(buf, rows, x0, y0):
    for j, r in enumerate(rows):
        for i, ch in enumerate(r):
            if ch != '.': _put(buf, x0 + i, y0 + j, RGB[ch])


def boot_variant(J):
    """接地状態と足の角度 → ブーツ差分の名前"""
    c, th = J['contact'], J['theta']
    if c == 'heel': return 'heel' if th < -5 else 'flat'
    if c == 'flat': return 'flat'
    if c == 'toe': return 'toe' if th > 20 else 'push'
    # 空中
    if th > 22: return 'toe'
    if th < -6: return 'heel'
    return 'swing'


def _f(v): return int(math.floor(v + 1e-6))


class NearLegPainter:
    """手前の脚 (盾側)。元絵の脚レイヤーから基準位置を測り、差分の絵を関節位置に描く"""
    def __init__(self, layer, ysign):
        self.layer = layer; self.ysign = ysign
        # 直立姿勢の関節位置 (投影後) と元絵の画素の対応を求めて、差分の置き場所を校正する
        from gait import Gait
        rest = Gait(D=0.0001).frame(0)['legs']['leg_f']
        J = dict(rest); J['theta'] = 0.0
        # 直立: 股関節の真下に足首
        from gait import HIP_H, L1, L2, foot_points
        hip = np.array([0.0, HIP_H]); ankle = np.array([0.0, HIP_H - L1 - L2])
        J.update(hip=hip, knee=np.array([0.0, HIP_H - L1]), ankle=ankle)
        J['heel'], J['ball'], J['toe'] = foot_points(ankle, 0.0)
        P, _ = leg_native(layer, J, ysign)
        self.cal = {
            'heel': (40 - _f(P['heel'][0]), 59 - _f(P['heel'][1])),
            'ball': (45 - _f(P['ball'][0]), 59 - _f(P['ball'][1])),
            'ankle': (43 - _f(P['ankle'][0]), 56 - _f(P['ankle'][1])),
        }

    def draw(self, canvas, J, ox, oy):
        P, R = leg_native(self.layer, J, self.ysign)
        buf = np.zeros_like(canvas)
        # 1) ブーツ
        name = boot_variant(J)
        rows, top, kind, pc, pr = NEAR_BOOTS[name]
        pt = P[kind]; cx, cy = self.cal[kind]
        X0 = _f(pt[0]) + cx - pc; Y0 = _f(pt[1]) + cy - (pr - top)
        # 足が地面より下にめり込まないように (接地中は接地点の行 = 59)
        _stamp(buf, rows, X0, Y0)
        cuff_y = Y0; cuff = rows[0]
        cuff_cx = X0 + (len(cuff.rstrip('.')) - 1 + (len(cuff) - len(cuff.lstrip('.')))) / 2.0
        # 2) 膝当て
        kx, ky = P['knee']
        hip = P['hip']
        ang = _knee_angle(J)
        knee = NEAR_KNEE['bent' if ang > 28 else 'straight']
        KX = int(round(kx - R['knee'][0])) + 38; KY = int(round(ky - 0.5)) - 2
        KY = min(KY, cuff_y - 2)
        # 3) 下腿: 膝当ての下端から足首 (ブーツの履き口) まで、断面の絵を線に沿って押していく。
        #    投影で下腿が横に寝ても (蹴り出し時など) 帯が途切れない
        k_cx = KX + 3.0; k_y = KY + 2
        n = max(2, int(abs(cuff_cx - k_cx) + abs(cuff_y - k_y)) * 2)
        for i in range(n + 1):
            t = i / n
            c = k_cx + (cuff_cx - k_cx) * t; y = int(round(k_y + (cuff_y - k_y) * t))
            _stamp(buf, [NEAR_SHIN], int(round(c - 2.5)), y)
        _stamp(buf, rows, X0, Y0)   # ブーツを下腿の上に描き直す
        # 4) 大腿 (スカートの下に隠れる暗い部分): 股関節から膝当ての上まで
        hy = _f(hip[1]); hx = hip[0] - R['hip'][0] + 38
        for y in range(min(hy, KY) , KY):
            t = (y - hy + 1) / max(1, KY - hy + 1)
            x0 = int(round(hx + (KX - hx) * t))
            _stamp(buf, [NEAR_THIGH], x0, y)
        _stamp(buf, knee, KX, KY)
        # 5) 仕上げ
        cleanup(buf)
        m = buf[:, :, 3] > 0
        ys, xs = np.nonzero(m)
        Y = ys + oy; X = xs + ox
        H, W, _ = canvas.shape
        ok = (X >= 0) & (X < W) & (Y >= 0) & (Y < H)
        canvas[Y[ok], X[ok]] = buf[ys[ok], xs[ok]]
        return name


def _knee_angle(J):
    a = J['knee'] - J['hip']; b = J['ankle'] - J['knee']
    c = (a @ b) / max(1e-6, np.hypot(*a) * np.hypot(*b))
    return math.degrees(math.acos(max(-1, min(1, c))))


def cleanup(buf):
    """孤立画素の除去と 1px の穴埋め (手描きのドット絵の清書に相当する自動処理)"""
    a = buf[:, :, 3] > 0
    H, W = a.shape
    pad = np.pad(a, 1)
    n4 = pad[:-2, 1:-1].astype(int) + pad[2:, 1:-1] + pad[1:-1, :-2] + pad[1:-1, 2:]
    lone = a & (n4 == 0)
    buf[lone] = 0
    a = buf[:, :, 3] > 0
    pad = np.pad(a, 1)
    n4 = pad[:-2, 1:-1].astype(int) + pad[2:, 1:-1] + pad[1:-1, :-2] + pad[1:-1, 2:]
    hole = (~a) & (n4 >= 3)
    for y, x in zip(*np.nonzero(hole)):
        # 隣の画素のうち暗い方で埋める
        cand = [buf[yy, xx] for yy, xx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)) if 0 <= yy < H and 0 <= xx < W and buf[yy, xx, 3]]
        buf[y, x] = min(cand, key=lambda c: int(c[0]) + int(c[1]) + int(c[2]))


class FarLegPainter:
    """奥の脚 (剣側)。大部分が手前の脚と剣に隠れるため、元絵のブーツを角度別に回した下書きを
    清書 (パレット吸着・孤立画素除去) して使い、下腿は 1 行ずつ描き直す"""
    def __init__(self, layer, ysign):
        from rig import Layer, render_layer, R as Rm
        self.layer = layer; self.ysign = ysign
        src = layer.rgba
        self.boot_src = src.copy(); self.boot_src[:ANKLE_ROW] = 0
        ys, xs = np.nonzero(self.boot_src[:, :, 3])
        self.bx0, self.bx1 = xs.min(), xs.max()
        t0 = np.nonzero(self.boot_src[ANKLE_ROW, :, 3])[0]
        self.cuff_cx = (t0.min() + t0.max()) / 2
        s0 = np.nonzero(self.boot_src[SOLE_ROW, :, 3])[0]
        self.sole_cx = (s0.min() + s0.max()) / 2; self.sole_x0 = s0.min()
        self.pal = np.unique(src[src[:, :, 3] > 0][:, :3], axis=0).astype(int)
        self.cache = {}
        self._Layer, self._render, self._R = Layer, render_layer, Rm
        # 元絵のパーツ (行): 大腿 / 膝 / 下腿
        rows = np.nonzero(src[:, :, 3].any(1))[0]
        self.top = rows.min()

    def boot(self, th):
        """足の角度 (5° 単位に丸め) ごとのブーツの下書き → 清書"""
        q = int(round(th / 6.0)) * 6
        if q in self.cache: return self.cache[q]
        lay = self._Layer('b', self.boot_src, (0, 0))
        # 奥の脚のつま先は画面左を向いているので、踵 (右) を中心に回す/母指球 (左寄り) を中心に回す
        if q > 0: px, py, ang = self.bx0 + 2.5, 60, q * 0.6
        else: px, py, ang = self.bx1 - 0.5, 60, q * 0.6
        c = np.zeros_like(self.boot_src)
        self._render(c, lay, self._R(ang, px, py))
        # パレット吸着
        m = c[:, :, 3] > 0
        cols = c[m][:, :3].astype(int)
        d = ((cols[:, None, :] - self.pal[None]) ** 2).sum(-1)
        c[m, :3] = self.pal[d.argmin(1)]
        c[m, 3] = 255
        cleanup(c)
        self.cache[q] = c
        return c

    def draw(self, canvas, J, ox, oy):
        P, R = leg_native(self.layer, J, self.ysign)
        src = self.layer.rgba
        buf = np.zeros_like(canvas)
        th = J['theta']
        c = J['contact']
        # 接地中で足裏が平ら (踵接地・足裏全体) のときは元絵のブーツをそのまま使い、踵の投影位置に合わせる。
        # 蹴り出し・空中だけ角度別の下書きを使う
        b = self.boot(0.0 if c in ('heel', 'flat') else th)
        ys, xs = np.nonzero(b[:, :, 3])
        if c in ('heel', 'flat'):
            adx = int(round(P['heel'][0] + FX * HEEL - R['ankle'][0]))
            dy = int(math.floor(P['heel'][1] + 1e-6)) - ys.max()
        elif c == 'toe':
            bot = ys.max(); bx = np.nonzero(b[bot, :, 3])[0]
            adx = int(round(P['ball'][0] - FX * BALL - R['ankle'][0] + self.sole_x0 - bx.min()))   # つま先側 (左端) を固定
            dy = int(math.floor(P['ball'][1] + 1e-6)) - bot
        else:
            ay = int(round(P['ankle'][1])); adx = int(round(P['ankle'][0] - R['ankle'][0]))
            dy = ay - ANKLE_ROW
            tr = ys.min(); txs = np.nonzero(b[tr, :, 3])[0]
            adx += int(round(self.cuff_cx - (txs.min() + txs.max()) / 2))
        for y, x in zip(ys, xs): _put(buf, x + adx, y + dy, b[y, x])
        boot_top = ys.min() + dy
        # 膝 (元絵の 52 行) と下腿 (53..55 行) を描き直す
        ky = int(round(P['knee'][1] - 0.5)); kdx = int(round(P['knee'][0] - R['knee'][0]))
        ky = min(ky, boot_top - 2)
        bent = _knee_angle(J) > 28
        def row(r, y, dx):
            xs_ = np.nonzero(src[r, :, 3])[0]
            for x in xs_: _put(buf, x + dx, y, src[r, x])
        # 下腿: 中央の行 (54) を膝→足首の線に沿って押し、上端 (53)・下端 (55) の行を両端に置く
        n = max(2, int(abs(adx - kdx) + abs(boot_top - ky)) * 2)
        for i in range(n + 1):
            t = i / n
            row(KNEE_ROW + 2, int(round(ky + 1 + (boot_top - 1 - ky - 1) * t)), int(round(kdx + (adx - kdx) * t)))
        row(KNEE_ROW + 1, ky + 1, kdx)
        row(KNEE_ROW + 3, max(ky + 1, boot_top - 1), adx)
        for y, x in zip(ys, xs): _put(buf, x + adx, y + dy, b[y, x])
        # 大腿
        hy = int(round(P['hip'][1])); hdx = int(round(P['hip'][0] - R['hip'][0]))
        th_rows = list(range(self.top, KNEE_ROW))
        span = list(range(hy + (self.top - 47), ky))
        for i, y in enumerate(span):
            t = i / max(1, len(span) - 1)
            r = th_rows[min(len(th_rows) - 1, int(round(t * (len(th_rows) - 1))))]
            row(r, y, int(round(hdx + (kdx - hdx) * t)))
        row(KNEE_ROW, ky, kdx + (1 if bent else 0))
        cleanup(buf)
        m = buf[:, :, 3] > 0
        ys, xs = np.nonzero(m)
        Y = ys + oy; X = xs + ox
        H, W, _ = canvas.shape
        ok = (X >= 0) & (X < W) & (Y >= 0) & (Y < H)
        canvas[Y[ok], X[ok]] = buf[ys[ok], xs[ok]]
