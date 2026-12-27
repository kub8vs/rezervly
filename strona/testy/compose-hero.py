# python3 -I strona/testy/compose-hero.py base.png laptop.png phone.png outdir
import sys,json
import numpy as np
from PIL import Image, ImageFilter, ImageDraw
from collections import deque
base,lap,ph,out=sys.argv[1:5]
B=Image.open(base).convert('RGB');im=np.asarray(B).astype(int);H,W,_=im.shape
def comp(seed,tol=26):
    c=im[seed];mask=(np.abs(im-c).sum(2)<tol);seen=np.zeros((H,W),bool);q=deque([seed]);seen[seed]=True
    while q:
        y,x=q.popleft()
        for dy,dx in((1,0),(-1,0),(0,1),(0,-1)):
            ny,nx=y+dy,x+dx
            if 0<=ny<H and 0<=nx<W and not seen[ny,nx] and mask[ny,nx]:seen[ny,nx]=True;q.append((ny,nx))
    ys,xs=np.nonzero(seen);s=xs+ys;d=xs-ys
    q=[(xs[s.argmin()],ys[s.argmin()]),(xs[d.argmax()],ys[d.argmax()]),(xs[s.argmax()],ys[s.argmax()]),(xs[d.argmin()],ys[d.argmin()])]
    return seen,q
def coeffs(dst,src):
    A=[];b=[]
    for (x,y),(u,v) in zip(dst,src):
        A+= [[x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]];b+=[u,v]
    return np.linalg.solve(np.array(A,float),np.array(b,float)).tolist()
res=B.copy()
for seed,shot in [((690,1600),lap),((930,2356),ph)]:
    m,q=comp(seed)
    # fill holes (anti-aliased text-free placeholder): close the mask
    M=Image.fromarray((m*255).astype('uint8')).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    S=Image.open(shot).convert('RGB');sw,sh=S.size
    if shot==ph:
        # telefon: pasek pod wycięciem, żeby nagłówek nie chował się pod nim (dół przycięty o tyle samo)
        pad=round(sh*0.065);top=S.getpixel((sw//2,2));T=Image.new('RGB',(sw,sh),top);T.paste(S.crop((0,0,sw,sh-pad)),(0,pad));S=T
    # expand quad by 2px outward so edges sit under the bezel
    cx=sum(p[0] for p in q)/4;cy=sum(p[1] for p in q)/4
    q2=[(x+(2 if x>cx else -2),y+(2 if y>cy else -2)) for x,y in q]
    warped=S.transform((W,H),Image.PERSPECTIVE,coeffs(q2,[(0,0),(sw,0),(sw,sh),(0,sh)]),Image.BICUBIC)
    if shot==ph:
        # telefon: gładka maska z zaokrąglonego prostokąta w układzie ekranu, przekształcona tą samą perspektywą,
        # minus wycięcie (ciemne piksele zdjęcia w górnej części ekranu)
        R=Image.new('L',(sw,sh),0);ImageDraw.Draw(R).rounded_rectangle((3,3,sw-4,sh-4),radius=round(sw*0.085),fill=255)
        Rw=R.transform((W,H),Image.PERSPECTIVE,coeffs(q2,[(0,0),(sw,0),(sw,sh),(0,sh)]),Image.BICUBIC)
        ys=[y for _,y in q];top=min(ys);hh=max(ys)-top
        lum=np.asarray(B.convert('L')).astype(int);notch=np.zeros((H,W),bool)
        y0,y1=int(top),int(top+hh*0.09);notch[y0:y1]=(lum[y0:y1]<58)
        notch&=~m  # tylko to, czego wypełnienie nie objęło
        N=Image.fromarray((notch*255).astype('uint8')).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.6))
        M=Image.fromarray(np.clip(np.asarray(Rw).astype(int)-np.asarray(N).astype(int),0,255).astype('uint8'))
    if shot==lap:
        # laptop: maska z czworokąta ekranu (odbicie na szarym polu psuło maskę z wypełnienia)
        pm=Image.new('L',(W,H),0);ImageDraw.Draw(pm).polygon([(x+(1 if x<cx else -1),y+(1 if y<cy else -1)) for x,y in q],fill=255)
        M=pm.filter(ImageFilter.GaussianBlur(0.7))
    # subtle glass: keep 6% of a diagonal sheen
    sheen=np.linspace(1.0,0.0,W)[None,:]*np.linspace(1.0,0.4,H)[:,None]
    wa=np.asarray(warped).astype(float);wa=wa*0.97+255*0.035*sheen[...,None]
    warped=Image.fromarray(np.clip(wa,0,255).astype('uint8'))
    res=Image.composite(warped,res,M)
def save(img,name,widths):
    for w in widths:
        r=img.resize((w,round(w*img.size[1]/img.size[0])),Image.LANCZOS)
        r.save(out+f'/hero-{name}-{w}.jpg',quality=82,progressive=True);r.save(out+f'/hero-{name}-{w}.webp',quality=80)
    print(name,img.size)
def stretch(box,size,seed):
    # gładkie tło rozciągnięte z brzegu zdjęcia, z lekkim szumem, żeby nie było pasów
    a=np.asarray(res.crop(box).resize(size,Image.BICUBIC)).astype(np.int16);a+=np.random.default_rng(seed).integers(-1,2,a.shape,dtype=np.int16)
    return Image.fromarray(np.clip(a,0,255).astype('uint8'))
# komputer: skala zależy tylko od szerokości okna (urządzenia zajmują prawe 58%), a zapas tła u góry i u dołu przycina okno
ext=500
strip=stretch((0,0,560,H),(560+ext,H),1);wide=Image.new('RGB',(W+ext,H));wide.paste(strip,(0,0));wide.paste(res.crop((560,0,W,H)),(560+ext,0))
res=wide;up,dn=540,500;WW=W+ext
tall=Image.new('RGB',(WW,H+up+dn));tall.paste(stretch((0,0,WW,150),(WW,up+150),2),(0,0));tall.paste(res.crop((0,150,WW,H-90)),(0,up+150));tall.paste(stretch((0,H-90,WW,H),(WW,dn+90),3),(0,up+H-90))
save(tall,'w',(3000,2200,1600))
# telefon: telefon i prawa część laptopa; tablet w pionie: oba urządzenia w całości
save(tall.crop((2020,690,3150,1945)),'m',(900,600))
save(tall.crop((1090,500,3180,2140)),'t',(1600,1100))
