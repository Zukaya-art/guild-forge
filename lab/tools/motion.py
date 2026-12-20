"""4方向それぞれのポーズ列と、足が滑らない改良版の歩行サイクル"""
import copy
from frames import ANIMS, P, FRONT, W1, W2, W3, Y2
from anim import slash_arc, spark, OX, OY

# 歩行サイクルの定数 (3D側で移動速度を合わせるため JSON に書き出す)
WALK_FRAMES = 8
WALK_MS = 80
STRIDE = 5          # 足の前後の振れ幅 (px, ±)
FWD = (0.87, 0.5)   # 斜め見下ろし視点で「前」に進んだときの画面上の向き (x, y)

def _foot(k):
    """1本の脚の位相 k(0..7) → (前後位置 d, 持ち上げ量)。
    0..3 は接地 (d が一定速度で後ろへ = 体の移動とつり合う)、4..7 は遊脚で前へ戻す"""
    stance = [5, 2.5, 0, -2.5]
    swing = [(-5, 1), (-1.5, 3), (2, 2), (4.5, 1)]
    if k < 4: return stance[k] * STRIDE / 5, 0
    d, lift = swing[k - 4]; return d * STRIDE / 5, lift

def _leg(k, ysign):
    d, lift = _foot(k)
    fx = int(round(d * FWD[0]))
    fy = int(round(d * FWD[1] * ysign))
    v = fy - lift        # >0: 脚を伸ばす / <0: 縮める
    return (fx, max(0, -v), max(0, v))

def walk_new(front):
    ysign = 1 if front else -1
    frames = []
    bob = [0, 1, 0, -1]
    for f in range(WALK_FRAMES):
        kf = f % 8; kb = (f + 4) % 8
        df, _ = _foot(kf)
        sw = df / STRIDE  # 手前の脚が前にあるほど +1
        frames.append((P(torso=(0, bob[f % 4]), legs={'leg_f': _leg(kf, ysign), 'leg_b': _leg(kb, ysign)},
                         arm_u=(0, 0, round(5 * sw)), shield=(int(round(-sw)), 0), head=(0, 0),
                         cape_shear=-0.1 - 0.03 * (f % 2)), WALK_MS))
    return frames

def _neg(p, keys):
    for k in keys:
        if k in p:
            p[k] = dict(p[k]); p[k]['rot'] = -p[k].get('rot', 0); p[k]['dx'] = -p[k].get('dx', 0)

def attack_mirrored_arm():
    """剣の腕が右肩にある視点 (前左・後右) 用の攻撃。剣を前から頭上へ振りかぶり、前方下へ振り下ろす"""
    sc = (OX + 44, OY + 32)
    base = copy.deepcopy(ANIMS['attack']['frames'])
    arms = [(12, 8), (-100, -62), (-30, -15), (6, 10), (8, 11), (2, 5), (0, 2), (0, 0)]
    out = []
    for i, ((p, d), (au, al)) in enumerate(zip(base, arms)):
        p = dict(p)
        p['arm_u'] = {'dx': 0, 'dy': 0, 'rot': au}; p['arm_l'] = {'dx': 0, 'dy': 0, 'rot': al}
        if i == 2: p['fx'] = [slash_arc(sc[0] - 4, sc[1] + 2, 20, 30, -110, 30, (W1, W2, W3))]
        if i == 3: p['fx'] = [slash_arc(sc[0] - 3, sc[1] + 3, 22, 30, -10, 60, (W2, W3, W3)), spark(sc[0] + 22, sc[1] + 24, 3, W1, Y2)]
        if 'order' in p: p['order'] = None
        out.append((p, d))
    return out

def build_anims(view):
    """view: views.make_views の1要素。戻り値 name -> {'frames': [(pose, ms)], 'loop': bool}"""
    mirrored_arm = view['arm'] == "A'"
    front = view['faces'].get('hurt') is not view['faces'].get('normal')
    res = {}
    for name in ('idle', 'walk', 'attack', 'hurt', 'ko'):
        a = ANIMS[name]
        frames = []
        for p, d in a['frames']:
            p = copy.deepcopy(p) if not any(k == 'fx' for k in p) else {k: (v if k == 'fx' else copy.deepcopy(v)) for k, v in p.items()}
            if mirrored_arm:
                _neg(p, ('arm_u', 'arm_l'))
                if p.get('parent', {}).get('sword') == 'world':
                    s = p['sword']; p['sword'] = {'dx': -s['dx'] + 8, 'dy': s['dy'], 'rot': -s['rot']}
            if p.get('order') == FRONT and (view['mirror'] or mirrored_arm): p['order'] = None
            frames.append((p, d))
        if name == 'attack' and mirrored_arm: frames = attack_mirrored_arm()
        key = 'walk_old' if name == 'walk' else name
        res[key] = {'frames': frames, 'loop': a['loop']}
    res['walk'] = {'frames': walk_new(front), 'loop': True}
    return res
