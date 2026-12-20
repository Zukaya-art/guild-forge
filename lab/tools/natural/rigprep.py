"""方式B/C 用のリグ前処理: 脚レイヤーに紛れた腰当ての画素を胴へ移し、脚を 1 つの塊にする"""
import numpy as np
from collections import deque
from rig import Layer

def largest_component(alpha):
    H, W = alpha.shape; lab = np.zeros((H, W), int); best = (0, 0); k = 0
    for y in range(H):
        for x in range(W):
            if alpha[y, x] and not lab[y, x]:
                k += 1; q = deque([(y, x)]); lab[y, x] = k; n = 0
                while q:
                    cy, cx = q.popleft(); n += 1
                    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < H and 0 <= nx < W and alpha[ny, nx] and not lab[ny, nx]:
                            lab[ny, nx] = k; q.append((ny, nx))
                if n > best[0]: best = (n, k)
    return lab == best[1]

def prep_view(view):
    L = dict(view['layers'])
    torso = L['torso'].rgba.copy()
    for n in ('leg_b', 'leg_f'):
        src = L[n].rgba; a = src[:, :, 3] > 0
        keep = largest_component(a)
        stray = a & ~keep
        m = stray & (torso[:, :, 3] == 0)
        torso[m] = src[m]
        new = src.copy(); new[stray] = 0
        nl = Layer(n, new, L[n].pivot); nl.offset = L[n].offset; L[n] = nl
    t = Layer('torso', torso, L['torso'].pivot); t.offset = L['torso'].offset; L['torso'] = t
    return dict(view, layers=L)
