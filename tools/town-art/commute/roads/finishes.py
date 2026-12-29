"""Original periodic aggregate, cast concrete and Aoniwa street enamel artwork."""
from io import BytesIO
from pathlib import Path
from os import environ
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

cv2.setNumThreads(1)


def encode(label,image,lossless=False):
    data=BytesIO()
    if lossless: image.save(data,format='PNG',compress_level=3)
    else: image.save(data,format='JPEG',quality=95,subsampling=0)
    return label,('image/png' if lossless else 'image/jpeg'),data.getvalue()


def stone(name,tar):
    n=1024 if tar else 768
    rng=np.random.default_rng(763 if tar else 512)

    def noise(size):
        field=rng.standard_normal((size,size),dtype=np.float32)
        if size==n: return field
        coord=np.arange(n,dtype=np.float32)*(size/n)
        return cv2.remap(field,*np.meshgrid(coord,coord),cv2.INTER_CUBIC,borderMode=cv2.BORDER_WRAP)

    def blur(a,r=1.):
        pad=round(r*4)+2
        return cv2.GaussianBlur(np.pad(a,pad,mode='wrap'),(0,0),r)[pad:-pad,pad:-pad]

    # A stone's colour, polish and height are related. Keep the high-frequency
    # contrast low and let texture mips replace sub-pixel chips with the binder.
    macro=noise(5)*1.8+noise(14)*1.5+noise(32)*1.3
    grains,grit,dust=noise(n//3),noise(n//2),noise(n)
    frost=noise(n//7)
    aggregate=blur(.28*frost+.45*grains+.37*grit+.29*dust,.53)
    pockets=np.clip((-aggregate-.34)*1.8,0,1)
    chips=np.clip((aggregate-.36)*1.6,0,1)
    if tar:
        stone_warmth=noise(n//4)*2+noise(15)*1.1
        luma=macro*.92+grains*2.3+grit*3.7+dust*6.8+chips*16-pockets*17
        height=.044*grit+.052*grains+.078*dust+.21*chips-.25*pockets+.053*frost
        rough=211+macro*.77+grains*5+pockets*28-chips*32
        base=(183,185,188)
    else:
        holes=blur(np.clip((-dust-2.18)*3,0,1),.69)
        stone_warmth=noise(18)*2+noise(n//5)*1.6
        luma=macro*1.58+grains*3+grit*1.9+dust*4.9+chips*9-holes*94
        height=.04*grit+.029*grains+.065*dust+.19*chips-.7*holes
        rough=219+macro+grains*7+holes*65
        base=(224,222,217)
    def raw(a): return np.uint8(np.clip(np.round(a),0,255))
    albedo=Image.fromarray(np.dstack([raw(value+luma+stone_warmth*(1-k))
                                      for k,value in enumerate(base)]))
    def slope(axis):
        return (np.roll(height,1,axis)-np.roll(height,-1,axis))*.5
    dx,dy=slope(1),-slope(0)
    norm=127.5/np.sqrt(dx*dx+dy*dy+1)
    normal=Image.fromarray(raw(np.dstack((127.5+dx*norm,127.5+dy*norm,127.5+norm))))
    packed=Image.fromarray(np.dstack([np.full((n,n),255,dtype='u1'),raw(rough),np.zeros((n,n),dtype='u1')]))
    return {'baseColor':encode(name+' colour',albedo),
            'normal':encode(name+' microrelief',normal,True),
            'metallicRoughness':encode(name+' pores',packed)}


def signs():
    # Four paint panels. No third-party logos, photographs or font data are embedded.
    atlas=Image.new('RGB',(1024,1024),'#244858')
    fonts=Path(environ.get('COMMUTE_FONTS','C:/Windows/Fonts'))
    chalk='#fff8e1'; jade='#126778'; navy='#193e51'; sun='#f6c24e'; scarlet='#de552d'
    for i in range(4):
        bg=(jade,sun,chalk,navy)[i]
        tile=Image.new('RGB',(256,1024),bg)
        pen=ImageDraw.Draw(tile)
        def label(x,y,words,size,color,font='NotoSansSC-VF.ttf'):
            face=ImageFont.truetype(str(fonts/font),size)
            if font=='NotoSansSC-VF.ttf': face.set_variation_by_axes([700])
            l,t,r,b=pen.textbbox((0,0),words,font=face)
            pen.text((x-(l+r)/2,y-(t+b)/2),words,font=face,fill=color)
        def stroke(points,color,width): pen.line(points,fill=color,width=width,joint='curve')
        edge=(chalk,navy,jade,chalk)[i]
        pen.rounded_rectangle((10,10,245,1013),16,outline=edge,width=5)
        if i==0:
            # Town marker for the second sloping alley beside the mirror.
            for j,c in enumerate('青庭町'): label(128,118+124*j,c,102,chalk)
            label(128,456,'AONIWA',33,chalk,'NotoSans-Bold.ttf')
            stroke([(30,511),(226,511)],chalk,4)
            for j,c in enumerate('坡上'): label(128,596+112*j,c,95,chalk)
            label(128,854,'2',168,chalk,'NotoSans-Bold.ttf')
        if i==1:
            pen.polygon(((128,64),(227,234),(28,234)),fill=navy)
            pen.polygon(((128,90),(205,220),(51,220)),fill=chalk)
            label(128,170,'!',105,scarlet,'NotoSans-Bold.ttf')
            for j,c in enumerate('通学路'): label(128,355+134*j,c,116,navy)
            pen.rectangle((15,716,240,964),fill=scarlet)
            for j,c in enumerate('注意'): label(128,785+107*j,c,95,chalk)
        if i==2:
            pen.rounded_rectangle((18,15,237,244),14,fill=jade)
            label(128,138,'青',158,chalk)
            for j,c in enumerate('電力'): label(128,350+150*j,c,112,jade)
            stroke([(29,609),(227,609)],navy,5)
            label(128,689,'前巷線',53,navy)
            for k in range(23):
                w=(k*5+3)%6+1
                pen.rectangle((37+8*k,761,37+8*k+w,905),fill=navy)
        if i==3:
            # Black rubber guard sleeve, with reflected yellow chevrons. The
            # margins repeat the artwork under the seam for clean mip levels.
            y,x=np.mgrid[:1024,:256]
            phase=(5*(y-16)/992+4*(x-16)/224+.22)%1
            bright=np.clip(np.minimum(phase,.49-phase)*106,0,1)
            rng=np.random.default_rng(601)
            grit=rng.standard_normal(x.shape)*4+np.sin(x*.9)*1.7
            dark=np.array([49.,54.,57.])
            value=dark+bright[...,None]*(np.array([231.,170.,46.])-dark)+grit[...,None]
            tile=Image.fromarray(np.uint8(np.clip(value,0,255)))
        atlas.paste(tile,(256*i,0))
    return {'baseColor':encode('Aoniwa district enamel',atlas,True)}

def iron():
    """Persistent graphite pits, ochre oxidation and polished high spots."""
    n=384
    rng=np.random.default_rng(246)
    def clouds(count):
        a=rng.standard_normal((count,count),dtype=np.float32)
        co=np.arange(n,dtype=np.float32)*(count/n)
        return cv2.remap(a,*np.meshgrid(co,co),cv2.INTER_CUBIC,borderMode=cv2.BORDER_WRAP)
    def u8(a):return np.uint8(np.clip(np.round(a),0,255))
    grain=clouds(n)
    pits=np.maximum(0,.53*grain+.50*clouds(n//3)+.46*clouds(21)-.65)
    corrosion=np.clip(clouds(12)*.46+clouds(39)*.38+grain*.26+clouds(5)*.34-.63,0,1)
    light=227+clouds(6)*8+clouds(40)*7+grain*18-pits*53
    colour=np.dstack((light+10*corrosion,light-27*corrosion,light-56*corrosion))
    height=grain*.145-pits*.45+.081*clouds(n//4)
    dx=.5*(np.roll(height,1,1)-np.roll(height,-1,1))
    dy=.5*(np.roll(height,-1,0)-np.roll(height,1,0))
    scale=127.5/np.sqrt(1+dx*dx+dy*dy)
    normal=np.dstack((127.5+dx*scale,127.5+dy*scale,127.5+scale))
    rough=np.dstack((np.full((n,n),255,dtype='u1'),u8(167+pits*72+grain*13+corrosion*67),
                     u8(244-pits*46-corrosion*142)))
    return {'baseColor':encode('Foundry patina',Image.fromarray(u8(colour))),
            'normal':encode('Sand casting',Image.fromarray(u8(normal)),True),
            'metallicRoughness':encode('Oxide film',Image.fromarray(rough))}
