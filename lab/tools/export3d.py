"""3D検証用の4方向スプライトアトラスを書き出す:  python3 lab/tools/export3d.py
出力: lab/hd2d/assets/{warrior,knight}.png, sprites.json, 確認用シート
"""
import json, os, sys, colorsys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from export import restore
from parts import label_map
from layers import build, reconcile
from anim import compose, make_faces, CW, CH, OX, OY
from views import make_views
from motion import build_anims, WALK_MS, STRIDE, FWD

OUT = os.path.normpath(os.path.join(HERE, '..', 'hd2d', 'assets'))
VIEWS = ['fr', 'fl', 'br', 'bl']
ANIMS = ['idle', 'walk', 'walk_old', 'attack', 'hurt', 'ko']

def _hsv_map(rgba, fn):
    out = rgba.copy()
    a = out[:, :, 3] > 0
    ys, xs = np.nonzero(a)
    for y, x in zip(ys, xs):
        r, g, b = out[y, x, :3] / 255
        h, s_, v = colorsys.rgb_to_hsv(r, g, b)
        c = fn(h * 360, s_, v, y)
        if c is not None:
            out[y, x, :3] = (np.clip(np.array(colorsys.hsv_to_rgb(*c)), 0, 1) * 255).round()
    return out

def knight_rule(part):
    """パーツごとの色の差し替え規則 (敵「黒騎士」)"""
    def armor(deg, s, v, y):
        if s < 0.22 and v > 0.22: return (0.75, 0.2, v * 0.6)          # 銀 → 黒鉄
        if 200 <= deg <= 250 and s > 0.25 and v > 0.35: return (0.99, min(1, s * 1.25), v)  # 青 → 深紅
        if 215 <= deg <= 300 and v <= 0.4: return (0.97, 0.5, v * 1.15)  # 紺 → 暗い赤
        return None
    def head(deg, s, v, y):
        if 5 <= deg <= 40 and s > 0.3 and (v < 0.7 or y < 16): return (0.62, 0.08, 0.5 + v * 0.55)  # 茶髪 → 銀髪
        return armor(deg, s, v, y)
    def shield(deg, s, v, y):
        if 200 <= deg <= 250 and s > 0.2: return (0.99, min(1, s * 1.3), v * 0.95)
        return None
    if part == 'head': return head
    if part == 'sword': return lambda *a: None
    if part == 'shield': return shield
    return armor

def recolor_views(V):
    from rig import Layer
    out = {}
    for k, d in V.items():
        ls = {}
        for n, l in d['layers'].items():
            nl = Layer(n, _hsv_map(l.rgba, knight_rule(n)), l.pivot); nl.offset = l.offset; ls[n] = nl
        fc = {}
        cache = {}
        for fk, f in d['faces'].items():
            if id(f) not in cache:
                cache[id(f)] = Layer('head', _hsv_map(f.rgba, knight_rule('head')), f.pivot)
            fc[fk] = cache[id(f)]
        out[k] = dict(d, layers=ls, faces=fc)
    return out

def render_atlas(V, meta=None):
    cols = 8
    rows = []
    ax, ay = OX + 34.5, OY + 61.5
    for v in VIEWS:
        d = V[v]
        anims = build_anims(d)
        if meta is not None:
            meta['anchor'][v] = [CW - ax if d['mirror'] else ax, ay]
            meta['rows'][v] = {}
        for name in ANIMS:
            fr = anims[name]['frames']
            row = np.zeros((CH, CW * cols, 4), np.uint8)
            for i, (p, ms) in enumerate(fr):
                row[:, i * CW:(i + 1) * CW] = compose(d['layers'], p, d['faces'], d['order'], d['mirror'])
            if meta is not None:
                meta['rows'][v][name] = len(rows)
                meta['anims'][name] = {'frames': len(fr), 'durations': [ms for _, ms in fr], 'loop': anims[name]['loop']}
            rows.append(row)
    return np.concatenate(rows, 0)

def main():
    os.makedirs(OUT, exist_ok=True)
    _, _, _, _, q, alpha, _ = restore()
    L = label_map(alpha)
    layers, base = build(q, alpha, L)
    assert reconcile(layers, base) == 0
    faces = make_faces(layers)
    V = make_views(layers, faces)
    meta = {'frameWidth': CW, 'frameHeight': CH, 'cols': 8, 'views': VIEWS, 'anims': {}, 'rows': {}, 'anchor': {},
            'walk': {'frameMs': WALK_MS, 'stridePx': STRIDE * 2, 'stanceFrames': 4, 'screenDir': FWD}}
    atlas = render_atlas(V, meta)
    knight = render_atlas(recolor_views(V))
    Image.fromarray(atlas, 'RGBA').save(os.path.join(OUT, 'warrior.png'), optimize=True)
    Image.fromarray(knight, 'RGBA').save(os.path.join(OUT, 'knight.png'), optimize=True)
    with open(os.path.join(OUT, 'sprites.json'), 'w') as f: json.dump(meta, f, ensure_ascii=False, indent=1)
    # 確認用: 4方向の待機1コマ目を並べたもの
    sheet = np.concatenate([a[meta['rows'][v]['idle'] * CH:(meta['rows'][v]['idle'] + 1) * CH, :CW] for a in (atlas, knight) for v in VIEWS], 1)
    Image.fromarray(sheet, 'RGBA').resize((CW * 8 * 2, CH * 2), Image.NEAREST).save(os.path.join(OUT, 'views_x2.png'))
    print('atlas', atlas.shape)

if __name__ == '__main__':
    main()
