"""4方向 (前右・前左・後右・後左) のリグを作る。

どの視点も「右を向いた」正準リグとして組み立て、左向きは最後に画像全体を反転する。
ただし単純な反転にはならないよう、剣は常に右手・盾は左手になるように腕と盾の左右を入れ替え、
奥にくる腕/盾は胴体の後ろへ描き順を変える。背面は頭・マント・盾の裏をドットで描き起こす。
"""
import numpy as np
from rig import Layer, hx
from layers import poly_mask, rect_mask, C, face_variant

W = 63

def mirror(layer, name=None):
    l = Layer(name or layer.name, layer.rgba[:, ::-1].copy(), (W - 1 - layer.pivot[0], layer.pivot[1]))
    return l

def with_offset(layer, dx, dy=0):
    layer.offset = (dx, dy); return layer

def lum(c): return 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]

# ---------- 背面パーツの描き起こし ----------
def back_head(head):
    """前向きの頭のシルエットを保ったまま、顔を髪で覆った後頭部を描く"""
    rgba = head.rgba.copy()
    a = rgba[:, :, 3] > 0
    ys, xs = np.nonzero(a)
    # 髪の色: 上半分の茶色系 (r>g>b, 肌色ではない)
    def is_hair(c):
        r, g, b = int(c[0]), int(c[1]), int(c[2])
        return r > g > b and r - b > 30 and lum(c) < 150
    hair_cols = sorted({tuple(rgba[y, x, :3]) for y, x in zip(ys, xs) if y < 16 and is_hair(rgba[y, x])}, key=lum)
    pal = [np.array(list(c) + [255], np.uint8) for c in hair_cols]
    dark, mid, light = pal[0], pal[len(pal) // 2], pal[-2]
    top, bot = ys.min(), ys.max()
    src = head.rgba
    for y, x in zip(ys, xs):
        if is_hair(rgba[y, x]) and y < 14: continue  # 頭頂の髪はそのまま
        # 同じ列の上方の髪の模様を下へ写す (毛流れを保つ)
        c = None
        for k in (9, 6, 12, 4, 15):
            yy = y - k
            if yy >= 0 and src[yy, x, 3] and is_hair(src[yy, x]): c = src[yy, x]; break
        if c is None: c = mid
        t = (y - top) / max(1, bot - top)
        if t > 0.8 and lum(c) > lum(mid): c = mid
        rgba[y, x] = c
    # うなじ: 下端中央に肌の影色を少し
    for x in range(34, 39):
        for y in (bot - 1, bot):
            if a[y, x]: rgba[y, x] = C['skin_sh']
    for x in (33, 39):
        if a[bot, x]: rgba[bot, x] = dark
    # 外周に暗い縁取り (髪の塊感)
    edge = a & ~(np.roll(a, 1, 0) & np.roll(a, -1, 0) & np.roll(a, 1, 1) & np.roll(a, -1, 1))
    rgba[edge & (np.arange(W)[None, :] >= 0)] = np.where(rgba[edge][:, 3:4] > 0, dark, rgba[edge])
    return Layer('head', rgba, head.pivot)

def back_cape(torso):
    """背中を覆う大きなマント"""
    H = W
    shape = poly_mask((H, W), [(24, 28), (42, 28), (46, 36), (48, 45), (49, 51), (45, 53), (40, 52), (34, 53), (28, 52), (23, 53), (19, 51), (20, 45), (21, 36)])
    rgba = np.zeros((H, W, 4), np.uint8)
    pal = [C['n0'], C['n1'], C['n2'], C['n3']]
    ys, xs = np.nonzero(shape)
    for y, x in zip(ys, xs):
        # 縦ひだ: 中心から外へ。左上から光
        fold = (x - 34 + (y - 28) // 9) % 5
        base = [1, 2, 2, 1, 0][fold]
        if x < 28 and y < 44: base = min(3, base + 1)
        if y > 48: base = max(0, base - 1)
        rgba[y, x] = pal[base]
    # ひだの影線
    for y, x in zip(ys, xs):
        if (x - 34 + (y - 28) // 9) % 5 == 4 and y > 33: rgba[y, x] = C['k1']
    edge = shape & ~(np.roll(shape, 1, 0) & np.roll(shape, -1, 0) & np.roll(shape, 1, 1) & np.roll(shape, -1, 1))
    rgba[edge] = C['k0']
    # 襟 (青いスカーフ)
    for y in range(26, 31):
        for x in range(29, 42):
            if y == 26 and (x < 31 or x > 39): continue
            rgba[y, x] = C['scarf2'] if (y == 27 and 31 <= x <= 38) else C['scarf'] if y < 30 else C['k1']
    return Layer('cape', rgba, (34, 29))

def shield_back(shield):
    """盾の裏側: 金の縁は残し、内側を木の板と革の持ち手にする"""
    rgba = shield.rgba.copy()
    a = rgba[:, :, 3] > 0
    inner = a & np.roll(a, 2, 0) & np.roll(a, -2, 0) & np.roll(a, 2, 1) & np.roll(a, -2, 1)
    wood = [hx('#5a3c24'), hx('#6b4a2e'), hx('#7d5836')]
    ys, xs = np.nonzero(inner)
    cy = int(np.mean(ys))
    for y, x in zip(ys, xs):
        k = (x // 3) % 2
        c = wood[1 + k] if x % 3 else wood[0]
        if abs(y - cy) <= 1: c = hx('#3a2418') if abs(y - cy) == 1 else hx('#8a6a48')
        rgba[y, x] = c
    rim = a & ~inner
    for y, x in zip(*np.nonzero(rim)):
        c = rgba[y, x]
        if lum(c) < 90: rgba[y, x] = hx('#8a6a30')
    return Layer('shield', rgba, shield.pivot)

# ---------- 視点ごとのリグ ----------
FRONT_ORDER = ['cape', 'leg_b', 'leg_f', 'torso', 'head', 'arm_u', 'sword', 'arm_l', 'pauldron', 'shield']

def make_views(L, faces):
    """L: layers.build の結果 (前右)。戻り値: view -> dict(layers, order, mirror, faces, arm)"""
    views = {}
    # 前右: 元画像そのもの
    views['fr'] = dict(layers=dict(L), order=FRONT_ORDER, mirror=False, faces=faces, arm='A')

    # 前左: 右向き正準リグで「剣の腕を手前(右)に、盾を奥(左)」に組み替えてから反転
    fl = {k: L[k] for k in ('cape', 'leg_b', 'leg_f', 'torso', 'head')}
    fl['arm_u'] = with_offset(mirror(L['arm_u']), 6)
    fl['arm_l'] = mirror(L['arm_l']); fl['sword'] = mirror(L['sword'])
    fl['pauldron'] = with_offset(mirror(L['pauldron']), 6)
    fl['shield'] = with_offset(mirror(L['shield']), 6, 1)
    views['fl'] = dict(layers=fl, order=['cape', 'shield', 'leg_b', 'leg_f', 'torso', 'head', 'pauldron', 'arm_u', 'sword', 'arm_l'],
                       mirror=True, faces=faces, arm="A'")

    # 背面の共通パーツ
    bh = back_head(L['head'])
    bfaces = {k: bh for k in faces}
    cape_b = back_cape(L['torso'])
    leg_b, leg_f = mirror(L['leg_f'], 'leg_b'), mirror(L['leg_b'], 'leg_f')
    leg_b.offset = (0, 0); leg_f.offset = (0, 0)
    back_order_r = ['shield', 'leg_b', 'leg_f', 'torso', 'cape', 'head', 'pauldron', 'arm_u', 'sword', 'arm_l']

    # 後右: 剣は右(手前側)、盾の裏が左奥
    br = {'torso': L['torso'], 'cape': cape_b, 'head': bh, 'leg_b': leg_b, 'leg_f': leg_f}
    br['arm_u'] = with_offset(mirror(L['arm_u']), 6)
    br['arm_l'] = mirror(L['arm_l']); br['sword'] = mirror(L['sword'])
    br['pauldron'] = with_offset(mirror(L['pauldron']), 6)
    br['shield'] = with_offset(shield_back(mirror(L['shield'])), 3, 1)
    views['br'] = dict(layers=br, order=back_order_r, mirror=False, faces=bfaces, arm="A'")

    # 後左: 剣は左 (元の腕)、盾の裏が右 → 最後に反転
    bl = {'torso': L['torso'], 'cape': cape_b, 'head': bh, 'leg_b': leg_b, 'leg_f': leg_f}
    bl['arm_u'] = L['arm_u']; bl['arm_l'] = L['arm_l']; bl['sword'] = L['sword']
    bl['pauldron'] = L['pauldron']
    bl['shield'] = with_offset(shield_back(L['shield']), -3, 1)
    views['bl'] = dict(layers=bl, order=['shield', 'leg_b', 'leg_f', 'torso', 'cape', 'head', 'arm_u', 'sword', 'arm_l', 'pauldron'],
                       mirror=True, faces=bfaces, arm='A')
    return views
