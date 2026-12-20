"""骨格アニメーションの定義と合成"""
import numpy as np
from rig import T, R, render_layer, leg_warp, shear_warp, hx, Layer, row_warp
from layers import face_variant

CW, CH = 128, 88          # 1コマのキャンバス
OX, OY = 32, 20           # ネイティブ (0,0) の配置位置 → 足元は y=81 付近
PARENT = {'torso': 'root', 'leg_b': 'root', 'leg_f': 'root', 'cape': 'torso', 'head': 'torso',
          'arm_u': 'torso', 'arm_l': 'arm_u', 'pauldron': 'torso', 'shield': 'pauldron', 'sword': 'arm_l'}
ORDER = ['cape', 'leg_b', 'leg_f', 'torso', 'head', 'arm_u', 'sword', 'arm_l', 'pauldron', 'shield']
ROOT_PIVOT = (34, 60)

def local(layer, p):
    dx, dy, rot = p.get('dx', 0), p.get('dy', 0), p.get('rot', 0)
    M = T(dx, dy)
    if rot: M = M @ R(rot, *layer.pivot)
    return M

def compose(layers, pose, faces=None, order=None, mirror=False):
    """pose: {'root': {...}, 'torso': {...}, ..., 'face': 'normal', 'order': [...], 'flash': bool,
              'legs': {'leg_b': (foot_dx, lift), ...}, 'cape': shear}"""
    canvas = np.zeros((CH, CW, 4), np.uint8)
    r = pose.get('root', {})
    Mroot = T(OX + r.get('dx', 0), OY + r.get('dy', 0))
    if r.get('rot'): Mroot = Mroot @ R(r['rot'], *ROOT_PIVOT)
    mats = {'root': Mroot}
    def mat(n):
        if n in mats: return mats[n]
        par = pose.get('parent', {}).get(n, PARENT[n])
        base = T(OX, OY) if par == 'world' else mat(par)
        mats[n] = base @ T(*layers[n].offset) @ local(layers[n], pose.get(n, {}))
        return mats[n]
    face = pose.get('face', 'normal')
    for n in pose.get('order') or order or ORDER:
        if n not in layers: continue
        if pose.get('hide', {}).get(n): continue
        if n in pose.get('custom', {}):
            # 骨格方式など: このレイヤーの位置に任意の描画関数を差し込む (root 行列を渡す)
            pose['custom'][n](canvas, mat('root'), layers[n]); continue
        lay = layers[n]
        if n == 'head' and faces is not None: lay = faces[face]
        warp = None
        if n in ('leg_b', 'leg_f') and n in pose.get('legs', {}):
            lv = pose['legs'][n]
            fdx, lift = lv[0], lv[1]
            st = lv[2] if len(lv) > 2 else 0
            if fdx or lift or st:
                ys = np.nonzero(lay.rgba[:, :, 3])[0]
                lay = Layer(n, row_warp(lay.rgba, lay.pivot[1], ys.max(), fdx, lift, 1.0, st), lay.pivot)
        if n == 'cape' and pose.get('cape_shear'):
            ys = np.nonzero(lay.rgba[:, :, 3])[0]
            k = pose['cape_shear']
            lay = Layer(n, row_warp(lay.rgba, 36, ys.max(), k * (ys.max() - 36), 0, 1.5), lay.pivot)
        if lay is not layers[n] and n != 'head': lay.offset = layers[n].offset
        render_layer(canvas, lay, mat(n), warp)
    if pose.get('flash'):
        m = canvas[:, :, 3] > 0
        canvas[m, :3] = (canvas[m, :3].astype(int) * 0.25 + 255 * 0.75).astype(np.uint8)
    for fx in pose.get('fx', []):
        fx(canvas)
    if mirror: canvas = canvas[:, ::-1].copy()
    return canvas

def make_faces(layers):
    h = layers['head']
    return {k: Layer('head', face_variant(h.rgba, k), h.pivot) for k in ('normal', 'blink', 'hurt', 'ko')}

# ---------- エフェクト (ドットで描く) ----------
def px(c, x, y, col):
    if 0 <= x < CW and 0 <= y < CH: c[y, x] = col

def slash_arc(cx, cy, r0, r1, a0, a1, cols, over_from=-20):
    """剣の軌跡 (三日月形のスミア)"""
    def f(c):
        for y in range(CH):
            for x in range(CW):
                dx, dy = x + 0.5 - cx, y + 0.5 - cy
                d = np.hypot(dx, dy); a = np.degrees(np.arctan2(dy, dx))
                if not (a0 <= a <= a1): continue
                t = (a - a0) / (a1 - a0)
                inner = r0 + (r1 - r0) * (1 - t) * 0.85
                if inner <= d <= r1:
                    k = (d - inner) / max(1, r1 - inner)
                    col = cols[0] if k > 0.66 else cols[1] if k > 0.33 else cols[2]
                    if c[y, x, 3] == 0 or a >= over_from: c[y, x] = col
    return f

def spark(cx, cy, size, col1, col2):
    def f(c):
        for i in range(-size, size + 1):
            px(c, cx + i, cy, col1 if abs(i) < size else col2)
            px(c, cx, cy + i, col1 if abs(i) < size else col2)
        for i in range(1, size // 2 + 1):
            for sx, sy in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
                px(c, cx + sx * i, cy + sy * i, col2)
    return f

def dust(x, y, n, col):
    def f(c):
        for i in range(n):
            px(c, x + i * 2, y - (i % 2), col); px(c, x + i * 2 + 1, y, col)
    return f
