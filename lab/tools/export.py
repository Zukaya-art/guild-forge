"""全工程を実行して成果物を書き出す:  python3 lab/tools/export.py
入力: lab/warrior/source/warrior_original.png
出力: lab/warrior/out/ 以下
"""
import json, os, sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from grid import cuts_1d, edge_profile
from down import downsample
from quant import kmeans
from parts import label_map, PARTS
from layers import build, reconcile, ORDER0
from anim import compose, make_faces, CW, CH, OX, OY
from frames import ANIMS
from collections import deque

ROOT = os.path.normpath(os.path.join(HERE, '..', 'warrior'))
SRC = os.path.join(ROOT, 'source', 'warrior_original.png')
OUT = os.path.join(ROOT, 'out')
BG = np.array([32, 24, 21])

def restore():
    im = np.asarray(Image.open(SRC).convert('RGB'))
    cx = cuts_1d(edge_profile(im, 1), 3, 7, 4.0, 0.3)
    cy = cuts_1d(edge_profile(im, 0), 3, 6, 4.0, 0.3)
    d = downsample(im, cx, cy).astype(int)
    H, W, _ = d.shape
    # 背景: 外周から色距離18未満を塗りつぶし
    dist = np.sqrt(((d - BG) ** 2).sum(2))
    bgm = np.zeros((H, W), bool); q = deque()
    for y in range(H):
        for x in range(W):
            if (x in (0, W - 1) or y in (0, H - 1)) and dist[y, x] < 18: bgm[y, x] = True; q.append((y, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < H and 0 <= nx < W and not bgm[ny, nx] and dist[ny, nx] < 18:
                bgm[ny, nx] = True; q.append((ny, nx))
    alpha = ~bgm
    C, lab = kmeans(d[alpha].astype(float), 32)
    qimg = np.zeros_like(d); qimg[alpha] = np.round(C[lab]).astype(int)
    return im, cx, cy, d, qimg, alpha, np.round(C).astype(int)

def save(arr, name, scale=1):
    img = Image.fromarray(arr.astype(np.uint8), 'RGBA' if arr.shape[2] == 4 else 'RGB')
    if scale != 1: img = img.resize((img.width * scale, img.height * scale), Image.NEAREST)
    img.save(os.path.join(OUT, name)); return name

def main():
    os.makedirs(OUT, exist_ok=True); os.makedirs(os.path.join(OUT, 'parts'), exist_ok=True)
    im, cx, cy, d, qimg, alpha, pal = restore()
    rgba = np.dstack([qimg, np.where(alpha, 255, 0)]).astype(np.uint8)
    save(rgba, 'warrior_base.png'); save(rgba, 'warrior_base_x4.png', 4)
    # 復元前後 (検証用): 単純縮小との比較
    naive = np.asarray(Image.open(SRC).convert('RGB').resize((63, 63), Image.BILINEAR))
    save(naive, 'naive_resize.png')
    L = label_map(alpha)
    layers, base = build(qimg, alpha, L)
    remain = reconcile(layers, base)
    assert remain == 0, f'静止ポーズが元画像と一致しない: {remain}px'
    faces = make_faces(layers)
    for n, lay in layers.items(): save(lay.rgba, f'parts/{n}.png')
    for k, f in faces.items(): save(f.rgba, f'parts/face_{k}.png')
    # パーツ色分け
    colors = np.array([[0, 0, 0, 0], [240, 180, 80, 255], [90, 140, 230, 255], [230, 90, 90, 255], [220, 220, 240, 255],
                       [240, 200, 60, 255], [160, 90, 220, 255], [60, 60, 120, 255], [90, 200, 120, 255], [60, 190, 190, 255]], np.uint8)
    save(colors[L], 'parts_map.png')

    meta = {'frameWidth': CW, 'frameHeight': CH, 'anchor': [OX + 34, OY + 61], 'nativeSize': [63, 63],
            'palette': ['#%02x%02x%02x' % tuple(c) for c in pal], 'grid': {'cols': len(cx) - 1, 'rows': len(cy) - 1,
            'cellWidths': np.diff(cx).tolist(), 'cellHeights': np.diff(cy).tolist()}, 'anims': {}}
    for name, a in ANIMS.items():
        frames = [(compose(layers, p, faces), dur) for p, dur in a['frames']]
        strip = np.concatenate([f for f, _ in frames], 1)
        save(strip, f'{name}.png')
        # GIF (4倍・透過)
        imgs = [Image.fromarray(f, 'RGBA').resize((CW * 4, CH * 4), Image.NEAREST) for f, _ in frames]
        # GIF は透過が1bitのため確認用に背景色付きで書き出す
        rgbs = [Image.alpha_composite(Image.new('RGBA', g.size, (40, 52, 40, 255)), g).convert('RGB') for g in imgs]
        rgbs[0].save(os.path.join(OUT, f'{name}.gif'), save_all=True, append_images=rgbs[1:], duration=[d for _, d in frames], loop=0)
        meta['anims'][name] = {'file': f'{name}.png', 'loop': a['loop'], 'durations': [d for _, d in frames],
                               'frames': len(frames), 'holdLast': a.get('hold_last', False)}
    with open(os.path.join(OUT, 'warrior.json'), 'w') as f: json.dump(meta, f, ensure_ascii=False, indent=1)
    print('ok', {k: v['frames'] for k, v in meta['anims'].items()}, 'palette', len(pal))

if __name__ == '__main__':
    main()
