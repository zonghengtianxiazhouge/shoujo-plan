"""Small household details in the same world coordinates as the V2 furniture."""
from math import sin, cos, tau
from random import Random

import numpy as np

from detail import CREAM, GOLD, INK, OAK, PINK, STEEL, TEAL, rgb

PAPER = "eee7da"


def lathe(d,x,y,z,profile,color,batch="Studio"):
    """Pottery etc. Profile goes from the outer foot, up to the lip and down inside."""
    a=np.linspace(0,tau,25)
    with_caps=[(0,profile[0][1]),*profile,(0,profile[-1][1])]
    r,h=np.asarray(with_caps).T
    v=np.empty((len(r),len(a),9),dtype=np.float32)
    v[:,:,0]=x+np.outer(r,np.sin(a))
    v[:,:,2]=z+np.outer(r,np.cos(a))
    v[:,:,1]=y+h[:,None]
    n=np.stack([np.outer(np.gradient(h),np.sin(a)),
                np.outer(-np.gradient(r),np.ones(len(a))),
                np.outer(np.gradient(h),np.cos(a))],axis=-1)
    v[:,:,3:6]=n/np.maximum(np.linalg.norm(n,axis=-1,keepdims=True),1.e-7)
    v[:,:,6:9]=rgb(color)
    for t in [(v[:-1,:-1],v[:-1,1:],v[1:,1:]),(v[:-1,:-1],v[1:,1:],v[1:,:-1])]:
        d.batches[batch].append(np.stack(t,axis=-2).reshape(-1,9))


def bowl(d,x,y,z,color):
    lathe(d,x,y,z,[(.041,0),(.041,.009),(.052,.012),(.067,.030),(.07,.05),
                   (.067,.05),(.064,.036),(.046,.015)],color)


def lamp(d,x,y,z,stem=.16, shade=.132):
    lathe(d,x,y,z,[(.067,0),(.067,.014),(.009,.031),(.009,stem)],STEEL,"Metal")
    lathe(d,x,y+stem,z,[(shade*.68,0),(shade*.66,.008),(shade*.49,shade)],"ffd193","Lamp")
    for t in [0, .93]:
        r=shade*(.69-.18*t)
        lathe(d,x,y+stem+shade*t,z,[(r,0),(r,.008)],"b89170")


def kettle(d,x,y,z,color):
    """Enameled kettle, lifting handle and open spout. The tip emits steam."""
    lathe(d,x,y,z,[(.066,0),(.080,.009),(.079,.084),(.071,.105),(.050,.111)],color)
    lathe(d,x,y+.109,z,[(.057,0),(.054,.009),(.035,.017)],color)
    lathe(d,x,y+.125,z,[(.009,0),(.009,.010),(.017,.018),(.013,.024)],OAK,"WoodZ")
    d.line([(x,y+.082,z-.066),(x,y+.173,z-.064),(x,y+.196,z-.046),
            (x,y+.196,z+.046),(x,y+.173,z+.064),(x,y+.082,z+.066)],.012,STEEL,"Metal")
    d.soft((x,y+.196,z),(.025,.024,.094),OAK,"WoodZ")
    d.line([(x+.066,y+.055,z),(x+.089,y+.068,z),(x+.118,y+.122,z)],.041,color)
    d.soft((x+.088,y+.073,z),(.032,.045,.035),color,power=1)
    lathe(d,x+.118,y+.112,z,[(.016,0),(.019,.020),(.016,.023)],color)
    lathe(d,x+.118,y+.134,z,[(.013,0),(.013,.0015)],INK)


def tissues(d,x,y,z):
    d.soft((x,y+.027,z),(.123,.054,.077),TEAL)
    d.box((x,y+.054,z),(.087,.002,.015),INK)
    d.quad([(x-.040,y+.055,z),(x+.038,y+.055,z),(x+.047,y+.085,z-.022),
            (x-.061,y+.101,z+.015)],"f5eee0")


def outlet(d,x,y,z):
    d.soft((x,y,z),(.016,.137,.08),CREAM)
    for v in [-.021,.021]:
        for u in [-.009,.009]:
            d.box((x+.008,y+v,z+u),(.003,.012,.003),STEEL)


def wall_books(d,x,y,z,seed):
    """Two tiers of assorted paperbacks facing +X; dark buckram, cream labels, gold bands."""
    rng=Random(seed)
    for side in (-1,1):
        d.box((x,y+.149,z+.300*side),(.22,.319,.020),OAK,"WoodY")
        d.line([(x-.07,y-.13,z+.23*side),(x+.08,y-.01,z+.23*side)],.016,STEEL,"Metal")
    for i in (0,1):
        base=y+i*.298
        d.box((x,base,z),(.22,.019,.618),OAK,"WoodZ")
        end=z-.262
        for k in range(14):
            c=rng.choice([INK,"9c5743",TEAL,CREAM,"68829e","609078","d9b091"])
            w,h=rng.uniform(.024,.040),rng.uniform(.175,.257)
            front=x+.086-rng.uniform(0,.019)
            u=end+w/2
            end+=w+.002
            d.box((front-.072,base+.01+h/2,u),(.142,h,w),c)
            d.box((front-.068,base+h+.01,u),(.129,.001,w-.004),PAPER)
            c2=INK if c==CREAM else CREAM
            d.box((front,base+.049,u),(.002,.029,w-.0005),c2)
            for row in range(4):
                d.box((front,base+h-.023-.012*row,u),(.002,.009,w*.34),c2)
            d.box((front,base+.077,u),(.002,.003,w-.001),GOLD)


def sink(d,center,w,h,ceramic=False):
    """Inset basin, sloping lip, drain and real depth."""
    x,y,z=center
    def rim(a,b,k):
        return [(x-a/2,y+k,z-b/2),(x-a/2,y+k,z+b/2),
                (x+a/2,y+k,z+b/2),(x+a/2,y+k,z-b/2)]
    levels=[rim(w,h,0),rim(w*.82,h*.82,-.004),rim(w*.66,h*.66,-.105)]
    material="Studio" if ceramic else "Metal"
    tint="f4eee1" if ceramic else "9fa9af"
    for outer,inner in zip(levels,levels[1:]):
        for i in range(4):
            d.quad([outer[i-1],outer[i],inner[i],inner[i-1]],tint,material)
    d.quad(levels[-1],"ddd6c6" if ceramic else STEEL,material)
    lathe(d,x,y-.105,z,[(.025,0),(.024,.005)],STEEL,"Metal")
    lathe(d,x,y-.100,z,[(.014,0),(.013,.002)],INK)


def foldaway(d):
    # A flip-top pedestal table. The tabletop locks onto a steel yoke.
    # Retain the original round seat and add a laminated back on steel stays.
    bx=d.box
    for side in [-1,1]:
        x=-.72+side*.053
        bx((x,.652,.942),(.020,.061,.123),STEEL,"Metal")
        d.soft((x+.011*side,.651,.920),(.008,.036,.036),CREAM,"Metal",1)
        u=-.72+side*.126
        d.line([(u,.388,.263),(u,.388,.128),(u,.424,.081),
                (u,.641,.004),(u,.741,-.006)],.027,INK,"Metal")
    bx((-.72,.686,.963),(.163,.020,.282),INK,"Metal")
    d.line([(-.72,.646,.953),(-.72,.638,1.134),(-.72,.62,1.145)],.018,STEEL,"Metal")
    d.soft((-.72,.62,1.145),(.099,.018,.028),INK)
    d.soft((-.72,.688,.012),(.361,.147,.029),OAK,"WoodX")


def hall(d):
    # Entry tiles sit below the plank floor. An explicit threshold hides the join.
    for i in range(7):
        for j in range(3):
            d.box((-1.57+(i+.5)*.30,-.016,2.01+(j+.5)*.33),(.297,.006,.326),"a19e9f")
    d.box((-.52,-.006,2.013),(2.14,.018,.031),OAK,"WoodX")
    for x in [-.98,-.85]:
        d.soft((x,.012,2.21),(.094,.049,.232),"677b95")
        d.soft((x,.029,2.24),(.079,.028,.136),CREAM)
        d.soft((x,.046,2.154),(.092,.053,.107),"7486a9","Fabric")
    d.box((-.052,.981,2.977),(.039,.165,.02),STEEL,"Metal")
    d.line([(-.051,1.015,2.969),(-.051,1.015,2.909),(-.18,1.015,2.909)],.018,INK,"Metal")
    d.soft((-.308,1.54,2.987),(.027,.027,.012),STEEL,"Metal",1)
    # Indoor side of the sliding bathroom panel is frosted and remains opaque.
    d.box((1.56,1.30,1.031),(.617,1.28,.007),"889591","BathDoor")
    d.box((1.56,1.30,1.028),(.59,1.25,.005),"bacdca","BathDoor")
    for y in [.725,.771,1.859,1.906]:
        d.box((1.56,y,1.024),(.586,.018,.002),CREAM,"BathDoor")
    bx=d.box
    # One side of the wardrobe has a writing niche. The little pull-out
    # shelf meets the put/take clips at y=1.052 m, rather than a closed door.
    for z in [.264,.615,.963]:
        bx((1.977,1.025,z),(.215,2.04,.018),PAPER)
    for y in [.019,2.066,1.355]:
        bx((1.977,y,.614),(.22,.024,.72),OAK,"WoodZ")
    for y,h in [(.52,.963),(1.706,.681)]:
        bx((1.864,y,.436),(.025,h,.349),PAPER)
    for y in [.887,1.488]:
        d.line([(1.855,y,.383),(1.816,y,.383),(1.816,y,.489),(1.855,y,.489)],.015,STEEL,"Metal")
    bx((1.87,1.014,.44),(.422,.034,.312),OAK,"WoodX")
    bx((1.825,1.038,.421),(.281,.015,.245),"797c96")
    bx((1.821,1.047,.416),(.269,.008,.232),PAPER)
    for j in range(4):
        bx((1.997,1.041+.019*j,.465),(.126,.019,.204),[INK,CREAM,TEAL,PINK][j])
        bx((1.935,1.041+.019*j,.465),(.005,.014,.185),PAPER)
    bx((1.03,1.359,1.187),(.50,.63,.03),CREAM)
    bx((1.03,1.359,1.205),(.473,.605,.009),"9db6bf","Metal")
    bx((1.03,1.672,1.191),(.504,.044,.063),CREAM)
    bx((1.03,1.664,1.225),(.449,.027,.008),"ffe7bb","Lamp")
    sink(d,(1.03,.848,1.49),.54,.43,True)
    for s in (-1,1):
        bx((1.03+s*.253,.778,1.49),(.03,.14,.429),PAPER)
        bx((1.03,.778,1.49+s*.202),(.508,.14,.024),PAPER)
    d.line([(1.03,.843,1.306),(1.03,.986,1.306),(1.03,.998,1.318),
            (1.03,.998,1.451),(1.03,.964,1.469)],.022,STEEL,"Metal")
    lathe(d,.797,.846,1.337,[(.026,0),(.032,.086),(.029,.088),(.025,.006)],TEAL)
    d.line([(.799,.853,1.32),(.792,1.008,1.35)],.012,CREAM)
    bx((.793,1.00,1.354),(.014,.029,.009),"d3ebdb")
    # Bath sign. Keep the leaf opaque from both sides.
    d.soft((1.57,1.445,1.020),(.229,.229,.013),"5f8595","BathDoor",1)
    for x in [1.536,1.57,1.604]:
        points = [(x+.006*sin(t*.6),1.429+t*.006,1.011) for t in range(10)]
        d.line(points,.006,CREAM,"BathDoor")
    d.line([(1.50,1.433,1.011),(1.515,1.407,1.011),(1.625,1.407,1.011),
            (1.64,1.433,1.011)],.007,CREAM,"BathDoor")
    d.soft((.727,1.29,1.89),(.064,.34,.26),TEAL)
    d.line([(.724,1.46,1.72),(.724,1.46,2.06)],.024,STEEL)
    d.box((.756,1.19,1.89),(.009,.019,.25),CREAM)
    d.soft((1.24,.925,1.35),(.073,.11,.073),TEAL)
    d.line([(1.24,.976,1.35),(1.24,1.011,1.35),(1.24,1.011,1.32)],.016,STEEL)
    # Glazed spice jars.
    for i, c in enumerate((PINK,TEAL,CREAM)):
        z=.54+.119*i
        d.soft((-2.41,.898,z),(.08,.128,.08),c)
        d.soft((-2.41,.962,z),(.083,.02,.084),OAK)
        d.box((-2.37,.91,z),(.004,.035,.044),CREAM)


def apartment(d):
    bx=d.box
    # The desk retains its V2 computer, physical keyboard, hand-written journal and work light.
    wall_books(d,-2.375,1.42,-1.176,4)
    outlet(d,-2.474,.910,-1.972)
    d.line([(-2.45,.903,-1.98),(-2.41,.886,-1.98),(-2.44,.52,-2.02),
            (-2.35,.662,-2.11)],.008,INK)
    bx((-1.918,.726,-1.01),(.199,.012,.137),"839e9c")
    bx((-1.901,.739,-1.014),(.195,.014,.133),PAPER)
    bx((-1.911,.746,-1.079),(.181,.004,.009),PINK)
    d.soft((-1.924,.777,-.998),(.201,.058,.070),"708097","Fabric")
    bx((-1.923,.806,-.998),(.172,.003,.002),GOLD)
    bx((-2.011,.804,-.998),(.018,.005,.006),GOLD)
    bx((-1.781,.730,-1.448),(.046,.020,.025),"f4efe5")
    bx((-1.786,.731,-1.448),(.027,.021,.0256),"407e96")
    bx((-1.984,.724,-1.205),(.025,.004,.159),"c7ab79")
    for i in range(15):
        bx((-1.977,.727,-1.272+i*.01),(.009,.001,.001),STEEL)
    for col in range(3):
        u=-1.94-.15*col
        bx((-2.455,1.683,u),(.003,.011,.084),[TEAL,STEEL,PINK][col])
        for j in range(5):
            length=.071-.023*cos(j*4+col*1.3)
            bx((-2.455,1.638-j*.021,u+.041-length*.5),(.002,.003,length),STEEL)
    lamp(d,2.166,.421,-2.289)
    tissues(d,2.354,.421,-2.301)
    # Alarm clock on the bedside stack. A pair of hands on the wall clock follows game time.
    d.soft((2.25,.55,-2.065),(.12,.123,.041),"617595")
    d.soft((2.25,.55,-2.042),(.091,.092,.009),PAPER,power=1)
    for xx in [2.21,2.29]:
        d.soft((xx,.606,-2.065),(.043,.031,.047),STEEL,"Metal",1)
    d.line([(2.226,.562,-2.035),(2.25,.55,-2.035),(2.265,.577,-2.035)],.005,INK)
    # Outdoor AC compressor doubles as the stand for the potted plant.
    bx((1.445,.287,-3.68),(.292,.526,.74),"d8d5c5")
    for z in [-3.91,-3.46]:
        bx((1.435,.024,z),(.325,.08,.04),STEEL)
    d.soft((1.294,.28,-3.766),(.019,.385,.385),STEEL,"Metal",1)
    for i in range(10):
        bx((1.283,.109+i*.038,-3.766),(.013,.019,.394),"babad0")
    d.line([(1.512,.32,-3.33),(1.512,.3,-3.172),(1.512,2.20,-3.147)],.049,PAPER)


def kitchen(d):
    # Four worktop pieces around a recessed stainless sink.
    x,z=-2.177,1.49
    sink(d,(x,.851,z),.458,.458)
    bx=d.box
    for s in [-1,1]:
        bx((x+.275*s,.827,z),(.09,.043,.46),PAPER)
    bx((x,.827,.774),(.64,.043,.977),PAPER)
    bx((x,.827,1.800),(.64,.043,.163),PAPER)
    d.line([(-2.41,.85,1.49),(-2.41,1.091,1.49),(-2.395,1.113,1.49),
            (-2.365,1.123,1.49),(-2.242,1.123,1.49),(-2.227,1.114,1.49),
            (-2.215,1.066,1.49)],.023,STEEL,"Metal")
    bx((-2.414,.934,1.52),(.044,.028,.081),STEEL,"Metal")
    bx((-2.2,1.55,.642),(.544,.112,.65),STEEL,"Metal")
    bx((-2.2,1.486,.642),(.50,.016,.616),INK)
    bx((-1.971,1.484,.642),(.02,.016,.36),CREAM,"Lamp")
    for j in range(7):
        bx((-2.217,1.474,.493+j*.046),(.34,.005,.021),STEEL,"Metal")
    bx((-2.090,.857,1.056),(.251,.016,.296),"c29256","WoodX")
    kettle(d,-2.09,.89,.730,"528997")
    # A wire dish rack under the cupboard; cups and bowls in use, no invented food.
    for i in range(9):
        xx=-2.462+.023*i
        bx((xx,1.248,1.512),(.007,.007,.684),STEEL,"Metal")
    for s in (-1,1):
        zz=1.511+s*.337
        d.line([(-2.463,1.498,zz),(-2.463,1.25,zz),(-2.273,1.25,zz),(-2.273,1.498,zz)],
               .014,INK,"Metal")
    for i in range(4):
        bowl(d,-2.35,1.252+i*.022,1.615,CREAM if i%2 else TEAL)
    lathe(d,-2.35,1.252,1.358,[(.071,0),(.078,.009),(.08,.049),(.077,.056)],INK,"Metal")
    d.line([(-2.35,1.297,1.29),(-2.35,1.297,1.143)],.021,STEEL)
    outlet(d,-2.465,1.231,.943)
