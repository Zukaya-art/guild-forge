#!/usr/bin/env python3
"""全96フレームの品質確認。文字列上の設定値ではなく、書き出したPNGの画素を検査する。"""
import glob, json, os, sys
import numpy as np
from concurrent.futures import ProcessPoolExecutor
from PIL import Image
R = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
P = json.load(open(R+'/output/poses.json')); META = json.load(open(R+'/parts/parts.json')); S = 640/1472; OX, OY = 55, 54; LIP = (533, 694)
F = sorted(glob.glob(R+'/output/frames/*.png')); ok = True
def check(name, c, info=''):
    global ok; ok &= bool(c); print(('OK  ' if c else 'NG  ')+name, info)
def digits(i, b=(308, 772, 484, 948), im=None):           # ジョッキを逆変換して数字+黒猫の領域を正立させる
    p = P[i]; a = np.radians(p['tilt']); w, h = b[2]-b[0], b[3]-b[1]; yy, xx = np.mgrid[0:h, 0:w]; x = xx+.5+b[0]-LIP[0]; y = yy+.5+b[1]-LIP[1]   # 画素中心で計算
    X = (x*np.cos(a)-y*np.sin(a)+p['mug'][0]+OX)*S-.5; Y = (x*np.sin(a)+y*np.cos(a)+p['mug'][1]+OY)*S-.5
    im = np.array(im if im is not None else Image.open(F[i]).convert('RGBA')).astype(float); xi, yi = X.astype(int), Y.astype(int); fx, fy = (X-xi)[..., None], (Y-yi)[..., None]
    v = (im[yi, xi]*(1-fx)+im[yi, xi+1]*fx)*(1-fy)+(im[yi+1, xi]*(1-fx)+im[yi+1, xi+1]*fx)*fy; return v[..., :3].max(2) < 110
def frame(i):
    a = np.array(Image.open(F[i]).convert('RGBA')).astype(int); r = a[..., :3]; al = a[..., 3]
    edge = np.concatenate([al[0], al[-1], al[:, 0], al[:, -1]]).max()
    yel = (np.abs(r-[253, 210, 15]).max(2) < 25) & (al > 200)
    top = int(yel[:int((235+OY)*S)].sum())       # 耳先より上 = 文字だけが来る領域
    zone = al[int((650+OY)*S):int((700+OY)*S), int((1070+OX)*S):int((1078+OX)*S)]
    red = int(((r[..., 0] > 200) & (r[..., 1] < 100) & (r[..., 2] < 90) & (al > 200)).sum())
    pink = int(((np.abs(r-META['colors']['pink']).max(2) <= 1) & (al == 255)).sum())
    return edge, top, red, pink, digits(i)
if __name__ == '__main__':
    with ProcessPoolExecutor(4) as ex: D = list(ex.map(frame, range(len(F))))
    o = Image.open(R+'/src/original.png').convert('RGBA'); base = Image.new('RGBA', (1472, 1242)); base.paste(o, (OX, OY)); base = base.resize((640, 540), Image.HAMMING)
    wh = lambda i: np.array(Image.alpha_composite(Image.new('RGBA', i.size, (255,)*4), i))[..., :3].astype(int)
    ref = digits(len(F)-1, im=base)              # 原画を同じ解像度・同じ手順で標本化したものと比べる
    neg = ref.copy(); neg[:, 88:130] = ref[:, 0:42]     # 対照: 数字を1つ差し替えた誤字
    ctl = [(q & ref).sum()/(q | ref).sum() for q in (ref[:, ::-1], neg)]
    check('検査の識別力 (鏡像・誤字は0.9未満になる)', max(ctl) < .9, f'鏡像 {ctl[0]:.2f} / 誤字 {ctl[1]:.2f}')
    iou = [(d & ref).sum()/(d | ref).sum() for d in D and [x[4] for x in D]]
    check('3858と黒猫が全フレームで原画と一致 (逆変換IoU>0.9)', min(iou) > .9, f'最小 {min(iou):.3f} / フレーム{int(np.argmin(iou))+1}')
    check('背景が透過 (外周アルファ=0)', max(x[0] for x in D) == 0)
    pre = [i for i, p in enumerate(P) if p['step'] < 4]
    check('飲む前〜飲み終わりまで文字の画素が0', max(D[i][1] for i in pre) == 0, f'{len(pre)}フレーム')
    check('同区間で文字・吐息・強調線・サムズアップの値が0', all(P[i]['text'] == P[i]['breath'] == P[i]['fx'] == P[i]['thumbUp'] == 0 for i in pre))
    check('赤い口・舌の画素が0', max(x[2] for x in D) == 0)
    check('原画のピンク(252,190,201)が全フレームに存在', min(x[3] for x in D)/(640*540) > .125, f'最小 画面の{min(x[3] for x in D)/3456:.1f}%')
    b = [p['beer'] for p in P]; check('ビールが単調に減少し0になる', all(y <= x+1e-9 for x, y in zip(b, b[1:])) and b[-1] == 0, f'{b[0]:.2f}→{b[-1]:.2f}')
    g = [np.hypot(p['handAt'][0]-p['mug'][0], p['handAt'][1]-p['mug'][1]) for p in P]; check('手とジョッキの距離が不変', max(g)-min(g) < 1e-6)
    tx = [p['text'] for p in P]; peak = int(np.argmax(tx)); up = [p['thumbUp'] for p in P]
    s = lambda v: next(i for i, q in enumerate(v) if q > 0); check('文字と親指の開始・ピークが同フレーム', s(tx) == s(up) and peak == int(np.argmax(up)), f'開始{s(tx)+1} ピーク{peak+1} 最大{max(tx)*100:.0f}% 最終{tx[-1]*100:.0f}%')
    d = np.abs(wh(Image.open(F[-1]).convert('RGBA'))-wh(base)).max(2); check('最終ポーズが原画と一致 (差>60の画素 <1%)', (d > 60).mean() < .01, f'{(d > 60).mean()*100:.2f}% / 平均差 {d.mean():.2f}階調')
    still = [np.abs(wh(Image.open(f).convert("RGBA"))-wh(Image.open(F[-1]).convert("RGBA"))).max() for f in F[-20:-1]]; check('最後の20フレームが静止', max(still) == 0)
    ap = Image.open(R+'/output/line_apng_320x270.png'); t = 0; bad = 0
    for i in range(ap.n_frames): ap.seek(i); ap.load(); t += ap.info['duration']; bad = max(bad, np.array(ap.convert('RGBA'))[[0, -1], :, 3].max())
    z = os.path.getsize(R+'/output/line_apng_320x270.png'); check('LINE APNG', ap.size == (320, 270) and 5 <= ap.n_frames <= 20 and t == 4000 and ap.info['loop'] == 1 and z < 1e6 and bad == 0, f'{ap.size} {ap.n_frames}枚 {t:.0f}ms loop={ap.info["loop"]} {z/1024:.0f}KB {ap.mode}')
    sys.exit(not ok)
