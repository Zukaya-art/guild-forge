"""パーツ分割の定義 (ネイティブ 63x63 座標)。後に書いたものが優先。"""
import numpy as np
from PIL import Image, ImageDraw
PARTS = ['bg','head','torso','arm_s','sword','shield','pauldron_r','cape','leg_b','leg_f']
PID = {n:i for i,n in enumerate(PARTS)}
SHAPES = [
  ('head',  'rect', (0,0,62,24)),
  ('head',  'rect', (26,25,41,25)),
  ('cape',  'rect', (12,33,24,57)),
  ('leg_b', 'rect', (19,52,33,62)),
  ('leg_f', 'rect', (37,51,48,62)),
  ('leg_f', 'rect', (38,50,42,50)),
  ('pauldron_r','rect',(41,25,50,29)),
  ('shield','poly', [(43,29),(58,29),(58,50),(53,56),(50,56),(43,50)]),
  ('arm_s', 'rect', (17,25,28,33)),
  ('arm_s', 'rect', (16,33,22,40)),
  ('arm_s', 'rect', (13,40,20,46)),
  ('sword', 'poly', [(11,44),(16,44),(16,48),(10,55),(5,61),(0,61),(0,56),(8,48)]),
]
def label_map(alpha, shapes=SHAPES):
    H,W = alpha.shape
    img = Image.new('L',(W,H),PID['torso']); dr = ImageDraw.Draw(img)
    for name,kind,g in shapes:
        if kind=='rect': dr.rectangle(g, fill=PID[name])
        else: dr.polygon(g, fill=PID[name])
    L = np.array(img); L[~alpha] = 0
    return L
