"""Four thresholds. Ground windows have their original opaque privacy lining."""
from craft import *
from thresholds import FASCIA, ROOF, style
from rooms import curtain
from envelope import meter
from rainworks import soffit
from infill_eaves import gutter,canopy
from planters import planter
from attics import shutter


def treads(f):
    p = f.facade
    c = (0xBDB5A6,0xA4A09A,0xE0C8AC,0x979891)[f.index]
    # Retain original 1.620 x 0.994 threshold and clear rug landing.
    slab(p,0,.026,.453,1.609,.096,.98,tone(c,.713),'stone',r=.041,bevel=.009)
    for k in range(4):
        for j in range(3):
            u = (k-1.5)*.405
            v = -.044+(j+.5)*.994/3
            m = p.tilt((u,.082,v),-pi/2)
            m.box(0,0,0,.401,.327,.022,tone(c,.985+.041*sin(k*3.29+j*1.97)),
                  'slate' if f.index==3 else 'stone',bevel=.003)
    p.box(0,.069,.944,1.551,.013,.009,tone(c,.532),'slate')
    for j in range(5):
        p.box(0,.1,.493+.043*j,1.009,.018,.034,f.walnut,'wood',bevel=.003)
        for s in (-1,1):
            column(p,s*.418,.109,.493+.043*j,.006,.002,BRASS,'satin',8)
    for x in (-.386,.386):
        p.box(x,.093,.579,.041,.005,.212,0x54473E,'wood')
    for s in (-1,1):
        # Recessed jamb stops, corner shoes, and the outer lintel.
        p.box(s*.612,1.366,.138,.081,2.739,.209,f.walnut,'wood',bevel=.004)
        p.box(s*.612,.164,.144,.096,.135,.213,FASCIA[f.index],bevel=.006)
        p.box(s*.612,.225,.251,.083,.018,.019,BRASS,'satin',bevel=.003)
        p.box(s*.612,2.32,.168,.093,.131,.185,tone(f.walnut,1.35),'wood',bevel=.005)
    p.box(0,2.376,.139,1.366,.079,.221,f.walnut,'wood',bevel=.003)
    p.box(0,2.343,.217,1.103,.016,.079,f.oak,'wood')
    # Separate doorway roof. The bracket on the lamp side stops short of
    # that lamp, unlike the old brace running across its housing.
    m = p.tilt((0,2.58,.118),.116)
    color = (0x39665E,0x533728,0xB66B67,0x3D5157)[f.index]
    m.box(0,-.033,.402,1.835,.097,.93,color,bevel=.007)
    m.box(0,.018,.414,1.894,.027,.948,tone(color,1.289),bevel=.003)
    m.box(0,-.029,.881,1.912,.091,.038,color,bevel=.005)
    m.box(0,-.068,.899,1.919,.022,.022,tone(color,1.518),bevel=.003)
    for j in range(11):
        m.box((j-5)*.159,-.084,.391,.154,.023,.831,
              tone(f.oak,.733+.061*sin(j*3.6)),'wood',grain='z')
    for s in (-1,1):
        x = s*.61
        p.pipe((x,2.135,.205),(x,2.421,.789),.042,f.walnut,'wood',n=8)
        m.box(x,-.117,.435,.082,.065,.781,f.walnut,'wood',bevel=.004)
        m.box(x,-.117,.841,.092,.073,.041,BRASS,'satin',bevel=.005)
        disk(m,x,-.116,.862,.012,.007,NICKEL,'metal',8)


def screen(p,w,h,f,panels=2,paper=False,verticals=0):
    """A raised bow sash on the closed street wall. All depths in millimetres
    stay outside the 110 mm return of the live door pocket."""
    col = (f.walnut,0x784A32,0xF3E3CB,0xEFDCB7)[f.index]
    stop = (0xB28155,0xAC764C,0xC3A18D,0xAE8763)[f.index]
    c = FASCIA[f.index]
    p.rim(0,0,.176,w,h,.062,.146,col,'wood',.006)
    p.rim(0,0,.247,w+.037,h+.037,.023,.045,col,'wood',.004)
    p.rim(0,0,.269,w+.027,h+.027,.009,.011,stop,'wood',.002)
    p.rim(0,0,.236,w-.081,h-.081,.031,.037,stop,'wood',.003)
    p.rim(0,0,.23,w-.126,h-.126,.014,.026,c,'metal',.002)
    inner = w-.14
    ht = h-.138
    p.plane(0,0,.121,inner+.022,ht+.022,0x5C5247,'wood')
    if paper:
        p.plane(0,0,.139,inner+.011,ht+.014,0xE6D4AC,'light',shade=[.64,.731,.919,.886],
                uv=[(.133,.284),(.788,.284),(.788,.791),(.133,.791)])
    else:
        tint = (0x7CA59A,0xC9986E,0xDEB3B1,0x9BA7A3)[f.index]
        curtain(p.local((0,0,.49)),inner,ht,tint,f.index+11,.046,False)
    for j in range(panels):
        u = inner*((j+.5)/panels-.5)
        panel = p.local((u,0,0))
        wid = inner/panels
        panel.plane(0,0,.211,wid-.01,ht,
                    0xC6BC8D if paper else 0xA4BCCA,'glass',shade=[.687,.734,1,.92])
        if j:
            p.box(u-wid/2,0,.236,.045,ht+.021,.061,col,'wood',bevel=.004)
            p.box(u-wid/2,0,.262,.016,ht+.021,.024,stop,'wood',bevel=.003)
        if paper:
            for k in range(1,6):
                panel.box(0,ht*(k/6-.5),.17,wid,.014,.027,stop,'wood',bevel=.002)
            for k in range(1,4):
                panel.box(wid*(k/4-.5),0,.161,.016,ht,.029,stop,'wood',bevel=.003)
        else:
            panel.box(0,ht*.281,.239,wid,.032,.044,col,'wood',bevel=.003)
            panel.box(0,ht*.281-.013,.261,wid,.01,.012,stop,'wood')
    if verticals:
        for k in range(verticals):
            x = inner*((k+.5)/verticals-.5)
            p.box(x,0,.3,.031,h+.037,.056,f.walnut if not f.index else col,'wood',bevel=.003)
            if not f.index:
                for s in (-1,1):
                    p.box(x,s*(h*.5-.039),.303,.036,.053,.061,tone(f.walnut,.633),'wood')
    p.box(0,-h/2-.034,.212,w+.137,.071,.323,col,'wood',bevel=.006)
    p.box(0,-h/2-.059,.367,w+.151,.033,.041,tone(c,1.177),bevel=.004)


def bricks(q,x,width,h,i):
    c = (0xA76456,0xBF816E,0xAA6A5D,0xB27362) if i==2 else (0x86554A,0x815342,0x945D48,0x734D3E)
    q.box(x,h/2,.121,width,h,.038,0xAB9080,'stone')
    n = round(width/.255)
    for j in range(8):
        a = 0
        for k in range(n+j%2):
            b = min(1,(k+1-.5*(j%2))/n)
            q.box(x+width*((a+b)/2-.5),(j+.5)*h/8,.153,width*(b-a)-.005,h/8-.005,.034,
                  tone(c[(3*k+2*j+int(x))%4],.891+.133*sin(k*35.9+j*17.2)),'clay',bevel=.004)
            a = b
    q.box(x,h,.153,width+.011,.047,.118,0xD3B99B if i==2 else FASCIA[3],bevel=.004)


def balcony(f):
    p = f.facade
    i = f.index
    st = style(f)
    c = FASCIA[i]
    w = f.width
    y = (3.287,3.197,3.085)[i]
    depth = (1.08,1.068,1.284)[i]
    width = w+(.131,-.314,.302)[i]
    h = (.188,.174,.308)[i]
    col = (0xD5C7B0,0x936445,0xF9EBDD)[i]
    mat = 'wood' if i==1 else 'stone'
    p.box(0,y-h/2,.5*depth,width,h,depth,col,mat,bevel=.008)
    soffit(p.local((0,y,0)),width,st,h,depth)
    x = (w*.961,w-.287,w-.05)[i]/2
    low = y+(.052,.079,.126)[i]
    high = (4.185,4.057,4.03)[i]
    z = (1.037,1.023,1.214)[i]
    p.box(0,y-.076,depth,width+.029,.054,.041,0xB57064 if i==2 else c,bevel=.004)
    p.box(0,y-.04,depth+.022,width+.052,.015,.018,tone(col,.75),bevel=.002)
    n = round(2*x/(.185 if i==2 else .143))
    for j in range(n+1):
        u = x*(2*j/n-1)
        main = j in (0,n) or j%9==0
        p.box(u,(y+high)/2,z,.063 if main else .026,high-y,.071 if main else .036,
              f.walnut if i==1 else c,'wood' if i==1 else 'metal',bevel=.003)
        if main:
            p.box(u,y+.052,z,.097,.111,.093,tone(c,1.32),bevel=.005)
        if i==2 and j%2 and j<n:
            nodes = [(u+.113*sin(t*pi/2),3.798+.145*cos(t*pi/2),z+.028) for t in range(4)]
            for m,nxt in enumerate(nodes):
                p.pipe(nodes[m-1],nxt,.012,c,'metal',n=6)
            disk(p,u,3.798,z+.032,.023,.026,BRASS,'satin')
    for alt in (low,high) if i==1 else (low,high,3.568 if i==2 else high-.133):
        p.box(0,alt,z,x*2+.079,.047,.068,c,'wood' if i==1 else 'metal',bevel=.004)
    p.box(0,high+.027,z,x*2+.096,.02,.081,tone(c,1.437),bevel=.003)
    for s in (-1,1):
        p.box(x*s,high,z/2,.071,.062,z,c,bevel=.004)
        p.box(x*s,low,z/2,.053,.051,z,c,bevel=.004)
        for j in range(1,6):
            p.box(x*s,(low+high)/2,j*z/6,.034,high-low,.033,c,bevel=.003)
    if i in (0,1):
        # The four existing towels and their old line stay at the same height.
        # Fit wall brackets that connect both ends of that existing line.
        u = (.671,-1.724)[i]
        for s in (-1,1):
            x = u+s*1.395
            # Keep support in front of the glass with a lintel mount.
            v = p.local((x,4.693,0))
            v.box(0,.474,.074,.097,.163,.152,c,bevel=.007)
            v.pipe((0,.476,.137),(0,.476,.761),.017,c,n=8)
            v.pipe((0,.014,.743),(0,.476,.743),.016,c,n=8)
            v.pipe((0,.253,.743),(0,.476,.521),.009,c,n=8)
            v.pipe((-.024,0,.743),(.024,0,.743),.023,BRASS,'satin',n=10)


def service_return(f):
    """Privacy lights and meter panels facing the alley and covered kitchen."""
    p = f.facade
    c = FASCIA[f.index]
    for s in (-1,1):
        if s==-1 and f.index==3:  # the existing bookshelf pergola is here
            continue
        side = p.yaw((s*f.width/2,0,-f.depth/2),s*pi/2)
        d = f.depth
        # A real junction, carried round from the foundation to lower skirting.
        side.box(0,.129,.011,d-.166,.295,.079,0x908A7E,'stone',bevel=.004)
        for j in range(6):
            col = (0x97654A,0x875C3C,0xBF8B73,0x3E5B5A)[f.index]
            side.box(0,.414+j*.073,.006,d-.349,.068,.059,
                     tone(col,.943+.083*sin(j+.516)),'clay' if f.index==2 else 'wood',bevel=.003)
        side.box(0,.836,.026,d-.321,.036,.101,c,bevel=.004)
        # Service cooling and heating units keep their own mounting points.
        # Do not put a window behind a heater or a cooling fan.
        fixtures = [(-s*(z+d/2),y,y+1) for kind in ('airCabinet','wallAc')
                    for x,y,z,a in f.outer[kind] if x*s>f.width*.5]
        for j in (-1,1):
            x = d*(.234 if j>0 else -.216)
            height = 1.931 if j>0 else 1.698
            h = .674 if j>0 else 1.011
            width = min(1.826,d*.226)
            assert not any(abs(u-x)<width/2+.29 and y1>height-h/2 and y0<height+h/2
                           for u,y0,y1 in fixtures)
            m = side.local((x,height,-.053))
            screen(m,width,h,f,panels=2,paper=f.index==1)
            canopy(side.local((x,height+h/2+.182,.033)),width+.226,c,f.walnut,.274)
            # Milled, edge-on weather fins tied at top and bottom, with an
            # open gap at the sill; more privacy on the service window.
            if j<0:
                for k in range(10):
                    u = width*((k+.5)/10-.5)
                    m.yaw((u,0,.291),-.328).box(0,0,0,.027,h-.022,.069,
                         f.walnut if f.index!=2 else c,'wood',bevel=.004)
                for t in (-1,1):
                    m.box(0,t*(h/2-.044),.303,width+.029,.053,.088,c,bevel=.005)
            else:
                for k in range(4):
                    y = .165-.055*k
                    m.tilt((0,y,.32),.459).box(0,0,0,width-.092,.025,.096,
                                                  tone(c,1.248),'enamel',bevel=.004)
                for sign in (-1,1):
                    m.box(sign*width*.424,.072,.295,.022,.337,.101,c,bevel=.002)
        if s>0 and not fixtures:
            meter(side,style(f))
        else:
            side.box(0,1.908,.048,.384,.287,.109,c,bevel=.011)
            side.box(0,1.908,.105,.311,.219,.017,INK)
            for j in range(4):
                side.tilt((0,1.861+.042*j,.127),.32).box(0,0,.016,.314,.024,.084,
                                                            tone(c,1.341),bevel=.003)
            side.box(0,2.066,.097,.433,.037,.253,c,bevel=.004)


def apartment(f):
    p = f.facade
    for s in (-1,1):
        x = s*1.761
        for j in range(11):
            p.tilt((s*1.686,.111+j*.061,.129),-.104).box(0,0,0,2.103,.058,.039,
                         tone(0x955F44,.896+.09*sin(j*5.31)),'wood',bevel=.003)
        p.box(s*1.68,.813,.135,2.116,.082,.152,0x634A3F,'wood',bevel=.006)
        p.box(s*1.68,.847,.207,2.116,.027,.056,f.oak,'wood',bevel=.003)
        p.box(s*2.687,1.46,.153,.13,2.907,.171,f.walnut,'wood',bevel=.007)
        p.box(s*2.687,.189,.155,.143,.312,.182,FASCIA[0],bevel=.009)
        screen(p.local((x,1.852,0)),1.308,.837,f,verticals=7)
        canopy(p.local((x,2.437,.093)),1.619,ROOF[0],f.walnut,.371)
        pole = s*2.768
        column(p,pole,.028,.272,.049,5.57,FASCIA[0],'metal',12)
        for h in (.21,1.894,3.207,5.143):
            column(p,pole,h,.272,.058,.047,NICKEL,'metal',12)
            p.box(pole,h+.016,.161,.069,.041,.192,FASCIA[0])
    balcony(f)


def machiya(f):
    p = f.facade
    w = f.width
    c = 0x67422F
    tile = 0x4C5B60
    balcony(f)
    for s in (-1,1):
        x = s*2.491
        for j in range(30):
            p.box(x+(j-14.5)*.122,.474,.136,.117,.863,.054,
                  tone(0x885637,.938+.108*sin(j*4.73)),'wood',bevel=.005)
        p.box(x,.913,.147,3.812,.071,.173,c,'wood',bevel=.004)
        screen(p.local((x,1.752,0)),2.711,1.256,f,3,True,17)
        for y in (1.067,1.913,2.404):
            p.box(x,y,.328,2.826,.044,.039,c,'wood',bevel=.004)
        for edge in (1.105,3.881,4.341):
            p.box(s*edge,1.397,.148,.087,2.711,.157,c,'wood',bevel=.004)
    # Individually capped blue-grey kawara, with exposed rafter tails and
    # an actual continuous half-round gutter, outlet cup and rain chain.
    r = p.tilt((0,2.815,.594),.177)
    r.box(0,0,0,w+.693,.123,1.526,tile,'slate',bevel=.005)
    for j in range(39):
        x = (j-19)*(w+.519)/38
        r.pipe((x,.048,-.734),(x,.048,.785),.059,0x546568,'clay',n=10)
        disk(r,x,.048,.783,.066,.052,0x607477,'clay')
        disk(r,x,.048,.812,.038,.009,0x3F585B,'clay')
        r.box(x,-.103,.033,.07,.099,1.361,f.walnut,'wood',bevel=.004)
    p.box(0,2.648,1.331,w+.693,.115,.105,c,'wood',bevel=.006)
    gutter(p.local((0,2.688,1.314)),w+.817,0x5E726E,11)
    chain = p.local((-w/2+.372,0,1.363))
    column(chain,0,.229,0,.006,2.362,COPPER,'satin',7)
    for j in range(17):
        cup = chain.local((0,2.47-j*.131,0))
        lathe(cup,[(0,.016),(.071,.052),(.084,.064),(.088,.059),(.017,.014)],
              COPPER,'satin',10)
    lathe(chain,[(0,.215),(.243,.274),(.269,.277),(.288,.255),(.279,.221),(.15,.192)],
          0x87908A,'slate',22,True)
    column(chain,0,.196,0,.211,.009,0x476665,'enamel',22)
    p.pipe((-.626,2.422,.942),(.626,2.422,.942),.019,c,'wood',n=10)
    for s in (-1,1):
        column(p,s*.589,2.417,.942,.012,.213,BRASS,'satin',8)
    for j in range(7):
        # Seven indigo cotton noren, shaped folds and selvedges.
        u = (j-3)*.152
        grid = []
        for k in range(8):
            row = []
            v = k/7
            for t in range(13):
                x = t/12-.5
                a = x*7.1+j*3.49
                pt = (u+.146*x,2.105+v*.322+.003*cos(a)*(1-v),
                      .963+.009*sin(a)+.016*(1-v)*sin(j*1.26))
                row.append((pt,.9+.109*cos(a)))
            grid.append(row)
        p.patch(grid,0x385372,'fabric')
        path(p,[pt for pt,_ in grid[1]],.003,0xE8DEBB,'fabric',5)
