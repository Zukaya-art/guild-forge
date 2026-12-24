"""リグ (4 方向 × 10 レイヤー) を、ブラウザ/Node/Godot で読める 1 つの JSON に書き出す (Vol.3.1)。
    python3 lab/tools/natural/export_rig.py   → lab/armed/assets/rig.json
画素は共通パレットの番号 (0 = 透明, 1 バイト/画素) を base64 にしたもの。元絵の画素はそのまま。"""
import base64, json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE); sys.path.insert(0, os.path.dirname(HERE))
import numpy as np
from dev import views
from rigprep import prep_view

def main():
    V = views(); pal = {(0, 0, 0, 0): 0}; out = {'size': [63, 63], 'canvas': [128, 88], 'origin': [32, 20], 'views': {}}
    def idx(c):
        c = tuple(int(x) for x in c)
        if c[3] == 0: c = (0, 0, 0, 0)
        return pal.setdefault(c, len(pal))
    for v in ('fr', 'fl', 'br', 'bl'):
        d = prep_view(V[v])
        front = d['faces'].get('hurt') is not d['faces'].get('normal')
        layers = {}
        for n, l in d['layers'].items():
            rgba = d['faces']['normal'].rgba if n == 'head' else l.rgba
            a = rgba[:, :, 3] > 0
            ys, xs = np.nonzero(a); x0, x1, y0, y1 = int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())
            data = bytes(idx(c) for row in rgba[y0:y1 + 1, x0:x1 + 1] for c in row)
            layers[n] = {'pivot': [float(q) for q in l.pivot], 'offset': [float(q) for q in l.offset],
                         'box': [x0, y0, x1 - x0 + 1, y1 - y0 + 1], 'px': base64.b64encode(data).decode()}
        out['views'][v] = {'order': d['order'], 'mirror': d['mirror'], 'front': front, 'armMirrored': d['arm'] == "A'", 'layers': layers}
    assert len(pal) < 256
    out['palette'] = ['#%02x%02x%02x%02x' % c for c in pal]
    p = os.path.normpath(os.path.join(HERE, '..', '..', 'armed', 'assets', 'rig.json'))
    with open(p, 'w') as f: json.dump(out, f, separators=(',', ':'))
    print(p, os.path.getsize(p), 'bytes, palette', len(pal))
main()
