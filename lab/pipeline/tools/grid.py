import sys
from PIL import Image
# 確認用: sheet.mjs の縦並びを「1 行に n 枚」に並べ替える: grid.py in out n [scale]
im=Image.open(sys.argv[1]).convert('RGB');n=int(sys.argv[3]);sc=float(sys.argv[4]) if len(sys.argv)>4 else 1
w,h=im.width,int(sys.argv[5]) if len(sys.argv)>5 else 342
k=im.height//h;o=Image.new('RGB',(w*n,h*((k+n-1)//n)))
for j in range(k):o.paste(im.crop((0,j*h,w,j*h+h)),((j%n)*w,(j//n)*h))
o.resize((int(o.width*sc),int(o.height*sc)),0).save(sys.argv[2])
