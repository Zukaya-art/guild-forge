#!/usr/bin/env python3
"""rig.js の描画結果から納品データ一式を output/ に生成する。使い方: python3 tools/export.py"""
import glob, json, os, shutil, subprocess, tempfile
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')); OUT = ROOT + '/output'
W = tempfile.mkdtemp(prefix='puhaa_')
# LINE用: 20フレーム上限のため動きの要所だけを標本化(開始時刻, 描く時刻)。合計4.00秒・ループ1回
LINE = [(0, 0), (.35, .44), (.48, .55), (.61, .69), (.75, .85), (.90, 1.0), (1.05, 1.12), (1.20, 1.32), (1.38, 1.52), (1.56, 1.75), (1.76, 1.98), (1.98, 2.14),
        (2.20, 2.32), (2.34, 2.44), (2.46, 2.56), (2.58, 2.645), (2.66, 2.69), (2.74, 2.78), (2.86, 2.90), (2.98, 4.0)]
TOTAL = 4000
def run(d, *a): subprocess.run(['node', ROOT + '/tools/render.cjs', d, *a], check=True)
with ThreadPoolExecutor(2) as ex:
    list(ex.map(lambda a: run(*a), [(W + '/all',), (W + '/line', ','.join(str(b) for _, b in LINE))]))
frames = [Image.open(f).convert('RGBA') for f in sorted(glob.glob(W + '/all/*.png'))]
shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT + '/frames')
def one(i): frames[i].resize((640, 540), Image.HAMMING).save(f'{OUT}/frames/puhaa_{i+1:03d}.png', optimize=True)
with ThreadPoolExecutor(4) as ex: list(ex.map(one, range(len(frames))))
shutil.copy(W + '/all/poses.json', OUT + '/poses.json')
# スプライトシート 12列×8行(1コマ 320×270)
cw, ch, n = 320, 270, 12
sh = Image.new('RGBA', (cw*n, ch*-(-len(frames)//n)))
for i, f in enumerate(frames): sh.paste(f.resize((cw, ch), Image.HAMMING), (i % n*cw, i//n*ch))
sh.save(OUT + '/spritesheet_12x8_320x270.png', optimize=True)
# 確認用GIF(白背景)
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-framerate', '24', '-i', OUT + '/frames/puhaa_%03d.png', '-filter_complex',
    '[0]scale=480:-1:flags=lanczos,split[a][b];[b]drawbox=c=white:t=fill:replace=1[w];[w][a]overlay=format=auto,fps=25,split[c][d];[c]palettegen=stats_mode=full[p];[d][p]paletteuse=dither=none', '-loop', '0', OUT + '/preview.gif'], check=True)
# LINE用APNG
lf = [Image.open(f).convert('RGBA').resize((320, 270), Image.HAMMING) for f in sorted(glob.glob(W + '/line/*.png'))]
st = [round(a*1000) for a, _ in LINE] + [TOTAL]; dur = [b-a for a, b in zip(st, st[1:])]
lf[0].save(OUT + '/line_apng_320x270.png', save_all=True, append_images=lf[1:], duration=dur, loop=1, disposal=0, blend=0, optimize=True)
json.dump(dict(sampled=[b for _, b in LINE], durations_ms=dur), open(OUT + '/line_apng_timing.json', 'w'))
shutil.rmtree(W); print('LINE APNG', os.path.getsize(OUT + '/line_apng_320x270.png'), 'bytes', len(lf), 'frames', sum(dur), 'ms')
