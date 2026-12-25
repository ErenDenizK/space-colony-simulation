from PIL import Image
import sys
d=sys.argv[1]
ims=[('day-room',(0,0,800,500)),('day-close',(700,480,1500,980)),('starless-near',(300,450,1100,950)),('starless-door',(0,100,800,600))]
o=Image.new('RGB',(1600,1000))
for i,(n,b) in enumerate(ims): o.paste(Image.open(f'{d}/house-{n}.jpg').crop(b),((i%2)*800,(i//2)*500))
o.save(d+'/crops.png')
