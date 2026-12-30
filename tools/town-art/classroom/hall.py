"""A watertight wing with the original stair cut-outs and ten operational doors."""
from math import ceil, pi, sin, cos
import random

from workshop import tone, retain, top, laminate, tube, rivet, Frame, poses
from wing import wing, parts

GATES=((-28,-8,0,11.3,20),(-28,-8,2.717,13.267,20))
ROOMS=((-40,-16),(-16,-5.3334),(-5.3334,5.3334),(5.3334,16),(16,24))
PANELS=(0xc09061,0xc59865,0xc09769,0xbb8c5e,0xc69969,0xca9f6e)
CEDAR=0x995f43
ASH=0xdcd8c4
BRONZE=0xb09969
BOARDS=('schoolAgenda','schoolClubs')


def decks(p,data):
    # Do not introduce a second floor plane or bridge a stair cut-out. Recover
    # each complete load-bearing component and close the 7 mm seam in the old
    # sandwich geometry. Every room looks at the same perforated acoustic soffit.
    for j in sorted(set(data['piece'][data['slab']])):
        x,y,z=data['centre'][j].tolist()
        w,h,d=(data['hi'][j]-data['lo'][j]).tolist()
        if h<.02:continue
        level=round((y+.104)/3.6)
        y=3.6*level
        left,right=x-w*.5,x+w*.5
        back,front=z-d*.5,z+d*.5
        lo,hi=y-.207,y+.006
        corners=[(left,front),(right,front),(right,back),(left,back)]
        base=[(a,lo,b) for a,b in corners]
        finish=[(a,hi,b) for a,b in corners]
        p.face(base[::-1],0xeee9dd,'acoustic' if level else 'wall')
        p.face(finish,0xbbc7c4 if level==2 else 0xd8d2c0,'terrazzo')
        for i in range(4):
            p.face([base[i-1],base[i],finish[i],finish[i-1]],0xccc9ba,'wall')


def terrazzo(p,level):
    # Medium warm field bordered in deep celadon. Coplanar inlaid strips
    # share each edge, with no overlapping polygons or painted-on rails.
    runs=[(-.105,-.405,0xabbbb0,'terrazzo'),(-.405,-.417,BRONZE,'brass'),
          (-.417,-.527,0x71948b,'terrazzo'),(-.527,-.539,0xb9a477,'brass'),
          (-.539,-2.811,0xe0dac8,'terrazzo'),(-2.811,-2.823,0xb9a477,'brass'),
          (-2.823,-2.933,0x71948b,'terrazzo'),(-2.933,-2.945,BRONZE,'brass'),
          (-2.945,-3.0,0xabbbb0,'terrazzo')]
    for i,(a,b,c,mat) in enumerate(runs):
        # Brass expansion joints through each bay, not across the border.
        if i==4:
            for j in range(20):
                x=-38+4*j
                r,l=max(-39.802,x-1.9965),min(39.802,x+1.9965)
                top(p,(r+l)*.5,.013,(a+b)*.5,l-r,a-b,c,mat,(j*.491,j*.369))
                if j:top(p,x-2,.013,(a+b)*.5,.007,a-b,0xb09d73,'brass')
        else:top(p,0,.013,(a+b)*.5,79.604,a-b,c,mat)
    top(p,-7.9,.013,-3.188,63.804,.376,0xabbbb0,'terrazzo')
    # Ascending half-landing skirting. No graphic crosses either stair mouth.
    for x in (25.5,28.5,29.5,32.5):
        p.box(x,.022,-2.963,.038,.025,.055,0xa89972,'brass',bevel=.004)
    for s in (-1,1):
        strip=p.yaw((0,.013,0),pi/2)
        strip.box(1.67,.005,39.54*s,2.23,.01,.017,BRONZE,'brass')
    if level:return
    # Entrance pad and brushed ribs. Keep the registered 6.733 x 1.118 m pad.
    mat=p.local((0,0,-.329))
    laminate(mat,0,.0135,0,6.733,.021,1.118,.033,0x36645e,'rubber',.003)
    for s in (-1,1):
        mat.box(0,.025,.546*s,6.663,.006,.022,0x829d95,'metal',bevel=.002)
    for j in range(63):
        x=(j-31)*.107
        mat.box(x,.025,0,.016,.005,1.066,0x7e9991,'metal',bevel=.0013)
        mat.box(x+.037,.0246,0,.026,.003,1.061,0x294c4c,'rubber')


def window_wall(p,a,b,gate,level):
    x=(a+b)*.5
    w=b-a
    # A recess runs the full width of each sliding leaf. The door on the
    # reversed track has an inward-facing latch, requiring 73.5 mm clearance.
    f=p.local((x,0,-3.412))
    f.box(0,.586,-.018,w,1.172,.120,0xcfc8af,'wall')
    f.box(0,2.944,0,w,.906,.149,0xeee9d9,'wall')
    f.rim(0,1.829,0,w-.083,1.359,.064,.081,CEDAR,'trim',.004)
    f.rim(0,1.829,.041,w-.181,1.261,.016,.015,0xb1794d,'trim',.003)
    n=ceil((w-.083)/1.12)
    for k in range(1,n):
        xx=(w-.083)*(k/n-.5)
        f.box(xx,1.829,0,.036,1.276,.066,0x946046,'trim',bevel=.003)
        f.box(xx,1.829,.033,.018,1.238,.009,0xc0865b,'trim',bevel=.002)
    f.box(0,2.224,0,w-.083,.039,.084,0xa66947,'trim',bevel=.004)
    f.box(0,1.135,-.024,w,.094,.144,0x9a5c3c,'trim',bevel=.004)
    f.box(0,1.099,-.092,w,.042,.071,0x804b35,'trim',bevel=.004)
    f.box(0,2.545,.012,w,.073,.189,0x945839,'trim',bevel=.005)
    f.box(0,.123,-.017,w,.095,.136,0x855138,'trim',bevel=.004)
    f.box(0,.063,-.012,w,.104,.121,0x5b4533,'trim')
    f.box(0,1.031,-.012,w,.077,.129,0x9b6342,'trim',bevel=.004)
    f.box(0,.982,.048,w,.009,.006,BRONZE,'brass')
    f.box(0,.574,.043,w,.806,.004,0x704d35,'trim')
    panels=round(w/.153)
    for k in range(panels):
        xx=(k+.5)*w/panels-w/2
        f.box(xx,.579,.047,w/panels-.003,.8,.009,PANELS[(k*7+k//3)%6],
              'trim',bevel=.0025,grain='y')
    # Short return cheeks at the reveal. The display panels are separate
    # authored meshes, so keep their mount points just above the woodwork.
    slim=level==0 and any(abs(u-56-x)<.0001 for name in BOARDS for u,*_ in poses(name))
    if slim:
        # Slide the rear prints forward inside the original collision box.
        # Front lettering, position and handedness remain as surveyed.
        notice_back(p,x,.084)
        brackets(f)
    elif w>3.214:
        notice_back(p,x)
        for s in (-1,1):
            f.box(s*.973,1.937,.061,.039,1.142,.083,0x774f37,'trim')
    outer=1 if gate<x else -1
    if w>1.41:
        control=f.local((outer*(-.5*w+1.29),.855,.057))
        control.box(0,0,0,.113,.162,.016,0xeae7d7,'enamel',bevel=.004)
        for k in (-1,1):
            control.box(0,.028*k,.011,.073,.043,.012,0xd1d6ca,'enamel',bevel=.002)
            control.box(.02,.028*k,.019,.011,.005,.003,0x77a7a0,'ceramic')
    return slim


def brackets(f):
    # Two pairs of folded shoes are fastened to the timber rails, clear of
    # both leaves even in the narrow bay beside the broadcasting room.
    for sign in (-1,1):
        u=sign*.667
        for h,z in ((1.14,.047),(2.542,.104)):
            f.box(u,h,z,.084,.061,.012,0x63706c,'enamel',bevel=.003)
            for s in (-1,1):rivet(f,u+.031*s,h,z+.006,.0042)
        f.box(u,2.542,.151,.044,.036,.089,0x52655f,'enamel',bevel=.003)
        f.box(u,1.14,.131,.044,.034,.16,0x52655f,'enamel',bevel=.003)
        f.box(u,1.239,.206,.044,.211,.017,0x6a7c75,'enamel',bevel=.003)
        f.box(u,1.339,.207,.082,.012,.034,0x536862,'enamel',bevel=.002)
        tube(f,[(u,1.147,.095),(u,1.267,.202)],.008,0x697975,'enamel',10)
        rivet(f,u,1.159,.214,.0055)


def notice(p,v,name):
    # The old 82 mm block and rails occupy the moving glass track. Recover
    # every original paper, fold, pin and glyph in its own coordinate system,
    # replacing only the substrate, frame and corner screws. The 8 mm insert
    # rests against the illustrated back. The sheets start at local z=.050.
    old=parts(name)
    assert abs(old['hi'][0,2]-.041)<.0001 and abs(old['lo'][9,2]-.050)<.0001
    retain(p,old,old['piece']>=9,'print')
    tint=0x3a635d if name=='schoolAgenda' else 0x88735a
    p.box(0,1.811,.046,2.646,1.184,.008,tint,'fabric')
    p.rim(0,1.811,.055,2.667,1.209,.056,.030,0x987153,'trim',.004)
    p.rim(0,1.811,.055,2.559,1.101,.007,.011,0xba9a73,'brass',.001)
    for s in (-1,1):
        for t in (-1,1):
            rivet(p,s*1.303,1.811+t*.574,.070,.009)


def partitions(p,level):
    for (left,right),gate in zip(ROOMS,GATES[level]):
        p.box(right,1.693,-8.676,.146,3.404,10.574,0xefe9da,'wall')
        for sign in (-1,1):
            p.box(right+sign*.077,.084,-8.652,.014,.138,10.383,0x8a5e3f,'trim',bevel=.002)
            p.box(right+sign*.082,3.365,-8.671,.025,.055,10.461,0xc9c7b9,'enamel',bevel=.003)
        slim_left=window_wall(p,left,gate-1.09,gate,level)
        slim_right=window_wall(p,gate+1.09,right,gate,level)
        f=p.local((gate,0,-3.412))
        f.box(0,2.897,0,2.223,.998,.178,0xe8e2cf,'wall')
        f.box(0,2.375,0,2.203,.074,.146,0x83583e,'trim',bevel=.004)
        if slim_left or slim_right:
            # Retain the rail and full travel. The fascia now ends at 168 mm,
            # behind the nearest point of the backing at 177 mm.
            f.box(0,2.38,.106,4.262,.062,.108,0x704a37,'trim',bevel=.004)
            f.box(0,2.41,.143,4.278,.036,.050,0x9a6241,'trim',bevel=.005)
        else:
            f.box(0,2.38,.121,4.262,.062,.141,0x704a37,'trim',bevel=.004)
            f.box(0,2.41,.171,4.278,.036,.067,0x9a6241,'trim',bevel=.005)
        f.box(0,2.347,.124,4.205,.012,.055,0xb7b7aa,'metal',bevel=.002)
        for s in (-1,1):
            f.box(s*1.088,1.274,-.024,.113,2.543,.151,0x905b3e,'trim',bevel=.004)
            f.box(s*1.043,1.172,-.067,.013,2.309,.052,0xb5875d,'trim',bevel=.002)
        f.box(0,.013,0,2.084,.013,.339,0xb8915a,'trim',bevel=.002)
        f.box(0,.017,.128,2.081,.006,.038,0xb69a60,'brass')
        for s in (-1,1):
            f.box(s*.848,2.735,.095,.031,.347,.013,0x7b6959,'metal')
        # Support rods for the perpendicular double-sided direction board.
        for dx in (-.23,.23):
            tube(f,[(1.583,3.24,.69+dx),(1.583,3.397,.69+dx)],.012,0x506763,'enamel',8)
    p.box(36.432,1.693,-7.26,6.851,3.401,7.692,0xe8e4d6,'wall')
    p.box(36.409,.083,-3.403,6.781,.149,.029,0x74928b,'enamel',bevel=.004)
    p.box(-7.73,3.365,-3.295,63.725,.054,.103,0xd5cfbd,'enamel',bevel=.003)


def stair(p,v):
    # Each walking footprint remains 400 x 180 mm, twenty treads per flight.
    for j in range(20):
        z=-.2-j*.4
        h=.18*(j+1)
        p.box(0,h-.111,z,2.991,.201,.401,0xb3b4a6,'terrazzo')
        p.box(0,h-.015,z,2.992,.033,.405,0xe2d3b4,'terrazzo',bevel=.003)
        p.box(0,h-.029,z+.202,2.984,.042,.017,0x859a91,'metal',bevel=.003)
        p.box(0,h+.003,z+.164,2.956,.005,.051,0x7f6950,'rubber',bevel=.001)
        for k in (0,1):
            p.box(0,h+.006,z+.151+k*.025,2.938,.002,.004,0xad9670,'brass')
    p.tilt((0,1.666,-4),.423).box(0,0,0,2.979,.247,8.744,0xbeb9ac,'wall')
    for side in (-1,1):
        x=1.396*side
        for j in range(20):
            z=-.2-.4*j
            h=.18*(j+1)
            if j%2==0:
                tube(p,[(x,h,z),(x,h+.926,z)],.021,0x547771,'enamel',10)
                tube(p,[(x,h+.006,z),(x,h+.046,z)],.046,0x869992,'metal')
            else:
                tube(p,[(x,h,z),(x,h+.858,z)],.011,0x77938b,'enamel',9,False)
        for y0,r,c,key in [(1.008,.042,0xaf7446,'trim'),(.913,.017,0x6c9189,'enamel'),
                           (.51,.014,0x78908b,'enamel'),(.271,.014,0x78908b,'enamel')]:
            tube(p,[(x,y0,0),(x,y0+3.6,-8)],r,c,key,14)
        tube(p,[(x,4.598,-7.976),(x,4.608,-8.04),(x,4.609,-8.289)],.042,0xae7245,'trim')
        # A continuous curb and anchored shoes bridge the 20 mm clearance
        # from the stair guard posts to the actual slab return.
        p.box(side*1.5,3.62,-4,.094,.053,7.997,0x819890,'enamel',bevel=.003)
        p.box(side*1.492,3.509,-4,.032,.195,7.997,0x718882,'enamel',bevel=.003)
        for k in range(16):
            z=-.246-.5*k
            p.box(side*1.493,3.659,z,.072,.034,.082,0x536d67,'metal',bevel=.004)
            p.box(side*1.48,4.101,z,.034,1.015,.038,0x6f8883,'enamel',bevel=.003)
        for h in (3.682,3.919,4.198,4.538):
            p.box(side*1.48,h,-4,.055,.036,7.991,0x738e88,'enamel',bevel=.003)
        tube(p,[(side*1.48,4.603,0),(side*1.48,4.603,-8)],.041,0xaa754b,'trim',14)
    for j in range(15):
        p.box((j-7)*.201,4.098,0,.036,1.03,.043,0x73938b,'enamel',bevel=.003)
    tube(p,[(-1.53,4.603,0),(1.53,4.603,0)],.043,0xa36b45,'trim',14)
    p.box(0,3.749,0,2.969,.273,.169,0x9aad9e,'enamel',bevel=.004)


def shell(scene):
    old=wing()
    _,y,z=old['centre'].T
    sign=old['inside']&~old['slab']&((y%3.6>1)&(z> -3.30))[old['piece']]
    assert sign.sum()==59584,'Interior sign survey changed'
    f=Frame()
    retain(f,old,sign,'print')
    decks(f,old)
    scene.send('SchoolHall',f,[(56,0,-84,0)])
    for level in (0,1):
        f=Frame()
        terrazzo(f,level)
        partitions(f,level)
        wayfinding(f,level)
        scene.send('SchoolPartitions'+str(level),f,[(56,level*3.6,-84,0)])
    for name in BOARDS:
        scene.furnish(name,notice,1,name)

def wayfinding(p,level):
    from printing import print_card
    # Surveyed return walls have their inner faces at x=+-39.7975. Low
    # continuous skirts carry into the ends, behind flush orientation boards.
    for side in (-1,1):
        end=p.yaw((side*39.798,0,-1.735),-side*pi/2)
        end.box(0,.481,.013,3.191,.951,.034,0xaec3b8,'enamel',bevel=.003)
        end.box(0,.95,.031,3.187,.061,.045,0x658a81,'enamel',bevel=.006)
        end.box(0,.076,.035,3.188,.136,.043,0x557870,'rubber',bevel=.004)
        end.box(0,1.841,.028,2.291,1.197,.061,0x687d76,'enamel',bevel=.008)
        end.rim(0,1.841,.069,2.277,1.178,.035,.052,0x956140,'trim',.006)
        print_card(end,0,1.841,.063,2.212,1.109,(0,768*level,1536,768*(level+1)))
        for s in (-1,1):
            for t in (-1,1):rivet(end,s*1.118,1.841+t*.565,.095,.007)
        # Air return, with baffles set behind the aluminium frame.
        end.box(0,2.869,.024,1.489,.328,.052,0x516966,'metal')
        end.rim(0,2.869,.059,1.528,.369,.024,.038,0x94a79e,'enamel',.005)
        for j in range(8):
            end.tilt((0,2.728+.04*j,.054),-.32).box(0,0,0,1.481,.023,.033,0xa2b8af,'enamel',bevel=.003)
    for k in range(20):
        if level==0 and k in (9,10):continue
        x=-38+k*4
        low=p.yaw((x,0,-.103),pi)
        low.box(0,.078,.022,3.99,.13,.047,0x668079,'enamel',bevel=.004)
        low.box(0,.815,.019,3.981,.055,.067,0x8ba49a,'enamel',bevel=.005)
        low.box(0,.907,.041,3.967,.039,.096,0xa5b8ac,'enamel',bevel=.003)
        if k%2==0:
            low.box(-1.451,.313,.023,.123,.102,.044,0xdfded2,'enamel',bevel=.004)
            for s in (-1,1):
                for t in (-1,1):
                    low.box(-1.451+s*.027+t*.006,.313,.046,.004,.017,.003,0x756d68,'rubber')
    # Match the actual staircase sign to the long blank return beyond room 5.
    for x in (34.22,37.31):
        risers=p.local((x,1.85,-3.414))
        risers.box(0,0,.016,.741,.734,.038,0x547e75,'enamel',bevel=.012)
        for j in range(4):
            risers.box(-.182+j*.121,-.182+j*.109,.04,.128,.042,.009,0xe5dbc0,'enamel')
            if j<3:
                risers.box(-.122+j*.121,-.127+j*.109,.04,.042,.134,.009,0xe5dbc0,'enamel')
        risers.roll((-.008,.155,.042),.64).box(0,0,0,.308,.036,.014,0xe5dbc0,'enamel')


def notice_back(p,x,offset=0):
    """Clip a wood backing and three school prints directly behind the corkboard.
    Their outlines stay inside the original poster silhouette as seen through glass.
    """
    from printing import illustration
    b=p.yaw((x,1.947,-3.302+offset),pi)
    b.box(0,0,.003,2.575,1.118,.007,0xdfc799,'birch')
    b.rim(0,0,.009,2.571,1.113,.035,.016,0x825135,'trim',.003)
    b.box(0,.422,.009,2.45,.021,.015,0xcba56d,'brass',bevel=.003)
    for j in range(3):
        xx=(j-1)*.765
        illustration(b,xx,-.026,.012,.705,int(abs(x))+j)
        b.box(xx,.323,.014,.063,.045,.008,0x859c94,'metal',bevel=.003)
        rivet(b,xx,.331,.018,.005)
