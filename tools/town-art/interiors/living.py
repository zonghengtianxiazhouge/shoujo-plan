"""Upholstered lounges, island joinery, woven walkers and two spun light families."""
from craft import *


def runner(q,w,d,col,accent):
    slab(q,0,.006,0,w,.012,d,col,'fabric',r=.014,bevel=.003,sides=3)
    for s in (-1,1):
        q.box(s*(w/2-.018),.013,0,.011,.003,d-.016,tone(col,.57),'fabric')
        q.box(s*(w/2-.031),.013,0,.007,.003,d-.016,tone(col,1.42),'fabric')
        for j in range(4):
            z = s*(d/2-.023-j*.025)
            q.box(0,.013,z,w-.081,.003,.013 if j in (0,3) else .007,
                  accent if j!=2 else tone(col,.46),'fabric')
        n = round(w/.034)
        for j in range(n):
            x = (j-(n-1)/2)*(w-.042)/n
            q.pipe((x,.008,s*(d/2-.005)),(x+.005*sin(j*2),.006,s*(d/2+.035+.008*sin(j))),
                   .005,accent,'fabric',n=5)


def pedestal(f):
    q = f.root.local((.718,0,.936))
    slab(q,0,.033,0,.581,.053,.477,0x48676B,'metal',r=.076,bevel=.011)
    for x in (-.219,.219):
        for z in (-.164,.164):
            column(q,x,0,z,.024,.012,INK,'enamel',10)
            column(q,x,.058,z,.009,.006,NICKEL,'metal',9)
    lathe(q,[(.051,.117),(.068,.117),(.073,.089),(.092,.064),(.133,.053),(.573,.053),
             (.608,.059),(.634,.091),(.642,.122),(.674,.122)],0x334E55,'metal',22,True)
    for y in (.093,.587):
        column(q,0,y,0,.061,.013,BRASS,'satin',22)
    slab(q,0,.694,0,.741,.062,.632,f.oak,r=.041,bevel=.009,sides=6)
    slab(q,0,.675,0,.742,.006,.633,f.walnut,r=.041)
    slab(q,.005,.729,.188,.581,.008,.134,0x8B9F81,'fabric',r=.008)
    for s in (-1,1):
        for j in range(2):
            q.box(.005+s*(.269-.01*j),.733,.188,.005,.002,.119,PAPER,'fabric')
    assert f.item('coffeeService')[:3] == (.953,.734,1.127)


def table(q,f,w,d,h):
    """Mortised apron, raised tips and an under-shelf on the low table."""
    low = h<.5
    base = .019 if low and f.index==1 else .011 if low else 0
    oak = f.oak if f.index!=2 else 0xD09D79
    trim = f.walnut
    slab(q,0,h-.023,0,w,.046,d,oak,r=.056 if f.index!=2 else .119,bevel=.008,sides=6)
    slab(q,0,h-.047,0,w-.051,.014,d-.051,trim,r=.057,bevel=.004)
    a,b = w/2-.094,d/2-.092
    for s in (-1,1):
        q.box(0,h-.077,s*b,2*a,.061,.029,trim,'wood',bevel=.004)
        q.box(s*a,h-.077,0,.029,.061,2*b,trim,'wood',bevel=.004,grain='z')
        for t in (-1,1):
            rx,rz = .026*s,.024*t
            foot = (s*a+rx,base,t*b+rz)
            head = (s*a,h-.048,t*b)
            q.pipe(foot,head,.034,trim,'wood',n=10)
            q.pipe(foot,(foot[0]-.003*s,base+.039,foot[2]-.003*t),.035,BRASS,'satin',n=12)
            disk(q,s*a,h-.079,t*b+.031,.006,.005,BRASS,'satin',8)
    if low:
        for t in (-1,1):
            q.box(0,.14,t*b,2*a,.033,.034,trim,'wood',bevel=.004)
        for j in range(10):
            q.box((j-4.5)*(w-.319)/9,.165,0,(w-.319)/11,.02,2*b+.037,
                  tone(oak,.85),'wood',bevel=.003,grain='z')


def framed_cushion(q,f):
    """A tufted round pillow, gathered on its central covered button."""
    ring = []
    for r, z in ((.012,-.091),(.112,-.084),(.18,-.055),(.204,-.02),(.208,.001),
                 (.202,.036),(.183,.068),(.154,.089),(.099,.109),(.049,.091),(.019,.069),(.01,.067)):
        row = []
        for i in range(57):
            t = 2*pi*i/56
            fold = cos(t*(12,10,14,12)[f.index])*max(0,.154-r)/.154 if z>0 else .0
            row.append(((r*cos(t),r*sin(t)*.951,z+.0064*fold*min(1,r/.047)),1+.079*fold))
        ring.append(row)
    # The section winds anticlockwise in XY. Front normals point towards +Z.
    q.patch(ring,(0xE6D3AB,0xE6C899,0xF1D6C2,0xD7C8A9)[f.index],'fabric')
    path(q,[pt for pt,_ in ring[4][:-1]],.0036,f.oak,'fabric',6,True)
    disk(q,0,0,.059,.021,.018,f.hue,'fabric',18)
    disk(q,0,0,-.094,.016,.013,f.hue,'fabric',18)


def sofa(f):
    p = f.root.local((1.883,0,1.14))
    trim, col = f.walnut,f.seat
    bottom = .019 if f.index==1 else .01
    # The seat datum is the original .433 m. Arms do not obstruct the centre.
    slab(p,0,.245,-.066,1.842,.165,.579,trim,r=.078,bevel=.021)
    slab(p,0,.231,-.066,1.847,.024,.584,tone(trim,1.307),r=.079)
    for s in (-1,1):
        for t in (-1,1):
            p.pipe((s*.799,bottom,-.075+t*.209),(s*.759,.204,-.075+t*.177),
                   .039,trim,'wood',n=12)
            p.pipe((s*.799,bottom,-.075+t*.209),(s*.794,bottom+.023,-.075+t*.205),
                   .041,BRASS,'satin',n=12)
        for z in (-.263,.113):
            p.box(s*.851,.447,z,.064,.305,.078,trim,'wood',bevel=.009)
        q = p.tilt((s*.851,.579,-.054),-.052)
        slab(q,0,0,0,.131,.056,.546,f.oak,r=.045,bevel=.009)
        slab(q,0,.032,-.04,.107,.031,.391,col,'fabric',r=.042,bevel=.009)
        disk(p,s*.851,.483,.153,.009,.005,BRASS,'satin')
        # A timber frame remains present and finished from the desk side.
        p.box(s*.694,.55,-.335,.079,.51,.055,trim,'wood',bevel=.009)
        cushion(p.local((s*.391,.374,-.047)),.773,.112,.526,col,tone(col,1.43),radius=.071)
        back = p.tilt((s*.391,.619,-.219),-.115)
        cushion(back,.776,.173,.471,tone(col,1.061),tone(col,1.4),radius=.092,bow=.018,side=True)
        for x in (-.18,.18):
            disk(back,x,.019,.077,.016,.017,tone(col,.715),'fabric',13)
            disk(back,x,.019,.093,.006,.003,0xAF8D63,'fabric',10)
    for y in (.433,.749):
        p.box(0,y,-.343,1.615,.08,.066,trim,'wood',bevel=.008)
    for j in range(11):
        p.box((j-5)*.119,.587,-.341,.045,.261,.034,f.oak,'wood',bevel=.004)
    framed_cushion(p.yaw((.467,.628,-.051),-.176),f)


def pendant(q, player=False):
    col = 0x346361 if player else 0x35776B
    y = 2.169 if player else 2.013
    m = q.local((0,y,0))
    h = 2.747-y
    lathe(m,[(h-.084,.021),(h-.056,.033),(h-.046,.056),(h-.027,.085),(h,.085)],
          col,'metal',22,True)
    column(m,0,.235,0,.008,h-.309,INK if player else BRASS,'satin',12)
    lathe(m,[(.176,.061),(.235,.067),(.259,.049),(.287,.033),(.295,.031)],
          BRASS,'satin',24,True)
    # White reflector nested under the spun shade, with a turned brass edge.
    r = .241 if player else .278
    lathe(m,[(.008,r),(.03,r*.964),(.073,r*.741),(.167,r*.378),(.202,.076),
             (.222,.064),(.224,.031)],col,'metal',40)
    lathe(m,[(.209,.041),(.19,.069),(.155,r*.362),(.055,r*.76),
             (.017,r*.931),(.01,r*.973)],0xEFDBAC,'enamel',36)
    lathe(m,[(0,r-.01),(.001,r+.002),(.009,r+.004),(.023,r+.001),(.024,r-.006),
             (.015,r-.013),(0,r-.01)],BRASS,'satin',40)
    column(m,0,.041,0,.031,.186,IVORY,'clay',16)
    oval(m,0,.002,0,.092 if player else .193,.079,.092 if player else .193,LIGHT,'light',28,10)
    u,v = (.213,.016) if player else (.099,.189)
    bot = -.099 if player else -.195
    column(m,u,bot,v,.0023,.062-bot,BRASS,'satin',6)
    for i in range(9):
        oval(m,u,bot+.017*i,v,.0048,.006,.0048,BRASS,'satin',6,4)
    oval(m,u,bot-.017,v,.011,.022,.011,WALNUT,'wood',12,6)


def living(f):
    q = f.root
    if not f.index:
        runner(q.local((-.409,0,-1.161)),1.049,2.564,f.rug,PAPER)
        pedestal(f)
        pendant(q.local((.358,0,-.184)),True)
        return
    dining = q.local((-1.821,0,-.799))
    table(dining,f,1.223,.798,.724)
    table(q.local((1.767,0,2.236)),f,1.07,.614,.365)
    sofa(f)
    if f.index==1:
        runner(q.local((-2.572,0,-3.012)),2.262,.655,f.rug,PAPER)
    else:
        runner(q.local((1.574,0,1.839)),2.262,1.94,f.rug,
               0xEFBC9A if f.index==2 else 0xB2BCB8)
    if f.index==3:
        for x,z in ((-1.798,-.756),(1.819,2.269)):
            pendant(q.local((x,0,z)))
        table(q.local((-3.613,0,-2.318)),f,.61,.541,.686)
