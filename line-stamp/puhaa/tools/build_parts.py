#!/usr/bin/env python3
"""原画(src/original.png)からパーツを切り出し、隠れている部分を補完して parts/ に書き出す。
座標はすべて原画ピクセル座標。輪郭のトレース点は原画の黒線の中心へ自動スナップさせる。"""
import json, os
import numpy as np, cv2
from PIL import Image
from scipy import ndimage as ndi

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'parts')
PAD = 60                                  # 作業キャンバスの余白
SS = 4                                    # スーパーサンプリング
im0 = np.array(Image.open(os.path.join(ROOT, 'src/original.png')).convert('RGBA')).astype(np.float32)
im = np.pad(im0, ((PAD, PAD), (PAD, PAD), (0, 0)))
im[..., 3] = np.clip((im[..., 3] - 24) / (250 - 24), 0, 1)   # 背景の半透明ゴミを除去、本体は完全不透明に
H, W = im.shape[:2]
RGB, A = im[..., :3], im[..., 3]
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); xx -= PAD; yy -= PAD
LW = 10.6

def med(x, y, r=12):
    c = RGB[y+PAD-r:y+PAD+r, x+PAD-r:x+PAD+r].reshape(-1, 3); return np.median(c, 0)
PINK = med(700, 730); WHITE = med(690, 900); BLACK = np.array([0, 0, 0], np.float32); GLASS = med(400, 760, 5)
YEL = np.median(RGB[(np.abs(RGB - [253, 208, 10]).max(2) < 14) & (yy > 900) & (yy < 1000)], 0)   # 原画のビール跡の黄金色

# --- 描画ヘルパ -------------------------------------------------------------
def spline(pts, closed=False, n=16):
    p = np.array(pts, float); k = len(p); o = []
    for i in range(k if closed else k-1):
        g = (lambda j: p[j % k]) if closed else (lambda j: p[min(max(j, 0), k-1)])
        a, b, c, d = g(i-1), g(i), g(i+1), g(i+2)
        for t in np.linspace(0, 1, n, endpoint=False):
            o.append(.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t**3))
    if not closed: o.append(p[-1])
    return np.array(o)

dark = np.clip(1 - RGB.max(2)/150, 0, 1) * A
def snap(path, r=8, closed=False, sm=6):
    """点列を法線方向に走査し、黒線の中心へ寄せる"""
    d = np.gradient(path, axis=0); nrm = np.stack([-d[:, 1], d[:, 0]], 1)
    nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)+1e-6
    s = np.arange(-r-5, r+5.01, .5)
    q = path[:, None]+nrm[:, None]*s[None, :, None]
    v = ndi.map_coordinates(dark, [q[..., 1]+PAD, q[..., 0]+PAD], order=1)
    off = []
    for row in v:
        lab, n = ndi.label(row > .5); best = 0
        for i in range(1, n+1):
            ss = s[lab == i]
            if 7 <= ss[-1]-ss[0] <= 13.5 and abs(ss.mean()) <= r and (best == 0 or abs(ss.mean()) < abs(best)): best = ss.mean() or 1e-3
        off.append(best if best else np.nan)
    off = np.array(off); ok = ~np.isnan(off); idx = np.arange(len(off))
    if ok.sum() < 5: return path
    off = np.interp(idx, idx[ok], off[ok])
    m = 'wrap' if closed else 'nearest'
    off = ndi.gaussian_filter1d(ndi.median_filter(off, 9, mode=m), sm/2, mode=m)
    return path+nrm*off[:, None]

def _pts(p): return [np.round((np.array(p)+PAD+.5)*SS*16).astype(np.int32)]
def down(m): return cv2.resize(m, (W, H), interpolation=cv2.INTER_AREA).astype(np.float32)/255
def fill(p):
    m = np.zeros((H*SS, W*SS), np.uint8); cv2.fillPoly(m, _pts(p), 255, cv2.LINE_AA, 4); return down(m)
def stroke(p, w=LW, closed=False):
    m = np.zeros((H*SS, W*SS), np.uint8); cv2.polylines(m, _pts(p), closed, 255, int(round(w*SS)), cv2.LINE_AA, 4); return down(m)

class Layer:
    def __init__(s): s.c = np.zeros((H, W, 3), np.float32); s.a = np.zeros((H, W), np.float32)
    def put(s, col, a):
        col = np.broadcast_to(np.asarray(col, np.float32), (H, W, 3)); na = a+s.a*(1-a)
        s.c = np.where(na[..., None] > 1e-4, (col*a[..., None]+s.c*(s.a*(1-a))[..., None])/np.maximum(na, 1e-4)[..., None], 0); s.a = na; return s
    def cut(s, m): s.a = s.a*m; return s

manifest = {}
def save(name, L, order_note=''):
    # 目に見えない微細ノイズ(±数階調)だけを代表色へ揃え、容量を抑える
    if name not in ('counter', 'mug_lines', 'mug_shadow', 'mug_residue'):
        for q, tol in ((WHITE, 9), (YEL, 16), (np.zeros(3), 14)):
            L.c = np.where((np.abs(L.c-q).max(2) <= tol)[..., None], np.round(q), L.c)
    if name == 'mug':
        L.c = np.where((np.abs(L.c-GLASS).max(2) <= 3)[..., None], np.round(GLASS), L.c)
    a = np.round(np.clip(L.a, 0, 1)*255); c = np.clip(np.round(L.c), 0, 255); c[a == 0] = 0
    ys, xs = np.where(a > 0); x0, x1, y0, y1 = xs.min(), xs.max()+1, ys.min(), ys.max()+1
    Image.fromarray(np.dstack([c, a]).astype(np.uint8)[y0:y1, x0:x1]).save(f'{OUT}/{name}.png', optimize=True)
    manifest[name] = dict(x=int(x0-PAD), y=int(y0-PAD), w=int(x1-x0), h=int(y1-y0), label=order_note)

def box(x0, y0, x1, y1): return ((xx >= x0) & (xx < x1) & (yy >= y0) & (yy < y1)).astype(np.float32)
def flatten_pink(c):
    """原画の微細なノイズだけを均す(色は原画の中央値)"""
    d = np.abs(c-PINK).max(2); return np.where((d < 14)[..., None], PINK, c)

lab, n = ndi.label(A > .25)
big = lab[640+PAD, 700+PAD]
CAT = np.where(lab == big, A, 0)
src = flatten_pink(RGB)

# --- 胴体 --------------------------------------------------------------------
rc = snap(spline([(1032, 530), (1048, 565), (1057, 600), (1058, 625), (1057, 645)]))
lc = snap(spline([(348, 530), (330, 565), (320, 600), (317, 625), (318, 645)]))
for q, sg in ((rc, -1), (lc, 1)): q[:, 0] += sg*5*np.clip((640-q[:, 1])/35, 0, 1)   # 頭が回転しても上端が飛び出さないよう内側へ逃がす
R = np.vstack([rc, spline([rc[-1], (1053, 690), (1035, 770), (1008, 850), (992, 925), (992, 948), (998, 985), (1001, 1033), (1001, 1070)])[1:]])
Lm = np.vstack([lc, spline([lc[-1], (324, 690), (343, 770), (367, 850), (380, 925), (383, 960), (382, 1000), (380, 1033), (379, 1070)])[1:]])
body = Layer().put(PINK, fill(np.vstack([Lm, R[::-1]]))).put(BLACK, np.maximum(stroke(Lm), stroke(R)))
th = np.linspace(0, 2*np.pi, 260, endpoint=False)
belly = np.stack([690+175*np.cos(th), 962+172*np.sin(th)], 1)
top = belly[:, 1] < 1025
sb = snap(belly, 14, True); vis = (sb[:, 0] > 700) & (sb[:, 1] < 1012)
# 右半分と左上は原画の線を実測。ジョッキに完全に隠れた左下だけ、原画で白く見えている範囲と矛盾しない曲線で補完
r = sb[vis]; r = r[np.argsort(r[:, 1])]; arc = np.vstack([r, spline([r[-1], (858.5, 1036), (846, 1070)])[1:]]); lv = sb[(sb[:, 0] < 700) & (sb[:, 0] > 575) & (sb[:, 1] < 860)]; lv = lv[np.argsort(-lv[:, 0])]
left = spline([lv[-1], (560, 829), (540, 847), (520, 869), (503, 900), (493, 940), (489, 985), (494, 1036), (504, 1070)])
left = np.vstack([lv[-40:], left]); left = np.stack([ndi.gaussian_filter1d(left[:, i], 9, mode='nearest') for i in (0, 1)], 1); lv = lv[:-40]
bel = np.vstack([arc[::-1], lv, left])
body.put(WHITE, fill(bel)).put(BLACK, stroke(bel, LW))
nv = np.clip((235-RGB.max(2))/235, 0, 1)*box(645, 970, 710, 1030); body.put(BLACK, nv)
body.cut((yy < 1066).astype(np.float32)); body.cut((yy >= 610).astype(np.float32))
save('body', body, '胴体(ジョッキ・拳に隠れた輪郭と腹を補完)')

# --- 頭部 --------------------------------------------------------------------
def blackA(): return np.clip((PINK[1]-RGB[..., 1])/PINK[1], 0, 1)
bA = blackA()
eyeL, eyeR = box(520, 470, 618, 548), box(765, 465, 862, 545)
nl = box(640, 486, 738, 526)
beard_sil = ndi.binary_fill_holes((dark > .5)*box(545, 520, 840, 700) > 0)
bl, _ = ndi.label(beard_sil); beard_sil = bl == bl[600+PAD, 620+PAD]
near = ndi.binary_dilation(beard_sil, iterations=5)
face_clear = np.clip(eyeL+eyeR+nl+near, 0, 1)
wh = box(380, 530, 480, 662)+box(900, 525, 1005, 665); bh = box(485, 580, 552, 636)+box(835, 578, 902, 634)
head = Layer().put(np.where(((face_clear+wh+bh) > 0)[..., None], PINK, src), CAT*(yy < 640))
# 頭部は y=640 で切る。胴体側の輪郭と重なり、首関節の継ぎ目は見えない
save('head', head, '頭部(耳・額の縞を含む)')
wl, wn = ndi.label(bA*wh > .1); ws = ndi.sum(np.ones_like(wl), wl, range(1, wn+1)); wk = np.isin(wl, 1+np.where(ws > 350)[0])
save('whiskers', Layer().put(BLACK, bA*wh*wk), 'ひげ6本')
BLUSH = RGB[(bh > 0) & (RGB[..., 1] < 135) & (RGB[..., 0] > 230)]; BLUSH = np.median(BLUSH, 0)
save('blush', Layer().put(BLUSH, np.clip((PINK[1]-4-RGB[..., 1])/(PINK[1]-4-BLUSH[1]), 0, 1)*bh), '頬の赤み')
save('eyes', Layer().put(BLACK, np.where(bA > .06, bA, 0)*(eyeL+eyeR)), '目(眉毛ではない)')
nose_poly = fill([(660, 518), (720, 518), (716, 543), (691, 568), (666, 543)])
save('nose', Layer().put(BLACK, np.where(bA > .06, bA, 0)*np.clip(nl+nose_poly*near*(RGB[..., 0] < 200), 0, 1)), '鼻と鼻上の短線')
mouthP = spline([(658, 612), (672, 650), (689, 682)], n=20); mouthP = np.vstack([snap(np.array([(660+29*t, 622+60*t) for t in np.linspace(0, 1, 30)]), 6)[:-2], [[689.5, 682.5]], snap(np.array([(690+29*t, 682-60*t) for t in np.linspace(0, 1, 30)]), 6)[2:]])
mfill = np.vstack([[[664, 606]], mouthP, [[716, 606]]])
save('mouth', Layer().put(WHITE, fill(mfill)).put(BLACK, stroke(mouthP, 9.6)), '白い逆三角形の口')
mcut = fill([(690, 608), (674, 622), (660, 630), (650, 640), (684, 700), (696, 700), (730, 640), (720, 630), (706, 622)])
edge = ndi.binary_erosion(beard_sil, iterations=3)
ba = np.where(edge, 1, np.where(near, bA, 0))*(1-mcut)
bc = np.where((edge & (RGB.min(2) > 225))[..., None], WHITE, np.where(edge[..., None], RGB, BLACK))
save('beard', Layer().put(bc, ba), '白い泡ひげ')

# --- 尻尾 --------------------------------------------------------------------
tr = snap(spline([(1008, 969), (1040, 966), (1065, 957), (1090, 939), (1110, 917), (1130, 896), (1158, 888), (1183, 901), (1193, 927), (1185, 960), (1165, 990), (1130, 1015), (1095, 1032)]), 6)
tp = np.vstack([[[975, 966]], tr, [[1060, 1050], [975, 1060]]])
tail = Layer().put(PINK, fill(tp)).put(np.where((RGB.max(2) < 200)[..., None], RGB, PINK), CAT*fill(np.vstack([[[1004, 968]], tr, [[1075, 1027], [1010, 1027]]]))).put(BLACK, stroke(np.vstack([[[975, 966]], tr, [[1060, 1043]]])))
save('tail', tail, '尻尾(付け根を補完)')

# --- 反対側の腕・拳・親指 -----------------------------------------------------
ar = snap(spline([(1103, 803), (1112, 820), (1118, 845), (1117, 870), (1108, 895), (1090, 918), (1060, 938), (1030, 948), (1010, 950), (987, 945)]), 5)
ap = np.vstack([spline([(1044, 718), (1057, 740), (1073, 762), (1088, 782), ar[0]])[:-1], ar])
arm = Layer().put(PINK, fill(np.vstack([ap, [[965, 930], [965, 740], [1030, 712]]]))).put(BLACK, stroke(ap))
save('arm_r', arm, '反対側の腕(肩〜肘を補完)')
f1 = [(1015, 737), (1000, 733), (985, 733), (960, 739), (943, 752), (936, 770), (938, 785), (947, 796)]
f2 = [(945, 796), (930, 808), (925, 825), (928, 840), (939, 851)]
f3 = [(936, 851), (927, 862), (925, 876), (932, 893), (950, 908), (980, 917), (1010, 915), (1040, 905), (1065, 887), (1083, 858), (1091, 825), (1090, 795), (1082, 768), (1068, 750), (1053, 738)]
F1, F2, F3 = [snap(spline(p), 5) for p in (f1, f2, f3)]
g1, g2 = spline([(947, 796), (957, 799), (967, 799)]), spline([(938, 850), (948, 853), (957, 853)])
F1b = F1[F1[:, 0] < 984]; F3b = F3[~((F3[:, 0] > 1000) & (F3[:, 1] < 762))]
closing = spline([F3b[-3], F3b[-1], (1064, 746), (1046, 735), (1022, 729.5), (1000, 730), F1b[0], F1b[3]])
fist = Layer().put(PINK, fill(np.vstack([F1b, F2, F3b, closing])))
for q in (F1b, F2, F3b, g1, g2, closing): fist.put(BLACK, stroke(q))
save('fist_r', fist, '反対側の拳(親指を畳んだ状態の上辺を補完)')
T = snap(spline([(997, 730), (988, 712), (987, 695), (995, 675), (1010, 660), (1035, 653), (1057, 659), (1069, 675), (1071, 692), (1066, 712), (1053, 737)]), 5)
thumb = Layer().put(PINK, fill(np.vstack([T, [[1056, 748], [1024, 758], [1012, 748]]])))
thumb.put(BLACK, stroke(T))
thumb.put(BLACK, stroke(F1[:max(4, len(F1)//5)]))          # 原画の「拳の上辺が親指の付け根に少し食い込む」線
save('thumb', thumb, '親指(回転して立ち上がる)')

# --- カウンター ----------------------------------------------------------------
ct = RGB.copy(); ca = np.where((yy >= 1030), CAT, 0)
def col(x): return np.median(RGB[:, x+PAD-1:x+PAD+2], 1), CAT[:, x+PAD]
(cl, al), (cr, ar_) = col(138), col(504)
for x in range(219, 509):
    t = (x-219)/289; k = min(1, (x-219)/14, (508-x)/6); m = slice(1033+PAD, (1078 if x < 262 else 1092)+PAD)
    ct[m, x+PAD] = ct[m, x+PAD]*(1-k)+(cl*(1-t)+cr*t)[m]*k
free, fa = col(140)
for x in range(110, 1252):
    m = slice(1028+PAD, 1040+PAD); ct[m, x+PAD] = free[m]; ca[m, x+PAD] = np.where(yy[m, 0] < 1030, 0, fa[m])
save('counter', Layer().put(ct, ca), '木製カウンター(ジョッキ下の木目を補完)')

# --- ジョッキ ------------------------------------------------------------------
mp = [(271, 700), (257.5, 800), (243, 900), (227, 1000), (224, 1016), (229, 1031), (243, 1046), (277, 1061), (327, 1071), (377, 1075), (427, 1074), (460, 1067), (483, 1053), (492, 1033),
      (498, 983), (510, 910), (523, 830), (533, 757), (537, 720), (536, 705), (527, 695), (510, 686), (477, 675), (427, 667), (370, 664), (317, 667), (287, 674), (275, 682)]
M = snap(spline(mp, True), 5, True); mm = fill(M)
shadow = np.clip(fill(M+[3, 11])-0, 0, 1)*((yy > 1045) & (yy < 1112))
save('mug_shadow', Layer().put((120, 60, 20), ndi.gaussian_filter(shadow, .8)*.26), 'ジョッキの接地影')
# ビール跡の範囲(手動ポリゴン。数字・黒猫に触れないこと)
res = sum(fill(p) for p in (
    [(326, 717), (351, 717), (352, 723), (384, 723), (384, 712), (397, 712), (396, 726), (384, 743), (364, 746), (360, 764), (348, 770), (335, 764), (334, 742), (326, 736)],
    [(301, 848), (320, 848), (320, 895), (317, 918), (324, 940), (324, 962), (347, 966), (349, 984), (322, 984), (304, 992), (284, 978), (284, 942), (300, 915), (299, 890)],
    [(444, 878), (450, 871), (462, 871), (466, 880), (464, 896), (456, 903), (446, 899)],
    [(373, 987), (376, 973), (402, 971), (425, 962), (440, 943), (445, 921), (463, 921), (462, 960), (456, 1005), (440, 1012), (424, 1009), (386, 1001)])) > .5
clean = RGB.copy(); clean[res] = GLASS
sm = np.stack([ndi.gaussian_filter(clean[..., i], 2) for i in range(3)], 2); rim_ = ndi.binary_dilation(res, iterations=2) & (clean.min(2) > 200); clean[rim_] = sm[rim_]
el = stroke(spline([(376, 992), (397, 996.5), (416, 1000.5), (435, 1005), (449, 1012)]), 5.2)*ndi.binary_dilation(res); clean = clean*(1-el[..., None])+np.array([66, 66, 68])*el[..., None]
dl = stroke([(364, 717.5), (379, 719.5)], 5.5); clean = clean*(1-dl[..., None])+np.array([66, 66, 68])*dl[..., None]
mask_in = ndi.binary_erosion(mm > .5, iterations=0)
mug = Layer().put(clean, mm).put(BLACK, stroke(M, LW, True))
save('mug', mug, 'ジョッキ本体(3858・黒猫入り、ビール跡を除去)')
save('mug_residue', Layer().put(RGB, ndi.gaussian_filter(res.astype(np.float32), .6)), '飲み終わりの泡・ビール跡')
lum = clean.mean(2); inner = fill(M)*(1-stroke(M, LW, True))
ln = np.clip((226-lum)/226, 0, 1); hi = np.clip((ndi.gaussian_filter(lum, 1.2)-248)/4, 0, 1)*.30
save('mug_lines', Layer().put(np.where((ln > .02)[..., None], 0, 255), np.where(ln > .02, ln, hi)*inner*box(262, 690, 530, 1050)), 'ビールの手前に重ねるガラスの線・数字・黒猫・ハイライト')

# --- ジョッキ側の手・取っ手 -------------------------------------------------------
ho = snap(spline([(262, 731), (240, 732), (217, 738), (197, 753), (184, 773), (170, 810), (164, 855), (169, 905), (178, 937), (188, 955), (207, 968), (232, 974)]), 4)
hi_ = spline([(258, 769), (243, 770), (231, 777), (214, 795), (204, 825), (203, 865), (208, 903), (217, 926), (225, 932), (236, 934)])
handle = Layer().put(WHITE, fill(np.vstack([ho, hi_[::-1]]))).put(BLACK, np.maximum(stroke(ho), stroke(hi_, 9)))
save('handle', handle, '取っ手(手で隠れた部分を補完)')
h1 = [(238, 833), (244, 818), (243, 803), (236, 787), (220, 777), (200, 775), (177, 782), (153, 800), (135, 830), (127, 863), (132, 893), (145, 915), (167, 928), (187, 930), (207, 925), (227, 912), (235, 897), (235, 884), (230, 874)]
h2 = [(230, 874), (241, 868), (245, 856), (243, 843), (236, 833)]
HA = np.vstack([snap(spline(h1), 4), spline(h2)])
hand = Layer().put(PINK, fill(HA)).put(BLACK, stroke(HA, LW, True))
for q in ([(218, 833), (238, 833)], [(217.5, 875), (236, 875)]): hand.put(BLACK, stroke(q))
save('hand_l', hand, 'ジョッキ側の手(取っ手を握る)')

# --- 文字・エフェクト ------------------------------------------------------------
core = ndi.binary_opening((RGB[..., 2] < 110) & (A > .5) & (yy < 440) & (lab != big), iterations=1)
cl, k = ndi.label(core); inT = lab == lab[int(75+PAD), 450+PAD]; groups = {'text': [], 'fx_left': [], 'fx_right': []}
for i in range(1, k+1):
    s = cl == i; ar = s.sum()
    if ar < 300: continue
    cy, cx_ = ndi.center_of_mass(s); cx_ -= PAD
    groups['fx_left' if cx_ < 225 else 'fx_right' if cx_ > 1155 else 'text'].append(i)
print({g: len(v) for g, v in groups.items()})
for g, ids in groups.items():
    s = ndi.binary_fill_holes(np.isin(cl, ids)) if g != 'text' else np.isin(cl, ids)
    dist = ndi.distance_transform_edt(~s); others = np.isin(cl, sum([v for q, v in groups.items() if q != g], []))
    dO = ndi.distance_transform_edt(~others); own = dist <= dO
    halo = np.clip(10.5-dist, 0, 1)
    a = np.where(own, np.maximum(halo, A*inT*(dist < (24 if g == 'text' else 12))), halo)
    c = np.where((own & (A > .6))[..., None], RGB, WHITE)
    a = np.where(own & (dist > 10.5) & (RGB.min(2) < 225), 0, a)
    save(g, Layer().put(c, a), {'text': '文字「ぷはーっ」', 'fx_left': '左の強調線', 'fx_right': '右の強調線(！)'}[g])
for name, pt, lb in (('breath', (1210, 540), '白い吐息'), ('fx_thumb', (1130, 690), '親指の強調線')):
    s = np.where(lab == lab[pt[1]+PAD, pt[0]+PAD], A, 0)
    save(name, Layer().put(RGB, s), lb)

r1 = lambda p, s=1: [[round(float(x), 1), round(float(y), 1)] for x, y in p[::s]]
colors = {k: [int(round(v)) for v in c] for k, c in dict(pink=PINK, white=WHITE, blush=BLUSH, beer=YEL).items()}
json.dump(dict(size=[1361, 1156], lineWidth=LW, colors=colors, parts=manifest), open(f'{OUT}/parts.json', 'w'), ensure_ascii=False, indent=1)
print(colors)
