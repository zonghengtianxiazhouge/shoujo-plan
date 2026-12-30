"""Plaster returns, carved facades, footings and outside metalwork."""
from math import sin, cos, pi
from model import tone
from openings import window, entrance, door
from planters import shelf
from rainworks import downspout, soffit

STOREY=2.881


def skin(p,w,h,holes,style,face):
    # Break the plane around the true clearances and grade occlusion into the
    # returns. No host wall, decals, fake dark pane or shared near/far surfaces.
    rectangles = [(x-a/2,x+a/2,y-b/2,y+b/2) for x,y,a,b,kind,options in holes]
    xs={-w/2,w/2,-w/2+.095,w/2-.095}
    ys={0,h,.43,.583,h-.136,h-.393}
    if h>4:
        ys.update([STOREY-.158,STOREY,STOREY+.26])
    for l,r,b,t in rectangles:
        assert l>-w/2 and r<w/2 and b>0 and t<h
        xs.update((l-.115,l,r,r+.115))
        ys.update((b-.131,b,t,min(h,t+.097)))
    xs,ys=sorted(xs),sorted(ys)
    def fade(x,y):
        nearest=min(max(l-x,x-r,b-y,y-t) for l,r,b,t in rectangles)
        f=min(1,.66+2.81*max(0,nearest))
        f*=min(1,.52+(y-.271)*1.47) if y>.275 else .52
        f*=min(1,.49+(h-y)*1.04)
        if h>4 and (face==0 or style['id']==10):
            f*=min(1,.64+abs(y-STOREY)*1.42)
        if style['id']==7:
            f*=min(1,.53+(w/2-abs(x))*3.72)
        return max(.2,f)
    for x0,x1 in zip(xs,xs[1:]):
        for y0,y1 in zip(ys,ys[1:]):
            if min(x1-x0,y1-y0)<.00012: continue
            x=(x0+x1)/2
            y=(y0+y1)/2
            if any(l<x<r and b<y<t for l,r,b,t in rectangles): continue
            c=style['lime'] if y<STOREY else style['upper']
            p.face([(x0,y0,0),(x1,y0,0),(x1,y1,0),(x0,y1,0)],c,'wall',
                   shade=[fade(x0,y0),fade(x1,y0),fade(x1,y1),fade(x0,y1)])
    for x,y,a,b,kind,options in holes:
        if kind=='door' or kind=='back':
            door(p.local((x,y-b/2,0)),a,b,style,kind=='back')
        else:
            window(p.local((x,y,0)),a,b,style,**options)


def boards(p,left,right,bottom,top,z,depth,board_width,c,seed):
    count = round((right-left)/board_width)
    k = (right-left)/count
    p.box((left+right)/2,(bottom+top)/2,z+.007,right-left,top-bottom,.014,tone(c,.43),'wood',back=False)
    for j in range(count):
        col=tone(c,.98+.124*sin(j*2.227+seed)+.067*cos(j*.761))
        p.box(left+k*(j+.5),(bottom+top)/2,z+depth*.5,k-.006,top-bottom-.004,
              depth,col,'wood',back=False,bevel=.0025)


def foot(p,w,style,face):
    f=style['id']
    c=style['base']
    trim=style['trim']
    spans=[(-w/2,w/2)]
    if face==0: spans=[(-w/2,-.74),(.74,w/2)]
    if face==2 and f==1: spans=[(-w/2,.107),(1.319,w/2)]
    # Slightly recessed ashlar plinth, flashing, joints and underfloor vents.
    for l,r in spans:
        width=r-l
        x=(l+r)/2
        p.box(x,.194,.023,width,.458,.065,tone(c,.61),'stone',back=False)
        count=max(2,round(width/.837))
        k=width/count
        for j in range(count):
            a=l+(j+.5)*k
            p.box(a,.202,.031,k-.007,.408,.072,tone(c,.9+.07*sin(j*4+face)),
                  'stone',bevel=.006,back=False,shade=[.61,.654,.998,.984])
        p.box(x,.378,.055,width,.061,.048,tone(c,.87),'stone',back=False,bevel=.004)
        p.box(x,.424,.038,width,.036,.111,trim,bevel=.005,back=False)
        if f in (5,7):
            boards(p,l,r,.456,.794,.001,.045,.137,style['wood'],face)
            p.box(x,.459,.035,width,.071,.092,tone(style['frame'],.79),'wood',bevel=.005)
            p.box(x,.817,.034,width,.065,.096,style['frame'],'wood',bevel=.007)
            p.box(x,.847,.035,width,.012,.111,trim)
        if f in (3,10):
            # Two offset courses of long, honed buff wall tile.
            for row in range(2):
                n=count*2
                for j in range(n+row):
                    a=max(l,l+(j-row*.5)*width/n)
                    b=min(r,l+(j+1-row*.5)*width/n)
                    p.box((a+b)/2,.519+row*.156,.019,b-a-.008,.148,.051,
                          tone(0xB49477 if f==10 else 0x8F9E99,.87+.127*sin(j*6.74+row+face)),'stone',bevel=.004)
            p.box(x,.773,.023,width,.039,.071,tone(c,1.04),'stone',bevel=.004)
        if width>3 and face!=0:
            for t in (.179,.701):
                a=l+width*t
                p.box(a,.229,.075,.382,.155,.026,tone(c,.68),'stone',bevel=.006)
                p.box(a,.229,.088,.341,.119,.011,0x313133)
                for j in range(5):
                    p.tilt((a,.184+j*.022,.101),-.314).box(0,0,0,.332,.012,.033,trim)
    if face in (0,2):
        for s in (-1,1):
            x=s*(w/2+.006)
            p.box(x,.191,.006,.134,.453,.134,tone(c,.84),'stone',bevel=.009,
                  shade=[.58,.66,.96,.97])
            p.box(x,.423,.006,.164,.038,.164,trim,bevel=.005)
    if face==0:
        p.box(0,.075,.001,1.48,.163,.051,c,'stone')
    if face==2 and f==1:
        p.box(.713,.069,.081,1.231,.163,.324,c,'stone',bevel=.016)


def guard(p,w,c,wood,kind,height):
    """Freestanding baluster system, outside edge is at Z=0."""
    gap=.113 if kind=='steel' else .155
    n=max(2,round((w-.04)/gap))
    p.box(0,.058,0,w,.048,.04,c,bevel=.004)
    p.box(0,height-.045,0,w+.025,.049,.064,c,bevel=.005)
    p.box(0,height-.007,0,w+.039,.035,.081,wood,'wood' if kind=='timber' else 'metal',bevel=.006)
    for j in range(n+1):
        x=(j/n-.5)*(w-.044)
        t=.044 if j in (0,n) else (.024 if kind=='steel' else .036)
        p.box(x,(height-.023)*.5,-.003,t,height-.019,.034,c,'metal' if kind=='steel' else 'wood')
    if height>.56 or kind=='timber':
        p.box(0,height-.194,.018,w,.026,.021,c)


def juliet(p,w,c,wood,timber=False):
    p.box(0,0,.098,w+.132,.059,.241,c,bevel=.006)
    guard(p.local((0,.016,.197)),w+.092,c,wood,'timber' if timber else 'steel',.461)
    for s in (-1,1):
        x=s*(w+.044)/2
        p.box(x,.424,.089,.034,.036,.221,c)
        p.box(x,.424,.029,.069,.095,.056,c,bevel=.005)
        p.pipe((x*.816,-.131,.021),(x*.816,-.026,.161),.016,c,n=6)


def balcony(p,style):
    f=style['id']
    c,trim,wood=style['frame'],style['trim'],style['wood']
    w=style['width']-.477 if f==1 else style['width']*.39
    frame=p.local((0 if f==1 else -style['width']*.278,3.11 if f==1 else 3.15,0))
    # AC bottom and doorsill share the walkable upper datum. All thickness below.
    frame.box(0,-.105,.543,w,.19,1.185,style['base'],'stone',bevel=.016)
    frame.box(0,-.016,.568,w-.046,.032,1.137,0xACA694,'stone')
    frame.box(0,-.184,.575,w+.022,.064,1.159,c,bevel=.006)
    frame.box(0,-.052,1.149,w+.064,.113,.055,trim,bevel=.006)
    soffit(frame, w, style, depth=.221, reach=1.114)
    if f==1:
        shelf(p.local((1.413,3.545,0)),style,'compact')
        # A deep ivory end return frames a lighter, open balcony.
        frame.box(0,.21,1.064,w-.032,.448,.151,style['lime'],'wall',bevel=.01)
        frame.box(0,.443,1.064,w+.008,.043,.202,trim,bevel=.007)
        guard(frame.local((0,.438,1.068)),w-.17,trim,0x849087,'steel',.596)
        for s in (-1,1):
            x=s*(w/2-.086)
            frame.box(x,.219,.505,.129,.438,1.017,style['lime'],'wall')
            frame.box(x,.441,.516,.172,.041,1.057,trim)
            guard(frame.yaw((x,.438,.532),s*pi/2),1.054,trim,0x849087,'steel',.596)
            frame.box(x,.73,1.068,.058,.598,.054,trim)
        # The living room end has a fine timber privacy panel.
        for j in range(7):
            x=w/2-.254-j*.089
            frame.box(x,.662,1.13,.054,1.354,.052,tone(wood,.95+.074*cos(j)),'wood',bevel=.005)
        frame.box(w/2-.519,1.229,1.092,.624,.056,.041,trim)
    else:
        guard(frame.local((0,0,1.066)),w-.076,c,wood,'timber',1.018)
        for s in (-1,1):
            # Leave clearance for the condenser on the east return.
            x=s*(w/2-(.026 if s>0 else .064))
            guard(frame.yaw((x,0,.529),s*pi/2),1.011,c,wood,'timber',1.018)
            # Bent steel bracket, side bearing with a visible return.
            x=s*w*.336
            frame.box(x,-.241,.497,.082,.089,1.056,trim,bevel=.007)
            frame.box(x,-.273,.052,.089,.212,.137,c,'wood')
        # A woven reed insert occupying only the end nearest the condenser.
        frame.box(w*.298,.376,1.028,w*.36,.631,.016,0x987451,'reed',grain='y')
        for j in range(4):
            frame.box(w*.298,.138+j*.151,1.035,w*.36,.022,.021,wood,'wood')


def meter(p,style):
    c=style['trim']
    p.box(0,1.654,.077,.333,.542,.124,0xABACA0,bevel=.018)
    p.box(0,1.706,.14,.267,.284,.064,0x414946,bevel=.015)
    p.pipe((0,1.694,.154),(0,1.694,.211),.103,0x676E68,n=16)
    p.pipe((0,1.694,.21),(0,1.694,.221),.083,0xBEBCA7,n=16)
    p.box(0,1.711,.223,.111,.033,.006,0x4A514F)
    for j in range(3):
        p.box(0,1.452+j*.029,.141,.243,.011,.014,0x62655C)
    for s in (-1,1):
        x=s*.079
        p.pipe((x,.049,.112),(x,1.423,.112),.017,c,n=8)
        p.pipe((x,.039,.113),(x,.258,.113),.024,tone(c,.62),n=8)
        for y in (.69,1.25):
            p.box(x,y,.063,.056,.064,.113,0x8E8E82,bevel=.004)
    p.pipe((0,1.925,.097),(0,2.8,.097),.026,0x757B73,n=8)
    p.pipe((0,2.8,.097),(0,2.8,.012),.026,0x757B73,n=8)


def drain(p,h,reach,c):
    vert=h-.4
    points=[(0,-.012,.124),(0,vert,.124),(0,h-.141,reach),(0,h,.0+reach)]
    for a,b in zip(points,points[1:]):
        p.pipe(a,b,.049,c,n=12)
    for x,y,z in points[1:-1]:
        p.pipe((x,y-.036,z),(x,y+.041,z),.056,tone(c,1.19),n=12)
    for y in [.362,1.908]+([3.461,h-.753] if h>5 else []):
        p.box(0,y,.055,.068,.066,.096,c,bevel=.006)
        p.pipe((0,y-.017,.124),(0,y+.017,.124),.058,0x888D84,n=12)
    p.pipe((0,-.018,.124),(0,.186,.124),.063,tone(c,.65),n=12)


def wrap(p,style,face,w,h):
    f=style['id']
    c,trim,wood=style['frame'],style['trim'],style['wood']
    if f in (3,5,11):
        from street_end import cladding
        cladding(p,style,face,w,h)
    elif f==1:
        if face in (1,3):
            # Asymmetric timber core breaks up the cool, solid returns.
            l,r=(-.352,.457) if face==3 else (-.47,.283)
            boards(p,l,r,.45,h-.105,.002,.057,.089,wood,face)
            for x in (l,r):
                p.box(x,(h+.315)/2,.028,.033,h-.522,.083,trim,bevel=.005)
        if face==0:
            boards(p,-1.095,-.726,.45,2.89,.001,.038,.064,wood,face)
            boards(p,.722,1.053,.45,2.89,.001,.038,.062,wood,face)
            boards(p,-1.032,1.032,3.117,h-.098,.001,.039,.118,wood,face)
        p.box(0,2.932,.016,w+.055,.08,.077,tone(trim,1.08),bevel=.005)
        p.box(0,3.015,.039,w+.093,.083,.103,style['lime'],'wall',bevel=.009)
        p.box(0,h-.098,.036,w+.156,.103,.147,trim,bevel=.006)
    else:
        for s in (-1,1):
            x=s*(w/2-.029)
            p.box(x,h/2+.201,.027,.123,h-.405,.123,c,'wood',bevel=.009)
            p.box(x,.558,.043,.138,.251,.124,trim,bevel=.007)
        p.box(0,h-.128,.04,w+.198,.169,.133,c,'wood',bevel=.008)
        if f==10:
            p.box(0,2.844,.036,w+.183,.149,.152,c,'wood',bevel=.008)
            p.box(0,2.946,.068,w+.232,.054,.225,trim,bevel=.006)
            if face in (1,3):
                eave=p.tilt((0,2.946,0),.189)
                eave.box(0,0,.196,w+.386,.059,.499,style['roof'],bevel=.005)
                eave.box(0,-.027,.447,w+.418,.061,.044,trim,bevel=.005)
                for i in range(16):
                    eave.box((i/15-.5)*w,.037,.22,.021,.016,.444,trim)
            if face in (0,1,3):
                p.box(0,4.377,.022,.139,2.815,.076,c,'wood',bevel=.007)
        else:
            if face in (1,3):
                for x in (-.465,.465):
                    p.box(x,1.867,.007,.072,2.063,.056,wood,'wood',bevel=.005)
                p.box(0,2.655,.03,w-.067,.069,.067,c,'wood',bevel=.004)
    if face in (1,3):
        for side in (-1,1):
            downspout(p.local((side*(w/2-.289),0,0)), style, .501 if f not in (1,11) else .201)
    if face==0:
        entrance(p,style)
        if f in (1,10):
            balcony(p,style)
        elif f in (3,5,11):
            from street_end import balconies
            balconies(p,style)
    if face==1 and f in (1,3,5,10,11):
        meter(p.local((.056,0,.044 if f==1 else .0)),style)
    if face==3 and f==7:
        meter(p.local((0,0,0)),style)
