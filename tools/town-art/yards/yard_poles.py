"""Match the actual five conductors in each span without replacing the town wires."""
from math import cos, sin

import json
import struct
import numpy as np

from yard_stock import DATA, Frame, Stock, Y, add, box, mul, pin, rail, sub, turn
from finishes import signs
from court_finish import powder
from mesh import pipe, unit
from furniture import BLACK, ZINC, STEEL, badge, protective_band, insulator, transformer
from hardware import fix

# Shiori's front pole belongs to commute-roads. Keep it out of this table.
LOCS=(-309.80505,-254.94575,-227.57803,-260.1954,-258.18042,-247.26079,
      -322.29326,-264.47415,-281.67215,-287.41146,-294.76355)
FEEDS=(-260.1954,-258.18042,-322.29326,-264.47415,-281.67215)


def poles(items):
    rows=[v for v in items if v[0]=='wirepole' and v[1] in LOCS]
    assert len(rows)==len(LOCS) and all(-336<x<-222 and y==0. for _,x,y,_,_ in rows)
    return rows


def spans():
    # The original 28 mm triangular wires are retained. Their highest
    # vertex is 24 mm above each end and their centreline lies 8 mm above it.
    parts=[]
    with open(DATA/'town.glb','rb') as f:
        _,_,_,n,_=struct.unpack('<5I',f.read(20))
        source=json.loads(f.read(n))
        for node in source['nodes']:
            if not node['name'].startswith('wire_'):continue
            prim=source['meshes'][node['mesh']]['primitives'][0]
            acc=source['accessors'][prim['attributes']['POSITION']]
            if acc['min'][0]>-222 or acc['max'][0]<-338 or acc['min'][2]>-128 or acc['max'][2]<-213:
                continue
            view=source['bufferViews'][acc['bufferView']]
            assert acc['componentType']==5126 and 'byteStride' not in view
            f.seek(28+n+view.get('byteOffset',0)+acc.get('byteOffset',0))
            verts=np.frombuffer(f.read(12*acc['count']),'<f4').reshape(-1,3)
            end=verts[np.abs(verts[:,1]-8.574)<.00003]
            parts.append(end[:,[0,2]].astype('d'))
    return np.vstack(parts)


class Standard:
    def __init__(self,m,draft):
        self.cast=Stock('YardPoleConcrete',.923,0.,m.stone.maps,.823)
        self.steel=Stock('YardPoleZinc',.581,.629,m.metal.maps,.743)
        self.paint=Stock('YardPoleEnamel',.481,.133,{} if draft else powder(False),.62)
        self.dark=Stock('YardPoleRubber',.821,.018)
        self.marker=Stock('YardPoleDecal',.559,.078,{} if draft else signs())
        self.trim=self.dark
        self.batches=(self.cast,self.steel,self.paint,self.dark,self.marker)


def clamp(m,f,h,r):
    """Tensioned strap with a recessed crease, bent tabs and captured bolt."""
    turn(m.steel,f.origin,Y,[(h-.023,r-.009),(h-.022,r+.002),(h-.018,r+.004),
         (h-.012,r+.002),(h+.012,r+.002),(h+.018,r+.004),(h+.022,r+.002),
         (h+.023,r-.009)],'a8b3ac',32,False)
    for x in (-.019,.019):
        box(m.steel,f,ZINC,(x,h,r+.015),(.007,.041,.047),.002)
    pin(m.steel,f(-.029,h,r+.024),f(.029,h,r+.024),.0067,'949d91',9)
    pin(m.steel,f(.021,h,r+.024),f(.032,h,r+.024),.011,'9ea49c',6,smooth=False)


def section(m,f,h,reach):
    """Hot-dip galvanised crossarm with separate flanges, end plates and tie braces."""
    rail(m.steel,f,'657673',(0.,h,0.),(.037,.102,reach*2),.003)
    for s in (-1.,1.):
        rail(m.steel,f,'8c9b96',(0.,h+.044*s,0.),(.126,.018,reach*2+.011),.003)
        rail(m.steel,f,'758786',(0.,h,s*(reach+.003)),(.125,.112,.013),.002)
        t=Frame(f(0.,h-.318,0.))
        pin(m.steel,t.origin,f(0.,h-.038,s*reach*.774),.019,'a9b2ad',10)
        for sign in (-1.,1.):
            rail(m.steel,f,'798685',(sign*.061,h,s*reach*.778),(.019,.102,.119),.003)
            for dz in (-.028,.028):
                fix(m,f(sign*.071,h,s*reach*.778+dz),mul(f.x,sign),.014)
            rail(m.steel,f,'788586',(sign*.061,h,s*.098),(.034,.119,.172),.003)
            fix(m,f(sign*.08,h,s*.149),mul(f.x,sign),.015)
    for z in (-.224,.224):
        rail(m.steel,f,'566662',(0.,h,z),(.123,.087,.015),.002)


def body(m):
    f=Frame((0.,0.,0.))
    turn(m.cast,f.origin,Y,[(-.071,.151),(.096,.151),(1.96,.143),(6.3,.114),
                            (9.391,.094),(9.415,.084)],'b6b7b2',36,tex=1.57)
    turn(m.steel,f.origin,Y,[(9.395,.093),(9.41,.101),(9.424,.098),(9.43,.089)],ZINC,20)
    protective_band(m,f)
    badge(m,f,2,1.795,.149,.092)
    for j in range(14):
        s=(-1.)**j
        h=2.124+.307*j
        if 5.435<h<5.95:continue
        pin(m.steel,f(s*.127,h,0),f(s*.173,h,0),.024,'6f7b76',12)
        pin(m.steel,f(s*.113,h,0),f(s*.255,h+.006,0),.013,'899793',10)
        pin(m.steel,f(s*.243,h+.005,0),f(s*.263,h+.008,0),.022,'728580',6,smooth=False)
    for h in (2.053,3.474,5.496,6.174,6.56,7.98,8.216,8.813,9.094):
        clamp(m,f,h,.164-.0064*h)
    for y,w in ((6.249,.614),(8.303,1.079),(8.992,.396)):
        section(m,f,y,w)
    for s in (-1.,1.):
        p=f(0,8.55,s*.92)
        insulator(m,p)
        rail(m.dark,f,BLACK,(0.,8.569,s*.92),(.107,.032,.056),.007)
        for x in (-.038,.038):
            fix(m,f(x,8.586,s*.92),Y,.009)
        turn(m.steel,p,Y,[(-.215,.061),(-.199,.068),(-.192,.064)],STEEL,14)
    for y,z in ((6.325,0.),(6.486,-.07),(9.248,0.)):
        pin(m.dark,f(-.207,y,z),f(.207,y,z),.019,BLACK,10)
        for s in (-1.,1.):
            turn(m.steel,f(.159*s,y,z),f.x,[(-.019,.025),(-.012,.031),(.012,.031),
                                            (.019,.025)],'95a19b',12,False)
            box(m.steel,f,'71837f',(s*.138,y-.068,z),(.076,.039,.075),.005)
            pin(m.paint,f(.158*s,y-.123,z),f(.158*s,y-.018,z),.018,'e3e0cc',10)
    pipe(m.dark,[f(.021,h,-r) for h,r in ((1.46,.144),(2.06,.154),(3.52,.143),(5.57,.142),
                (5.87,.191),(6.08,.231),(6.213,.224),(6.295,.164),(6.323,.062))],.014,BLACK,9)
    for y in (2.051,3.461,5.507):
        d=.166-.0056*y
        rail(m.steel,f,'677f79',(.026,y,-d),(.073,.026,.029),.003)
        fix(m,f(.052,y,-d-.015),mul(f.z,-1.),.0068)


def fittings(m,rows):
    """Each conductor gets its own flexible tie from measured cap to ceramic seat."""
    tips=spans()
    for _,x,y,z,a in rows:
        f=Frame((x,y,z),a)
        close=tips[np.abs(np.hypot(tips[:,0]-x,tips[:,1]-z)-.92)<.00018]
        assert len(close) in (2,4),(x,z,len(close))
        for X,Z in close:
            side=1. if (X-x)*sin(a)+(Z-z)*cos(a)>0. else -1.
            block=f(0.,8.558,.92*side)
            socket=(X,8.558,Z)
            direction=unit(sub(socket,block))
            start=add(block,mul(direction,-.016))
            pin(m.steel,start,socket,.018,'6e7874',9)
            turn(m.dark,socket,direction,[(-.038,.022),(-.031,.026),(.019,.026),(.026,.021)],BLACK,10)
            turn(m.steel,socket,direction,[(-.021,.027),(-.009,.027)],'a5afa8',12,False)
        if x in FEEDS:transformer(m,f)


def standards(m,asset,rows,draft):
    # The pole itself is shared. Only the conductor ends and transformers vary.
    p=Standard(m,draft)
    body(p)
    t=asset.attr(np.array([[x,y,z] for _,x,y,z,_ in rows]))
    q=asset.attr(np.array([[0.,sin(a*.5),0.,cos(a*.5)] for *_,a in rows]))
    s=asset.attr(np.ones((len(rows),3)))
    for b in p.batches:
        asset.built(b)
        asset.doc['nodes'][-1]['extensions']={'EXT_mesh_gpu_instancing':{
            'attributes':dict(TRANSLATION=t,ROTATION=q,SCALE=s)}}
        asset.triangles+=(len(rows)-1)*len(b.f)//3
    fittings_model=Standard(m,True)
    fittings_model.paint.maps=p.paint.maps
    fittings(fittings_model,rows)
    for b in fittings_model.batches:
        if not b.f:continue
        b.name+='Links'
        b.material['name']=b.name
        asset.built(b)
