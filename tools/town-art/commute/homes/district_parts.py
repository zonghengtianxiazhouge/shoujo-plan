"""Distinct registered one-, two- and three-storey houses around the river and hill.

The shell type is the plan's house number. id chooses the family of window,
door and plaster details from the other street. All coordinates are metres.
"""
from math import sin, pi
from random import Random

from district import SIZES
from envelope import skin, foot, guard, juliet, boards, meter, balcony
from fittings import condenser
from frontage import picture_frame, amado, timber_oriel
from model import Frame, tone
from openings import entrance
from planters import planter, leaf, shoot, blossom
from rainworks import downspout, soffit
from roofs import flat, gable
from district_roof import yosemune
from street_end import balcony_pots, high_rack, towels


# Ochre wood-frame bungalow, rose gable, three-level limestone apartment,
# and the ivory and copper villas up the east bank.
FINISH = {
    0: dict(id=10,height=5.920,
            lime=0xE3D6BE,upper=0xF2E7D3,frame=0x644838,trim=0x494F54,wood=0x9B7254,
            base=0xACA08D,roof=0x465965,glass=0x789DA5,crest=0x547368,
            cloth=(0xAEBAAF,0xC3B9AB,0xBCAB92),blades=(0xBDAA93,0xD6CEBC,0xA3B5B7)),
    2: dict(id=7, height=3.039,
            lime=0xE3CEA8,upper=0xE6D0A7,frame=0x64493B,trim=0x584A43,wood=0x956B4F,
            base=0xAA9F92,roof=0x585759,glass=0x88A4A7,crest=0x875444,
            cloth=(0xCCBAA3,0xC3AB8E,0x8EABA7),blades=(0xD2C5B5,0xB89D7D,0xCAB089)),
    4: dict(id=10,height=5.920,
            lime=0xE8D4CB,upper=0xF0DDD0,frame=0x79483B,trim=0x674941,wood=0xA46145,
            base=0xAD9C91,roof=0x924F3E,glass=0x82A4AA,crest=0x794A49,
            cloth=(0xCBBDA9,0xA6B6AF,0xB89D93),blades=(0xDED3BC,0xD0A988,0xADB9B0)),
    6: dict(id=11,height=8.801,
            lime=0xD3CFBF,upper=0xE5E2D4,frame=0x45555D,trim=0x4F6068,wood=0xA47F5B,
            base=0xA7A49A,roof=0x526B71,glass=0x82A2A9,crest=0x486274,
            cloth=(0x98ABB5,0xCBBFAD,0xC0B9A4),blades=(0xB5C0C3,0xD2D3C7,0xBEAE98)),
    8: dict(id=5, height=5.920,
            lime=0xE9DDCB,upper=0xF0E4D4,frame=0x694D3D,trim=0x605246,wood=0xA3744D,
            base=0xB3A491,roof=0x764D44,glass=0x84A4A6,crest=0x8C5441,
            cloth=(0xC6AE92,0xADB5A8,0xA68068),blades=(0xD8CDBA,0xC2B097,0xAFB9B2)),
}


def apertures(p, i, st, face, w):
    holes = []
    trim = []
    guards = []

    def light(x, b, span, top, seed, cover=0, detail=None, rail=False, **kw):
        h = top-b
        center = (top+b)/2
        holes.append((x,center,span,h,'window',dict(seed=seed,cover=cover,**kw)))
        if detail:
            trim.append((detail,x,center,span,h))
        if rail:
            guards.append((x,b,span))

    if face==0:
        x = w*.287
        holes.append((0,1.278,1.28,2.20,'door',{}))
        if i==0:
            light(-x,.968,2.154,2.405,2,.318,pull=.261,light=True,hood=True)
            light(x-.145,1.049,1.969,2.417,4,paper=True,detail=amado)
            light(-w*.278,3.296,2.288,5.45,6,pull=.291,light=True,transom=True)
            light(x,3.708,2.028,5.371,1,.463,outside=True,pull=.193,hood=True)
        if i==2:
            light(-x,.941,2.544,2.408,3,.366,outside=True,pull=.395,light=True,hood=True)
            light(x,.961,2.384,2.411,2,paper=True,transom=True,pots=True,light=True)
        if i==4:
            light(-x,.934,1.963,2.384,1,.375,pull=.322)
            light(x,.977,1.858,2.396,7,.292,pull=.257,outside=True,light=True,hood=True)
            light(-x,3.293,1.746,5.419,2,pull=.212,transom=True)
            light(x,3.671,1.893,5.376,7,paper=True,light=True,detail=timber_oriel,rail=True)
        if i==6:
            light(-x,.957,2.242,2.392,4,.447,pull=.303,outside=True)
            light(x,.961,2.331,2.459,7,pots=True,light=True,pull=.391,transom=True)
            light(-x,3.798,1.973,5.393,1,.319,pots=True,pull=.136)
            light(x,3.243,2.338,5.419,2,pull=.271,transom=True,light=True)
            light(-x,6.142,2.283,8.257,5,pull=.311,transom=True)
            light(x,6.834,1.981,8.219,0,.435,pull=.256)
        if i==8:
            light(-x,.975,2.279,2.407,0,paper=True,light=True)
            light(x,.981,2.141,2.422,7,.308,pull=.382,outside=True,hood=True)
            light(-w*.278,3.289,2.446,5.453,4,pull=.189,transom=True)
            light(x,3.719,2.397,5.364,2,pull=.37,detail=timber_oriel,rail=True,light=True)
    elif face==2:
        if i in (4,6):
            holes.append((.713,1.167,1.068,2.022,'back',{}))
        if i==0:
            light(-2.367,1.139,2.106,2.405,1,.441,pull=.286,hood=True)
            light(2.302,.948,2.208,2.428,5,paper=True,transom=True,light=True)
            light(-2.354,3.836,2.155,5.349,3,.379,pull=.117,hood=True)
            light(2.31,3.788,2.117,5.366,6,pull=.16,rail=True)
        if i==2:
            light(-2.521,1.163,2.165,2.405,2,.264,pull=.141,hood=True)
            light(2.276,.99,2.208,2.412,5,paper=True,detail=amado,light=True)
        if i==4:
            light(-2.095,.96,1.977,2.422,4,.567,pull=.206,outside=True,hood=True)
            light(2.434,1.329,1.398,2.421,5,transom=True,pull=.297,light=True)
            light(-1.982,3.715,2.015,5.318,1,paper=True,detail=amado,light=True)
            light(2.112,3.869,1.82,5.357,3,.447,pull=.237,hood=True)
        if i==6:
            light(-2.419,1.051,2.301,2.395,7,.243,pull=.357,light=True)
            light(2.644,1.121,1.796,2.38,1,.648,pull=.067,outside=True)
            light(-2.412,3.718,2.281,5.365,5,pull=.312,transom=True,rail=True)
            light(2.482,4.054,1.901,5.388,0,.374,pull=.116)
            light(-2.413,6.893,2.188,8.259,0,.641,outside=True,pull=.101)
            light(2.451,6.625,2.163,8.267,6,rail=True,light=True,pull=.267,mullions=True)
        if i==8:
            light(-2.438,1.128,1.972,2.379,6,.543,pull=.137)
            light(2.392,1.083,2.326,2.424,4,transom=True,pull=.308,hood=True)
            light(-2.532,3.668,2.228,5.298,2,rail=True,light=True,pull=.323)
            light(2.338,3.783,2.041,5.306,1,.429,pull=.129,hood=True)
    else:
        s = 1 if face==1 else -1
        a,b = -w*.24*s, w*.214*s
        if i==0:
            light(a,1.033,2.014,2.421,face+3,.427,pull=.238,hood=True,outside=True)
            light(b,1.134,1.957,2.399,face+1,pull=.307,pots=s>0,light=True)
            light(a,3.754,2.043,5.327,face+2,pull=.268,rail=True,detail=timber_oriel)
            light(b,3.841,1.939,5.357,face,.442,pull=.237,outside=True,hood=True)
        if i==2:
            light(a,1.134,1.911,2.404,face+2,.266 if s>0 else 0,
                  pots=True,pull=.293,paper=s<0,hood=True,light=s<0)
            light(b,.977,1.874,2.399,face,.417 if s<0 else 0,outside=s<0,
                  pull=.318,paper=s>0,light=s>0,detail=amado if s>0 else None)
        if i==4:
            light(a,.952,2.068,2.412,face+4,.479 if s<0 else .212,pull=.186,
                  outside=True,hood=True)
            light(b,1.134,1.917,2.422,face+1,pots=True,pull=.351,light=True,transom=True)
            light(a,3.735,2.119,5.356,face,pull=.308,rail=True,
                  detail=timber_oriel if s>0 else None,light=s>0)
            light(b,3.931,1.825,5.364,face+2,.541,outside=True,pull=.166)
        if i==6:
            light(a,1.134,1.954,2.382,face,.286,pots=True,pull=.301,hood=True,light=s<0)
            light(b,.927,2.037,2.448,face+2,.453,pull=.164,outside=True)
            light(a,3.714,2.128,5.349,face+2,pull=.352,light=True,detail=picture_frame)
            light(b,3.942,1.856,5.35,face+1,.54,pull=.224,hood=True)
            light(a,6.681,2.099,8.242,face,.283,pull=.113,outside=True,transom=True)
            light(b,6.726,2.151,8.241,face+4,pull=.311,light=s>0,rail=True,mullions=True)
        if i==8:
            light(a,.989,2.148,2.397,face,.316 if s<0 else .555,
                  outside=True,hood=True,pull=.287)
            light(b,1.134,1.882,2.402,face+2,pots=True,pull=.329,light=True,transom=True)
            light(a,3.754,2.108,5.337,face+1,pull=.309,paper=s<0,rail=True,light=s>0)
            light(b,3.897,1.919,5.352,face+3,.477 if s>0 else .334,pull=.185,hood=True)
    skin(p,w,st['height'],holes,dict(st,face=face),face)
    # Rear steps replace the continuous plinth only where the plan has a back door.
    foot(p,w,dict(st,id=1) if face==2 and i in (4,6) else st,face)
    for fn,x,y,a,b in trim:
        fn(p.local((x,y,0)),a,b,st)
    for x,y,a in guards:
        juliet(p.local((x,y-.092,0)),a,st['frame'],st['wood'],i!=6)


def decks(p, st, i):
    c,trim,wood = st['frame'],st['trim'],st['wood']
    if i==4:
        balcony(p,st)
        return
    w = st['width'] - .477 if i==6 else st['width']*.39
    home = 0 if i==6 else -st['width']*.278
    for j,y in enumerate((3.11,5.991) if i==6 else (3.15,)):
        m = p.local((home,y,0))
        m.box(0,-.113,.537,w,.191,1.168,st['base'],'stone',bevel=.009)
        m.box(0,-.016,.551,w-.043,.032,1.124,tone(st['base'],1.14),'slate',bevel=.004)
        m.box(0,-.164,.553,w+.054,.095,1.171,trim,bevel=.007)
        m.box(0,-.053,1.119,w+.051,.084,.068,st['upper'],'enamel',bevel=.004)
        m.box(0,-.103,1.144,w+.066,.028,.031,c,bevel=.003)
        soffit(m,w,st,depth=.214,reach=1.097)
        kind = 'steel' if i==6 else 'timber'
        for s in (-1,1):
            x = s*(w/2-.058)
            guard(m.yaw((x,0,.527),s*pi/2),1.026,c,wood,kind,1.025)
            m.box(x,.519,1.059,.054,1.054,.058,trim,bevel=.005)
        if i==0:
            balcony_pots(m,w,c,wood,'timber')
            planter(m.local((0,.854,1.13)),st,1.337,rail=True)
            for s in (-1,1):
                x=s*(w/2-.294)
                m.box(x,-.249,.531,.091,.093,1.094,c,'wood',bevel=.007)
                m.pipe((x,-.502,.052),(x,-.267,.744),.034,wood,'wood',n=8)
        elif i==8:
            high_rack(m.local((0,-.001,0)),st)
            guard(m.local((0,0,1.055)),w-.126,c,wood,kind,1.023)
            for s in (-1,1):
                x=s*(w/2-.291)
                m.box(x,-.234,.522,.099,.092,1.092,c,'wood',bevel=.007)
                m.box(x,-.334,.044,.116,.302,.083,trim,'wood',bevel=.008)
                m.pipe((x,-.426,.079),(x,-.259,.461),.032,wood,'wood',n=8)
            # Conceal the drain from the street with a short cedar screen.
            for j in range(6):
                m.box(-w/2+.159+j*.097,.601,1.116,.041,1.218,.061,wood,'wood',bevel=.005)
            m.box(-w/2+.399,1.176,1.092,.576,.049,.085,c,'wood',bevel=.005)
        elif not j:
            balcony_pots(m,w,c,wood,kind)
            planter(m.local((0,.854,1.13)),st,1.338,rail=True)
        else:
            # A solid return and light rail in front of the rooftop compressor.
            m.box(0,.323,1.037,w-.11,.659,.149,st['upper'],'wall',bevel=.009)
            m.box(0,.667,1.044,w-.081,.042,.162,trim,bevel=.006)
            guard(m.local((0,.682,1.039)),w-.144,c,wood,kind,.343)
            for k in range(11):
                x = w/2-.394-k*.093
                m.box(x,.51,1.135,.047,.998,.047,wood,'wood',bevel=.005)
            m.box(w/2-.859,.976,1.11,1.011,.039,.081,c,bevel=.005)


def exterior(p, st, i, face, w):
    c,trim,wood,h = st['frame'],st['trim'],st['wood'],st['height']
    if face in (0,2):
        for s in (-1,1):
            x = s*(w/2-.01)
            p.box(x,(h+.422)/2,.014,.14,h-.422,.139,c if i!=6 else st['upper'],
                  'wood' if i!=6 else 'wall',bevel=.007)
            p.box(x,.506,.012,.158,.119,.163,trim,'enamel',bevel=.006)
    if i==2:
        # Deep brown beams and paired cedar stiles beside skin openings.
        p.box(0,2.772,.03,w+.137,.139,.13,c,'wood',bevel=.007)
        p.box(0,2.712,.083,w+.17,.036,.037,trim,bevel=.003)
        for s in (-1,1):
            x = s*(.69 if face in (1,3) else 1.233)
            p.box(x,1.771,.031,.113,1.859,.096,wood,'wood',bevel=.007,grain='y')
            p.box(x,2.569,.043,.135,.226,.12,c,'wood',bevel=.006)
        if face==2:
            boards(p,-.531,.531,.86,2.687,.001,.041,.106,wood,3)
    if i in (0,4,8):
        p.box(0,h-.121,.028,w+.154,.129,.139,c,'wood',bevel=.008)
        # Full-width head beams return to a narrower stepped capping.
        for y,dy,z,d,pig in ((2.884,.105,.036,.107,c),(2.966,.045,.061,.124,trim)):
            if face==0:
                # Stop the cap at the solid balcony apron.
                edge=-w*(.278-.195)+.025
                p.box((w/2+edge)/2,y,z,w/2-edge,dy,d,pig,'wood',bevel=.004)
            else:
                p.box(0,y,z,w+.051,dy,d,pig,'wood',bevel=.004)
        if face in (1,3):
            if i==8:
                # A projecting, jointed timber return over the stair core.
                boards(p,-.356,.269,.858,2.804,.001,.048,.084,wood,face)
                boards(p,-.356,.269,2.999,h-.196,.001,.048,.084,wood,7+face)
                for x in (-.402,.315):
                    p.box(x,(h+.718)/2,.037,.075,h-1.014,.103,c,'wood',bevel=.007)
            else:
                for x in (-.292,.293):
                    p.box(x,4.312,.031,.089,2.632,.091,c,'wood',bevel=.007)
                p.box(0,3.217,.05,.514,.059,.076,wood,'wood')
                p.box(0,5.411,.043,.514,.066,.082,wood,'wood')
        elif face==0 and i==8:
            # The slotted return between the upper openings, clear of the rails.
            boards(p,-.392,.381,3.118,5.699,.002,.049,.121,wood,face)
            for n in range(5):
                p.box(-.332+n*.167,4.401,.079,.046,2.511,.092,c,'wood',bevel=.005)
    if i==6:
        p.box(0,h-.142,.029,w+.059,.114,.137,trim,bevel=.005)
        if face!=0:
            for y in (2.946,5.827):
                p.box(0,y,.056,w+.144,.166,.161,st['upper'],'wall',bevel=.008)
                p.box(0,y+.077,.084,w+.178,.041,.197,trim,bevel=.005)
                p.box(0,y-.083,.044,w+.163,.032,.109,c,'enamel',bevel=.004)
        else:
            for y in (3.11,5.991):
                boards(p,-.728,.713,y+.002,y+2.553,.002,.051,.104,wood,round(y))
                for s in (-1,1):
                    m=p.local((s*.877,y,0))
                    m.box(0,1.309,.172,.209,2.624,.384,st['upper'],'wall',bevel=.011)
                    m.box(0,1.29,.357,.143,2.588,.026,st['base'],'slate')
            p.box(0,8.629,.188,2.026,.137,.423,trim,bevel=.008)
        if face==3:
            for n in range(7):
                x = -.451+n*.138
                p.box(x,4.529,.147,.063,8.123,.209,wood,'wood',bevel=.007,grain='y')
            for y in (.492,2.933,5.814,8.587):
                p.box(-.037,y,.113,1.012,.067,.246,c,'enamel',bevel=.005)
        if face==2:
            for y in (4.284,7.154):
                # Short warm-cedar screens on the shared landing returns.
                boards(p,-.431,.479,y-1.122,y+1.272,.002,.049,.128,wood,round(y))
    if face in (1,3):
        for s in (-1,1):
            downspout(p.local((s*(w/2-.289),0,0)),st,.201 if i==6 else .501)
    if face==1:
        meter(p.local((0,0,.054 if i==8 else 0)),st)
    if face==0:
        entrance(p,st)
        if i!=2:
            decks(p,st,i)


def vine(p, st, seed):
    """Climbing jasmine rooted just outside the service box and tied to a fan."""
    trim, wood = st['trim'], st['wood']
    rng = Random(9511+seed)
    for s in (-1,1):
        p.pipe((s*.061,.039,.152),(s*.149,2.322,.112),.014,wood,'wood',n=7)
        p.box(s*.143,2.152,.058,.043,.058,.136,trim,'enamel',bevel=.005)
    p.box(0,.022,.149,.236,.087,.212,tone(st['base'],.801),'stone',bevel=.012)
    p.box(0,.068,.149,.192,.009,.163,0x503A2F,'wall')
    for j in range(7):
        h = .396+j*.297
        p.box(0,h,.157-.016*h,.179+.081*h,.019,.023,wood,'wood')
    for j in range(3):
        k = j-1
        stem = shoot(p,(k*.035,.063,.165),(.112*k,1.733+.244*j,-.026),
                     (.043*sin(j*4),.017,.013),0x637342,17,.011)
        for n,start in enumerate(stem[2:]):
            side = -1 if (n+j)%2 else 1
            v = .094+.063*sin(n*1.382+j)
            end = shoot(p,start,(side*v,.091+rng.random()*.118,.055),(.004,.021,0),
                        0x739044,3,.004)
            for m,pos in enumerate(end):
                angle = .673+(.463 if m%2 else -.321)
                if side<0:
                    angle=pi-angle
                leaf(p,pos,angle,rng.uniform(.063,.119),rng.uniform(-.511,.965),
                     rng.choice((0x669153,0x7EA453,0x496F43,0x488150)),rng,False)
            if n>=6 and rng.random()<.313:
                blossom(p,end[-1],rng.uniform(-.47,.47),0xE7DAB6,.037,rng,False)


def equipment(p, i, st):
    w,d=SIZES[i]
    condenser(p,dict(st,id=1))
    if i not in (3,5,11):
        condenser(p,dict(st,id=3))
    if i in (4,6,10):
        x,y = ((w-.477)*.334,5.991) if i==6 else (w*(-.278+.39*.334),3.15)
        # Feet touch the upper slab rather than sinking 30 mm into the drain pan.
        condenser(p.local((x,y+.027,.026)),dict(st,id=1,width=0))
    if i in (0,4,8):
        # Original stem came up through the outdoor compressor. Keep the fan
        # rooted between the service plinth and the corner return.
        vine(p.local((-w*.347-.762,0,0)),st,i)
    if i in (4,10):
        # Reverse the support with the service door. Shift clear of the jamb.
        vine(p.yaw((-1.486 if i==4 else -.973,0,-d),pi),st,i+9)


def make(i):
    w,d = SIZES[i]
    st = dict(FINISH[i],width=w,depth=d)
    p = Frame()
    for face,(x,z,span) in enumerate(((0,0,w),(w/2,-d/2,d),(0,-d,w),(-w/2,-d/2,d))):
        q = p.yaw((x,0,z),face*pi/2)
        apertures(q,i,st,face,span)
        exterior(q,st,i,face,span)
    if i in (2,8):
        yosemune(p,st,i)
    else:
        (flat if i==6 else gable)(p,st)
    equipment(p,i,st)
    return p


def adjustments(slot, i, st):
    """Lot-specific openings and racks. All mounts use the master sill heights."""
    p = Frame()
    w,d = SIZES[i]
    c,wood=st['frame'],st['wood']
    side=p.yaw((w/2,0,-d/2),pi/2)
    if slot==7:
        # The yellow house is seen along its broad side from the south bank.
        # Restore a housed shutter to the far bedroom, a blind and safety rail
        # to the nearer one, and a timber screen at the ground floor flower box.
        from openings import shade
        a,b=-d*.24,d*.214
        amado(side.local((b,(3.883+5.337)/2,0)),2.01,5.337-3.883,st)
        amado(side.local((a,(1.134+2.418)/2,0)),1.944,2.418-1.134,st)
        shade(side.local((a,5.337,.097)),1.873,1.538,st['blades'][2],st['trim'],.337,.067,38,True)
        juliet(side.local((a,3.705,0)),1.812,c,wood)
        brow=side.tilt((a,5.446,0),.138)
        brow.box(0,0,.139,2.175,.058,.332,c,'wood',bevel=.006)
        brow.box(0,.035,.169,2.219,.024,.361,st['roof'],bevel=.004)
        brow.box(0,.013,.346,2.258,.066,.03,st['trim'],bevel=.005)
    if slot==6:
        picture_frame(p.local((w*.287,4.587,0)),1.953,1.616,st)
    if slot in (2,12):
        timber_oriel(side.local((-d*.24,4.5455,0)),2.108,1.583,st)
    if slot in (4,16):
        # Separate privacy battens on the return of the upper sash.
        q=p.yaw((-w/2,0,-d/2),-pi/2)
        timber_oriel(q.local((d*.24,4.5455,0)),2.108,1.583,st)
    if slot in (10,11):
        # The short rack migrated to the left deck of type 8. Its old floor
        # position was outside the railing, over the front door.
        x = -w*.278 if i==8 else .68
        y = 3.15 if i==8 else 3.11
        towels(p.local((x,y+.6215,.535)),st)
    if slot in (14,17):
        # A two-piece timber windbreak on the quieter bungalows' lane side.
        q=p.local((w*.287,1.686,0))
        for s in (-1,1):
            x=s*1.394
            q.rim(x,0,.072,.311,1.531,.042,.092,c,'wood',.005)
            for j in range(12):
                q.tilt((x,.0575*(2*j-11),.058),.35).box(0,0,0,.233,.081,.058,
                          tone(wood,.773+.101*sin(j*3)), 'wood',bevel=.005)
        q.box(0,.792,.114,3.217,.068,.266,c,'wood',bevel=.006)
        q.box(0,.84,.133,3.279,.028,.321,st['roof'],bevel=.004)
    if slot==19:
        q=p.yaw((-w/2,0,-d/2),-pi/2)
        picture_frame(q.local((d*.24,4.5575,0)),2.013,1.491,st)
    return p
