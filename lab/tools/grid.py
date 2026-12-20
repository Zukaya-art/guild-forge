"""ぼやけた拡大ドット絵から元の画素グリッド (不均一) を動的計画法で推定する"""
import numpy as np

def cuts_1d(g, lo=3, hi=7, target=None, lam=0.0):
    """g: 境界候補位置ごとのエッジ強度 (len=N-1)。位置 i は画素 i と i+1 の間。
    戻り値: 0 と N を含む区切り位置の配列。"""
    N = len(g) + 1
    gn = g / (g.mean() + 1e-9)
    INF = -1e18
    best = np.full(N + 1, INF); prev = np.zeros(N + 1, int)
    best[0] = 0
    for c in range(1, N + 1):
        edge = 0.0 if c == N else gn[c - 1]
        for w in range(lo, hi + 1):
            p = c - w
            if p < 0 or best[p] == INF: continue
            pen = lam * (w - target) ** 2 if target else 0
            v = best[p] + edge - pen
            if v > best[c]: best[c] = v; prev[c] = p
        if c < lo and c != N: best[c] = INF
    # 末尾は端数を許す
    cuts = [N]; c = N
    while c > 0: c = prev[c]; cuts.append(c)
    return np.array(cuts[::-1])

def edge_profile(img, axis):
    d = np.abs(np.diff(img.astype(float), axis=axis)).sum(2)
    return d.sum(axis=1 - axis)
