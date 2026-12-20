"""ネイティブ画像 + ラベルからパーツレイヤーを作り、隠れていた部分を描き足す"""
import numpy as np
from PIL import Image, ImageDraw
from parts import PID
from rig import hx, Layer

def poly_mask(shape, pts):
    H, W = shape
    im = Image.new('L', (W, H), 0); ImageDraw.Draw(im).polygon(pts, fill=1)
    return np.array(im).astype(bool)

def rect_mask(shape, x0, y0, x1, y1):
    m = np.zeros(shape, bool); m[y0:y1 + 1, x0:x1 + 1] = True; return m

C = {k: hx(v) for k, v in {
    'k0': '#161015', 'k1': '#201920', 'n0': '#252133', 'n1': '#312c3e', 'n2': '#3d3a50', 'n3': '#505166',
    'skin': '#f5c990', 'skin2': '#ebbb76', 'skin_sh': '#bf864b', 'brow': '#3a2420', 'mouth': '#7a3a2c',
    'scarf': '#425894', 'scarf2': '#4e6aae',
}.items()}

def build(q, alpha, L):
    H, W = alpha.shape
    rgba = np.dstack([q.astype(np.uint8), np.where(alpha, 255, 0).astype(np.uint8)])
    def take(mask):
        out = np.zeros((H, W, 4), np.uint8); out[mask] = rgba[mask]; return out
    def fill(layer, mask, color):
        m = mask & (layer[:, :, 3] == 0); layer[m] = color; return layer

    lab = lambda n: (L == PID[n])

    # --- マント: 腕と剣に隠れた部分をひだ模様で描き足す
    cape_shape = poly_mask((H, W), [(21, 32), (26, 32), (27, 56), (22, 57), (17, 56), (12, 55), (13, 47), (17, 39)])
    cape = take(lab('cape'))
    pal = [C['n0'], C['n1'], C['n2'], C['n1'], C['k1']]
    ys, xs = np.nonzero(cape_shape & (cape[:, :, 3] == 0))
    for y, x in zip(ys, xs):
        cape[y, x] = pal[(x + y // 6) % 5]
    # 外周を暗く
    edge = cape_shape & ~np.roll(cape_shape, 1, 1) | cape_shape & ~np.roll(cape_shape, 1, 0)
    cape[edge & (cape[:, :, 3] > 0) & ~lab('cape')] = C['k0']

    # --- 胴体: 盾の裏・顎の下・股下を描き足す
    torso = take(lab('torso'))
    for y in range(30, 51):
        for x in range(42, 46):
            if torso[y, x, 3] == 0:
                src = torso[y, x - 4]
                torso[y, x] = src if src[3] else C['k1']
        if torso[y, 46, 3] == 0: torso[y, 46] = C['k0']
    fill(torso, rect_mask((H, W), 41, 26, 46, 29), C['n1'])
    torso[26, 41:47] = np.where(torso[26, 41:47, 3:4] > 0, torso[26, 41:47], C['k0'])
    neck = rect_mask((H, W), 32, 24, 39, 26)
    fill(torso, neck, C['skin_sh'])
    fill(torso, rect_mask((H, W), 25, 46, 40, 51), C['k1'])

    # --- 頭
    head_m = lab('head') | (rect_mask((H, W), 33, 26, 39, 26) & alpha)
    head = take(head_m)

    # --- 剣を持つ腕: 上腕(肩パッド込み) と 前腕+手+剣 に分割 (肘は重ねて隙間を防ぐ)
    arm = lab('arm_s')
    upper_m = arm & rect_mask((H, W), 0, 0, 62, 35)
    upper = take(upper_m | (arm & rect_mask((H, W), 17, 36, 22, 37)))
    # 鍔(クロスガード): 刀身の軸 (14,-15) に直交する帯
    yy, xx = np.mgrid[0:H, 0:W]
    ux, uy = 0.68, -0.73              # 刀身方向 (切っ先→柄)
    rx, ry = xx - 15.5, yy - 45.0
    along = rx * ux + ry * uy; across = rx * -uy + ry * ux
    guard = arm & (np.abs(along) <= 1.6) & (np.abs(across) <= 4.2)
    sword = take(lab('sword') | guard)
    lower = take((arm & rect_mask((H, W), 0, 36, 62, 62)) & ~guard)

    # --- 盾側
    pauldron = take(lab('pauldron_r'))
    shield = take(lab('shield'))

    # --- 脚: 腰の上側を延長 (鎧の草摺りの下に隠れる)
    leg_b = take(lab('leg_b')); fill(leg_b, rect_mask((H, W), 23, 49, 30, 51), C['k1'])
    leg_f = take(lab('leg_f')); fill(leg_f, rect_mask((H, W), 38, 47, 44, 49), C['k1'])

    layers = {
        'cape': Layer('cape', cape, (24, 33)),
        'leg_b': Layer('leg_b', leg_b, (27, 50)),
        'leg_f': Layer('leg_f', leg_f, (41, 49)),
        'torso': Layer('torso', torso, (33, 50)),
        'head': Layer('head', head, (36, 26)),
        'arm_u': Layer('arm_u', upper, (24, 30)),
        'arm_l': Layer('arm_l', lower, (19, 37)),
        'sword': Layer('sword', sword, (17, 43)),
        'pauldron': Layer('pauldron', pauldron, (45, 29)),
        'shield': Layer('shield', shield, (46, 33)),
    }
    return layers, rgba

def face_variant(head, kind):
    """表情差分 (目パチ・痛がり・戦闘不能) を頭レイヤーに描き込む"""
    h = head.copy()
    def px(x, y, c): h[y, x] = c
    if kind == 'normal': return h
    # 目の部分を肌で塗りつぶす
    for (x0, x1) in ((31, 34), (40, 42)):
        for y in (20, 21, 22):
            for x in range(x0, x1 + 1): px(x, y, C['skin'] if y > 20 else C['skin2'])
    b = C['brow']
    if kind == 'blink':
        for x in range(31, 35): px(x, 22, b)
        for x in range(40, 43): px(x, 22, b)
    elif kind == 'hurt':  # > < 目 + 食いしばった口
        for (x, y) in ((31, 20), (32, 21), (33, 21), (31, 22)): px(x, y, b)
        for (x, y) in ((42, 20), (41, 21), (40, 21), (42, 22)): px(x, y, b)
        for x in (35, 36, 37): px(x, 24, C['mouth'])
    elif kind == 'ko':  # × 目 + 開いた口
        for (x, y) in ((31, 20), (33, 20), (32, 21), (31, 22), (33, 22)): px(x, y, b)
        for (x, y) in ((40, 20), (42, 20), (41, 21), (40, 22), (42, 22)): px(x, y, b)
        for (x, y) in ((35, 24), (36, 24), (36, 25)): px(x, y, C['mouth'])
    return h

ORDER0 = ['cape', 'leg_b', 'leg_f', 'torso', 'head', 'arm_u', 'sword', 'arm_l', 'pauldron', 'shield']

def reconcile(layers, rgba, order=ORDER0):
    """静止ポーズで合成したとき元画像と完全一致するよう、はみ出した描き足し画素を取り除く"""
    for _ in range(20):
        H, W, _ = rgba.shape
        top = np.full((H, W), -1)
        comp = np.zeros_like(rgba)
        for i, n in enumerate(order):
            a = layers[n].rgba[:, :, 3] > 0
            comp[a] = layers[n].rgba[a]; top[a] = i
        bad = (comp != rgba).any(2)
        if not bad.any(): return 0
        for y, x in zip(*np.nonzero(bad)):
            n = order[top[y, x]]
            layers[n].rgba[y, x] = 0
            layers[n]._up = None
    return int(bad.sum())
