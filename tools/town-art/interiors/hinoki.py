"""Chinatsu. Woven rush, indigo five-panel noren, paper shoji and lanterns."""
from craft import *


def hinoki(f):
    if f.index!=1:
        return
    p = f.root
    c = 0x824D32
    for z in (-2.29,.512,3.561):
        p.box(0,2.611,z,8.586,.218,.168,c,'wood',bevel=.007)
        p.box(0,2.478,z,8.578,.054,.217,WALNUT,'wood',bevel=.004)
        p.box(0,2.719,z,8.574,.061,.179,f.walnut,'wood',bevel=.004)
        for s in (-1,1):
            p.box(s*4.197,1.315,z,.142,2.63,.137,c,'wood',bevel=.004)
    for x in (-3.683,-2.354,-1.02,.327,1.678,3.033):
        p.box(x,2.691,0,.082,.114,8.12,c,'wood',bevel=.005,grain='z')
    for x in (.995,2.96,4.177):
        p.box(x,1.276,.518,.092,2.552,.108,c,'wood',bevel=.006)
        p.box(x,.083,.518,.099,.166,.114,f.walnut,'wood',bevel=.004)
        p.box(x,2.381,.518,.102,.109,.115,f.walnut,'wood',bevel=.004)
    for left,right in ((.995,2.96),(2.96,4.177)):
        q = p.local(((left+right)*.5,0,.518))
        w = right-left-.09
        q.box(0,2.076,0,w,.059,.093,c,'wood',bevel=.004)
        q.box(0,2.427,0,w,.051,.092,c,'wood',bevel=.004)
        q.box(0,2.255,0,w,.312,.015,0xE6CFA3,'fabric')
        count = round(w/.087)
        for j in range(1,count):
            q.box(w*(j/count-.5),2.255,0,.017,.302,.054,c,'wood',bevel=.002)
        if left<2:
            continue
        q.box(0,1.118,0,w,1.884,.026,0xF0DBB5,'fabric')
        for s in (-1,1):
            for j in range(1,6):
                q.box(w*(j/6-.5),1.117,s*.019,.022,1.898,.021,c,'wood',bevel=.002)
        for j in range(10):
            q.box(0,.301+j*.191,0,w,.019,.074,c,'wood',bevel=.002)
        q.box(0,.147,0,w,.293,.086,c,'wood',bevel=.005)
        for j in range(9):
            q.box(w*(j/9-.444),.141,.041,.009,.224,.008,f.walnut,'wood')
    # Tatami. Woven runner and darker binding on the two long edges.
    for j in range(2):
        for k in range(3):
            q = p.local((1.508+j*1.743,0,1.05+k*.931))
            mat = (0xCFBE89,0xC4B47F,0xC4B882)[(j+k)%3]
            q.box(0,.01,0,1.737,.02,.925,mat,'reed',bevel=.004,grain='z')
            for s in (-1,1):
                q.box(0,.018,s*.434,1.737,.007,.055,0x435E54,'fabric')
                q.box(0,.022,s*.413,1.734,.003,.0036,0xB9AD7D,'fabric')
    for x,y,z,_ in f.items['akari']:
        lantern(p.local((x,y,z)))
    curtains(p)
    cabinet(f)
    mandarins(p.local((-1.993,.724,-.669)))
    wall_print(p.yaw((.921,1.646,4.071),pi))


def lantern(p):
    lathe(p,[(.775,.024),(.808,.048),(.819,.079),(.85,.079)],WALNUT,'wood',18,True)
    column(p,0,.468,0,.005,.329,INK,'enamel',9)
    def r(t):
        return .085+.188*max(0,sin(t*pi/14))**.73
    profile = []
    for k in range(14):
        profile.extend([(.034*k,r(k)),(.034*(k+.5),r(k+.5)+.005)])
        lathe(p,[(.034*k-.002,r(k)),(.034*k,r(k)+.004),
                 (.034*k+.004,r(k+.096)+.005)],0xAB7645,'wood',28)
    profile.append((.476,r(14)))
    lathe(p,profile,0xF7D89F,'light',32,True)
    for y in (-.023,.465):
        column(p,0,y,0,.093,.036,WALNUT,'wood',28)
        column(p,0,y+.014,0,.094,.006,BRASS,'satin',28)
    column(p,.119,-.091,.191,.0023,.21,WALNUT,'wood',6)
    oval(p,.119,-.096,.191,.01,.022,.01,BRASS,'satin',10,5)


def curtains(p):
    """Both faces, binding and embroidered plum crests follow the same folds."""
    z = -2.294
    p.pipe((-4.202,2.339,z),(-1.409,2.339,z),.019,0x854F2E,'wood',n=14)
    for x in (-4.103,-1.471):
        column(p,x,2.319,z,.012,.173,WALNUT,'wood',10)
        column(p,x,2.439,z,.03,.012,BRASS,'satin',12)
    for j in range(5):
        q = p.local((-2.816+(j-2)*.508,0,z))
        col = (0x365676,0x314D69,0x3B5871)[j%3]
        low = 1.758+.013*sin(j)
        def point(u,y,d):
            k = (2.312-y)*1.8
            return (u+k*.004*sin(j),y+.005*k*sin(12*u+j),
                    d+.019+.018*sin(21.44*u+j+.23*k)+.014*k*sin(9*u-j))
        front = []
        for h in range(9):
            y = low+(2.312-low)*h/8
            front.append([(point((i-12)*.02046,y,0),.923+.077*sin(.432*i+j)) for i in range(25)])
        q.patch(front,col,'fabric')
        reverse = [[((x,y,d-.004),v) for (x,y,d),v in row[::-1]] for row in front]
        q.patch(reverse,col,'fabric')
        for s in (-1,1):
            u = s*.2455
            path(q,[point(u,low+(2.312-low)*k/9,-.002) for k in range(10)],.0038,tone(col,1.229),'fabric',6)
            b = q.local((.173*s,2.337,0))
            b.box(0,-.027,.017,.038,.086,.013,col,'fabric',bevel=.003)
            b.pipe((-.021,0,0),(.021,0,0),.028,col,'fabric',n=14)
        for a in (.059,.081):
            path(q,[point((i-14)*.0175,low+a,.002) for i in range(29)],.0043,PAPER,'fabric',6)
        path(q,[point(.107*cos(i*pi/24),2.039+.107*sin(i*pi/24),.004) for i in range(48)],
             .0054,PAPER,'fabric',6,True)
        for i in range(5):
            angle = 2*pi*i/5+.106*j
            x,y = .047*sin(angle),2.039+.047*cos(angle)
            centre = point(x,y,.006)
            petal = [point(x+.031*cos(a*pi/9),y+.031*sin(a*pi/9),.005) for a in range(18)]
            for t in range(18):
                q.face([centre,petal[t],petal[(t+1)%18]],PAPER,'fabric')
        oval(q,*point(0,2.039,.005),.014,.014,.006,0xD6A361,'fabric',10,6)


def cabinet(f):
    p = f.root.yaw((-3.711,0,.2),pi/2)
    c = f.walnut
    slab(p,0,.058,0,2.292,.116,.633,c,r=.026)
    slab(p,0,.469,-.009,2.461,.783,.667,c,r=.028)
    slab(p,0,.878,0,2.499,.046,.721,f.oak,r=.041,bevel=.008)
    for x in (-.801,0,.801):
        leaf(p,x,.729,.333,.786,.185,.037,f.oak,r=.009)
        rail(p.local((x,.729,.35)),.148,0x84613C,.034,.007)
        for s in (-1,1):
            q = p.local((x+s*.197,.367,.334))
            leaf(q,0,0,0,.385,.513,.037,f.oak,vertical=True)
            q.box(0,0,.023,.322,.438,.012,0x9C7249,'reed')
            for j in range(7):
                q.box((j-3)*.042,0,.034,.011,.441,.014,c,'wood',bevel=.002)
            disk(q,-s*.127,.171,.036,.013,.023,BRASS,'satin')
            disk(q,-s*.127,.171,.057,.019,.008,BRASS,'satin')
    slab(p,0,1.502,-.128,2.429,.048,.591,f.oak,r=.021)
    for x in (-1.06,0,1.06):
        p.box(x,1.196,-.343,.073,.612,.091,c,'wood',bevel=.004)
        p.box(x,1.456,-.118,.053,.047,.515,c,'wood',bevel=.004,grain='z')
        p.pipe((x,1.21,-.327),(x,1.453,.114),.018,c,'wood',n=8)
    for x,y,z,_ in f.items['crockery']:
        if abs(x+3.69)<.001:
            assert abs(y-.901)<.001 and abs(z-.2)<1.216


def mandarins(p):
    lathe(p,[(0,.096),(.014,.124),(.055,.162),(.069,.174),(.073,.173),
             (.071,.16),(.016,.106)],0x9C5A35,'reed',28,True)
    for y,r in ((.014,.125),(.028,.139),(.042,.153),(.057,.168),(.069,.175)):
        lathe(p,[(y-.004,r-.001),(y,r+.002),(y+.004,r+.003)],0xDBAB67,'wood',28)
    for j in range(7):
        a = j*pi/3
        r = .097 if j<6 else .016
        x,z,y = r*cos(a),r*sin(a),.072+.009*sin(j*4) if j<6 else .116
        oval(p,x,y,z,.047,.042,.047,(0xE78C32,0xF1A230,0xD97A25)[j%3],'enamel',14,7)
        column(p,x,y+.037,z,.007,.008,0x546438,'wood',8)
        if j in (1,3,6):
            oval(p,x+.024,y+.041,z,.027,.003,.013,0x75813B,'fabric',9,5)


def wall_print(p):
    """A warm moon over the inlaid landscape, now legible from the sofa side."""
    p.box(0,0,-.017,.721,.962,.043,PAPER,'fabric')
    p.rim(0,0,0,.741,.99,.036,.067,WALNUT,'wood',.005)
    p.rim(0,0,.017,.677,.926,.009,.014,BRASS,'satin',.001)
    p.plane(0,0,.006,.581,.821,0x497782,'fabric')
    disk(p,.112,.194,.008,.101,.004,0xF2C488,'enamel',36)
    for j in range(3):
        z = .014+.003*j
        h = -.032-j*.096
        for i in range(20):
            u = -.29+.029*i
            def peak(x):
                return h+.128*sin(x*12+j*3.91)+.022*sin(x*38+j)
            p.face([(u,-.377,z),(u+.029,-.377,z),(u+.029,peak(u+.029),z),(u,peak(u),z)],
                   (0x94B6A5,0x568077,0x325B5B)[j],'fabric')
    p.plane(0,-.353,.024,.58,.111,0xD3A770,'fabric')
    p.plane(0,-.317,.025,.58,.024,0xDED5B8,'fabric')
    p.plane(-.238,.358,.01,.039,.059,0xA6412B,'fabric')
