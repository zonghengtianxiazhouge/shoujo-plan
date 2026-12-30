"""Golden summer wheat at the river bend, rooted in the original dry strips.

Keep the fallow edges and the ridges. Each clump shares the same indexed
geometry among its cells, including the folded leaves, husks and fine awns.
Run python -B tools/town-art/commute/roads/grain.py --check for surveyed
parking clearances. Omit --check to rebuild only ultra-grain.glb. The two
replacement drive nodes and grades are documented in grain_parking.py.
"""
from argparse import ArgumentParser
import os
for key in ('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','NUMEXPR_NUM_THREADS','MKL_NUM_THREADS'):
    os.environ[key]='1'

from math import cos, sin, tau
from random import Random

import cv2
import numpy as np
import shapely as sg

cv2.setNumThreads(1)

from aggregate import Aggregate, pixels
from mesh import Model, Y, add, sub, mul, unit, cross, tint
from network import ASSETS, survey
from field_finishes import APRON, dry_floor, apron
from grain_parking import parking, thin_wheat


def epidermis():
    # Foliar fibres run along each blade and around the ridges of the glume.
    a=Aggregate(.135,1024,54723)
    lines=a.noise(160,5)
    fade=a.noise(18,19)
    pores=a.noise(652,95)
    sap=a.noise(43,8)
    wax=244.+4.*lines+4.*fade+2.7*pores+2.3*sap
    albedo=pixels(np.dstack((wax+2.2,wax+sap,wax-4.6+sap)))
    return a.maps('Hull',albedo,.021*lines+.004*pores+.013*sap,180.+14.*sap+9.*pores)


def tangent(a):
    return cos(a),0.,sin(a)


def along(p,f,x,n,h,z):
    return add(add(add(p,mul(f,x)),mul(n,h)),mul(Y,z))


def leaf(b,o,t,h,w,k,colour):
    # Two faces of a shallow V with a curved midrib falling toward the tip.
    axis=(t[2],0.,-t[0])
    sections=[]
    bend=.059+h*.11
    for j,(s,y,e) in enumerate(((0.,0.,.29),(.23,bend,.91),(.63,bend*1.21,1.),(1.,k,.052))):
        c=along(o,t,s*h,axis,w*s,y)
        sections.append((along(c,axis,-e*w,t,0.,.47*e*w),c,along(c,axis,e*w,t,0.,.39*e*w)))
        if not j:continue
        for side in (0,1):
            lo=sections[-2]
            hi=sections[-1]
            u,v=.18+side*.10,.55*j
            b.face((lo[side],lo[side+1],hi[side+1],hi[side]),colour,Y,
                   ((u,v-.55),(u+.1,v-.55),(u+.1,v),(u,v)),
                   shades=(.69+.07*j,.76+.08*j,.76+.09*j,.69+.08*j))


def head(b,p,direction,side,span,seed,rng):
    # A continuous tapered rachis behind the raised, alternating kernels.
    crossway=unit(cross(direction,side))
    col=tint(seed,.727)
    knots=[]
    for j,(t,w) in enumerate(((0.,.0031),(.21,.0097),(.76,.0089),(1.,.00086))):
        c=add(p,mul(direction,span*t))
        ring=[add(c,add(mul(side,w*cos(i*tau/5)),mul(crossway,w*sin(i*tau/5)))) for i in range(5)]
        if j:
            for i in range(5):
                u,v=i*.1,t
                b.face((knots[-1][i-1],knots[-1][i],ring[i],ring[i-1]),col,
                       sub(ring[i],c),((u-.1,prev),(u,prev),(u,v),(u-.1,v)))
        knots.append(ring)
        prev=t
    for i in range(13):
        t=.038+.0662*i
        a=3.208*i+(.177 if i%3==0 else -.26)
        outward=add(mul(side,cos(a)),mul(crossway,sin(a)))
        off=cross(direction,outward)
        w=(.0097-.0021*t)*rng.uniform(.93,1.14)
        base=add(p,mul(direction,t*span))
        root=add(base,mul(outward,.0021))
        tip=add(add(base,mul(direction,span*.214)),mul(outward,w*1.295))
        q=add(add(base,mul(direction,span*.135)),mul(outward,w))
        left,right=add(q,mul(off,-w*.921)),add(q,mul(off,w*.921))
        ridge=add(q,mul(outward,.0057))
        u=i*.122
        light=tint(seed,rng.uniform(.87,1.15))
        for a0,a1,j in ((left,ridge,0),(ridge,right,1)):
            s=u+j*.073
            b.face((root,a0,a1),light,outward,((u+.073,.02),(s,.18),(s+.073,.18)),shades=(.715,.984,1.))
            b.face((a0,tip,a1),light,outward,((s,.18),(u+.073,.274),(s+.073,.18)),shades=(1.,1.15,1.))
        top=add(add(tip,mul(direction,rng.uniform(.021,.052))),mul(outward,.017-.011*t))
        b.face((add(tip,mul(off,-.00092)),add(tip,mul(off,.00092)),top),
               tint(light,1.19),outward,((u,.0),(u+.013,.0),(u+.006,.39)))


def plant(b,rng,k):
    stalks=7+(k%3)
    for i in range(stalks):
        a=i*2.39996+.672*k
        where=tangent(a)
        across=(-where[2],0.,where[0])
        o=mul(where,.113*((i+.5)/stalks)**.55)
        o=add(o,(0.,-.009,0.))
        h=rng.uniform(.469,.709)*(1.026 if k%3!=2 else .914)
        bow=rng.uniform(.023,.101)
        reach=rng.uniform(.037,.092)
        width=rng.uniform(.0032,.0046)
        straw=rng.choice(('b8a345','ccb451','ad9a3b','a99948','c8a24a'))
        tip=rng.choice(('edc467','ddaa52','f2c972','ddb465','f1bd5e','dba549'))
        foliage=rng.choice(('a99739','9b993c','a4a141','868d39','a69a37','c3ac4d'))
        def center(t):
            return along(o,where,bow*t*t,(1.,0.,0.),reach*t*t,h*t)
        previous=None
        for t in (0.,.44,.78,1.):
            c=center(t)
            ring=[add(c,mul(tangent(a+tau*j/3),width*(1.-.326*t))) for j in range(3)]
            if previous:
                for j in range(3):
                    u,v=j*.083,t*h/.135
                    b.face((previous[j-1],previous[j],ring[j],ring[j-1]),straw,sub(ring[j],c),
                           ((u-.083,old),(u,old),(u,v),(u-.083,v)),
                           shades=(.42+.44*t,.41+.43*t,.48+.52*t,.49+.51*t))
            previous=ring
            old=t*h/.135
        for j in range(3):
            leaf(b,center(.153+.259*j),tangent(a+2.52*j+rng.uniform(-.36,.36)),
                 rng.uniform(.176,.245)*(1.-j*.18),rng.uniform(.009,.017),
                 rng.uniform(-.025,.113),tint(foliage,.66+.147*j))
        direction=unit(add(add(mul(where,rng.uniform(.073,.408)),(.43,0.,0.)),(0.,1.,0.)))
        head(b,c,direction,unit(cross(direction,across)),rng.uniform(.096,.142),tip,rng)
    return stalks


def rooted(strips):
    # Sample the mean planting direction of each bed in world metres. A
    # staggered lattice keeps small glimpses of soil between the drill lines.
    rng=np.random.default_rng(348712)
    data=survey()
    area=0.
    for key in ('dryBed0','dryBed1'):
        y,tri=data[key]
        assert abs(y-.072)<.00001
        outline=sg.union_all(sg.polygons(tri))
        for strip in sg.get_parts(outline):
            if not sg.contains_xy(sg.box(-704.,50.,-584.,190.),*strip.centroid.coords[0]):continue
            assert strip.is_valid and strip.area>27
            area+=strip.area
            strips.append(strip)
            points=np.array(strip.exterior.coords)
            center=points.mean(0)
            axes=np.linalg.eigh(np.cov(points.T))[1]
            start,stop=np.percentile((points-center)@axes,[0,100],axis=0)
            x,z=np.mgrid[start[0]:stop[0]:.344,start[1]:stop[1]:.289]
            x+=np.sin(z*.67)*.069+rng.uniform(-.047,.047,x.shape)
            z+=np.sin(x*.96)*.054+rng.uniform(-.042,.042,z.shape)
            positions=np.column_stack((x.ravel(),z.ravel()))@axes.T+center
            soil=strip.buffer(-.241).difference(APRON.buffer(.267))
            sg.prepare(soil)
            selected=positions[sg.contains_xy(soil,positions[:,0],positions[:,1])]
            p,q=selected.T
            scale=1.+.067*np.sin(.543*p-.712*q)+.025*np.sin(1.269*q+.3*p)+rng.uniform(-.082,.093,len(p))
            angle=rng.uniform(-.921,.86,len(p))+np.sin(p*.424+q*.927)*.27
            yield np.column_stack((p,np.full_like(p,y+.001),q,angle,scale))
    assert 4420<area<4450


def build(check=False):
    model=Model()
    strips=[]
    where=np.concatenate(list(rooted(strips)))
    if not check:
        dry_floor(model,strips)
        apron(model)
    rng=np.random.default_rng(627812)
    rng.shuffle(where)
    maps={} if check else epidermis()
    count=triangles=removed=0
    for i,lots in enumerate(np.array_split(where,8)):
        b=model.batch('RipeWheat'+str(i),1.,0.,maps,.641)
        b.material['doubleSided']=True
        stalks=plant(b,Random(715*i+8772),i)
        b.placements=thin_wheat(lots,b)
        b.cell_size=25.
        removed+=len(lots)-len(b.placements)
        count+=len(b.placements)*stalks
        triangles+=len(b.placements)*(len(b.f)//3)
    assert 40<removed<132
    print(len(where)-removed,'clumps,',count,'stalks,',triangles,'placed triangles',
          removed,'clumps cleared for parking',flush=True)
    parking(model,check)
    if not check:model.save(ASSETS/'ultra-grain.glb')


if __name__=='__main__':
    parser=ArgumentParser(description=__doc__)
    parser.add_argument('--check',action='store_true')
    build(parser.parse_args().check)
