"""School wayfinding and art prints. Letter outlines are extracted from the
town's own Japanese signs so there is no installed font or external image.
"""
from math import cos, sin, pi
import cv2
import numpy as np

from wing import parts

INK=(35,78,76)
PAPER=(249,240,209)
GOLD=(221,175,100)
TERRACOTTA=(183,97,68)
STEEL=(56,100,129)
SHADES=[INK,TERRACOTTA,STEEL,(94,133,106),(108,87,115)]


def text(art,d,centre,radius,at,bounds,colour):
    x,y,z=centre
    vertices=d['p'][d['tri']]
    mid=vertices.mean(1)
    mask=(abs(mid[:,0]-x)<radius[0])&(abs(mid[:,1]-y)<radius[1])&(
           np.max(abs(vertices[:,:,2]-z),axis=1)<.001)
    letters=vertices[mask,:,:2].copy()
    assert len(letters)>8,centre
    lo,hi=letters.min((0,1)),letters.max((0,1))
    pts=(letters-(lo+hi)/2)*(np.array(bounds)*(1,-1)/(hi-lo))+at
    for tri in np.round(pts).astype('i'):cv2.fillConvexPoly(art,tri,colour)


def panel(art,x0,y0,x1,y1,colour):
    cv2.rectangle(art,(x0,y0),(x1,y1),colour,-1)


def hall_plan(art,d,level):
    panel(art,0,0,1535,767,PAPER)
    panel(art,0,0,1535,131,INK)
    text(art,d,(0,3.755,3.978),(2.9,.343),(334,65),(570,68),PAPER)
    cv2.putText(art,str(level+1)+'F',(1341,100),cv2.FONT_HERSHEY_DUPLEX,2.93,GOLD,6,cv2.LINE_AA)
    # The ground and upper plans use different door locations. The long
    # east-west corridor meets the two opposite-oriented stair flights.
    panel(art,61,210,1474,519,INK)
    panel(art,69,219,1467,509,(222,213,182))
    gates=((-28,-8,0,11.3,20),(-28,-8,2.717,13.267,20))[level]
    edge=(70,485,671,856,1041,1180)
    for j,k in enumerate(gates):
        clr=SHADES[j]
        panel(art,edge[j]+3,222,edge[j+1]-3,416,clr)
        x=int((k+40)*17.344+70)
        panel(art,x-18,403,x+18,419,(222,213,182))
        cv2.putText(art,'%02d'%(j+1),((edge[j]+edge[j+1])//2-39,343),
                    cv2.FONT_HERSHEY_DUPLEX,1.86,PAPER,4,cv2.LINE_AA)
        xx=53+290*j
        cv2.circle(art,(xx+31,629),31,clr,-1,cv2.LINE_AA)
        cv2.putText(art,'%02d'%(j+1),(xx+9,639),cv2.FONT_HERSHEY_DUPLEX,1.,PAPER,2,cv2.LINE_AA)
        text(art,d,(k,2.736+3.6*level,-3.206),(.889,.198),(xx+177,629),(192,43),INK)
    for x in (1231,1329):
        panel(art,x-32,243,x+32,404,INK)
        for y in range(257,403,16):panel(art,x-24,y,x+24,y+7,PAPER)
    for x in range(80,1453,25):panel(art,x,465,x+11,471,INK)
    panel(art,57,714,1481,718,GOLD)
    panel(art,65,168,1475,173,GOLD)


def art_print(art,n):
    sky=(STEEL,(89,127,138),(109,154,150),(65,90,128))[n]
    panel(art,0,0,511,511,PAPER)
    panel(art,14,14,497,497,sky)
    if n==3:
        for j in range(42):
            cv2.circle(art,((127*j)%446+33,(371*j)%267+19),j%3+1,PAPER,-1)
    cv2.circle(art,(364-61*n,138),67,GOLD if n!=3 else PAPER,-1,cv2.LINE_AA)
    for k in range(3):
        cr=[(181,204,192),(90,142,137),INK][k]
        baseline=221+86*k
        u=np.arange(14,498,dtype='i')
        y=baseline+49*np.sin(u/(76+9*k)+k*3+n)+19*np.sin(u*.033+n+k)
        poly=np.rint(np.vstack([np.c_[u,y],(497,497),(14,497)])).astype('i')
        cv2.fillPoly(art,[poly],cr)
    # Windblown branches, crossed page marks and a small line of birds.
    for i in range(8):
        x=60+43*i
        y=113+int(33*sin(x*.02+n))
        if abs(x-(364-61*n))>84:
            cv2.polylines(art,[np.array([(x-9,y-4),(x,y),(x+7,y-7)])],False,PAPER,3,cv2.LINE_AA)
    if n%2==0:
        for k in range(26):
            x=21+18*k
            y=int(386+49*sin(x/94+6+n)+19*sin(x*.033+n+2))
            h=27+(k*31)%48
            cv2.fillConvexPoly(art,np.array([(x-7,y+27),(x,y-h),(x+9,y+27)]),INK)
    else:
        x=345 if n==1 else 137
        panel(art,x-9,285,x+9,472,INK)
        for k in range(12):
            cv2.circle(art,(x+int(54*cos(2.97*k)),299+int(53*sin(k*.96))),
                       23+(k*17)%22,INK,-1,cv2.LINE_AA)


def atlas():
    d=parts('schoolWing')
    a=np.full((2048,2048,3),PAPER,np.uint8)
    for level in range(2):hall_plan(a[level*768:level*768+768,:1536],d,level)
    # Upright library cards share their categories with the original suspended signs.
    lib=parts('libraryRoom')
    for j in range(3):
        t=a[j*512:j*512+512,1536:]
        panel(t,0,0,511,511,SHADES[j])
        panel(t,23,23,488,488,GOLD)
        panel(t,30,30,481,481,SHADES[j])
        text(t,lib,(-4.064,2.341,-3.216+j*2.628),(.431,.153),(255,236),(368,101),PAPER)
        cv2.putText(t,'0'+str(j+1),(212,393),cv2.FONT_HERSHEY_DUPLEX,2.,GOLD,4,cv2.LINE_AA)
    for j in range(4):art_print(a[1536:,512*j:512*j+512],j)
    return a


def print_card(p,x,y,z,w,h,region):
    """Map the selected plate onto the face, with an inset to protect mip seams."""
    l,t,r,b=region
    uv=[((s+du)/2048,(v+dv)/2048) for s,v,du,dv in
        ((l,b,6,-6),(r,b,-6,-6),(r,t,-6,6),(l,t,6,6))]
    p.plane(x,y,z,w,h,0xfffcf2,'plates',uv=uv)


def illustration(p,x,y,z,size,index):
    j=(index%4)*512
    print_card(p,x,y,z,size,size,(j,1536,j+512,2048))
