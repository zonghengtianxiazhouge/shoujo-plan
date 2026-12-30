"""Original yard finishes. All patterns are generated locally in physical scale."""
from math import tau

import cv2
import numpy as np
from PIL import Image

from aggregate import pixels
from finishes import encode


class Surface:
    def __init__(self,w,h,seed):
        self.w,self.h=w,h
        self.rng=np.random.default_rng(seed)
        y,x=np.mgrid[:h,:w].astype('f')
        self.x=x/w
        self.y=y/h

    def grain(self,w,h=None,dx=0.,dy=0.):
        h=h or w
        src=self.rng.standard_normal((h,w),dtype='f')
        if w==self.w and h==self.h:return src
        return cv2.remap(src,(self.x+dx)*w,(self.y+dy)*h,cv2.INTER_CUBIC,
                         borderMode=cv2.BORDER_WRAP)

    def maps(self,name,color,height,rough,metal=0.):
        dx=.5*(np.roll(height,1,1)-np.roll(height,-1,1))
        dy=.5*(np.roll(height,-1,0)-np.roll(height,1,0))
        scale=127.5/np.sqrt(dx*dx+dy*dy+1.)
        normal=pixels(np.dstack((127.5+scale*dx,127.5+scale*dy,127.5+scale)))
        orm=np.empty_like(normal)
        orm[:,:,0]=255
        orm[:,:,1]=pixels(rough)
        orm[:,:,2]=pixels(metal)
        return dict(baseColor=encode(name+' pigment',Image.fromarray(pixels(np.dstack(color)))),
                    normal=encode(name+' relief',Image.fromarray(normal),True),
                    metallicRoughness=encode(name+' finish',Image.fromarray(orm)))


def powder(metal):
    """Anodised extruded aluminium or lightly orange-peeled baked paint."""
    a=Surface(768,768,44399 if metal else 22976)
    fleck=a.grain(768)
    cloud=a.grain(13)
    face=a.grain(264)
    brushing=a.grain(7,527)*.74+a.grain(16,236)*.26
    if metal:
        surface=245.+3.2*cloud+5.6*brushing+2.2*face+2.65*fleck
        height=.023*face+.041*brushing+.021*fleck
        rough=181.+13.*brushing+9.8*cloud+6.1*fleck
        return a.maps('Anodised rail',(surface-1.,surface,surface+2.),height,
                      rough,237.-6.7*face+2.5*fleck)
    bloom=np.clip(.52*cloud+.46*a.grain(67)+.38*face-.97,0.,1.)
    surface=242.+3.3*cloud+3.4*face+2.5*fleck-11.2*bloom
    height=.041*face+.029*fleck+.023*cloud+.018*brushing
    rough=194.+16.7*face+6.3*cloud+21.1*bloom
    return a.maps('Powder coat',(surface,surface+.4,surface-2.*bloom),height,rough,205.+8.*face)


def cedar():
    """Sawcut cedar with local grain deflection around the knots; UV runs lengthwise."""
    a=Surface(1376,384,34132)
    x,y=a.x,a.y
    sweep=.012*np.sin(tau*x)+.004*np.sin(tau*2.*x)+.0052*a.grain(5,3)
    curl=np.zeros_like(x)
    core=np.zeros_like(x)
    for u,v,w in ((.242,.346,.021),(.705,.829,.014),(.867,.255,.019)):
        d=(x-u)/w
        z=(y-v)/(w*3.41)
        r=d*d+z*z
        curl+=.081*z*np.exp(-.617*r)
        core+=np.exp(-.8*r)
    grain_y=sweep+curl
    late=a.grain(4,47,dy=grain_y)
    fibres=a.grain(11,189,dy=grain_y)
    edge=a.grain(103,243,dy=grain_y)
    cut=a.grain(1001,51)
    bands=np.clip(.664*late+.41*fibres+.124*edge-.43,0.,1.)
    tone=222.+9.2*late+8.61*fibres+3.51*edge+2.2*cut-38.*bands-54.*core+9.9*a.grain(3,7)
    relief=.057*fibres+.048*late+.022*edge-.207*bands-.299*core+.014*cut
    rough=194.+14.*late+6.*fibres-26.*bands+14.*core
    return a.maps('Cedar heartwood',(tone+6.,tone-3.7-4.1*bands,tone-11.2-5.*bands),
                  relief,rough)


def wall():
    a=Surface(1280,1024,60285)
    grit=a.grain(a.w,a.h)
    chips=a.grain(327,273)
    float_marks=.63*a.grain(49,7)+.47*a.grain(24,71)
    powder=a.grain(108,97)
    pores=np.clip(-.661*grit-.38*chips-.247*powder-1.03,0.,1.)
    salt=np.clip(.47*powder+.46*a.grain(28,52)+.43*grit-.87,0.,1.)
    line=a.y+.054*a.grain(15,3)+.029*a.grain(48,5)+.015*chips
    damp=np.clip((line-.722)*4.12,0.,1.)
    damp*=np.clip((1.-a.y)*15.,0.,1.)
    light=228.+6.4*grit+6.75*chips+6.3*float_marks+5.1*powder-46.*pores+13.6*salt
    height=.062*grit+.101*chips+.089*powder+.119*float_marks-.242*pores+.1*salt
    rough=213.+9.8*powder+15.8*float_marks+32.*pores-26.*damp
    return a.maps('Rendered block',(light-36.*damp+2.,light-32.*damp,light-48.*damp-3.),
                  height,rough)


def apron():
    """Broom-scored light concrete, with some rubbed limestone faces."""
    a=Surface(1232,1232,607417)
    fine=a.grain(a.w)
    grout=a.grain(66)
    cut=.61*a.grain(12,317)+.48*a.grain(7,651)
    cloud=a.grain(6)
    flakes=a.grain(271)
    rub=np.clip(.531*grout+.362*cloud+.384*flakes-.44,0.,1.)
    pits=np.clip(-.51*fine-.51*flakes-.13*grout-1.266,0.,1.)
    light=225.+6.21*fine+6.2*cut+5.7*cloud+5.11*flakes+4.2*grout-38.*pits+4.*rub
    height=.062*fine+.071*cut+.090*flakes+.080*grout-.242*pits
    rough=205.+13.4*cut+11.2*cloud-36.*rub+18.*pits
    return a.maps('Broom concrete',(light+2.+3.8*rub,light,light-3.6-3.6*rub),
                  height,rough)


def awning():
    """Faint extrusion webs. One repeat across a bay and two down its slope."""
    a=Surface(768,1152,12357)
    satin=a.grain(314,9)
    scuff=a.grain(227,119)
    dry=a.grain(13,47)
    # Keep the ridges pale and low enough for mips to remove them at distance.
    phase=56.*a.x+.013*a.grain(8,5)
    web=np.exp(-((phase-np.round(phase))/.117)**2)
    film=np.clip(.39*scuff+.51*dry+.41*satin-.786,0.,1.)
    light=245.+7.42*web+2.5*satin+1.5*scuff-6.04*film
    height=.11*web+.013*satin+.011*scuff+.048*dry
    rough=162.+23.*web+6.*satin+10.*dry+25.*film
    return a.maps('Smoke twinwall',(light-4.,light-.8,light+1.6),height,rough)



def plates():
    """One mechanical meter dial and three printed outdoor equipment plates."""
    from math import cos, sin
    from os import environ
    from pathlib import Path
    from PIL import ImageDraw, ImageFont
    fonts=Path(environ.get('COMMUTE_FONTS','C:/Windows/Fonts'))
    pale='#edead9'
    ink='#37423f'
    red='#ae4332'
    green='#416257'
    atlas=Image.new('RGB',(1024,1024),ink)
    pen=ImageDraw.Draw(atlas)
    def words(text,x,y,size,color,latin=False):
        file='NotoSans-Bold.ttf' if latin else 'NotoSansSC-VF.ttf'
        f=ImageFont.truetype(str(fonts/file),size)
        if not latin:f.set_variation_by_axes([700])
        l,t,r,b=pen.textbbox((0,0),text,font=f)
        pen.text((x-(l+r)/2,y-(t+b)/2),text,font=f,fill=color)
    pen.rectangle((0,0,511,511),fill=pale)
    pen.ellipse((26,26,486,486),outline='#978976',width=4)
    pen.arc((86,86,426,426),171,367,fill=ink,width=3)
    for i in range(41):
        t=tau*(.475+i*.01375)
        length=38 if i%5==0 else 17
        a,b=cos(t),sin(t)
        pen.line((256+a*175,256+b*175,256+a*(175+length),256+b*(175+length)),
                 fill=red if i>=35 else ink,width=6 if i%5==0 else 3)
        if i%10==0:words(str(i//2),256+a*144,256+b*144,30,ink,True)
    words('A',256,196,39,ink,True)
    words('積算電力量計',256,314,23,ink)
    for i,c in enumerate('06732'):
        x=172+42*i
        color=red if i==4 else ink
        pen.rectangle((x-19,339,x+19,385),fill=color)
        words(c,x,362,34,pale,True)
    words('kWh',256,414,23,ink,True)
    pen.rectangle((512,0,1023,511),fill=green)
    pen.rounded_rectangle((525,25,1010,486),29,outline='#c8c8ac',width=8)
    pen.polygon([(554,262),(626,105),(699,262),(650,233),(626,175),(601,233)],fill=pale)
    words('物  置',846,186,103,pale)
    pen.line((566,299,965,299),fill='#d8ba78',width=12)
    words('AONIWA',760,385,81,pale,True)
    pen.rectangle((0,512,511,1023),fill=pale)
    pen.rectangle((0,512,511,666),fill='#d89445')
    pen.polygon([(36,646),(106,531),(176,646)],fill=ink)
    words('!',106,603,68,pale,True)
    words('注 意',330,588,87,ink)
    words('指はさみ',256,759,72,ink)
    pen.line((34,841,478,841),fill=ink,width=6)
    words('扉の開閉',256,921,68,ink)
    pen.rectangle((512,512,1023,1023),fill='#d7d6cc')
    pen.rectangle((534,543,1000,992),outline=ink,width=6)
    words('屋 外 用',770,645,76,ink)
    pen.line((544,738,991,738),fill=ink,width=8)
    words('AC 100 V',770,849,92,ink,True)
    return dict(baseColor=encode('Yard meter and labels',atlas))
