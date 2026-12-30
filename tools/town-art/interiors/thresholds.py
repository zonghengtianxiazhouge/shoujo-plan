"""Load-bearing walls and floors for the four playable dwellings.

The survey datum is at the street threshold, 113 mm below the player.  Both
door leaves, the moving glass, the fixed sheets and their tracks are separate
parts of the original plan. Do not replace a sheet with HomeGlass here.
"""
from random import Random
from craft import *

# Match the cedar maps, but varnish only the walking surface in InteriorGLB.
FINISH['floor'] = ('HomeFloor', *FINISH['wood'][1:])
VENEER = ((0xC39161,0xC99869,0xC69366,0xD19F72),
          (0xB67C4A,0xAC7348,0xB78058,0xA77051),
          (0xDEC3AB,0xE9C5B2,0xE5C7B1,0xEDCFB2),
          (0x815841,0x8F6448,0x774E3A,0x8A5C42))
LIME = (0xF1E7D4,0xF2E2C2,0xF7E4DF,0xE2E6CD)
FASCIA = (0x385454,0x5E3B2B,0x395965,0x294949)
ROOF = (0x46636D,0x455666,0xEFE1D2,0x3C545B)
WALL = (0xF2E7D5,0xE7D8B9,0xF5E3D8,0xE4D9BE)


def style(f):
    i = f.index
    return dict(id=(1,7,11,3)[i],width=f.width,depth=f.depth,height=(5.601,5.60,5.62,5.599)[i],
                frame=FASCIA[i],trim=(0x3B5A58,0x54463B,0x40565C,0x354F54)[i],wood=f.walnut,
                roof=ROOF[i],upper=LIME[i],base=0x858877,crest=f.hue,lime=LIME[i])


def boards(p,f):
    # Original 214 mm courses and substrate. Stagger lengths within a course.
    # Project UVs in a translated local frame so neighbouring boards do not
    # share grain across their end joints. The full boards are chamfered on top.
    rand = Random(7193+f.index)
    w,d = f.width,f.depth
    p.box(0,.038,-d/2,w,.126,d,tone(f.walnut,.74),'wood')
    n = round(d/.214)
    for j in range(n):
        step = d/n
        left = -w/2
        first = .62+(j%3)*.651+rand.uniform(-.216,.184)
        while left<w/2-.001:
            reach = first if left==-w/2 else rand.uniform(1.92,2.932)
            right = min(left+reach,w/2)
            if right>w/2-.515:
                right = w/2
            x,z = (left+right)/2,-step*(j+.5)
            dx,dz = rand.uniform(-.86,.86),rand.uniform(-.86,.86)
            # rotate -pi/2 around X, so +Z (the bevel face) points skyward.
            q = p.tilt((x+dx,.101,z+dz),-pi/2)
            q.box(-dx,dz,0,right-left-.0016,step-.0016,.025,
                  rand.choice(VENEER[f.index]),'floor',bevel=.0016,grain='x')
            left = right


def frame(p,x,y,w,h,f,sliding=False):
    """Two-toned stops on the original fixed sheets, viewed from the room."""
    c = f.walnut
    seen = (0xAB7A52,0x845336,0xCD9672,0x8D6042)[f.index]
    edge = (0x5A5040,0x67422E,0x688988,0x385858)[f.index]
    # The left fixed light is behind the veranda leaf and both pulls.
    thick,offset = (.096,-.041) if sliding else (.133,0)
    p.rim(x,y,offset,w,h,.067,thick,c,'wood',.004)
    inside = .012 if sliding else .074
    p.rim(x,y,inside,w-.047,h-.047,.035,.016,seen,'wood',.003)
    p.rim(x,y,inside-.005,w-.109,h-.109,.014,.014,edge,'metal',.003)
    p.rim(x,y,inside+.009,w-.061,h-.061,.008,.004,tone(f.oak,1.2),'wood')
    v = -.092 if sliding else -.073
    p.rim(x,y,v,w-.031,h-.031,.044,.024,edge,'metal',.004)
    p.rim(x,y,v-.011,w-.069,h-.069,.008,.013,tone(edge,1.57),'metal')
    for j in range(1,3 if w>2 else 2):
        pos = x-w/2+w*j/(3 if w>2 else 2)
        p.box(pos,y,-.026,.044,h-.106,.063,c,'wood',bevel=.004)
        p.box(pos,y,.01,.028,h-.118,.012,seen,'wood',bevel=.002)
        p.box(pos,y,v+.016,.022,h-.111,.057,edge,bevel=.003)
    p.box(x,y+h*.291,-.022,w-.109,.048,.076,c,'wood',bevel=.004)
    p.box(x,y+h*.291,.018,w-.109,.023,.011,seen,'wood',bevel=.003)
    p.box(x,y+h*.291,v+.023,w-.116,.028,.065,edge,bevel=.003)
    for s in (-1,1):
        # Metal sash cleats and milled mounting screws, in the frame, not the glass.
        u = x+s*(w/2-.037)
        front = inside+.012
        p.box(u,y+h*.273,front,.033,.097,.009,edge,bevel=.003)
        for a in (-1,1):
            disk(p,u,y+h*.273+a*.031,front+.006,.005,.004,BRASS,'satin',8)


def blinds(p,f):
    """Shallow cambered Venetian blinds clear the actual curtain and latch."""
    tint = (0xD7A269,0xAA754D,0xE9BB86,0x45706A)[f.index]
    p.box(0,2.458,.097,3.624,.049,.071,f.walnut,'wood',bevel=.007)
    p.box(0,2.458,.136,3.584,.033,.016,tint,'enamel',bevel=.005)
    for s in (-1,1):
        p.box(s*1.79,2.454,.111,.033,.064,.062,BRASS,'satin',bevel=.004)
    for j in range(5):
        # Folded edges at both sides, with a rolled back lip.
        p.section(0,2.413-.043*j,.111,3.562,
                  [(-.016,.031),(-.009,.012),(.011,-.029),(.016,-.031),
                   (.014,-.014),(.003,.015),(-.011,.032)],tone(tint,1+.021*cos(j*1.7)),'enamel')
    p.box(0,2.219,.107,3.563,.026,.063,tone(tint,.874),'enamel',bevel=.005)
    for x in (-1.332,-.384,.584,1.372):
        p.box(x,2.339,.146,.018,.252,.004,tone(f.walnut,.83),'fabric')
        p.box(x,2.343,.077,.012,.242,.003,f.walnut,'fabric')
        p.box(x,2.223,.147,.028,.027,.008,BRASS,'satin',bevel=.003)
    p.pipe((-1.932,2.552,.157),(1.932,2.552,.157),.017,f.walnut,'wood',n=12)
    for s in (-1,1):
        x = 1.931*s
        p.pipe((x,2.552,.157),(x+.03*s,2.552,.157),.027,BRASS,'satin',n=10)
        for j in range(7):
            pos = s*(1.841-j*.071)
            column(p,pos,2.515,.157,.009,.037,BRASS,'satin',8)
    if f.index==3:
        # The deep teal trimmed pelmet is lifted off Shiori's voile heading.
        p.box(0,2.544,.191,3.872,.044,.126,0x294B4A,'wood',bevel=.005)
        p.box(0,2.446,.243,3.868,.177,.028,0x3D625C,'fabric',bevel=.006)
        for y in (2.38,2.397):
            p.box(0,y,.258,3.827,.009,.005,0xE2C599,'fabric')
        for s in (-1,1):
            p.box(s*1.923,2.446,.154,.028,.183,.183,0x395E59,'fabric',bevel=.004)


def gallery(p,f):
    mid = -.012 if not f.index else -.286
    c = f.walnut
    half = f.width/2
    q = p.local((0,0,-f.depth))
    left,right = mid-1.818,mid+1.818
    for a,b in ((-half,left),(right,half)):
        x,w = (a+b)/2,b-a
        if f.index and a>0:
            q.box(x,.372,0,w,.744,.143,WALL[f.index],'wall')
            q.box(x,2.611,0,w,.618,.143,WALL[f.index],'wall')
            frame(q,x,1.52,w,1.568,f)
            # A stepped sill, returned apron and drip outside; the desk backing
            # sits on the same plane as in the navigable study.
            q.box(x,.708,.016,w+.072,.064,.217,c,'wood',bevel=.005)
            q.box(x,.749,-.008,w+.089,.037,.259,f.oak,'wood',bevel=.005)
            q.box(x,.718,.123,w+.082,.009,.011,tone(c,1.19),'wood')
            q.box(x,.729,-.135,w+.094,.028,.021,FASCIA[f.index],bevel=.003)
        else:
            q.box(x,1.437,0,w,2.874,.156,WALL[f.index],'wall')
            q.box(x,.174,.085,w,.116,.03,c,'wood',bevel=.004)
            q.box(x,.239,.088,w,.019,.042,f.oak,'wood',bevel=.002)
    q.box(mid,2.681,0,3.636,.428,.14,WALL[f.index],'wall')
    # The moving top rail extends to 2.461, and slides left by 1.145 m.
    q.box(mid,2.451,-.037,3.636,.079,.117,c,'wood',bevel=.004)
    q.box(mid,2.49,.067,3.666,.042,.094,f.oak,'wood',bevel=.003)
    for s in (-1,1):
        x = mid+s*1.189
        frame(q,x,1.276,1.258,2.338,f,s<0)
        q.box(x,.278,-.036,1.241,.35,.101,c,'wood',bevel=.003)
        q.rim(x,.278,.019,1.162,.278,.021,.014,f.oak,'wood',.003)
        q.box(x,.278,.017,1.104,.217,.008,tone(c,1.11),'wood')
        q.box(x,.465,-.021,1.231,.026,.093,f.oak,'wood',bevel=.003)
        q.box(x,.271,-.092,1.244,.314,.022,tone(c,.91),'wood')
        q.rim(x,.278,-.108,1.169,.273,.023,.018,f.oak,'wood',.004)
    # Walking surface and recessed runners.
    q.box(mid,.095,0,3.686,.033,.209,FASCIA[f.index],bevel=.004)
    for z in (-.079,-.022,.027,.093):
        q.box(mid,.114,z,3.676,.018,.014,NICKEL,bevel=.003)
    q.box(mid,.105,.13,3.691,.018,.051,f.oak,'wood',bevel=.003)
    blinds(q.local((mid,0,0)),f)


def envelope(f):
    p = f.facade
    w,d = f.width,f.depth
    color = LIME[f.index]
    boards(p,f)
    p.box(0,2.947,-d*.5,w+.216,.178,d+.233,0xEEE4D1,'wall')
    # Full depth side walls. Keep the cornice and cross-tie heights.
    for s in (-1,1):
        x = s*(w/2-.068)
        p.box(x,1.471,-d/2,.136,2.947,d,color,'wall')
        for y,h,wood in ((.179,.113,f.walnut),(.24,.016,f.oak),(2.73,.061,f.oak),(2.818,.081,f.walnut)):
            p.box(s*(w/2-.149),y,-d/2,.055,h,d,wood,'wood',bevel=.004)
        p.box(s*(w/2-.168),2.77,-d/2,.032,.016,d,tone(f.walnut,.73),'wood')
        a = w/2-.555
        u = s*(.555+a/2)
        if s==1:
            # Hollow right door pocket. Sliding leaf extents [-.0363,+.0820].
            for z in (-.053,.099):
                p.box(u,1.47,z,a,2.94,.022,color,'wall')
            p.box(u,2.64,.023,a,.595,.131,color,'wall')
        else:
            p.box(u,1.47,.023,a,2.94,.174,color,'wall')
    for j in range(3):
        z = -d*(.16+.324*j)
        p.box(0,2.82,z,w,.092,.117,f.walnut,'wood')
        p.box(0,2.782,z,w-.322,.027,.099,f.oak,'wood',bevel=.003)
    # Fixed door jambs sit outside the door skin. Match the original head
    # position but keep clearance to the 2.260 m tall moving slab.
    p.box(0,2.606,.011,1.226,.673,.192,color,'wall')
    for s in (-1,1):
        p.box(s*.546,1.227,.151,.079,2.276,.112,f.walnut,'wood',bevel=.005)
        p.box(s*.546,1.227,-.064,.079,2.276,.037,f.walnut,'wood',bevel=.005)
        p.box(s*.578,1.235,.212,.021,2.266,.017,f.oak,'wood',bevel=.002)
    p.box(0,2.326,.151,1.013,.079,.112,f.walnut,'wood',bevel=.004)
    p.box(0,.093,.151,1.013,.031,.112,f.walnut,'wood',bevel=.003)
    p.box(0,2.299,.019,1.244,.046,.154,f.oak,'wood')
    for z in (-.032,.079):
        p.box(0,.114,z,1.139,.015,.016,0x81624A,bevel=.002)
    gallery(p,f)
    # A boxed upper volume, with an 885 mm deep perimeter free for truly
    # recessed curtains, paper lights and parapets in the elevation builder.
    p.box(0,4.30,-d*.5,w-1.77,2.63,d-1.77,color,'wall')
