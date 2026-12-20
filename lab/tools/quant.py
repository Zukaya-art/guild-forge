import numpy as np
def kmeans(X, k, iters=40, seed=1):
    rng=np.random.default_rng(seed)
    # k-means++ 初期化
    C=[X[rng.integers(len(X))]]
    for _ in range(k-1):
        d=np.min(((X[:,None]-np.array(C)[None])**2).sum(2),1)
        C.append(X[rng.choice(len(X),p=d/d.sum())])
    C=np.array(C,float)
    for _ in range(iters):
        lab=np.argmin(((X[:,None]-C[None])**2).sum(2),1)
        for j in range(k):
            if (lab==j).any(): C[j]=X[lab==j].mean(0)
    return C, lab
