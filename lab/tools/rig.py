"""1枚絵から作ったパーツレイヤーを骨格(リグ)で動かし、ドット絵として再合成する。

- 平行移動は整数ピクセルで行い、画素をそのまま保つ
- 回転・変形は RotSprite 方式 (Scale2x を3回で8倍拡大 → 逆写像で最近傍サンプリング)
  により、ドットの塊を崩さずに回す
"""
import numpy as np
from PIL import Image, ImageDraw

def hx(s):
    s = s.lstrip('#'); return np.array([int(s[i:i+2], 16) for i in (0, 2, 4)] + [255], np.uint8)

# ---------- Scale2x (EPX) ----------
def scale2x(img):
    H, W, _ = img.shape
    p = img.view(np.uint32).reshape(H, W)
    pad = np.pad(p, 1, mode='edge')
    A = pad[:-2, 1:-1]; B = pad[1:-1, 2:]; C = pad[1:-1, :-2]; D = pad[2:, 1:-1]; E = p
    e0 = np.where((C == A) & (C != D) & (A != B), A, E)
    e1 = np.where((A == B) & (A != C) & (B != D), B, E)
    e2 = np.where((D == C) & (D != B) & (C != A), C, E)
    e3 = np.where((B == D) & (B != A) & (D != C), D, E)
    out = np.empty((H * 2, W * 2), np.uint32)
    out[0::2, 0::2] = e0; out[0::2, 1::2] = e1; out[1::2, 0::2] = e2; out[1::2, 1::2] = e3
    return out.view(np.uint8).reshape(H * 2, W * 2, 4)

def upscale8(img):
    return scale2x(scale2x(scale2x(img)))

# ---------- 行列 ----------
def T(dx, dy):
    return np.array([[1, 0, dx], [0, 1, dy], [0, 0, 1]], float)

def R(deg, px, py):
    a = np.deg2rad(deg); c, s = np.cos(a), np.sin(a)
    return T(px, py) @ np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]]) @ T(-px, -py)

class Layer:
    def __init__(self, name, rgba, pivot, parent=None):
        self.name = name; self.rgba = rgba; self.pivot = pivot; self.parent = parent
        self.offset = (0, 0)  # 視点ごとの取り付け位置のずれ (チェーンの根元だけに付ける)
        self._up = None
    @property
    def up(self):
        if self._up is None: self._up = upscale8(self.rgba)
        return self._up

def render_layer(canvas, layer, M, warp=None, ox=0, oy=0):
    """layer を行列 M (ネイティブ座標→キャンバス座標) で canvas に描く。
    warp: ローカル座標での非線形変形の逆関数 f(x, y) -> (x, y) (配列対応)"""
    H, W, _ = canvas.shape
    src = layer.rgba; sh, sw, _ = src.shape
    is_int = warp is None and np.allclose(M[:2, :2], np.eye(2)) and np.allclose(M[:2, 2], np.round(M[:2, 2]))
    if is_int:
        dx, dy = int(round(M[0, 2])), int(round(M[1, 2]))
        ys, xs = np.nonzero(src[:, :, 3])
        X = xs + dx; Y = ys + dy
        ok = (X >= 0) & (X < W) & (Y >= 0) & (Y < H)
        canvas[Y[ok], X[ok]] = src[ys[ok], xs[ok]]
        return
    inv = np.linalg.inv(M)
    # 対象範囲 (変換後のバウンディングボックス)
    ys, xs = np.nonzero(src[:, :, 3])
    if len(xs) == 0: return
    corners = np.array([[xs.min() - 2, ys.min() - 2, 1], [xs.max() + 3, ys.min() - 2, 1], [xs.min() - 2, ys.max() + 3, 1], [xs.max() + 3, ys.max() + 3, 1]], float).T
    cc = M @ corners
    pad = 4
    x0 = max(0, int(np.floor(cc[0].min())) - pad); x1 = min(W, int(np.ceil(cc[0].max())) + pad)
    y0 = max(0, int(np.floor(cc[1].min())) - pad); y1 = min(H, int(np.ceil(cc[1].max())) + pad)
    gy, gx = np.mgrid[y0:y1, x0:x1].astype(float)
    pts = np.stack([gx.ravel() + 0.5, gy.ravel() + 0.5, np.ones(gx.size)])
    s = inv @ pts
    sx, sy = s[0], s[1]
    if warp is not None: sx, sy = warp(sx, sy)
    up = layer.up
    ix = np.floor(sx * 8).astype(int); iy = np.floor(sy * 8).astype(int)
    ok = (ix >= 0) & (ix < sw * 8) & (iy >= 0) & (iy < sh * 8)
    col = np.zeros((gx.size, 4), np.uint8)
    col[ok] = up[iy[ok], ix[ok]]
    col = col.reshape(y1 - y0, x1 - x0, 4)
    m = col[:, :, 3] > 0
    canvas[y0:y1, x0:x1][m] = col[m]

# ---------- 変形 (逆写像) ----------
def leg_warp(top, bottom, foot_dx, lift):
    """脚: 腰(top)を固定し、足先を foot_dx だけずらし lift だけ持ち上げる (行ごとのシアー+圧縮)"""
    h = max(1, bottom - top)
    k = foot_dx / h
    sc = (h - lift) / h  # 縦の縮み
    def f(x, y):
        t = np.clip((y - top) / (h * sc), 0, None)
        yy = np.where(y > top, top + (y - top) / sc, y)
        xx = np.where(y > top, x - foot_dx * np.clip(t, 0, 1), x)
        return xx, yy
    return f

def shear_warp(top, k):
    def f(x, y):
        return np.where(y > top, x - k * (y - top), x), y
    return f

def row_warp(rgba, top, bottom, dx, lift=0, curve=1.0, stretch=0):
    """行単位のずらし (画素を一切再サンプリングしない)。
    top 行を固定し bottom 行で dx ずれるように各行を整数シフト。lift>0 なら中間(膝)の行を間引いて持ち上げる。"""
    H, W, _ = rgba.shape
    out = np.zeros_like(rgba)
    h = max(1, bottom - top)
    rows = list(range(H))
    if stretch > 0:
        # 膝の行を複製して脚を伸ばす (足が手前=画面下に出る)
        mid = top + h // 2
        src = []
        for y in range(top, H):
            src.append(y)
            if mid - stretch // 2 <= y < mid - stretch // 2 + stretch: src.append(y)
        out2 = np.zeros_like(rgba); out2[:top] = rgba[:top]
        for i, y in enumerate(src):
            if top + i < H: out2[top + i] = rgba[y]
        rgba = out2; h = h + stretch
        mapping = {y: y for y in range(top, H)}
    elif lift > 0:
        mid = top + h // 2
        drop = set(mid + i - lift // 2 for i in range(lift))
        kept = [y for y in range(top, H) if y not in drop]
        mapping = {y: top + i for i, y in enumerate(kept)}
    else:
        mapping = {y: y for y in range(top, H)}
    for y in range(H):
        if y < top:
            out[y] = rgba[y]; continue
        if y not in mapping: continue
        ny = mapping[y]
        t = min(1.0, (y - top) / h) ** curve
        s = int(round(dx * t))
        row = rgba[y]
        if s > 0: out[ny, s:] = np.where(out[ny, s:, 3:4] > 0, out[ny, s:], row[:W - s])
        elif s < 0: out[ny, :W + s] = row[-s:]
        else: out[ny] = row
    return out
