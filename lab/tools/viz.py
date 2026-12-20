import numpy as np
from PIL import Image, ImageDraw
def grid_render(rgb, alpha, path, S=16, x0=0, y0=0, x1=None, y1=None, labels=None):
    H,W,_=rgb.shape; x1=x1 or W; y1=y1 or H
    w=x1-x0; h=y1-y0
    img=Image.new('RGB',(w*S+30,h*S+30),(255,255,255)); dr=ImageDraw.Draw(img)
    for y in range(y0,y1):
        for x in range(x0,x1):
            c=tuple(int(v) for v in rgb[y,x]) if alpha[y,x] else (255,0,255)
            X=30+(x-x0)*S; Y=30+(y-y0)*S
            dr.rectangle([X,Y,X+S-1,Y+S-1],fill=c)
            if labels is not None and labels[y,x]>0:
                dr.text((X+S//2-3,Y+S//2-6),str(labels[y,x]),fill=(255,255,0) if sum(c)<380 else (0,0,0))
    for i in range(x0,x1+1):
        if i%5==0:
            dr.line([30+(i-x0)*S,30,30+(i-x0)*S,30+h*S],fill=(255,0,0) if i%10==0 else (0,200,255))
            dr.text((30+(i-x0)*S+2,8),str(i),fill=(0,0,0))
    for j in range(y0,y1+1):
        if j%5==0:
            dr.line([30,30+(j-y0)*S,30+w*S,30+(j-y0)*S],fill=(255,0,0) if j%10==0 else (0,200,255))
            dr.text((2,30+(j-y0)*S+2),str(j),fill=(0,0,0))
    img.save(path)
