"""Shared stock for the three new yard edges. Author units are metres, Y up."""
from math import atan2, hypot
from random import Random

import court_finish
import frontage
from mesh import Frame, Model, add, box, mul, pin, turn
from planters import Timber, block

INK='344349'
RIM='536468'
SILVER='aeb6b5'
GASKET='283537'
WALNUT=('975e42','a9704c','986146','9f714f','a46944','9a6343')
SMOKED=('79533f','835743','79513a','896449','8e6146','876046')
ASH=('b8b1a0','cac0ac','bcb4a3','c5bcad','c6bcb2')
SLATE=('747670','777771','7e7f76','878781','858882')
PEARL=('e0dbd1','d9d3c7','d3cdc0','dcd8cd')


def segment(a,b):
    """Run from a to b, local +z points to the left on an x-right z-up plan."""
    dx,dz=b[0]-a[0],b[1]-a[1]
    return Frame((a[0],0.,a[1]),atan2(-dz,dx)),hypot(dx,dz)


def axes(f,x,y,z,yaw=0.,pitch=0.):
    t=Frame((0.,0.,0.),yaw,pitch)
    def vec(v):
        return add(add(mul(f.x,v[0]),mul(f.y,v[1])),mul(f.z,v[2]))
    return Frame(f(x,y,z),axes=tuple(vec(v) for v in (t.x,t.y,t.z)))


class Court(Model):
    def __init__(self):
        super().__init__()
        self.rng=Random(715176)
        self.walls=[]
        self.cast=self.batch('YardPaving',.928,0,court_finish.apron(),.91)
        self.pebble=self.batch('YardAggregate',.93,0,frontage.tile(False,{}),.67)
        self.masonry=self.batch('YardMasonry',.95,0,court_finish.wall(),.89)
        self.wood=self.batch('YardCedar',.82,0,court_finish.cedar(),.84)
        self.steel=self.batch('YardMetal',.537,.66,court_finish.powder(True),.77)
        self.paint=self.batch('YardEnamel',.616,.147,court_finish.powder(False),.83)
        self.trim=self.batch('YardTrim',.84)
        self.opal=self.batch('LampOpal',.42,0,glow=[1.,.78,.45])
        self.labels=self.batch('YardLabels',.49,.12,court_finish.plates())
        self.cover=self.batch('YardPolycarbonate',.391,0.,court_finish.awning(),.53)
        self.cover.material.update(alphaMode='BLEND',doubleSided=True)
        self.cover.material['pbrMetallicRoughness']['baseColorFactor']=[1.,1.,1.,.44]
        self.lens=self.batch('YardAcrylic',.14,0.)
        self.lens.material.update(alphaMode='BLEND')
        self.lens.material['pbrMetallicRoughness']['baseColorFactor']=[1.,1.,1.,.225]

    def wall(self,f,u,v,w,d,lo,hi):
        x,_,z=f(u,0.,v)
        assert w>0. and d>0. and 0.<=lo<hi and abs(f.y[1]-1.)<1e-5
        self.walls.append([round(a,6) for a in (x,z,w,d,lo,hi,atan2(-f.x[2],f.x[0]))])

    def pad(self,f,left,back,right,front,y=.0128,color='b8b4a6'):
        assert right>left and front>back
        frontage.pad(self,f,left,back,right,front,y,color)

    def tile(self,f,left,back,right,front,y=.023,color=None,bev=.006,bed=-.024):
        assert min(right-left,front-back)>2.*bev
        frontage.slab(self,f,left,back,right,front,y,
                      color or self.rng.choice(PEARL),bed=bed,bev=bev)

    def brick(self,f,a,b,v0,v1,lo,hi,c,bev=.005,h=1.):
        block(self.masonry,f,a,b,v0,v1,lo,hi,bev,c,h,self.rng.random()*.47)


def base(m,f,L,depth,courses,stock=ASH):
    """Split-face blockwork over a darker reinforced toe, with staggered joints."""
    r=depth*.5
    top=.099+courses*.184
    box(m.trim,f,'67665f',(L*.5,.022,0),(L,.135,depth-.016),.006)
    box(m.trim,f,'77766c',(L*.5,(top+.081)*.5,0),(L-.014,top-.081,depth-.022))
    for j in range(courses):
        n=max(1,round(L/.406))
        cuts=[0.]+[(k-.5*(j%2))*L/n for k in range(1,n+j%2)]+[L]
        for a,b in zip(cuts,cuts[1:]):
            m.brick(f,a+.0028,b-.0028,-r,r,.095+j*.184,.273+j*.184,
                    m.rng.choice(stock),.0049,top+.072)
    # Recessed bellcast at the cap keeps rain away from the rendered joints.
    box(m.trim,f,'565851',(L*.5,top-.008,0.),(L-.009,.013,depth+.01),.0025)
    if L>1.62:
        for s in (-1.,1.):
            normal=mul(f.z,s)
            for j in range(0,n,4):
                x=L*(j+.58)/n
                p=f(x,.178,s*(r+.0003))
                turn(m.trim,p,normal,[(-.002,.019),(.001,.018)],'54584f',14)
                turn(m.steel,p,normal,[(.001,.017),(.003,.015),(.003,.012),(.001,.011)],
                     '92917f',14,False)
    n=max(1,round(L/.734))
    for j in range(n):
        a,b=L*j/n,L*(j+1)/n
        m.brick(f,a+.0018,b-.0018,-r-.014,r+.014,top-.003,top+.055,
                m.rng.choice(SLATE),.0064,top+.099)
    return top+.055


def screen(m,a,b,rows,top,style='vertical',wood=SMOKED,stones=ASH,depth=.161):
    """A stepped screen. Every individual run has its own matching collision top."""
    from hardware import fix
    f,L=segment(a,b)
    lo=base(m,f,L,depth,rows,stones)
    if top<=lo:
        m.wall(f,L/2,0,L,depth+.028,0.,lo)
        return
    m.wall(f,L/2,0,L,depth+.028,0.,top)
    n=max(1,round(L/1.328))
    vertical=Timber(m.wood,f,True)
    rail=Timber(m.wood,f,False)
    support=m.steel if style=='horizontal' else vertical
    for j in range(n+1):
        x=.05+j*(L-.1)/n
        box(support,f,INK if style=='horizontal' else wood[0],
            (x,(lo+top-.026)*.5,0),(.071,top-.026-lo,.083),.004)
        box(m.steel,f,'536061',(x,lo+.049,0),(.084,.104,.095),.004)
        box(m.steel,f,'475556',(x,top-.018,0),(.083,.034,.108),.004)
        box(m.trim,f,GASKET,(x,lo+.103,0),(.082,.014,.091),.0018)
        box(m.steel,f,'626f71',(x,top-.026,0),(.092,.012,.116),.0023)
        for s in (-1,1):
            fix(m,f(x,lo+.061,s*.0475),mul(f.z,s),.008)
            fix(m,f(x,top-.014,s*.054),mul(f.z,s),.0045)
    for j in range(n):
        x0=.05+j*(L-.1)/n+.036
        x1=.05+(j+1)*(L-.1)/n-.036
        cx=(x0+x1)*.5
        width=x1-x0
        if style=='horizontal':
            # Two folded channels keep the board ends and fixings sheltered.
            for x in (x0+.012,x1-.012):
                box(m.steel,f,'63716e',(x,(lo+top)*.5,.024),(.021,top-lo-.076,.011),.0024)
                for y in (lo+.061,top-.081):fix(m,f(x,y,.0295),f.z,.0044)
            count=max(2,round((top-lo-.084)/.115))
            spacing=(top-lo-.084)/count
            for k in range(count):
                box(rail,f,m.rng.choice(wood),(cx,lo+.051+spacing*(k+.5),.005),
                    (width,spacing*.78,.029),.0034)
            for x in (x0+.015,x1-.015):
                box(m.steel,f,INK,(x,(lo+top)*.5,-.025),(.032,top-lo-.05,.028),.002)
        else:
            for x in (x0+.022,x1-.022):
                for y in (lo+.137,top-.103):
                    box(m.steel,f,'555d57',(x,y,-.048),(.044,.051,.01),.0018)
                    fix(m,f(x,y,-.053),mul(f.z,-1.),.0057)
            for y in (lo+.137,top-.103):
                box(rail,f,wood[1],(cx,y,-.025),(width,.053,.039),.004)
            # The rear garden's open rhythm contrasts with the tighter front screen.
            step=.167 if style=='open' else .111
            count=max(2,round(width/step))
            step=width/count
            h=top-lo-.108
            for k in range(count):
                x=x0+(k+.5)*step
                size=step*(.53 if style=='open' else .706)
                box(vertical,f,m.rng.choice(wood),(x,lo+.062+.5*h,.013),
                    (size,h,.04),.0034)
                if k%3==0:
                    pin(m.steel,f(x,top-.109,.032),f(x,top-.109,.037),.005,INK,7)
        box(m.steel if style=='horizontal' else rail,f,INK if style=='horizontal' else wood[3],
            (cx,top-.033,0.),(width,.047,.095),.004)


def pier(m,x,z,yaw,H,w=.285,d=.255,stone='d3caba'):
    f=Frame((x,0.,z),yaw)
    h=H-.065
    m.brick(f,-w*.5,w*.5,-d*.5,d*.5,-.03,.19,'77766f',.009,H)
    m.brick(f,-w*.5+.009,w*.5-.009,-d*.5+.009,d*.5-.009,.18,h,stone,.009,H)
    box(m.trim,f,'525957',(0.,h,0.),(w,.026,d),.003)
    m.brick(f,-w*.5-.022,w*.5+.022,-d*.5-.022,d*.5+.022,
            h+.01,H,'7f827e',.008,H)
    m.wall(f,0.,0.,w+.044,d+.044,0.,H)
    return f


def beacon(m,f,y,w=.148):
    box(m.steel,f,INK,(0.,y+.013,0.),(w+.04,.033,w+.04),.005)
    box(m.opal,f,'eadcb0',(0.,y+.092,0.),(w,.13,w),.006)
    for a in (-1,1):
        for b in (-1,1):
            box(m.steel,f,INK,(a*w*.491,y+.092,b*w*.491),(.017,.144,.017),.002)
    box(m.trim,f,GASKET,(0.,y+.148,0.),(w+.012,.011,w+.012),.0021)
    box(m.paint,f,'987d51',(0.,y+.032,0.),(w+.009,.008,w+.009),.002)
    box(m.steel,f,RIM,(0.,y+.164,0.),(w+.043,.029,w+.043),.004)
    box(m.steel,f,INK,(0.,y+.186,0.),(w+.016,.023,w+.016),.004)
    m.wall(f,0.,0.,w+.044,w+.044,y,y+.2)
