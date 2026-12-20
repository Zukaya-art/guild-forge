"""開発用: 方式ごとの歩行を拡大して並べる  python3 dev.py out.png [view,...] [scale]"""
import sys, os
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.path.insert(0, os.path.dirname(HERE))
import numpy as np
from PIL import Image, ImageDraw
from export import restore
from parts import label_map
from layers import build, reconcile
from anim import compose, make_faces, CW, CH, OX, OY
from views import make_views

_cache = {}
def views():
    if 'V' not in _cache:
        _, _, _, _, q, alpha, _ = restore()
        L = label_map(alpha); layers, base = build(q, alpha, L); assert reconcile(layers, base) == 0
        _cache['V'] = make_views(layers, make_faces(layers))
    return _cache['V']

def sheet(rows, scale=4, crop=(20, 30, 110, 86), labels=None):
    x0, y0, x1, y1 = crop; w, h = (x1 - x0) * scale, (y1 - y0) * scale
    n = max(len(r) for r in rows)
    out = Image.new('RGBA', (n * w, len(rows) * h), (64, 92, 64, 255))
    d = ImageDraw.Draw(out)
    for j, r in enumerate(rows):
        for i, fr in enumerate(r):
            im = Image.fromarray(fr[y0:y1, x0:x1], 'RGBA').resize((w, h), Image.NEAREST)
            out.alpha_composite(im, (i * w, j * h))
            d.line([(i * w, j * h + (60 + OY - y0 + 1) * scale), ((i + 1) * w, j * h + (60 + OY - y0 + 1) * scale)], fill=(30, 50, 30, 255))
            d.text((i * w + 3, j * h + 2), str(i), fill=(255, 255, 255, 255))
    return out

def grid(frames, cols=6, scale=6, crop=(36, 40, 96, 84)):
    rows = [frames[i:i + cols] for i in range(0, len(frames), cols)]
    return sheet(rows, scale, crop)

from legs import leg_native
def overlay(img_rgba, view, skel, scale, crop, mirror_w=128):
    """拡大済み PIL 画像 (1 コマ) に骨格・接地点・重心を描く"""
    from gait import K
    d = ImageDraw.Draw(img_rgba)
    x0, y0 = crop[0], crop[1]
    front = view['faces'].get('hurt') is not view['faces'].get('normal')
    ys = 1 if front else -1
    def S(p):
        x, y = p[0] + OX, p[1] + OY
        if view['mirror']: x = mirror_w - x
        return ((x - x0) * scale, (y - y0) * scale)
    cols = {'leg_f': (80, 220, 255, 255), 'leg_b': (255, 150, 60, 255)}
    for name in ('leg_b', 'leg_f'):
        J = skel['legs'][name]; P, R = leg_native(view['layers'][name], J, ys)
        pts = [S(P['hip']), S(P['knee']), S(P['ankle']), S(P['ball'])]
        d.line(pts, fill=cols[name], width=max(1, scale // 3))
        for q in pts[:3]: d.ellipse([q[0] - 3, q[1] - 3, q[0] + 3, q[1] + 3], outline=cols[name])
        if J['contact'] != 'air':
            pv = P['heel'] if J['contact'] in ('heel', 'flat') else P['ball']
            g = S((pv[0], 60 + (pv[1] - 60) * 0 + 0.0))
            d.rectangle([g[0] - 4, g[1] - 2, g[0] + 4, g[1] + 2], fill=(255, 60, 60, 255))
    hipc = (np.array(S(leg_native(view['layers']['leg_b'], skel['legs']['leg_b'], ys)[0]['hip'])) + np.array(S(leg_native(view['layers']['leg_f'], skel['legs']['leg_f'], ys)[0]['hip']))) / 2
    com = (hipc[0], hipc[1] - 6 * scale)
    d.ellipse([com[0] - 5, com[1] - 5, com[0] + 5, com[1] + 5], fill=(255, 255, 0, 255))
    d.line([com, (com[0], (60 + OY - y0 + 1) * scale)], fill=(255, 255, 0, 160), width=1)
    return img_rgba
