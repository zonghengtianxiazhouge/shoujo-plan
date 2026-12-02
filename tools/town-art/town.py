"""Reusable low-rise street architecture and vegetation (metres, Y up)."""
from collections import defaultdict
from math import cos, sin, tau
from random import Random

import numpy as np

from detail import Draw, rgb

SHADOW = "394054"
EDGE = "e5d5bd"
PAINT = ["edceac","a8bac0","d5ac9c","ccd1b3","f4dbbf","c0bdd4"]
SLATES = ["495479","586e7e","92595c","586374","64637e"]


def house(d, x, y, z, width, height, depth, seed, yaw=0, near=True):
    """Base centre (x,y,z), entrance on +Z. Height is to eaves, yaw in radians."""
    h = Draw(defaultdict(list))
    rng = Random(seed)
    plaster = PAINT[seed % len(PAINT)]
    tile = SLATES[(seed//3) % len(SLATES)]
    w,f = width/2,depth/2
    floors = max(1,round(height/2.85))
    pitch = height/floors
    bx = lambda p,s,c: h.box(p,s,c,"Outside")
    quad = lambda p,c: h.quad(p,c,"Outside")
    line = lambda p,r,c: h.line(p,r,c,"Outside")
    bx((0,height/2,0),(width,height,depth),plaster)
    bx((0,.14,0),(width+.045,.28,depth+.045),"989198")
    if floors>1:
        bx((0,pitch+.021,0),(width+.095,.09,depth+.095),tile)
    roof_y = height+.045
    a,b = w+.29, f+.29
    bx((0,height,0),(2*a,.14,2*b),tile)
    if seed % 5 != 0:
        # Gable or hipped roof, with an overhanging verge and ribbed ridge.
        inset = 0 if seed%2 else min(b*.6,a*.54)
        rise = min(1.72, width*.205)
        roof_y += rise
        for s in (-1,1):
            r = [(s*a,height,-b),(0,roof_y,-b+inset),(0,roof_y,b-inset),(s*a,height,b)]
            quad(r if s>0 else r[::-1],tile)
            triangle = [(-a,height,s*b),(a,height,s*b),(0,roof_y,s*(b-inset)),(0,roof_y,s*(b-inset))]
            quad(triangle if s==1 else triangle[::-1],tile if inset else plaster)
            if near:
                line([r[0],r[1]],.08,SHADOW)
                line([r[3],r[2]],.08,SHADOW)
                # Narrow tile courses.
                for u in np.arange(.25,a,.34):
                    yy=height+(roof_y-height)*(1-u/a)+.006
                    end=b-inset*(1-u/a)
                    quad([(u*s,yy,-end),(u*s,yy,end),(u*s,yy+.021,end),(u*s,yy+.021,-end)],SHADOW)
        bx((0,roof_y,0),(.10,.11,2*(b-inset)+.04),tile)
    else:
        for s in (-1,1):
            bx((0,roof_y+.12,s*f),(width+.1,.32,.1),plaster)
            bx((s*w,roof_y+.12,0),(.1,.32,depth),plaster)
    if near and seed%3!=1:
        top=roof_y+1.38
        line([(0,roof_y,0),(0,top,0),(.83,top,0)],.022,SHADOW)
        for i in range(7):
            length=.26-.012*i
            line([(.12*i,top,-length),(.12*i,top,length)],.016,SHADOW)
        line([(0,top-.59,0),(0,roof_y,.63)],.012,SHADOW)
    for side in (-1,1):
        for floor in range(floors):
            mid=(floor+.55)*pitch
            for col in (-1,1):
                u=w*.50*col
                if side==1 and floor==0 and col==-1:
                    bx((u,1.12,f+.047),(1.03,2.1,.11),SHADOW)
                    bx((u,2.29,f+.23),(1.29,.094,.56),tile)
                    bx((u,.09,f+.20),(1.44,.18,.43),"989198")
                    if near:
                        bx((u,1.41,f+.10),(.52,1.03,.018),"7e9fa7")
                        bx((u+.4,1.15,f+.12),(.047,.21,.036),EDGE)
                    continue
                ww=min(1.74, w*.71)
                hh=min(1.31, pitch*.47)
                zz=(f+.035)*side
                bx((u,mid,zz),(ww+.087,hh+.09,.065),SHADOW)
                lit=rng.random()<.20
                frame = EDGE if seed%2 else SHADOW
                zz+=side*.046
                h.quad([(u-ww/2,mid-hh/2,zz),(u+ww/2,mid-hh/2,zz),
                        (u+ww/2,mid+hh/2,zz),(u-ww/2,mid+hh/2,zz)],
                       "8497ac" if lit else "678194","LampCity" if lit else "Outside")
                bx((u,mid,zz),(.039,hh,.03),frame)
                if near:
                    bx((u,mid-hh*.54,zz),(ww+.15,.059,.18),frame)
                    bx((u,mid+hh*.55,zz),(ww+.26,.07,.24),tile)
                    if seed % 2 and col == side:
                        for i in range(4):
                            bx((u-ww*.42+i*.047,mid,zz+.012*side),(.052,hh,.006),
                               "bac1c3" if i%2 else "a5b0b8")
        for floor in range(floors):
            v=depth*.11*side
            mid=(floor+.58)*pitch
            bx((w*side,mid,v),(.081,.94,depth*.45),SHADOW)
            bx(((w+.04)*side,mid,v),(.017,.84,depth*.42),"758394")
            if near:
                bx(((w+.051)*side,mid,v),(.02,.84,.047),EDGE)
                line([((w+.057)*side,.15,f-.35),((w+.057)*side,height,f-.35)],.066,EDGE)
    if near:
        u=w*.52
        yy=(floors-1)*pitch+.50
        bx((u,yy,f+.205),(.83,.55,.33),EDGE)
        line([(u+.405,yy,f+.27),(u+.58,yy,f+.22),(u+.58,yy+.31,f+.01)],.042,"b9aaa0")
        for i in range(8):
            dx=.195*sin(np.pi*(i+.8)/8.6)
            bx((u-.091,yy+(.5-i/8)*.38,f+.373),(2*dx,.03,.01),"606579")
        if floors>1 and seed%3!=0:
            bx((-w*.47,pitch,f+.33),(width*.47,.113,.71),plaster)
            bx((-w*.47,pitch+.41,f+.67),(width*.47,.83,.071),tile)
            bx((-w*.47,pitch+.87,f+.66),(width*.48,.058,.089),EDGE)
            for side in (-1,1):
                bx((w*.47*(side-1),pitch+.4,f+.35),(.052,.81,.69),tile)
    rotation=np.array([[cos(yaw),0,-sin(yaw)],[0,1,0],[sin(yaw),0,cos(yaw)]])
    for key,parts in h.batches.items():
        packed=np.concatenate(parts)
        # Cool, gently darker facade near street level; bright at the eaves.
        shade=np.clip(packed[:,1:2]/height,0,1)
        packed[:,6:9] *= [.61,.68,.80] + shade*[.39,.32,.20]
        packed[:,:3]=packed[:,:3] @ rotation + [x,y,z]
        packed[:,3:6]=packed[:,3:6] @ rotation
        d.batches[key].append(packed)


def tree(d,x,y,z,height,seed):
    """A tapered branching trunk and overlapping, irregular leaf sprays."""
    rng = Random(seed)
    palette = [("356561","8fa965"),("315554","6a9f73"),("394d64","83a080"),("46614d","aca75b")]
    a,b = map(rgb,palette[seed%4])
    root=np.array([x,y,z])
    join = root+np.array([.027*(seed%3-1),.42,-.02])*height
    top = root + [0,.79*height,0]
    d.line([root,join],height*.047,"604954","Outside")
    d.line([join,top],height*.029,"705651","Outside")
    rings = np.linspace(-np.pi/2,np.pi/2,5)
    phase = np.linspace(0,tau,10)
    unit=np.stack([np.outer(np.cos(rings),np.sin(phase)),
                   np.outer(np.sin(rings),np.ones(10)),np.outer(np.cos(rings),np.cos(phase))],axis=-1)
    for i in range(9):
        angle=i*2.4+seed
        breadth=.038*i*(.80 if seed%2 else 1)
        center=top + height*np.array([breadth*cos(angle),.08-.039*i,breadth*sin(angle)])
        if i:
            start=join+(.38-.036*i)*(top-join)
            d.line([start, (start+center)*.5-[0,height*.037,0],center],height*.016,"69535a","Outside")
        frac = np.array([[rng.random() for _ in range(10)]for _ in range(5)])
        frac[:,-1]=frac[:,0]
        frac[0,:]=.52
        frac[-1,:]=.52
        radius = height*(.78+frac[:,:,None]*.47)
        v=np.empty((5,10,9),dtype="f")
        v[:,:,:3]=center+unit*[.173,.143,.185]*radius
        v[:,:,3:6]=unit
        w=np.clip(.31-.033*i+.28*unit[:,:,1]+.53*frac,0,1)
        v[:,:,6:9]=a+(b-a)*w[:,:,None]
        for tri in [(v[:-1,:-1],v[:-1,1:],v[1:,1:]),(v[:-1,:-1],v[1:,1:],v[1:,:-1])]:
            d.batches["Leaf"].append(np.stack(tri,axis=-2).reshape(-1,9))
        for j in range(22):
            u=(j*1.61+i)*2.4
            p=center+[.19*height*cos(u),rng.uniform(-.120,.11)*height,.19*height*sin(u)]
            q=height*np.array([.022*cos(u+.2),.017,.022*sin(u+.2)])
            s=np.array([q[2],0,-q[0]])*.49
            d.quad([p-q,p+s,p+q,p-s],palette[seed%4][j%2],"Leaf")
