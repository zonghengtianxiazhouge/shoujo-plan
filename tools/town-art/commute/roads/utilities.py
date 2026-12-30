"""Aoniwa cast covers and the double-sided hydrant locator beside the lamp."""
from math import sin, cos, pi, tau
from pathlib import Path
from os import environ
from random import Random

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

from aggregate import pixels
from finishes import encode
from mesh import Frame, Y, add, box, mul, pin, tint, turn
from roadwear import FIRE


def plate_atlas():
    """Original enamel artwork and cut relief, with the town's hill and stream."""
    fonts=Path(environ.get('COMMUTE_FONTS','C:/Windows/Fonts'))
    panels=[]
    def face(text,x,y,size,color,latin=False):
        name='NotoSans-Bold.ttf' if latin else 'NotoSansSC-VF.ttf'
        font=ImageFont.truetype(str(fonts/name),size)
        if not latin:font.set_variation_by_axes([700])
        l,t,r,b=pen.textbbox((0,0),text,font=font)
        pen.text((x-(l+r)/2,y-(t+b)/2),text,font=font,fill=color)
    def ring(r,width,color):
        pen.ellipse((640-r,640-r,640+r,640+r),outline=color,width=width)
    def line(coords,width,color):
        pen.line(coords,fill=color,width=width,joint='curve')
    for i,red in enumerate(('#c6322b','#b83d27','#435355')):
        panel=Image.new('RGB',(1280,1280),red)
        pen=ImageDraw.Draw(panel)
        ivory=('#fff8df','#ffe3a6','#d5c399')[i]
        ring(594,19,ivory)
        if i==0:
            face('消火栓',640,665,317,ivory)
            face('FIRE HYDRANT',640,362,98,ivory,True)
            line([(350,903),(930,903)],10,ivory)
            face('青庭町',640,1009,98,ivory)
        elif i==1:
            # Small drop and paired curved ribs on the cast bronze insert.
            ring(552,8,ivory)
            face('消火栓',640,653,281,ivory)
            face('青 庭 町',640,929,110,ivory)
            pen.polygon([(640,163),(548,325),(732,325)],fill=ivory)
            pen.ellipse((547,244,733,424),fill=ivory)
            pen.arc((584,300,696,396),6,99,fill=red,width=17)
        else:
            ring(557,7,ivory)
            face('青 庭 町',640,327,134,ivory)
            face('雨  水',640,983,111,ivory)
            line([(220,619),(408,611),(648,429),(832,593),(1022,516)],31,ivory)
            pen.ellipse((764,416,850,502),fill='#e4b475')
            for y in (698,784):
                line([(x,y+32*sin((x-205)*.0128)) for x in range(213,1068,7)],27,ivory)
        panels.append(np.array(panel.resize((640,640),Image.Resampling.LANCZOS)))
    image=np.hstack(panels).astype('f')
    rng=np.random.default_rng(94711)
    def grain(w,h):
        return cv2.resize(rng.standard_normal((h,w),dtype='f'),(1920,640),interpolation=cv2.INTER_CUBIC)
    dust=grain(1920,640)
    wear=grain(294,86)
    faded=grain(83,26)
    enamel=np.broadcast_to(np.repeat(np.array([1.,0.,0.],dtype='f'),640),(640,1920))
    relief=cv2.GaussianBlur(np.clip((image[:,:,1]-95.)/54.,0.,1.),(0,0),1.4)
    paint=grain(753,247)
    corrosion=np.clip(.37*wear+.41*faded+.52*paint-.91,0,1)*(1.-enamel)
    light=(.98+.017*dust+.017*wear+.019*faded-.236*corrosion)
    height=relief*(2.4-2.22*enamel)+.024*wear-.145*corrosion+.014*paint
    dx,dy=cv2.Sobel(height,-1,1,0)/-8.,cv2.Sobel(height,-1,0,1)/8.
    w=127.5/np.sqrt(1.+dx*dx+dy*dy)
    rough=166.-35.*enamel+16.*wear+39.*corrosion-35.*relief*(1.-enamel)
    metal=(1.-enamel)*(166.+58.*relief-82.*corrosion)
    color=Image.fromarray(pixels(image*light[:,:,None]))
    normal=Image.fromarray(pixels(np.dstack((127.5+dx*w,127.5+dy*w,127.5+w))))
    channels=Image.fromarray(pixels(np.dstack((np.full_like(rough,255.),rough,metal))))
    return {'baseColor':encode('Aoniwa public works',color),
            'normal':encode('Aoniwa relief',normal,True),
            'metallicRoughness':encode('Aoniwa enamel',channels)}


def plaque(m,index,p,u,v,n,r,count):
    def sample(j):
        x,y=cos(j*tau/count),sin(j*tau/count)
        q=add(p,add(mul(u,r*x),mul(v,r*y)))
        return q,((index+.5+.488*x)/3.,.5-.488*y)
    for j in range(count):
        q,uv=sample(j)
        b,st=sample(j+1)
        m.utility.face((p,q,b),'ffffff',n,(((index+.5)/3.,.5),uv,st))


def locator(m,plan):
    # Clamp to the registered north-side lantern. Silhouette remains inside
    # the 918 mm verge. The lower rim is 2.564 m above grade.
    (_,x,y,z,yaw),=[i for i in plan['items'] if i[0]=='lamp' and i[1]==-211.26599]
    f=Frame((x,y,z),yaw)
    c=f(0.,2.86,.589)
    assert abs(f(0.,0.,1.568)[0]-FIRE[0])<.011 and abs(f(0.,0.,1.568)[2]-FIRE[1])<.011
    for h in (2.767,2.953):
        turn(m.steel,f.origin,Y,[(h-.022,.049),(h-.018,.067),(h+.018,.067),(h+.022,.049)],
             '8f938a',24,False)
        box(m.paint,f,'445853',(0.,h,.088),(.08,.069,.091),.006)
        pin(m.steel,f(-.049,h,.103),f(.049,h,.103),.012,'9b998a',6,smooth=False)
        box(m.paint,f,'544f46',(0.,h,.224),(.051,.049,.232),.006)
        box(m.steel,f,'8e948d',(0.,h,.321),(.06,.064,.035),.002)
    # Folded steel rim with an off-white bead and a dark rubber seat.
    turn(m.paint,c,f.x,[(-.027,.278),(-.025,.29),(-.017,.296),
                       (.017,.296),(.025,.29),(.027,.278)],'9a2722',64,True)
    for side in (-1,1):
        n=mul(f.x,side)
        turn(m.steel,c,n,[(.024,.292),(.027,.289),(.029,.282),(.026,.278)],
             'beb9a5',64,False)
        plaque(m,0,add(c,mul(n,.0277)),mul(f.z,-side),Y,n,.280,64)
        for a in (0,pi):
            p=add(c,(0,.249*cos(a),0))
            pin(m.steel,add(p,mul(n,.026)),add(p,mul(n,.031)),.00475,'e5e2cb',8)


def seat(m,p,r,bolts,yaw):
    # Recessed bedding, a rolled contact ring, graphite packing and four or
    # six hex head screws. The surrounding paving has its own measured relief.
    turn(m.dark,p,Y,[(.012,r),(.0172,r),(.0185,r-.012)],'484a45',96)
    turn(m.iron,p,Y,[(.016,r-.012),(.02,r-.016),(.0235,r-.024),
         (.0235,r-.052),(.0206,r-.059),(.0183,r-.059)],'858276',96,False)
    turn(m.dark,p,Y,[(.017,r-.060),(.019,r-.060)],'303532',96)
    turn(m.iron,p,Y,[(.018,r-.067),(.020,r-.067),(.0215,r-.071)],'626864',96)
    for i in range(bolts):
        a=yaw+tau*(i+.5)/bolts
        c=add(p,((r-.038)*sin(a),0.,(r-.038)*cos(a)))
        turn(m.dark,c,Y,[(.023,.012),(.0246,.012)],'383932',16)
        turn(m.steel,c,Y,[(.024,.0089),(.026,.0089),(.027,.0072)],'a49a83',6,True,False)
        pin(m.dark,add(c,(0,.0266,0)),add(c,(0,.0274,0)),.003,'59584e',6,smooth=False)


def bead(m,p,r,tone='9c9b88',w=.004,h=.026):
    turn(m.iron,p,Y,[(.0214,r+w),(.0243,r+w),(h,r+w-.0016),
                      (h,r-w+.0016),(.0241,r-w),(.0213,r-w)],tone,80,False)


def chevron(m,f,r,direction,tone):
    """One raised casting with a shared ridge and a continuous bevel."""
    def ring(y,w,h):
        def coord(j,side):
            z=r+direction*(side*h+(.010 if j==0 else -.006))
            return f(j*w,y,z)
        return [coord(j,side) for side,order in ((-1,(-1,0,1)),(1,(1,0,-1))) for j in order]
    low=ring(.0212,.0189,.012)
    high=ring(.0254,.0189,.012)
    cap=ring(.0271,.0174,.0105)
    for i in range(6):
        j=(i+1)%6
        p,q=high[i],high[j]
        side=mul((q[2]-p[2],0.,p[0]-q[0]),direction)
        m.iron.face((low[i],low[j],q,p),tone,side,shades=(.51,.51,.817,.817))
        m.iron.face((p,q,cap[j],cap[i]),tone,Y,shades=(.871,.871,1.,1.))
    for a in (0,1):
        m.iron.face([cap[i] for i in (a,a+1,4-a,5-a)],tone,Y)


def lid(m,x,z,yaw):
    p=(x,0.,z)
    f=Frame(p,yaw)
    seat(m,p,.396,6,yaw)
    bead(m,p,.315,'999789',.0055)
    bead(m,p,.266)
    bead(m,p,.133,'aaa491',.0056)
    bead(m,p,.12,'938f77',.003)
    plaque(m,2,f(0,.0228,0),f.x,mul(f.z,-1.),Y,.116,64)
    # Raised herringbone islands with a second, shorter lug at every bend.
    # Slots in the outer band are left clear for the two lifting picks.
    rng=Random(int(-z*11.))
    for i in range(24):
        t=yaw+tau*i/24.
        d=Frame(p,t)
        a,b=rng.uniform(.88,1.09),rng.uniform(.848,1.06)
        chevron(m,d,.186,1.,tint('a09d90',a))
        chevron(m,d,.235,-1.,tint('a8a598',b))
        if i in (0,12):
            box(m.dark,d,'303734',(0,.0223,.29),(.076,.003,.018),.0008)
            box(m.iron,d,'8c8e7d',(0,.023,.305),(.068,.005,.006),.0012)
            continue
        for dx in (-.017,.017):
            c=d(dx,0,.29)
            turn(m.iron,c,Y,[(.0214,.0103),(.0258,.0103),(.027,.0081)],tint('a7a497',a),
                 6,True,False)
        pin(m.iron,d(0,.0214,.153),d(0,.0251,.153),.0065,'8d8977',10)


def hydrant(m):
    x,z,a=FIRE
    p=(x,0.,z)
    f=Frame(p,a)
    seat(m,p,.305,4,a)
    bead(m,p,.222,'b5a889',.0061)
    bead(m,p,.112,'b19568',.0045)
    plaque(m,1,f(0.,.0228,0.),f.x,mul(f.z,-1.),Y,.105,64)
    # Painted shoulder can be picked out from the kerb without a road marking.
    # Inner iron teeth protect the fired plate from tyres and access tools.
    turn(m.paint,p,Y,[(.0234,.281),(.0243,.278),(.0243,.274),(.0234,.272)],'c55e31',80,False)
    for i in range(20):
        t=a+tau*i/20.
        g=Frame(p,t)
        if i in (0,10):
            box(m.dark,g,'2f3130',(0,.022,.169),(.04,.003,.054),.0013)
            pin(m.steel,g(-.023,.024,.164),g(.023,.024,.164),.0043,'a69678',9)
            continue
        for offset,rad,yaw in ((-.006,.142,.493),(.008,.189,-.44)):
            q=Frame(g(offset,0.,rad),t+yaw)
            box(m.iron,q,'ae9c7f',(0.,.02375,0.),(.019,.0062,.036),.0015)
        pin(m.paint,g(-.009,.0213,.201),g(-.009,.0263,.201),.0061,'c18845',8)
