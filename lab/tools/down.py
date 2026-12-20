"""推定した格子の各マスを、境界のにじみを避けた内側の中央値で1画素にする"""
import numpy as np
from PIL import Image
from grid import *
def downsample(im, cx, cy):
    out = np.zeros((len(cy)-1, len(cx)-1, 3), np.uint8)
    for j in range(len(cy)-1):
        for i in range(len(cx)-1):
            y0,y1,x0,x1 = cy[j],cy[j+1],cx[i],cx[i+1]
            # 内側だけ (境界のにじみを避ける)
            if y1-y0>2: y0+=1; y1-=1
            if x1-x0>2: x0+=1; x1-=1
            out[j,i] = np.median(im[y0:y1,x0:x1].reshape(-1,3),axis=0)
    return out
