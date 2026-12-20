"""Vol.3 Natural Character Motion: 方式 A/B/C の 4 方向アトラスと骨格データを書き出す。
    python3 lab/tools/natural/export_natural.py
出力 (lab/natural/assets/):
  A.png / B.png / C.png     4 方向 × 動作 のスプライトアトラス (1 コマ 128×88)
  natural.json              行の対応・コマ数・1 コマあたりの前進量・関節/重心/接地点 (コマごと)
  sheet_*.png               確認用シート (2 倍)
  metrics.json              自動計測 (足滑り・関節の分離・パレット外の色・ループのつながり)
"""
import json, os, sys, math, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE); sys.path.insert(0, os.path.dirname(HERE))
import numpy as np
from PIL import Image, ImageDraw
from dev import views
from anim import compose, CW, CH, OX, OY
from motion import build_anims, _foot, STRIDE, WALK_MS
from rigprep import prep_view
from legs import leg_native
import gait as G
import transitions as T
import poseB, poseC
import course as CO

OUT = os.path.normpath(os.path.join(HERE, '..', '..', 'natural', 'assets'))
VIEWS = ['fr', 'fl', 'br', 'bl']
SCREEN_PER_WORLD = math.hypot(G.FX, G.FY)     # 前方 1 ワールド px の画面上の長さ (0.815)
ANCHOR = (OX + 34.5, OY + 61.5)


def seqs():
    return {'idle': T.Idle(), 'walk': G.WALK, 'run': G.RUN, 'start': T.Start(), 'stop': T.Stop(),
            'stairs_up': CO.STAIRS_UP_COURSE, 'stairs_down': CO.STAIRS_DOWN_COURSE}


def _front(view): return view['faces'].get('hurt') is not view['faces'].get('normal')


def _canvas_pt(p, mirror, dy=0.0):
    x, y = p[0] + OX, p[1] + OY + dy
    return [round(CW - x if mirror else x, 2), round(y, 2)]


def skel_meta(view, s):
    """骨格 1 コマ分をスプライト座標 (128×88 のキャンバス, 左上原点) に変換"""
    ys = 1 if _front(view) else -1
    out = {'legs': {}}
    hips = []
    for name in ('leg_b', 'leg_f'):
        J = s['legs'][name]
        P, _ = leg_native(view['layers'][name], J, ys)
        c = J['contact']
        pt = None
        if c != 'air':
            q = P['heel'] if c in ('heel', 'flat') else P['ball']
            pt = _canvas_pt(q, view['mirror'])
        piv = J.get('pivot')
        out['legs'][name] = {
            'hip': _canvas_pt(P['hip'], view['mirror']), 'knee': _canvas_pt(P['knee'], view['mirror']),
            'ankle': _canvas_pt(P['ankle'], view['mirror']), 'toe': _canvas_pt(P['ball'], view['mirror']),
            'contact': c, 'cpt': pt,
            # 接地点の骨盤からの前方距離 (ワールド px)。足滑りの判定と 3D の足跡に使う
            's': None if piv is None else round(float(piv[0]), 3),
        }
        hips.append(P['hip'])
    hc = (hips[0] + hips[1]) / 2
    bob = G.K * s['drop']
    # 重心: 骨盤より少し上 (胴・頭・装備の重さ)。前傾ぶん前へ
    com = hc + np.array([G.FX * s.get('lean', 0) * 0.5, -5.5])
    out['com'] = _canvas_pt(com, view['mirror'])
    out['bob'] = round(bob, 2)
    return out


def a_meta(view, f, ysign):
    """方式A (Vol.2 の改良歩行) の足の位置: motion._foot から"""
    out = {'legs': {}}
    rest = {'leg_f': (43.0, 59.5), 'leg_b': (25.0, 59.5)}
    if not _front(view): rest = {'leg_f': (63 - 25.0, 59.5), 'leg_b': (63 - 43.0, 59.5)}
    for name, k in (('leg_f', f % 8), ('leg_b', (f + 4) % 8)):
        d, lift = _foot(k)
        x = rest[name][0] + d * 0.87; y = rest[name][1] + d * 0.5 * ysign - lift
        c = 'flat' if k < 4 else 'air'
        out['legs'][name] = {'contact': c, 'cpt': _canvas_pt((x, y), view['mirror']) if c != 'air' else None,
                             's': round(d / SCREEN_PER_WORLD, 3) if c != 'air' else None,
                             'ankle': _canvas_pt((x, y - 3), view['mirror'])}
    return out


LEGONLY = {}
def m_key(m): return m
def _only(p, leg, view):
    q = dict(p); q['hide'] = {n: True for n in view['layers'] if n != leg}; return q


def toe_dir(layer):
    a = layer.rgba[:, :, 3] > 0
    s = np.nonzero(a[59])[0]; c = np.nonzero(a[56])[0]
    return 1 if (s.min() + s.max()) / 2 >= (c.min() + c.max()) / 2 else -1


def _contact_mask(img):
    a = img[:, :, 3] > 0
    ys = np.nonzero(a.any(1))[0]; yb = ys.max()
    m = np.zeros_like(a); m[yb - 2:yb + 1] = a[yb - 2:yb + 1]
    return m


def _best_shift(m0, m1, R=4):
    best = (-1, 0, 0)
    for dy in range(-R, R + 1):
        for dx in range(-R, R + 1):
            sh = np.roll(np.roll(m1, dy, 0), dx, 1)
            ov = int((sh & m0).sum())
            score = ov - 0.01 * (abs(dx) + abs(dy))
            if score > best[0]: best = (score, dx, dy)
    return best[1], best[2]


def pixel_slide(meta, method, anim, view, mirror, front, layers=None):
    """画素での足滑り: 脚だけを描いた画像で接地中の足裏付近 (最下 3 行) の形を取り出し、
    骨盤の画面移動ぶんを戻したうえで、立脚の最初のコマと最もよく重なるずらし量を探す。
    そのずらし量の最大値 (画面 px) = 足が地面に対して動いた量。形が変わっても (踵が上がる等) 重なりで追える"""
    info = meta['anims'][anim]; sk = info['skel'][view]
    if not info.get('adv'): return None
    N = info['frames']; adv = info['adv']
    cum = np.concatenate([[0], np.cumsum(adv)])
    sx = G.FX * (-1 if mirror else 1); sy = G.FY * (1 if front else -1)
    slope = info.get('slope', 0.0) or 0.0
    worst = 0.0
    for leg in ('leg_f', 'leg_b'):
        imgs = LEGONLY[(method, view, anim)][leg]
        run = []
        def flush():
            nonlocal worst
            if len(run) < 2: return
            L, Rr, Y = [], [], []
            for r, m, _, ry in run:
                ys = np.nonzero(m.any(1))[0]; yb = ys.max(); xs = np.nonzero(m[yb])[0]
                L.append(xs.min() + r * sx); Rr.append(xs.max() + r * sx); Y.append(yb + r * sy - G.K * ry)
            # 支点側の端 (踵接地なら踵側、蹴り出しならつま先側) は動かないはずなので、動きの小さい方の端で判定
            d = min(max(L) - min(L), max(Rr) - min(Rr))
            worst = max(worst, d, max(Y) - min(Y))
        course = info.get('course')
        for k in range(2 * N if info['loop'] else N):
            i = k % N; c = sk[i]['legs'][leg]['contact']
            grp = 'toe' if c == 'toe' else 'heel'
            if run and c != 'air' and run[-1][2] != grp: flush(); run = []
            if c != 'air':
                rr = cum[i] + cum[-1] * (k // N)
                run.append((rr, _contact_mask(imgs[i]), grp, course['rootY'][i] if course else slope * rr))
            else:
                flush(); run = []
        flush()
    return round(float(worst), 2)


def render_method(method, V):
    """戻り値: (atlas ndarray, meta dict, frames dict[view][anim] = [canvas])"""
    meta = {'rows': {}, 'anims': {}}
    rows = []; frames = {}
    cols = 12
    for v in VIEWS:
        d0 = V[v]; frames[v] = {}; meta['rows'][v] = {}
        if method == 'A':
            an = build_anims(d0)
            ys = 1 if _front(d0) else -1
            for name in ('idle', 'walk'):
                fr = an[name]['frames']
                imgs = [compose(d0['layers'], p, d0['faces'], d0['order'], d0['mirror']) for p, _ in fr]
                frames[v][name] = imgs
                LEGONLY[(m_key(method), v, name)] = {leg: [compose(d0['layers'], _only(p, leg, d0), d0['faces'], d0['order'], d0['mirror']) for p, _ in fr] for leg in ('leg_f', 'leg_b')}
                sk = [a_meta(d0, i, ys) if name == 'walk' else None for i in range(len(fr))]
                meta['anims'].setdefault(name, {'frames': len(fr), 'durations': [ms for _, ms in fr], 'loop': True,
                                                'adv': [round(2.5 / SCREEN_PER_WORLD, 4)] * len(fr) if name == 'walk' else None,
                                                'skel': {}})
                meta['anims'][name]['skel'][v] = sk
                meta['rows'][v][name] = len(rows)
                row = np.zeros((CH, CW * cols, 4), np.uint8)
                for i, im in enumerate(imgs): row[:, i * CW:(i + 1) * CW] = im
                rows.append(row)
            continue
        d = prep_view(d0)
        for name, g in seqs().items():
            if method == 'B':
                pf = poseB.pose_frames(g, d)
                imgs = [compose(d['layers'], p, d['faces'], d['order'], d['mirror']) for p, _ in pf]
                LEGONLY[(method, v, name)] = {leg: [compose(d['layers'], _only(p, leg, d), d['faces'], d['order'], d['mirror']) for p, _ in pf] for leg in ('leg_f', 'leg_b')}
            else:
                pf = poseC.pose_frames(g, d)
                imgs = [poseC.compose_frame(compose, d, p) for p, _ in pf]
                LEGONLY[(method, v, name)] = {leg: [poseC.compose_frame(compose, d, _only(p, leg, d)) for p, _ in pf] for leg in ('leg_f', 'leg_b')}
            frames[v][name] = imgs
            loop = getattr(g, 'loop', True)
            if name not in meta['anims']:
                if name in ('idle',):
                    dur = [170] * g.N; adv = None
                else:
                    adv = [round(g.D / g.N, 4)] * g.N
                    dur = None
                info = {'frames': g.N, 'durations': dur, 'loop': loop, 'adv': adv, 'skel': {}}
                if name in ('start', 'stop'):
                    rs = [float(s['root_s']) for _, s in pf]
                    end = T.Start().root_end if name == 'start' else T.Stop().root_end
                    info['rootS'] = [round(x, 3) for x in rs] + [round(end, 3)]
                    info['adv'] = [round(b - a, 4) for a, b in zip(info['rootS'][:-1], info['rootS'][1:])]
                if isinstance(g, CO.Course):
                    # 階段: 骨盤の位置でコマを選ぶ。x は階段タイルの手前の縁から (ワールド px)、高さは下の地面から
                    info['adv'] = [g.adv] * g.N
                    info['course'] = {'x0': round(g.x0, 3), 'x1': round(g.x1, 3), 'adv': g.adv,
                                      'rootY': [round(float(s['root_y']), 3) for _, s in pf]}
                    info['loop'] = False
                elif hasattr(g, 'hg0'):
                    info['cycle'] = g.D; info['hg0'] = round(g.hg0, 3); info['slope'] = getattr(g, 'slope', 0.0)
                meta['anims'][name] = info
            meta['anims'][name]['skel'][v] = [skel_meta(d, s) for _, s in pf]
            meta['rows'][v][name] = len(rows)
            # 12 コマを超える動作 (階段) は次の行へ折り返す: コマ i は (i % 12, 行 + i // 12)
            for r0 in range(0, len(imgs), cols):
                row = np.zeros((CH, CW * cols, 4), np.uint8)
                for i, im in enumerate(imgs[r0:r0 + cols]): row[:, i * CW:(i + 1) * CW] = im
                rows.append(row)
    return np.concatenate(rows, 0), meta, frames


# ---------------- 自動計測 ----------------
def palette_of(V):
    cols = set()
    for v in V.values():
        for l in list(v['layers'].values()) + list(v['faces'].values()):
            a = l.rgba; m = a[:, :, 3] > 0
            for c in a[m][:, :3]: cols.add(tuple(int(x) for x in c))
    return cols


def components(img, y0=OY + 44):
    """脚のあたり (画面下部) の不透明画素の連結成分数。脚が切れて浮いた画素があると増える"""
    a = img[y0:, :, 3] > 0
    H, W = a.shape; seen = np.zeros_like(a); n = 0; small = 0
    for y in range(H):
        for x in range(W):
            if a[y, x] and not seen[y, x]:
                n += 1; st = [(y, x)]; seen[y, x] = True; size = 0
                while st:
                    cy, cx = st.pop(); size += 1
                    for dy in (-1, 0, 1):
                        for dx in (-1, 0, 1):
                            ny, nx = cy + dy, cx + dx
                            if 0 <= ny < H and 0 <= nx < W and a[ny, nx] and not seen[ny, nx]:
                                seen[ny, nx] = True; st.append((ny, nx))
                if size <= 3: small += 1
    return n, small


def slide(meta, anim, view):
    """立脚中の接地点のワールド位置の変動 (px)。骨盤の前進量 adv を積算して接地点 s を足す"""
    info = meta['anims'][anim]; sk = info['skel'][view]
    if not info.get('adv'): return None
    N = info['frames']; adv = info['adv']
    root = np.concatenate([[0], np.cumsum(adv)])
    worst = 0.0
    for leg, grp in ((l, g) for l in ('leg_f', 'leg_b') for g in (('flat', 'heel'), ('toe',))):
        run = []
        for k in range(2 * N):      # 2 周して周期の境目もまたぐ
            i = k % N; sj = sk[i]['legs'][leg]
            r = root[i] + (root[-1] * (k // N))
            if sj['s'] is not None and sj['contact'] in grp:
                run.append(r + sj['s'])
            else:
                if len(run) > 1: worst = max(worst, max(run) - min(run))
                run = []
        if len(run) > 1: worst = max(worst, max(run) - min(run))
    return round(float(worst), 3)


def loop_jump(imgs):
    """ループのつなぎ目 (最後→最初) の差分と、通常のコマ間差分の平均の比"""
    def diff(a, b): return float((np.abs(a.astype(int) - b.astype(int)).sum(-1) > 0).sum())
    ds = [diff(imgs[i], imgs[i + 1]) for i in range(len(imgs) - 1)]
    return round(diff(imgs[-1], imgs[0]) / max(1.0, np.mean(ds)), 3)


def main():
    os.makedirs(OUT, exist_ok=True)
    t0 = time.time()
    V = views()
    pal = palette_of(V)
    allmeta = {'frameWidth': CW, 'frameHeight': CH, 'cols': 12, 'views': VIEWS, 'anchor': {},
               'screenPerWorld': SCREEN_PER_WORLD, 'methods': {}}
    for v in VIEWS: allmeta['anchor'][v] = [CW - ANCHOR[0] if V[v]['mirror'] else ANCHOR[0], ANCHOR[1]]
    metrics = {}
    timing = {}
    for m in ('A', 'B', 'C'):
        t1 = time.time()
        atlas, meta, frames = render_method(m, V)
        timing[m] = round(time.time() - t1, 2)
        Image.fromarray(atlas, 'RGBA').save(os.path.join(OUT, f'{m}.png'), optimize=True)
        allmeta['methods'][m] = meta
        mm = {}
        for v in VIEWS:
            for name, imgs in frames[v].items():
                key = f'{v}/{name}'
                cols = set()
                for im in imgs:
                    a = im[:, :, 3] > 0
                    for c in np.unique(im[a][:, :3], axis=0): cols.add(tuple(int(x) for x in c))
                comp = [components(im) for im in imgs]
                # 関節の破綻: 脚だけを描いた画像で、1 本の脚が 2 つ以上の塊に分かれていないか
                lo = LEGONLY.get((m, v, name), {})
                legc = [components(im, 0) for L in lo.values() for im in L]
                mm[key] = {
                    'frames': len(imgs),
                    'offPalette': len(cols - pal),
                    'maxComponents': max(c[0] for c in comp), 'strayBits': max(c[1] for c in comp),
                    'legPieces': max((c[0] for c in legc), default=None), 'legStray': max((c[1] for c in legc), default=None),
                    'slideModel': slide(meta, name, v) if name in ('walk', 'run', 'stairs_up', 'stairs_down') else None,
                    'slidePx': pixel_slide(meta, m, name, v, V[v]['mirror'], _front(V[v]), prep_view(V[v])['layers']) if name in ('walk', 'run', 'stairs_up', 'stairs_down') else None,
                    'loopJump': loop_jump(imgs) if meta['anims'][name]['loop'] else None,
                }
        metrics[m] = mm
        # 確認用シート
        sheet_rows = []
        for v in VIEWS:
            for name in frames[v]:
                r = meta['rows'][v][name]; nr = (meta['anims'][name]['frames'] + 11) // 12
                sheet_rows.append(atlas[r * CH:(r + nr) * CH])
        sh = np.concatenate(sheet_rows, 0)
        Image.fromarray(sh, 'RGBA').save(os.path.join(OUT, f'sheet_{m}.png'), optimize=True)
    metrics['_renderSeconds'] = timing
    with open(os.path.join(OUT, 'natural.json'), 'w') as f: json.dump(allmeta, f, ensure_ascii=False, separators=(',', ':'))
    with open(os.path.join(OUT, 'metrics.json'), 'w') as f: json.dump(metrics, f, ensure_ascii=False, indent=1)
    print('done', round(time.time() - t0, 1), 's', timing)


if __name__ == '__main__':
    main()
