"""Houses framing the return view and the bend at the end of the street."""
from math import cos, pi, sin
from model import tone
from frontage import amado, picture_frame
from planters import planter
from rainworks import soffit

STYLES=(
    dict(id=3,width=8.83,depth=7.44,height=5.920,
         lime=0xE3E9DF,upper=0xEBEDE5,frame=0x426662,trim=0x415957,wood=0x996B4E,
         base=0x9C9F97,roof=0x537276,glass=0x82A5A8,crest=0x52645D,
         cloth=(0xB4BEBA,0xC8C3AA,0xACB8B6),blades=(0xC4CCBD,0xD2C4A6,0xAABFB6)),
    dict(id=5,width=9.07,depth=7.93,height=5.920,
         lime=0xF2E5C7,upper=0xF4E6C3,frame=0x5D5944,trim=0x595954,wood=0x996E45,
         base=0xA8A294,roof=0x4A5C66,glass=0x82A2A9,crest=0x7D6849,
         cloth=(0xCDC7AE,0xBCC3AE,0xB3B1A6),blades=(0xD7BE93,0xCFAE83,0xD7CFB4)),
    dict(id=11,width=8.18,depth=7.41,height=8.801,
         lime=0xE3E3DB,upper=0xF7F2E9,frame=0x354D5B,trim=0x40565D,wood=0xB4875A,
         base=0xAAACA7,roof=0x48606A,glass=0x7A9FAE,crest=0x486679,
         cloth=(0xAABCB7,0xC8C4AF,0x92A7B3),blades=(0xC3C5B8,0xB3BEC9,0xDFD4BA)),
)


def layout(f,face,w,holes,glazing):
    # x is horizontal along each facade as seen from outside. The street sees
    # the rear of 3 and 5 and the west return and balcony of 11.
    if face==0:
        x=w*.287
        holes.append((0,1.278,1.28,2.2,'door',{}))
        if f==3:
            glazing(-x,.961,2.263,2.409,2,.387,pots=True,pull=.156)
            glazing(x,.877,2.135,2.397,6,mullions=True,pull=.32,light=True)
            glazing(-x,3.243,2.391,5.405,7,pull=.215,transom=True)
            glazing(x,3.779,1.953,5.395,4,.506,pull=.177)
        elif f==5:
            glazing(-x,.958,2.297,2.432,5,.396,outside=True,pull=.347)
            glazing(x,.969,2.224,2.428,2,transom=True,paper=True,light=True)
            glazing(-x,3.239,2.515,5.399,6,.265,pull=.277,light=True)
            glazing(x,3.626,2.274,5.397,2,.487,pots=True,pull=.193)
        else:
            glazing(-x,.961,2.033,2.469,1,.393,pots=True,pull=.124)
            glazing(x,.769,1.985,2.441,0,pull=.361,light=True)
            glazing(-x,3.258,2.148,5.392,5,pull=.265,transom=True)
            glazing(x,3.668,2.039,5.414,4,.536,pull=.176)
            glazing(-x,6.542,2.071,8.232,2,.499,pull=.196)
            glazing(x,6.164,2.188,8.222,7,pull=.276,light=True,transom=True)
    elif face==2:
        if f==5:
            # Warm kitchen and sky-lit stairwell below a timber attic truss.
            glazing(-2.397,1.184,1.894,2.451,1,.317,paper=True,hood=True)
            glazing(2.313,.973,2.395,2.457,7,.449,outside=True,hood=True,
                    pull=.269,light=True)
            glazing(-2.418,3.819,2.173,5.378,2,.346,pull=.227,transom=True,guard=True)
            glazing(2.396,3.784,1.955,5.278,1,paper=True,light=True,detail=amado)
            glazing(-.011,1.984,.942,4.665,3,paper=True)
        elif f==3:
            glazing(-2.466,1.034,2.215,2.483,8,.372,outside=True,pull=.331,light=True)
            glazing(2.252,1.272,1.907,2.449,6,.305,pull=.095,hood=True)
            glazing(-2.429,3.72,2.276,5.409,3,.248,pull=.166,mullions=True,guard=True)
            glazing(2.283,3.629,2.227,5.391,5,pull=.273,transom=True,light=True)
        else:
            glazing(-2.31,1.141,1.794,2.402,1,.394,pull=.152)
            glazing(2.103,1.036,2.177,2.394,5,.424,outside=True,pull=.266)
            glazing(-2.287,3.814,1.932,5.277,3,pull=.239,transom=True)
            glazing(2.151,3.947,2.071,5.315,1,.675,pull=.093)
            glazing(-2.298,6.75,2.011,8.211,2,.328,pull=.171)
            glazing(2.007,6.573,2.292,8.134,4,pull=.311,guard=True)
    else:
        s=1 if face==1 else -1
        a,b=-w*.24*s,w*.214*s
        if f==3 and face==3:
            glazing(a,1.134,1.954,2.388,6,pots=True,pull=.174,hood=True)
            glazing(b,.89,1.818,2.366,4,.612,outside=True,pull=.094)
            glazing(a,3.812,2.013,5.303,7,.347,transom=True,pull=.194)
            glazing(b,3.732,1.837,5.286,0,pull=.348,guard=True,light=True)
        elif f==3:
            glazing(a,1.046,1.815,2.422,3,.363,pull=.169)
            glazing(b,1.129,1.731,2.388,0,.467,outside=True,pull=.224)
            glazing(a,3.971,1.859,5.347,8,.626,pull=.102)
            glazing(b,3.782,1.936,5.365,3,pull=.353,mullions=True)
        elif f==5 and face==3:
            glazing(a,.988,1.967,2.403,4,.543,pull=.136)
            glazing(b,1.134,1.892,2.394,1,pots=True,paper=True,light=True)
            glazing(a,3.816,2.219,5.327,7,.304,pull=.284,guard=True)
            glazing(b,4.127,1.714,5.338,4,.326,pull=.122)
        elif f==5:
            glazing(a,1.134,1.944,2.418,2,.365,pots=True,pull=.289)
            glazing(b,.991,2.017,2.383,5,.499,outside=True,pull=.125)
            glazing(a,3.797,1.812,5.282,1,paper=True,light=True)
            glazing(b,3.883,2.01,5.337,6,.424,pull=.19)
        elif face==3:
            glazing(a,.927,2.071,2.419,0,.443,outside=True,hood=True,pull=.161)
            glazing(b,1.134,1.856,2.406,6,pots=True,pull=.296,light=True)
            glazing(a,3.635,2.177,5.387,2,pull=.319,guard=True,transom=True,detail=picture_frame)
            glazing(b,4.103,1.937,5.356,3,.405,pull=.088)
            glazing(a,6.602,2.148,8.226,5,.481,outside=True,pull=.131)
            glazing(b,6.535,1.994,8.283,7,pull=.336,transom=True,light=True)
        else:
            glazing(a,1.067,1.945,2.392,3,.371,pull=.212)
            glazing(b,1.134,1.857,2.413,4,pots=True,pull=.195)
            glazing(a,3.762,1.824,5.338,5,.554,pull=.118)
            glazing(b,3.949,1.778,5.292,6,pull=.274)
            glazing(a,6.682,1.995,8.213,7,pull=.355,transom=True)
            glazing(b,6.914,1.848,8.195,3,.311,pull=.122)


def rear_stair(p,style):
    c,wood=style['frame'],style['wood']
    p.rim(-.011,3.324,.077,1.276,3.024,.094,.181,c,'wood',.008)
    for j in range(7):
        x=-.011+(j-3)*.151
        p.yaw((x,3.327,.205),.25).box(0,0,0,.051,2.888,.094,
                    tone(wood,.91+.071*sin(j*2.71)),'wood',bevel=.005)
    p.box(-.011,2.041,.204,1.171,.044,.127,c,'wood',bevel=.005)
    p.box(-.011,4.671,.204,1.174,.044,.127,c,'wood',bevel=.005)
    roof=p.tilt((-.011,4.846,0),.136)
    roof.box(0,0,.166,1.492,.076,.415,wood,'wood',bevel=.009)
    roof.box(0,.037,.177,1.568,.026,.434,style['roof'])
    roof.box(0,.009,.394,1.592,.068,.041,c,bevel=.005)
    p.box(-.011,1.794,.143,1.374,.069,.347,c,'wood',bevel=.005)


def cladding(p,style,face,w,h):
    from envelope import boards
    f=style['id']
    c,trim,wood=style['frame'],style['trim'],style['wood']
    if f==3:
        # Painted casement house. Cool tile skirting and thin exterior cornice.
        p.box(0,h-.114,.042,w+.217,.147,.152,trim,bevel=.006)
        p.box(0,2.88,.042,w+.169,.071,.124,trim,bevel=.005)
        p.box(0,2.979,.037,w+.158,.114,.121,style['upper'],'wall',bevel=.008)
        for s in (-1,1):
            p.box(s*(w/2-.017),h/2+.202,.028,.107,h-.42,.097,c,'wood',bevel=.007)
        if face==2:
            # A rhythmic shade across the paired top lights.
            a=p.tilt((0,5.592,0),.112)
            a.box(0,0,.234,w-.42,.079,.538,wood,'wood',bevel=.006)
            a.box(0,.036,.242,w-.357,.051,.573,style['roof'],bevel=.004)
            a.box(0,.014,.519,w-.278,.091,.044,trim,bevel=.004)
            for j in range(12):
                a.box((j/11-.5)*(w-.881),-.071,.191,.078,.073,.441,c,'wood')
            boards(p,-.45,.391,.463,h-.194,.002,.049,.107,wood,face)
            for x in (-.481,.421):
                p.box(x,h/2+.142,.075,.048,h-.614,.118,trim,bevel=.006)
    if f==5:
        p.box(0,h-.121,.056,w+.218,.141,.153,c,'wood',bevel=.007)
        for s in (-1,1):
            p.box(s*(w/2-.036),h/2+.218,.023,.118,h-.434,.113,c,'wood',bevel=.008)
            if face==2:
                x=s*(w+1.144)*.25
                width=(w-1.144)/2
                p.box(x,2.928,.043,width,.107,.121,c,'wood',bevel=.004)
                p.box(x,2.992,.067,width+.007,.034,.151,trim)
            else:
                p.box(s*w*.25,2.931,.036,w/2,.114,.136,c,'wood',bevel=.005)
        if face==2:
            rear_stair(p,style)
            for s in (-1,1):
                p.box(s*1.019,4.384,.023,.072,2.777,.067,wood,'wood')
    if f==11:
        # Stacked deep-set reveals and the apartment stair fin.
        p.box(0,h-.115,.034,w+.245,.133,.146,trim,bevel=.009)
        for y in (2.954,5.835):
            p.box(0,y,.037,w+.203,.145,.164,style['upper'],'wall',bevel=.009)
            p.box(0,y-.093,.044,w+.219,.044,.162,trim,bevel=.004)
        if face==3:
            boards(p,-.476,.379,.456,h-.141,.001,.061,.144,wood,face)
            for t in range(5):
                x=-.413+t*.183
                p.box(x,h/2+.142,.112,.032,h-.618,.141,trim,bevel=.005)
        elif face==0:
            for y in (4.493,7.372):
                boards(p,-.839,.865,y-1.32,y+1.211,.001,.041,.141,wood,face)
        elif face==2:
            for t in (-1,1):
                x=t*(w/2-.124)
                p.box(x,h/2+.163,.032,.13,h-.591,.118,c,bevel=.006)



def towels(p,style):
    # The low old rack hung full-length laundry through the floor. New hand
    # towels are hemmed well clear of the slab and sit on folding wall brackets.
    tint=(0xECE4C9,0x94B6B4,0xCEA396,0xE1D09F)
    trim=style['trim']
    p.pipe((-1.411,0,0),(1.412,0,0),.015,trim,n=10)
    for s in (-1,1):
        x=s*1.339
        p.pipe((x,-.595,-.038),(x,.029,-.038),.019,trim,n=8)
        p.box(x,-.601,-.038,.093,.041,.114,trim,bevel=.005)
        p.box(x,-.056,-.016,.054,.118,.073,trim,bevel=.004)
    for j,c in enumerate(tint):
        x=-.921+.594*j
        h=.364+.057*sin(j*2.4)
        grid=[]
        for i in range(6):
            t=1-i/5
            grid.append([((x+(k/8-.5)*.451,.006-h*t+.008*sin(k*.82+t),.03+.092*t+
                          .009*cos(k*1.77+t*.412)),.916+.073*cos(k*1.77+t)) for k in range(9)])
        p.patch(grid,c,'fabric')
        p.patch([r[::-1] for r in grid],tone(c,.77),'fabric')
        for s in (-1,1):
            p.box(x+s*.154,.014,.023,.023,.077,.041,0xBA9762,'wood',bevel=.004)


def high_rack(p,style):
    # Slim supports for the retained towels at y=5.092, z=.761.
    trim=style['trim']
    for s in (-1,1):
        x=s*1.392
        p.box(x,1.012,.775,.033,2.02,.042,trim,bevel=.004)
        p.box(x,1.981,.763,.055,.059,.078,trim,bevel=.005)
        p.box(x,.043,.771,.087,.094,.116,trim,bevel=.004)
        p.pipe((x,1.274,.769),(x,.947,1.059),.012,trim,n=7)


def balcony_pots(p,w,c,wood,kind):
    from envelope import guard
    # Offset the central top rail so the drainage pan clears both end guards.
    span=(w-1.54)*.5
    for s in (-1,1):
        guard(p.local((s*(span/2+.747),0,1.056)),span,c,wood,kind,1.029)
        p.box(s*.746,.448,1.058,.064,.897,.077,c)
        p.pipe((s*.532,.611,1.048),(s*.532,.83,1.268),.016,c,n=7)
    guard(p.local((0,0,1.04)),1.452,c,wood,kind,.758)
    p.box(0,.793,1.064,1.51,.085,.116,c,bevel=.006)
    p.box(0,.837,1.102,1.495,.034,.474,wood,'wood',bevel=.004)
    p.box(0,.843,1.336,1.524,.073,.028,c,bevel=.004)


def balconies(p,style):
    from envelope import guard
    f=style['id']
    c,trim,wood=style['frame'],style['trim'],style['wood']
    w=style['width']-.477
    kind='timber' if f==5 else 'steel'
    for j,y in enumerate((3.11,5.991) if f==11 else (3.11,)):
        m=p.local((0,y,0))
        m.box(0,-.096,.546,w,.188,1.183,style['base'],'stone',bevel=.014)
        m.box(0,-.011,.544,w-.033,.022,1.124,tone(style['base'],1.06),'stone')
        m.box(0,-.149,.559,w+.046,.079,1.197,c,bevel=.005)
        m.box(0,-.057,1.144,w+.083,.074,.057,trim,bevel=.006)
        soffit(m, w, style, depth=.208, reach=1.115)
        if f==3 or j==1:
            balcony_pots(m,w,c,wood,kind)
            planter(m.local((0,.854,1.13)),style,1.338,rail=True)
        elif f==11:
            m.box(0,.258,1.067,w-.053,.527,.129,style['upper'],'wall',bevel=.006)
            m.box(0,.516,1.065,w-.008,.039,.174,trim,bevel=.004)
            guard(m.local((0,.519,1.068)),w-.133,c,wood,kind,.51)
        else:
            guard(m.local((0,0,1.061)),w-.126,c,wood,kind,1.027)
        for s in (-1,1):
            x=s*(w/2-.062)
            guard(m.yaw((x,0,.531),s*pi/2),1.036,c,wood,kind,1.027)
            m.box(x,.519,1.059,.051,1.054,.058,trim,bevel=.005)
            if f==5:
                m.box(x*.844,-.216,.53,.093,.105,1.081,c,'wood',bevel=.005)
                m.pipe((x*.844,-.518,.056),(x*.844,-.251,.799),.038,c,'wood',n=8)
                m.box(x*.844,-.447,.055,.096,.247,.12,c,'wood')
        if not j and f in (5,11):
            high_rack(m,style)
        if not j and f in (3,11):
            towels(m.local((.68,.635,.719)),style)
        if f==11:
            # One side privacy return at alternating ends.
            s=1 if j==0 else -1
            for i in range(7):
                m.box(s*(w/2-.104),1.226,.121+i*.123,.054,2.449,.052,wood,'wood',bevel=.004)
            m.box(s*(w/2-.104),2.433,.49,.072,.054,.853,c)
