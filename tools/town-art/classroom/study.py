"""The three second-storey homerooms. Retain original lettering, clocks, blades,
pupil notebooks and the cases that align to the classwork animation."""
from math import pi, cos, sin, exp
import random
from workshop import Frame, top, laminate, tube, rivet, tone, poses

OAK=(0xd2a473,0xd7ae7d,0xd6a777,0xe3b785,0xd6a977,0xd2a477,0xdab280,0xe0b889)


def parquet(p,x0,x1,z0,z1,y,tint=1.,pitch=.167,seed=285):
    # Mortised tongues. The coloured edges meet the rebate below, so the long
    # line never reveals the structural slab between two boards.
    rng=random.Random(seed)
    rows=round((z1-z0)/pitch)
    d=(z1-z0)/rows
    p.box((x1+x0)*.5,y-.006,(z1+z0)*.5,x1-x0,.010,z1-z0,0x937557,'trim')
    for k in range(rows):
        x=x0
        z=z0+(k+.5)*d
        w=rng.uniform(.42,1.98)
        while x<x1-.0001:
            if x+w>x1-.45:w=x1-x
            c=tone(rng.choice(OAK),tint)
            top(p,x+w*.5,y,z,w-.00165,d-.00165,c,'oak',
                (rng.uniform(0,1.8),rng.uniform(0,1.8)),shade=[.973,1,.968,.974])
            x+=w
            w=rng.uniform(1.17,2.14)


def case(p,x,y,z,w,h,d,wood):
    """Panelled service cupboard, inset base, centre stiles, routed pulls."""
    f=p.local((x,y,z))
    f.box(0,.037,0,w-.102,.074,d-.072,0x654a39,'trim',bevel=.004)
    f.box(0,h*.5+.014,-.018,w,h-.096,d-.039,0x825439,'trim',bevel=.006)
    f.box(0,h*.5+.011,d*.5-.035,w-.042,h-.12,.003,0x593b2a,'trim')
    n=round(w/.739)
    for j in range(n):
        width=(w-.055)/n
        xx=(j-(n-1)*.5)*width
        f.box(xx,h*.5+.014,d*.5-.017,width-.005,h-.129,.035,wood,'trim',bevel=.006)
        f.rim(xx,h*.5+.014,d*.5+.005,width-.042,h-.16,.024,.009,
              tone(wood,1.12),'trim',.003)
        f.box(xx,h*.5+.016,d*.5+.001,width-.11,h-.224,.008,tone(wood,.94),
              'trim',grain='y',bevel=.003)
        dx=xx+(.148 if j%2==0 else -.148)
        tube(f,[(dx-.049,h*.694,d*.5),(dx-.049,h*.694,d*.5+.025),
                (dx-.042,h*.694,d*.5+.032),(dx+.042,h*.694,d*.5+.032),
                (dx+.049,h*.694,d*.5+.025),(dx+.049,h*.694,d*.5)],.0053,
             0xd8bb7c,'brass',10)
    laminate(f,0,h-.025,0,w+.064,.05,d+.069,.024,0xd49c63,'birch',.005)
    f.box(0,h-.052,d*.5+.007,w+.031,.009,.02,0xb98751,'trim',bevel=.003)


def homeroom(p,v):
    parquet(p,-5.186,5.208,-5.265,5.265,.022)
    # Dais and teacher's woodwork. Notebook and tea remain at +.971.
    laminate(p,0,.056,-4.431,6.913,.068,1.48,.025,0xa5724c,'trim',.0035)
    parquet(p,-3.421,3.421,-5.142,-3.727,.096,1.02,.179)
    p.box(0,.092,-3.709,6.842,.008,.036,0xc28952,'trim',bevel=.002)
    p.box(0,.063,-3.686,6.829,.013,.01,0xc0a777,'brass',bevel=.002)
    case(p,0,.096,-4.052,1.444,.874,.633,0xb67b49)
    # A finished window apron bridges the bays without intruding into the glass.
    p.box(-5.143,.09,0,.141,.141,10.473,0x865d44,'trim',bevel=.004)
    p.box(-5.123,.941,0,.201,.041,10.449,0xc9a170,'birch',bevel=.004)
    p.box(-5.028,.926,0,.018,.034,10.463,0xa57958,'trim',bevel=.003)
    for j in range(3):
        z=-2.715+j*2.935
        # A recessed radiator grille with a visible core and angled outlets.
        f=p.yaw((-5.113,0,z),pi/2)
        f.box(0,.504,-.012,2.576,.793,.14,0xd5d3bc,'enamel',bevel=.011)
        f.box(0,.497,.063,2.32,.532,.012,0x566864,'enamel',bevel=.003)
        f.rim(0,.497,.071,2.389,.587,.033,.036,0xe3dfc7,'enamel',.004)
        for k in range(12):
            a=.257+k*.043
            f.tilt((0,a,.083),.34).box(0,0,0,2.333,.021,.038,0xbcbfae,'enamel',bevel=.004)
        for k in range(22):
            f.box((k-10.5)*.105,.498,.07,.008,.528,.013,0x74817a,'enamel')
        laminate(f,0,.905,0,2.598,.030,.184,.014,0xe3e1cc,'enamel',.004)
        for s in (-1,1):
            f.box(1.103*s,.07,0,.104,.127,.131,0xa59d80,'enamel')
            f.pipe((1.221*s,.316,-.009),(1.221*s,.038,-.009),.016,0x85908b,'metal')
            rivet(f,1.227*s,.835,.057)
        for t in (-1,1):
            for h in (.249,.451,.653):
                if (j,t) in ((0,1),(2,-1)):
                    pipe=[(1.285*t,h,-.019),(1.424*t,h,-.019),(1.453*t,h,-.032),
                          (1.467*t,h,-.061),(1.467*t,h,-.112)]
                    tube(f,[(1.467*t,h,-.077),(1.467*t,h,-.089)],.024,0x9da899,'metal',12)
                else:
                    pipe=[(1.285*t,h,-.019),(1.468*t,h,-.019)]
                tube(f,pipe,.012,0xd0c7a9,'enamel',10)
                tube(f,[(1.332*t,h,-.019),(1.354*t,h,-.019)],.018,0xb1a57f,'metal',10)
        f.box(1.22,.736,.068,.074,.131,.024,0xadb7ac,'enamel',bevel=.005)
        tube(f,[(1.22,.75,.078),(1.22,.75,.099)],.026,0x6a7a72,'rubber',16)
    for x in (-2.037,2.037):
        # Independent spinning blade node centres remain exactly on these shafts.
        for a,b,r,c in [(2.904,3.353,.021,0x728480),(3.294,3.38,.082,0xc4c9be),
                        (2.951,3.032,.083,0xbac1b6),(2.867,2.978,.159,0x9ca9a4),
                        (2.85,2.914,.106,0xc3c6b9),(2.843,2.86,.04,0x5c7372)]:
            tube(p,[(x,a,.391),(x,b,.391)],r,c,'enamel',24)
        for k in range(16):
            f=p.yaw((x,2.946,.391),k*pi/8)
            f.box(0,0,.159,.029,.026,.003,0x556664,'rubber',bevel=.001)


def chalkboard(p,v):
    # Keep the writing sheet 2 mm behind the authored lesson polygons at z=.094.
    p.box(0,1.699,-.006,6.175,1.712,.196,0x2b554d,'chalk',bevel=.004)
    p.rim(0,1.702,.104,6.306,1.799,.079,.097,0x825237,'trim',.009)
    p.rim(0,1.702,.117,6.152,1.642,.011,.059,0xc5b796,'metal',.002)
    for s in (-1,1):
        p.box(s*2.608,1.702,.093,.013,1.617,.001,0xaac4a6,'print')
        p.box(s*2.861,1.728,.093,.391,.010,.001,0xc8d5b7,'print')
        for height in (.861,2.542):rivet(p,s*3.112,height,.153,.0068)
        # School intercom with an inset speaker and fine metal sound fins.
        a=p.local((s*3.919,2.656,.022))
        a.box(0,0,.043,.444,.536,.185,0xd5d1b9,'enamel',bevel=.011)
        a.box(0,.011,.138,.392,.444,.009,0xb0ada1,'enamel',bevel=.004)
        tube(a,[(0,.031,.142),(0,.031,.151)],.152,0x747871,'metal',32)
        tube(a,[(0,.031,.15),(0,.031,.157)],.137,0x283e41,'rubber',32)
        for i in range(-7,8):
            width=.269*(1-(i/8.14)**2)**.5
            a.box(0,.031+.0167*i,.16,width,.006,.008,0xbfbfac,'enamel',bevel=.001)
        for k in (-1,1):
            for j in (-1,1):rivet(a,k*.179,j*.206,.142,.0053)
        a.box(.028,-.172,.146,.114,.028,.006,0x707b71,'enamel',bevel=.001)
        a.box(-.114,-.171,.146,.012,.009,.006,0x81b799,'ceramic')
        for j in (1,2):
            f=p.local((s*j*1.461,2.765,.258))
            f.box(0,.018,0,1.218,.053,.22,0x8a9996,'enamel',bevel=.005)
            f.box(0,-.011,0,1.154,.016,.152,0xdce1d4,'enamel')
            tube(f,[(-.545,-.029,0),(.545,-.029,0)],.016,0xf9faf1,'tube')
            for k in (-1,1):
                f.box(k*.563,-.02,0,.038,.053,.114,0xc8cdc1,'enamel',bevel=.003)
                f.box(k*.43,.026,-.161,.035,.047,.174,0x849691,'enamel')
    laminate(p,0,.796,.154,6.366,.069,.306,.022,0x915e3d,'trim',.005)
    p.box(0,.834,.212,6.321,.009,.173,0xa5967e,'metal')
    p.box(0,.85,.305,6.357,.058,.021,0xb5aba1,'metal',bevel=.004)
    p.box(0,.875,.305,6.334,.012,.028,0x70543d,'rubber',bevel=.003)
    for j in range(9):
        x=(j-4)*.419
        if j%4:
            tube(p,[(x,.849,.195),(x+.087,.849,.222)],.0105,
                 (0xffe9ba,0xf4b6be,0xfbf0d7)[j%3],'paper',11)
        else:
            laminate(p,x,.852,.198,.166,.026,.091,.011,0x7c7061,'fabric',.003)
            laminate(p,x,.877,.198,.173,.028,.097,.014,0x2e5365,'enamel',.005)
            p.box(x,.89,.198,.098,.005,.062,0x768c93,'fabric',bevel=.002)


def school_light(p,v):
    p.box(0,.036,0,1.411,.096,.292,0xaab7b3,'enamel',bevel=.007)
    p.box(0,.099,0,1.174,.147,.156,0x83918e,'enamel')
    p.box(0,-.015,0,1.367,.011,.244,0xe0e2ce,'enamel')
    for s in (-1,1):
        p.tilt((0,-.025,.12*s),s*.35).box(0,0,0,1.382,.056,.013,0xc5ccc8,'metal',bevel=.002)
        tube(p,[(-.629,-.052,s*.059),(.629,-.052,s*.059)],.0213,0xfffdf2,'tube',12)
        p.box(s*.667,-.036,0,.062,.073,.213,0xe7e6d8,'enamel',bevel=.004)
        for j in (-1,1):
            tube(p,[(s*.625,-.052,j*.059),(s*.643,-.052,j*.059)],.023,0xa5afaf,'metal',10,False)


def curtain(p,v,sign):
    # Original right-hand pieces are turned through pi. Mirror the drape depth
    # as well, so the folds stay inside the building on both ends of each rail.
    def point(u,t):
        waisted=exp(-((t-.714)/.174)**2)
        g=1-.457*waisted
        a=u*pi*10+.56*t+.15*v+.14*sin(5*t+u*7)
        x=(.032+.526*u)*g+.017*t*sin(u*4+v)+.019*t*t
        y=2.781-1.801*t+.009*cos(a)+.022*t*t*sin(12*u+v)
        z=.068+.036*g*sin(a)+.083*t*t-.019*waisted+.009*sin(9*u+v+t)
        return (x,y,sign*z),(.83+.17*sin(a)*.74+.066*(1-t)-.08*waisted)
    shade=(0xb7d6d5,0xb3d2cd,0xb9d7d4)[v]
    grid=[[point(i/44,j/18) for i in range(45)] for j in range(19)]
    p.patch(grid,shade,'curtain',uv=lambda u:(u[0]*2.45,u[1]*-2.47))
    # A double-turned lower hem, stitched selvedge and woven tie-back.
    for k in (0,44):
        tube(p,[row[k][0] for row in grid],.0025,tone(shade,.84),'fabric',6,False)
    for t in (.98,.071):
        tube(p,[point(k/44,t)[0] for k in range(45)],.0027,tone(shade,.91),'fabric',6,False)
    band=p.local((.183,1.497,sign*.089))
    laminate(band,0,0,0,.344,.088,.134,.043,0x6d9491,'fabric',.005,4)
    for i in range(5):
        x=.074+.103*i
        tube(p,[(x,2.735,sign*.067),(x,2.814,sign*.05)],.009,0x9ba9a2,'metal',8)


def hanging_fabric(scene):
    pos=poses('pleat')
    scene.placed['pleat']=len(pos)
    for j in (0,1):
        side=[m for m in pos if (m[3]>1)==bool(j)]
        for v in range(3):
            p=Frame()
            curtain(p,v,1-2*j)
            scene.send('Pleats'+str(j)+str(v),p,side[v::3])
