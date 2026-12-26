#!/usr/bin/env python3
"""preview.template.html に rig.js・パーツ・原画・APNG を埋め込み、単体で開ける index.html を生成する。"""
import base64, json, os
R = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')) + '/'
b = lambda f: base64.b64encode(open(R+f, 'rb').read()).decode(); u = lambda f: 'data:image/png;base64,' + b(f)
m = json.load(open(R+'parts/parts.json')); h = open(R+'preview.template.html').read()
for k, v in {'RIG': open(R+'rig.js').read(), 'META': json.dumps(m, ensure_ascii=False), 'SRC': json.dumps({k: u(f'parts/{k}.png') for k in m['parts']}),
             'ORIG': json.dumps(u('src/original.png')), 'APNG': json.dumps(b('output/line_apng_320x270.png'))}.items(): h = h.replace(f'/*{k}*/', v, 1)
open(R+'index.html', 'w').write(h); print('index.html', len(h)//1024, 'KB')
