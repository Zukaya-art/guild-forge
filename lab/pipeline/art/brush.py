"""検証用原画を描くための筆 (NumPy + PIL)。
パイプライン本体 (lab/pipeline/core) とは独立: 出力するのは「背景つきの 1 枚絵 PNG」だけで、パーツ情報は渡さない。
(どの画素がどのパーツかは truth/ に別に保存するが、使うのは分割精度の採点だけ)"""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
SS = 8

def hx(s): s = s.lstrip('#'); return tuple(int(s[i:i + 2], 16) for i in (0, 2, 4))

def spline(pts, closed=True, n=8):
    P = np.array(pts, float); m = len(P); out = []
    for i in range(m if closed else m - 1):
        g = (lambda k: P[k % m]) if closed else (lambda k: P[min(max(k, 0), m - 1)])
        a, b, c, d = g(i - 1), g(i), g(i + 1), g(i + 2)
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t ** 3))
    if not closed: out.append(P[-1])
    return out

class Art:
    def __init__(s, w, h):
        s.w, s.h = w, h
        s.rgb = np.zeros((h, w, 3), np.uint8); s.a = np.zeros((h, w), bool); s.part = np.full((h, w), '', dtype=object)
    def mask(s, pts, smooth=True):
        q = spline(pts) if smooth else pts
        im = Image.new('L', (s.w * SS, s.h * SS), 0)
        ImageDraw.Draw(im).polygon([(float(x) * SS, float(y) * SS) for x, y in q], fill=255)
        return im
    def put(s, m, cols, part):
        s.rgb[m] = cols[m] if isinstance(cols, np.ndarray) else cols; s.a |= m; s.part[m] = part
    def blob(s, part, pts, ramp, r=3, smooth=True, line=True, tone=0.0, grad=0.0, flat=.5, clip=None):
        """丸みのある面。ramp: 暗い順の色 (先頭 = 輪郭線)。r: 丸みの幅 (px)"""
        im = s.mask(pts, smooth); R = [hx(c) for c in ramp]
        cov = np.asarray(im.resize((s.w, s.h), Image.BOX), float) / 255; m = cov > .5
        if clip is not None: m &= clip
        h = np.asarray(im.filter(ImageFilter.GaussianBlur(r * SS / 1.6)).resize((s.w, s.h), Image.BOX), float) / 255 * r * 1.5
        gy, gx = np.gradient(h); nz = flat; L = np.sqrt(gx ** 2 + gy ** 2 + nz ** 2)
        lit = (gx * .50 + gy * .72 + nz * .48) / L          # 左上から光
        ys = np.arange(s.h)[:, None]; yy = np.nonzero(m)[0]
        if len(yy) == 0: return m
        t = (ys - yy.min()) / max(1, yy.max() - yy.min()) - .5
        v = np.clip(.47 + lit * .62 + tone - grad * t, 0, .999)
        k = 1 + np.floor(v * (len(R) - 1)).astype(int); k = np.clip(k, 1, len(R) - 1)
        cols = np.array(R, np.uint8)[k]
        if line:
            p = np.pad(m, 1); e = m & ~(p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:])
            cols[e] = R[0]
        s.put(m, cols, part); return m
    def poly(s, part, pts, ramp, **k): return s.blob(part, pts, ramp, smooth=False, **k)
    def line(s, part, pts, col, w=1.0, smooth=True, clip=None):
        q = spline(pts, False) if smooth and len(pts) > 2 else pts
        im = Image.new('L', (s.w * SS, s.h * SS), 0)
        ImageDraw.Draw(im).line([(float(x) * SS, float(y) * SS) for x, y in q], fill=255, width=max(1, int(w * SS)), joint='curve')
        m = np.asarray(im.resize((s.w, s.h), Image.BOX), float) / 255 > .42
        if clip is not None: m &= clip
        s.put(m, hx(col), part); return m
    def dots(s, part, pts, col):
        for x, y in pts:
            if 0 <= x < s.w and 0 <= y < s.h: s.rgb[y, x] = hx(col); s.a[y, x] = True; s.part[y, x] = part
    def stamp(s, part, x, y, rows, pal):
        for j, r in enumerate(rows):
            for i, c in enumerate(r):
                if c in pal: s.dots(part, [(x + i, y + j)], pal[c])
    def outline(s, col):
        """全体の外周を暗い線で締める (透明側へ 1px)"""
        a = np.pad(s.a, 1); e = (a[:-2, 1:-1] | a[2:, 1:-1] | a[1:-1, :-2] | a[1:-1, 2:]) & ~s.a
        nb = np.full((s.h, s.w), '', dtype=object)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            q = np.roll(np.roll(s.part, dy, 0), dx, 1); nb = np.where((nb == '') & (q != ''), q, nb)
        s.rgb[e] = hx(col); s.a |= e; s.part[e] = nb[e]
    def rgba(s): return np.dstack([s.rgb, s.a.astype(np.uint8) * 255])

def deliver(art, path, scale, bg, seed, truth=None):
    """納品用の 1 枚絵にする: 整数でない倍率の拡大・縁のにじみ・背景のむら・圧縮ノイズ。透明情報は残さない"""
    rng = np.random.default_rng(seed); w, h = art.w, art.h; pad = 5
    base = np.zeros((h + 2 * pad, w + 2 * pad, 3), float); base[:] = hx(bg)
    base[pad:pad + h, pad:pad + w][art.a] = art.rgb[art.a]
    W, H = int(round((w + 2 * pad) * scale)), int(round((h + 2 * pad) * scale))
    big = Image.fromarray(base.astype(np.uint8)).resize((W * 3, H * 3), Image.NEAREST).resize((W, H), Image.BOX).filter(ImageFilter.GaussianBlur(.6))
    x = np.asarray(big, float); yy, xx = np.mgrid[0:H, 0:W]
    x = x * (1 - .05 * (((xx / W - .5) ** 2 + (yy / H - .5) ** 2) * 2))[..., None] + rng.normal(0, 1.6, (H, W, 1))
    Image.fromarray(np.clip(x, 0, 255).astype(np.uint8)).save(path, optimize=True)
