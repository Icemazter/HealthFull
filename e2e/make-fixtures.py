"""Make the pictures the E2E tests need, in the folder given (default: here):
barcode.y4m, a fake-camera video of an EAN-13 barcode (7310000000010), and
meal.png, a 3000x2000 photo stand-in. Needs Pillow."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw
L=["0001101","0011001","0010011","0111101","0100011","0110001","0101111","0111011","0110111","0001011"]
G=["0100111","0110011","0011011","0100001","0011101","0111001","0000101","0010001","0001001","0010111"]
R=["1110010","1100110","1101100","1000010","1011100","1001110","1010000","1000100","1001000","1110100"]
P=["LLLLLL","LLGLGG","LLGGLG","LLGGGL","LGLLGG","LGGLLG","LGGGLL","LGLGLG","LGLGGL","LGGLGL"]
def ean(d12):
    s=sum(int(c)*(3 if i%2 else 1) for i,c in enumerate(d12)); d=d12+str((10-s%10)%10)
    bits="101"+"".join((L if p=="L" else G)[int(c)] for p,c in zip(P[int(d[0])],d[1:7]))+"01010"+"".join(R[int(c)] for c in d[7:])+"101"
    return d,bits
code,bits=ean("731000000001")
W,H=1280,720; img=Image.new("RGB",(W,H),"white"); dr=ImageDraw.Draw(img)
m=6; x0=(W-len(bits)*m)//2
for i,b in enumerate(bits):
    if b=="1": dr.rectangle([x0+i*m,220,x0+i*m+m-1,500],fill="black")
out=Path(sys.argv[1] if len(sys.argv)>1 else ".")
# Three seconds of the same black and white frame (4:2:0, neutral colour planes)
frame=b"FRAME\n"+img.convert("L").tobytes()+bytes([128])*(W*H//2)
(out/"barcode.y4m").write_bytes(f"YUV4MPEG2 W{W} H{H} F10:1 Ip A1:1 C420jpeg\n".encode()+frame*30)
Image.new("RGB",(3000,2000),(120,160,90)).save(out/"meal.png")
