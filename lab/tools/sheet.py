"""確認用: 全アニメーションのコマを並べた画像を出力  python3 sheet.py out.png [anim...]"""
import numpy as np, sys
from PIL import Image, ImageDraw
from layers import build, reconcile
from anim import compose, make_faces, CW, CH
from frames import ANIMS

def load():
    from export import restore
    from parts import label_map
    _, _, _, _, q, m, _ = restore()
    L = label_map(m)
    layers,rgba=build(q,m,L); assert reconcile(layers,rgba)==0
    return layers, rgba, make_faces(layers)

def render_all(names=None):
    layers, rgba, faces = load()
    out={}
    for n,a in ANIMS.items():
        if names and n not in names: continue
        out[n]=[(compose(layers,p,faces),d) for p,d in a['frames']]
    return out

if __name__=='__main__':
    names=sys.argv[2:] or None; S=3
    res=render_all(names)
    rows=[]
    for n,fr in res.items():
        row=Image.new('RGBA',(len(fr)*(CW*S+4),CH*S+16),(60,90,60,255)); d=ImageDraw.Draw(row)
        for i,(c,dur) in enumerate(fr):
            im=Image.fromarray(c,'RGBA').resize((CW*S,CH*S),Image.NEAREST)
            row.alpha_composite(im,(i*(CW*S+4),16)); d.text((i*(CW*S+4)+3,2),f'{n} {i} {dur}ms',fill=(255,255,255))
        rows.append(row)
    W=max(r.width for r in rows); H=sum(r.height for r in rows)
    o=Image.new('RGBA',(W,H),(0,0,0,255)); y=0
    for r in rows: o.paste(r,(0,y)); y+=r.height
    o.save(sys.argv[1])
