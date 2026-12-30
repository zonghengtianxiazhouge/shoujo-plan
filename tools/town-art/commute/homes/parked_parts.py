"""Coachwork common to the two stationary vehicles along the mill road.

Coordinates are vehicle-local, +Z forward, in metres. The rolling chassis
uses the axle centres from aoniwa/motor.py and the surveyed .011 m apron.
"""
from math import cos, pi, sin, sqrt
from functools import lru_cache
from pathlib import Path
import json
import struct
import numpy as np
from model import Batch, Frame, O, tone
from van_shape import (ALLOY, AXLE, CENTRE, CHROME, CLOTH, FLOOR, INK, LENS,
                       PAINT, PEWTER, SEAL, TRIM, orb, path, ring, soft, wheel)
from van_glass import panel
from van import seat, dashboard

DATA=Path(__file__).resolve().parents[4]/'assets/life3d'
BASE=.011-.024
ICE, RED, MILK, TEAL=0xA5D6D8,0xB64439,0xF4F1DF,0x196252
SIGNS=(-1,1)


@lru_cache(maxsize=2)
def lettering(car):
    """Read the original extruded lettering without re-typesetting it."""
    with (DATA/'town.glb').open('rb') as f:
        magic,ver,_,size,tag=struct.unpack('<5I',f.read(20))
        assert (magic,ver,tag)==(0x46546c67,2,0x4e4f534a)
        doc=json.loads(f.read(size))
        def read(i,n):
            a=doc['accessors'][i]
            b=doc['bufferViews'][a['bufferView']]
            dt=np.dtype({5126:'<f4',5123:'<u2',5125:'<u4'}[a['componentType']])
            assert b.get('byteStride',n*dt.itemsize)==n*dt.itemsize
            f.seek(28+size+b.get('byteOffset',0)+a.get('byteOffset',0))
            return np.frombuffer(f.read(a['count']*n*dt.itemsize),dt).reshape(-1,n)
        m=next(o for o in doc['meshes'] if o['name']==car)['primitives'][0]
        return read(m['attributes']['POSITION'],3)[read(m['indices'],1).reshape(-1,3)].astype('d')


def identity(p,truck):
    """The local courier name, 27-02 and 10-07 belong to these exact lots."""
    tri=lettering('car6' if truck else 'car2')
    for s in SIGNS:
        q=p.yaw(O,0 if s>0 else pi)
        soft(q,0,.489,1.709,.393,.215,.037,SEAL,TRIM,.022)
        soft(q,0,.489,1.733,.343,.174,.02,0xEDC763,PAINT,.009)
        plates=tri[(tri[:,:,2]*s>1.74).all(1)&(tri[:,:,1]>.412).all(1)&(tri[:,:,1]<.57).all(1)]
        assert len(plates)==(127 if truck else 112)
        for face in plates:
            p.face([tuple(v) for v in face],0x243332,TRIM)
        if truck:
            logotype=tri[(s*tri[:,:,0]>.75).all(1)&(tri[:,:,1]>1.25).all(1)&(tri[:,:,2]<.16).all(1)]
            assert len(logotype)==2060
            for face in logotype:
                p.face([tuple(v) for v in face],MILK,PAINT)


def fit(q,part,scale,origin):
    """Transform a complete part, including its inverse-transpose normals."""
    f=np.array(scale)
    assert np.all(f>0)
    for k,b in part.batches.items():
        rows=np.asarray(b.vertices,dtype='d')
        rows[:,:3]=rows[:,:3]*f+origin
        rows[:,3:6]/=f
        rows[:,3:6]/=np.linalg.norm(rows[:,3:6],axis=1)[:,None]
        other=q.batches.setdefault(k,Batch())
        start=len(other.vertices)
        other.indices.extend(i+start for i in b.indices)
        other.vertices.extend(map(tuple,rows))


def outer(z):
    # Rounded nose and quarter panels meet flat end caps tangentially.
    d=min(.104,max(0.,abs(z)-1.504))
    return .673+sqrt(max(0.,.104**2-d*d))


def breadth(z,y,top):
    return outer(z)-.016*((y-.47)/.38)**2-.018*max(0.,(y-top+.08)/.08)**2


def carriage(p,truck):
    """Full pressed side assemblies, with scalloped wheel cutouts."""
    top=.694 if truck else .824
    coat=ICE if truck else RED
    hs=.772
    size=(.29 if truck else .281)/.301
    cy=BASE+(CENTRE-FLOOR)*size
    radius=.358 if truck else .350
    for s in SIGNS:
        for z in (-AXLE,AXLE):
            part=Frame()
            wheel(part,s,z)
            fit(p,part,(.968,size,size),(0,BASE-FLOOR*size,z*(1-size)))
            # A dark brake well behind the tyre, separate from the moving parts.
            p.pipe((0,cy,z),(s*.515,cy,z),.147,0x313538,ALLOY,n=24)
            p.box(s*.504,.409,z,.031,.478,.705,SEAL,TRIM)
            # Use the same samples for the rolled opening, gasket and door skin.
            profile=[(.321,.516),(.321,.772),(.328,.787),(.344,.791),(radius,0)]
            def seam(r,x):
                yz=[(.192,z+r)]
                yz.extend((cy+r*sin(i*pi/36),z+r*cos(i*pi/36)) for i in range(37))
                yz.append((.192,z-r))
                return [(s*(x or breadth(t,y,top)),y,t) for y,t in yz]
            def draw(rows,col,mat):
                p.patch([[(pt,1) for pt in (row if s>0 else row[::-1])] for row in rows],col,mat)
            edge=[seam(*pr) for pr in profile]
            draw(edge[:3],SEAL,TRIM)
            draw(edge[2:],coat,PAINT)
            cap=edge[-1][1:-1]
            ring_rows=[]
            for f in (0,.125,.315,.49,.684,.813,.895,.94,1.):
                row=[]
                for _,y,t in cap:
                    y+=(top-y)*f
                    row.append((s*breadth(t,y,top),y,t))
                ring_rows.append(row)
            draw(ring_rows,coat,PAINT)
        bends=[1.504+.104*sin(pi*i/24) for i in range(13)]
        spans=[bends[::-1]+[AXLE+radius],
               [(1-j/10)*(AXLE-radius) for j in range(21)],
               [-AXLE-radius]+[-x for x in bends]]
        for steps in spans:
            ys=[.192,cy]+[cy+(top-cy)*v for v in (.125,.315,.49,.684,.813,.895,.94,1.)]
            draw([[(s*breadth(t,y,top),y,t) for t in steps] for y in ys],coat,PAINT)
        q=p.yaw((s*hs,0,0),s*pi/2)
        soft(q,0,.218,.002,1.487,.059,.029,SEAL,TRIM,.021)
        soft(q,0,.267,.005,1.47,.037,.021,tone(coat,1.16),PAINT,.009)
        q.box(0,.241,.016,1.416,.007,.004,PEWTER,ALLOY,bevel=.001)
        # Close the end faces up to the sill. The number plate has its own plinth.
        r=p.yaw(O,0 if s==1 else pi)
        r.patch([[((sign*breadth(1.608,y,top),y,1.608),1) for sign in SIGNS]
                 for y in ys],coat,PAINT)
        soft(r,0,.334,1.608,1.495,.254,.174,SEAL if truck else coat,TRIM if truck else PAINT,.083)
        soft(r,0,.241,1.652,1.303,.076,.093,0x222D32,TRIM,.032)
        soft(r,0,.354,1.69,1.302,.021,.017,0xB1BEBD if truck else 0x553833,ALLOY,.008)
        soft(r,0,.49,1.638,.463,.244,.124,0x273138,TRIM,.036)
        for j in SIGNS:
            soft(r,j*.517,.316,1.691,.173,.068,.023,INK,TRIM,.031)
            soft(r,j*.517,.316,1.704,.144,.047,.014,
                 0xD6DFD6 if s>0 else 0xAC382B,LENS,.021)
    p.box(0,.304,0,1.008,.196,3.156,INK,TRIM,bevel=.029)
    # Open tub. The floor sits below the squabs; only the boot and engine
    # are boxed in. At an oblique angle both rows and the footwell are visible.
    p.box(0,.333,0,1.49,.143,1.487,SEAL,TRIM,bevel=.023)
    p.box(0,.377,.88,1.012,.084,1.327,0x434447,CLOTH,bevel=.012)
    p.box(0,.376,-.955,1.012,.086,1.138,0x434447,CLOTH,bevel=.012)
    for s in SIGNS:
        for z in (AXLE,-AXLE):
            # Rigid wheel tub liner. A separate front and rear extension
            # closes the area below the sill, behind the visible tyre.
            # The cylindrical liner follows the clearance behind the arch.
            q=p.yaw((0,cy,z),s*pi/2)
            for i in (0,1):
                r=.316+.011*i
                xs=(.752,.513) if i==0 else (.513,.752)
                q.patch([[((r*cos(j*pi/36),r*sin(j*pi/36),x),1)
                          for j in range(37)] for x in xs],SEAL,TRIM)
            p.box(s*.594,.636,z,.17,.076,.676,SEAL,TRIM,bevel=.023)
        p.box(s*.691,(top+.386)*.5,.004,.079,top-.379,1.789,0x393F47,TRIM,bevel=.017)
    if truck:
        p.box(0,.504,-.737,1.028,.327,1.726,SEAL,TRIM,bevel=.027)
    else:
        p.box(0,.521,1.283,1.134,.489,.507,SEAL,TRIM,bevel=.047)
        # The shallow luggage shelf is behind the last seat.
        soft(p.tilt(O,-pi/2),0,1.295,.748,1.324,.52,.072,0x494B4E,CLOTH,.071)
        p.box(0,.544,-1.433,1.187,.379,.301,SEAL,TRIM,bevel=.039)
        p.box(0,.786,-1.529,1.37,.088,.12,SEAL,TRIM,bevel=.031)
        for s in SIGNS:
            soft(p.tilt(O,-pi/2),s*.662,.212,.806,.154,2.639,.026,0x373539,TRIM,.045)
            soft(p.tilt(O,-pi/2),s*.663,.081,.697,.187,2.927,.059,SEAL,TRIM,.061)
    p.pipe((.394,.191,-1.249),(.394,.178,-1.703),.031,PEWTER,ALLOY,n=17)
    p.pipe((.394,.178,-1.695),(.394,.178,-1.704),.023,INK,TRIM,n=17)
    identity(p,truck)


def profile(v,truck):
    """Chassis-specific half width, belt, forward and aft tangencies."""
    if truck:
        return .731-.046*v+.007*sin(v*pi),.951+.673*v,1.51-.204*v,.197+.032*v
    return .73-.106*v+.017*sin(pi*v),.821+.54*v,1.07-.643*v,-1.5+.49*v


def windscreen(end,truck):
    def point(u,v,trim=0):
        w,y,a,b=profile(v,truck)
        return (2*u-1)*w,y,(a if end>0 else -b)+4*u*(1-u)*.019+trim
    return point


def side_window(sign,i,truck):
    def point(u,v,trim=0):
        w,y,a,b=profile(v,truck)
        cuts=(b,a) if truck else (b,-.879-.024*v,-.112+.062*v,a)
        k=u if sign<0 else 1-u
        z=cuts[i]*(1-k)+cuts[i+1]*k
        return -sign*z,y,w+.006*sin(pi*k)+trim
    return point


def sweeps(p,truck):
    pt=windscreen(1,truck)
    for base in (.034,.535):
        p.pipe(pt(base+.058,.019,.007),pt(base+.058,.019,.039),.014,SEAL,TRIM)
        path(p,[pt(base+t,v,.041) for t,v in
                ((.058,.019),(.131,.061),(.226,.098),(.328,.139))],.008,SEAL,TRIM,n=8)
        path(p,[pt(base+.13+i*.028,.105+.011*i,.029) for i in range(12)],
             .009,0x263239,TRIM,n=8)
        path(p,[pt(base+.13+i*.028,.099+.011*i,.018) for i in range(12)],
             .006,INK,TRIM)
        p.pipe(pt(base+.292,.156,.019),pt(base+.292,.156,.042),.009,PEWTER,ALLOY)


def cabin(p,truck):
    coat=ICE if truck else RED
    w,top,front,back=profile(1,truck)
    visor=(front+back)*.5
    f=Frame()
    dashboard(f)
    fit(p,f,(1,.93 if truck else .81,.771),(0,-.032 if truck else -.049,.557 if truck else .16))
    for s in SIGNS:
        q=p.yaw(O,0 if s>0 else pi)
        if truck and s<0:
            soft(q,0,1.24,-.219,1.419,.732,.047,0x5B625F,TRIM,.072)
            soft(p,0,1.31,.246,1.26,.426,.031,0xB3B6AA,CLOTH,.056)
            for j in range(3):
                soft(p,0,1.221+j*.092,.264,1.176,.043,.032,0x979C90,CLOTH,.014)
        else:
            panel(q,windscreen(s,truck),(.051,.949,.084,.934),0x87AFBC if s>0 else 0x608395)
        for i in range(1 if truck else 3):
            small=i==0 and not truck
            margin=(.102,.898,.12,.88) if small else (.059,.941,.087,.938)
            panel(p.yaw(O,s*pi/2),side_window(s,i,truck),margin,
                  0x85A5B6 if truck or i==2 else 0x5C7B8B,small)
        for end in SIGNS:
            pts=[]
            for i in range(12):
                x,y,a,b=profile(i/11,truck)
                pts.append((s*x,y,a if end>0 else b))
            path(p,pts,.028,coat,PAINT,10)
            path(p,[(x-s*.028,y,z-end*.021) for x,y,z in pts],.031,0x53595A,TRIM,10)
        for rear in ([False] if truck else [False,True]):
            slot=Frame()
            seat(slot,rear)
            dz=.642 if truck else (-.753 if rear else .046)
            fit(p,slot,(1,.934 if truck else .809,.852),
                (s*.331,.063 if truck else -.006,dz))
        # Bolt-on mirror housing, chromed return and a restrained indicator.
        y,z=(1.041,1.283) if truck else (.94,.764)
        path(p,[(s*.7,y-.043,z+.053),(s*.796,y-.03,z+.026),
                (s*.816,y+.03,z)],.018,SEAL,TRIM,9)
        q=p.yaw((s*.811,y+.042,z),s*.2)
        h=.167 if truck else .109
        soft(q,0,0,0,.139,h,.087,SEAL,TRIM,.047,bevel=.035)
        soft(q,0,0,.017,.14,h-.002,.079,coat,PAINT,.042,bevel=.035)
        soft(q,0,-.018,.056,.113,.019,.008,0xF6CF86,LENS,.007)
        soft(q.yaw(O,pi),0,0,.045,.119,h-.019,.009,0xACBFC1,ALLOY,.034)
        soft(p.tilt((s*.309,top-.053,front-.147),-.219),0,0,0,
             .425,.043,.145,0xA6A497,CLOTH,.019)
    sweeps(p,truck)
    # Turned roof edge, insulated inner skin and drip channels.
    lid=p.tilt((0,top,visor),-pi/2)
    depth=front-back+.115
    soft(lid,0,0,0,2*w+.089,depth,.086,coat,PAINT,.091,bevel=.037,steps=6)
    soft(lid,0,0,-.038,2*w-.052,depth-.094,.045,0xC0BDAF,CLOTH,.063)
    for s in SIGNS:
        soft(lid,s*(w-.038),0,.044,.016,depth-.115,.012,SEAL,TRIM,.007)
    if truck:
        for i in range(-3,4):
            soft(lid,.15*i,.026,.041,.074,.859,.022,tone(ICE,1.075),PAINT,.034)
    else:
        soft(lid,0,.533,.052,.055,.148,.047,SEAL,TRIM,.026)
        p.pipe((0,top+.064,visor-.545),(0,top+.299,visor-.783),.006,INK,TRIM,n=8)
        orb(p,0,top+.299,visor-.783,.009,.009,.009,SEAL,TRIM)
    p.pipe((0,top-.045,front-.052),(0,top-.142,front-.12),.009,INK,TRIM)
    mirror=p.yaw((0,top-.137,front-.127),pi+.14)
    soft(mirror,0,0,0,.256,.076,.029,0x293437,TRIM,.024)
    soft(mirror,0,0,.015,.238,.057,.008,0xA1B6BC,LENS,.019)
