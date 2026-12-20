"""各アニメーションのキーポーズ (1コマずつ明示)"""
from anim import slash_arc, spark, dust, OX, OY
from rig import hx

FRONT = ['cape', 'leg_b', 'leg_f', 'torso', 'head', 'pauldron', 'shield', 'arm_u', 'sword', 'arm_l']

def P(**kw):
    """短縮記法: torso=(dx,dy,rot) など"""
    pose = {}
    for k, v in kw.items():
        if k in ('root', 'torso', 'head', 'arm_u', 'arm_l', 'pauldron', 'shield', 'sword'):
            dx, dy, rot = (list(v) + [0, 0, 0])[:3]
            pose[k] = {'dx': dx, 'dy': dy, 'rot': rot}
        else:
            pose[k] = v
    return pose

W1, W2, W3 = hx('#ffffff'), hx('#cfe6ff'), hx('#7fa8e0')
Y1, Y2 = hx('#fff6c0'), hx('#ffc040')
DUST = hx('#b8a890')

ANIMS = {
    'idle': {
        'loop': True,
        'frames': [
            (P(), 220),
            (P(torso=(0, 1), arm_l=(0, 0, -2)), 200),
            (P(torso=(0, 1), arm_l=(0, 0, -3), shield=(0, 1), cape_shear=-0.04), 260),
            (P(torso=(0, 1), arm_l=(0, 0, -2), shield=(0, 1)), 200),
            (P(), 220),
            (P(face='blink'), 110),
            (P(), 220),
        ],
    },
    'walk': {
        'loop': True,
        'frames': [
            # 接地(左足前) → 沈み → 通過(持ち上げ) → 接地(右足前) ...
            (P(torso=(0, 0), legs={'leg_b': (-4, 0), 'leg_f': (4, 0)}, arm_u=(0, 0, 6), shield=(-1, 0), cape_shear=-0.08), 120),
            (P(torso=(0, 1), legs={'leg_b': (-2, 0), 'leg_f': (2, 0)}, arm_u=(0, 0, 4), shield=(-1, 1), cape_shear=-0.1), 120),
            (P(torso=(0, -1), legs={'leg_b': (0, 3), 'leg_f': (0, 0)}, arm_u=(0, 0, 0), shield=(0, 0), cape_shear=-0.12), 120),
            (P(torso=(0, 0), legs={'leg_b': (2, 1), 'leg_f': (-2, 0)}, arm_u=(0, 0, -4), shield=(1, 0), cape_shear=-0.1), 120),
            (P(torso=(0, 0), legs={'leg_b': (4, 0), 'leg_f': (-4, 0)}, arm_u=(0, 0, -6), shield=(1, 0), cape_shear=-0.08), 120),
            (P(torso=(0, 1), legs={'leg_b': (2, 0), 'leg_f': (-2, 0)}, arm_u=(0, 0, -4), shield=(1, 1), cape_shear=-0.1), 120),
            (P(torso=(0, -1), legs={'leg_b': (0, 0), 'leg_f': (0, 3)}, arm_u=(0, 0, 0), shield=(0, 0), cape_shear=-0.12), 120),
            (P(torso=(0, 0), legs={'leg_b': (-2, 0), 'leg_f': (2, 1)}, arm_u=(0, 0, 4), shield=(-1, 0), cape_shear=-0.1), 120),
        ],
    },
    'attack': {
        'loop': False,
        'frames': [
            (P(torso=(-1, 1, -3), arm_u=(0, 0, 50), arm_l=(0, 0, 30), shield=(-1, 0), legs={'leg_f': (1, 0)}), 110),
            (P(torso=(-2, 1, -6), arm_u=(0, 0, 110), arm_l=(0, 0, 70), shield=(-2, 0), legs={'leg_f': (2, 1), 'leg_b': (-1, 0)}, cape_shear=0.06), 220),
            (P(torso=(2, 1, 4), arm_u=(0, 0, -15), arm_l=(0, 0, -120), shield=(-1, 1), legs={'leg_f': (4, 0), 'leg_b': (-2, 0)}, cape_shear=-0.12, order=FRONT,
               fx=[slash_arc(OX + 27, OY + 32, 22, 32, -100, 25, (W1, W2, W3))]), 60),
            (P(torso=(3, 2, 7), arm_u=(0, 0, -60), arm_l=(0, 0, -30), shield=(-1, 2), legs={'leg_f': (4, 0), 'leg_b': (-3, 0)}, cape_shear=-0.16, order=FRONT,
               fx=[slash_arc(OX + 29, OY + 35, 24, 30, 0, 60, (W2, W3, W3)), spark(OX + 56, OY + 62, 3, W1, Y2)]), 150),
            (P(torso=(3, 2, 6), arm_u=(0, 0, -62), arm_l=(0, 0, -34), shield=(-1, 2), legs={'leg_f': (4, 0), 'leg_b': (-3, 0)}, cape_shear=-0.12, order=FRONT), 180),
            (P(torso=(2, 1, 3), arm_u=(0, 0, -30), arm_l=(0, 0, -15), shield=(0, 1), legs={'leg_f': (2, 0), 'leg_b': (-1, 0)}, cape_shear=-0.06, order=FRONT), 120),
            (P(torso=(0, 1, 0), arm_u=(0, 0, -6), arm_l=(0, 0, -4)), 120),
            (P(), 160),
        ],
    },
    'hurt': {
        'loop': False,
        'frames': [
            (P(flash=True, root=(-2, 0), torso=(0, 0, -6), head=(0, 0, -8), arm_u=(0, 0, 15), arm_l=(0, 0, 10), shield=(1, -1), face='hurt',
               fx=[spark(OX + 52, OY + 34, 4, W1, Y2)]), 70),
            (P(root=(-3, 0), torso=(0, 1, -8), head=(0, 0, -12), arm_u=(0, 0, 22), arm_l=(0, 0, 14), shield=(1, -1), face='hurt',
               legs={'leg_f': (-2, 0), 'leg_b': (-1, 0)}, cape_shear=0.08, fx=[dust(OX + 44, OY + 61, 3, DUST)]), 110),
            (P(root=(-3, 0), torso=(0, 1, -5), head=(0, 0, -6), arm_u=(0, 0, 12), arm_l=(0, 0, 6), face='hurt',
               legs={'leg_f': (-1, 0)}, cape_shear=0.05), 120),
            (P(root=(-2, 0), torso=(0, 1, -2), head=(0, 0, -2), arm_u=(0, 0, 5), face='hurt'), 120),
            (P(root=(-1, 0)), 120),
            (P(), 160),
        ],
    },
    'ko': {
        'loop': False,
        'hold_last': True,
        'frames': [
            (P(flash=True, root=(-2, 0), torso=(0, 0, -6), head=(0, 0, -8), arm_u=(0, 0, 15), arm_l=(0, 0, 10), shield=(1, -1), face='hurt',
               fx=[spark(OX + 52, OY + 34, 4, W1, Y2)]), 70),
            (P(root=(-3, 0), torso=(0, 1, -10), head=(0, 0, -14), arm_u=(0, 0, 25), arm_l=(0, 0, 20), shield=(1, -1), face='hurt',
               legs={'leg_f': (-2, 0), 'leg_b': (-1, 0)}, cape_shear=0.1), 180),
            (P(root=(-3, 0), torso=(0, 3, 3), head=(0, 0, 5), arm_u=(0, 0, -5), arm_l=(0, 0, -15), shield=(0, 2, 3), face='ko',
               legs={'leg_f': (1, 2), 'leg_b': (-1, 2)}, parent={'sword': 'world'}, sword=(-3, 8, 20), cape_shear=0.04), 110),
            (P(root=(-3, 0), torso=(0, 5, 9), head=(0, 1, 14), arm_u=(0, 0, -15), arm_l=(0, 0, -12), shield=(0, -2, 4), face='ko',
               legs={'leg_f': (2, 4), 'leg_b': (-1, 4)}, parent={'sword': 'world'}, sword=(2, 16, 45), fx=[dust(OX + 1, OY + 60, 4, DUST)]), 110),
            (P(root=(-3, 0), torso=(0, 6, 12), head=(0, 1, 18), arm_u=(0, 0, -18), arm_l=(0, 0, -12), shield=(0, -3, 5), face='ko',
               legs={'leg_f': (2, 5), 'leg_b': (-1, 5)}, parent={'sword': 'world'}, sword=(2, 16, 45)), 140),
            (P(root=(-3, 0), torso=(0, 5, 11), head=(0, 1, 16), arm_u=(0, 0, -16), arm_l=(0, 0, -12), shield=(0, -3, 5), face='ko',
               legs={'leg_f': (2, 5), 'leg_b': (-1, 5)}, parent={'sword': 'world'}, sword=(2, 16, 45)), 600),
        ],
    },
}
