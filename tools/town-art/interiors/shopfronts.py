"""Rose-stucco portico and original family reading bay on the crossing."""
from craft import *
from portico import bricks, screen, balcony, shutter, canopy, planter, style
from thresholds import FASCIA
from infill_eaves import gutter
from library import bind,panorama
from foliage import limb, plant
from rest import lamp


def awning(q):
    iron = 0x384D56
    # Canvas under tension, a turned leading edge and an actual sewn scallop.
    for k in range(10):
        x = (k-4.5)*.251
        tint = 0xAE635F if k%2 else 0xF3E3BE
        rows = []
        for t in (0,.21,.52,.84,1,1.066,1.14,1.212):
            row = []
            for m in range(13):
                u = m/12
                a = pi*(u-.5)
                sag = sin(pi*min(t,1))**.831
                y = 5.34-.394*min(t,1)-.032*sag-.007*cos(a)*sag
                z = .051+1.026*min(t,1)
                y -= .728*max(t-1,0)
                if t>1:
                    z += .025*sin((t-1)*12)+.006*cos(a)
                if t>1.14:
                    y -= .125*sqrt(max(0,1-4*(u-.5)**2))
                row.append(((x+.251*(u-.5),y,z),.924+.067*cos(a*2)))
            rows.append(row)
        # The outside, lining and hem are independent in side views.
        q.patch([row[::-1] for row in rows],tint,'fabric')
        lining = [[((x,y-.008,z-.009),v*.911) for (x,y,z),v in row] for row in rows]
        q.patch(lining,tint,'fabric')
        path(q,[pt for pt,_ in rows[-1]],.007,tone(tint,.721),'fabric',6)
        if k in (0,9):
            path(q,[row[0 if k==0 else -1][0] for row in rows],.009,tint,'fabric',6)
    q.pipe((-1.284,4.913,1.061),(1.284,4.913,1.061),.024,iron,n=10)
    q.box(0,5.341,.059,2.604,.097,.171,0xA96456,'enamel',bevel=.007)
    for s in (-1,1):
        x = 1.217*s
        q.box(x,4.235,.075,.067,.211,.161,iron,bevel=.004)
        q.pipe((x,4.204,.139),(x,4.911,1.061),.017,iron,n=8)
        disk(q,x,4.202,.159,.024,.01,BRASS,'satin')


def arch(p):
    c = 0xEFE0CC
    iron = 0x344F58
    for s in (-1,1):
        q = p.local((s*.834,0,1.026))
        slab(q,0,.294,0,.216,.595,.224,c,'stone',r=.024)
        lathe(q,[(.467,.096),(.612,.101),(.646,.086),(.671,.082),(2.112,.063),
                 (2.158,.092),(2.199,.101)],c,'stone',22,True)
        for j in range(12):
            a = j*pi/6
            q.pipe((.077*cos(a),.641,.077*sin(a)),(.064*cos(a),2.122,.064*sin(a)),
                   .007,tone(c,.827),'stone',n=5)
        for h in (.591,.641,2.138,2.189):
            column(q,0,h,0,.114,.037,c,'stone',18)
            column(q,0,h+.033,0,.096,.009,tone(c,.743),'stone',20)
        slab(q,0,2.231,0,.231,.041,.236,c,'stone',r=.013)
    # Curved masonry and slender metal fan, no plane filling the void.
    for r,h,z,diameter,col,mat in ((.839,.57,1.026,.054,c,'stone'),
                                   (.765,.496,1.033,.037,0xAA6250,'clay'),
                                   (.819,.546,1.089,.009,0xB07955,'satin')):
        line = [(r*cos(t),2.219+h*sin(t),z) for t in (pi*j/36 for j in range(37))]
        path(p,line,diameter,col,mat,10)
    for j in range(7):
        a = (j+.5)*pi/7
        p.pipe((0,2.217,1.026),(.758*cos(a),2.214+.483*sin(a),1.026),.011,iron,n=8)
    disk(p,0,2.217,1.03,.072,.073,BRASS,'satin',16)
    disk(p,0,2.217,1.068,.048,.024,iron,'metal',16)
    p.box(0,2.214,1.029,1.655,.048,.057,iron,'metal',bevel=.006)


def stucco(f):
    p = f.facade
    color = 0xEFDFC8
    edge = 0x3F6266
    st = dict(style(f),id=11)
    arch(p)
    balcony(f)
    for s in (-1,1):
        x = s*2.289
        bricks(p,s*(f.width/2+.555)/2,f.width/2-.555,.721,2)
        screen(p.local((x,1.674,0)),1.664,1.354,f)
        for t in (-1,1):
            # Narrow inner return clears the doorbell and its cast shade.
            a = p.yaw((x+1.04*t,1.677,.211),-t*.054)
            shutter(a,.317,1.384,edge,t==1)
        p.box(x,2.439,.253,1.946,.096,.396,color,'stone',bevel=.008)
        p.box(x,2.476,.27,1.993,.042,.412,0xDAAF9C,'clay',bevel=.005)
        p.box(x,.901,.304,2.11,.118,.437,color,'stone',bevel=.008)
        p.box(x,.838,.369,2.071,.027,.288,0xC4866A,'clay',bevel=.003)
        for t in (-1,1):
            planter(p.local((x+t*.474,.96,.473)),st,.927,rail=False)
            p.box(x+t*.693,.791,.29,.101,.117,.242,color,'stone',bevel=.006)
        awning(p.local((x,0,0)))
        u = s*(f.width/2-.197)
        p.box(u,1.447,.125,.235,2.884,.199,color,'stone',bevel=.008)
        p.box(u,.28,.13,.283,.511,.228,color,'stone',bevel=.01)
        p.box(u,.533,.144,.298,.067,.242,0xC57062,'clay',bevel=.005)
        p.box(u,2.648,.147,.279,.126,.263,color,'stone',bevel=.007)
    p.box(0,5.559,.157,f.width+.27,.147,.317,color,'stone',bevel=.008)
    p.box(0,5.721,.122,f.width+.301,.059,.253,0xBA7568,'clay',bevel=.005)
    p.box(0,6.066,.017,f.width+.34,.063,.313,0xAB6B64,'clay',bevel=.006)


def reading_bay(p,f):
    cream = 0xE9D7B5
    c = FASCIA[3]
    # Old cover depth and 3.127 m metal awning. The three original transparent
    # sheets at z=.754 / x=±1.312 remain in the instanced town.
    p.box(0,1.585,.195,2.732,1.481,.058,0x6D5141,'wood')
    for j in range(19):
        p.box((j-9)*.137,1.628,.236,.134,1.319,.029,tone(0xB49470,.979+.055*cos(j*3.7)),'wood')
    slab(p,0,.851,.469,2.991,.141,.792,cream,'stone',r=.044,bevel=.009)
    p.box(0,.682,.43,2.741,.307,.656,c,'wood',bevel=.007)
    p.box(0,.788,.72,2.829,.097,.143,tone(c,1.37),'wood',bevel=.004)
    p.box(0,.918,.808,2.944,.043,.093,0xBB996E,'wood',bevel=.007)
    for s in (-1,1):
        u = s*1.11
        p.box(u,.483,.435,.118,.821,.126,0x745443,'wood',bevel=.005)
        p.box(u,.133,.435,.157,.216,.167,c,bevel=.008)
        p.pipe((u,.332,.462),(u,.757,.741),.044,0x745443,'wood',n=8)
    for row,h in enumerate((.971,1.327,1.719)):
        slab(p,0,h,.432,2.558,.036,.427,f.walnut,'wood',r=.019)
        p.box(0,h,.647,2.527,.024,.013,f.oak,'wood',bevel=.003)
        if row<2:
            for j in (-1,0,1):
                bind(p.local((j*.842,h+.018,.411)),.787,37+row*5+j,tall=row==1)
        else:
            for j in (-1,1):
                bind(p.local((j*.801,h+.018,.426)),.822,53+j,tall=True)
            lamp(p.local((-.076,h+.018,.491)),f)
            plant(p.local((.239,h+.018,.473)),27,True)
        for s in (-1,1):
            p.box(s*1.221,h-.049,.322,.057,.073,.167,BRASS,'satin',bevel=.005)
    p.rim(0,1.631,.754,2.722,1.407,.069,.132,cream,'wood',.005)
    p.rim(0,1.631,.792,2.598,1.283,.013,.046,f.oak,'wood',.002)
    p.rim(0,1.631,.811,2.71,1.391,.017,.022,tone(cream,.821),'wood',.004)
    for s in (-1,1):
        q = p.yaw((s*1.312,1.617,.464),s*pi/2)
        q.rim(0,0,0,.573,1.363,.051,.074,cream,'wood',.005)
        q.box(0,0,.011,.534,.051,.055,cream,'wood',bevel=.003)
        q.rim(0,0,.039,.554,1.353,.014,.013,tone(cream,.7),'wood',.002)
        p.box(s*1.347,1.633,.232,.087,1.503,.093,cream,'wood',bevel=.006)
        p.box(s*.443,1.627,.783,.067,1.353,.068,0x76523C,'wood',bevel=.005)
        p.box(s*.443,1.627,.815,.042,1.311,.009,f.oak,'wood')
    p.box(0,2.052,.787,2.627,.041,.055,cream,'wood',bevel=.003)
    for k in range(7):
        p.box((k-3)*.342,2.165,.775,.021,.209,.044,cream,'wood',bevel=.002)
    q = p.tilt((0,2.447,.45),.083)
    q.box(0,0,0,3.127,.094,.884,c,bevel=.006)
    for j in range(7):
        q.box((j-3)*.467,.047,0,.024,.044,.887,tone(c,1.35),bevel=.004)
    q.box(0,-.029,.442,3.144,.097,.048,c,bevel=.006)
    q.box(0,-.059,.469,3.155,.022,.019,tone(c,1.41),bevel=.003)


def pergola(p,f):
    side = p.yaw((-f.width/2,0,0),-pi/2)
    for x in (-f.depth*.274,-f.depth*.759):
        screen(side.local((x,1.713,-.059)),2.017,1.148,f,2,False,3)
        canopy(side.local((x,2.466,.018)),2.393,FASCIA[3],f.walnut,.384)
    for j in range(13):
        u = -.576-.583*j
        side.box(u,2.834,.228,.069,.08,.917,0x947153,'wood',bevel=.006)
        side.box(u,2.819,.681,.078,.097,.041,FASCIA[3],bevel=.005)
    side.box(-4.038,2.781,.594,7.241,.081,.078,0x77583B,'wood',bevel=.005)
    for j in range(4):
        x = -.627-j*2.291
        side.pipe((x,2.293,.083),(x,2.79,.592),.042,0x76573A,'wood',n=8)
        line = [(x+.12-.074*k,2.815+.093*sin(k*.511)-.014*k,.616+.059*cos(k*.743))
                for k in range(16)]
        path(side,line,.011,0x6C6840,'wood',6)
        for k,pt in enumerate(line):
            for s in (-1,1):
                limb(side,pt,k*1.96+s*1.312,.174+.043*cos(k*2.42),.09,
                     .154+.033*s, .053, (0x598355,0x64804A,0x749753,0x466A4A)[(k+j+s)%4])


def kobayashi(f):
    p = f.facade
    c = FASCIA[3]
    for s in (-1,1):
        w = f.width/2-.555
        x = s*(f.width/2+.555)/2
        bricks(p,x,w,.698,3)
        for j in range(20):
            p.tilt((x,.777+j*.104,.131),-.087).box(0,0,0,w,.101,.025,
                      tone(0x435B59,.95+.083*sin(j*3.478)),'wood',bevel=.003)
    reading_bay(p.local((-2.422,0,0)),f)
    q = p.local((2.4375,0,0))
    screen(q.local((0,1.685,.054)),2.234,1.237,f,panels=2,verticals=6)
    canopy(q.local((0,2.562,.091)),2.671,c,f.walnut,.681)
    q.box(0,.984,.376,2.91,.074,.549,c,'wood',bevel=.006)
    q.box(0,.955,.635,2.933,.056,.047,tone(c,1.23),bevel=.005)
    for x in (-.97,0,.93):
        q.pipe((x,.777,.173),(x,.948,.498),.023,c,n=7)
    r = p.tilt((0,2.806,.445),.072)
    r.box(0,0,0,f.width+.427,.139,1.108,c,bevel=.005)
    r.box(0,-.086,.54,f.width+.583,.078,.085,0xAD8960,'wood',bevel=.004)
    for j in range(22):
        r.box((j-10.5)*.407,.081,0,.026,.047,1.081,tone(c,1.39),bevel=.003)
    gutter(p.local((0,2.773,.979)),f.width+.536,c,9)
    for x in (-4.012,-.817,1.172,4.064):
        # No upright passes in front of the nameplate at x=.70..1.02 m.
        p.box(x,1.369,.193,.101,2.682,.137,c,'wood',bevel=.005)
        p.pipe((x,2.321,.221),(x,2.691,.933),.044,c,'wood',n=7)
    pergola(p,f)
