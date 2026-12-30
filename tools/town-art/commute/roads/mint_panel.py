"""41-09, lower pressing and arches. Aoniwa, 2026-12-29. Local +Z is the nose."""
from math import cos, exp, pi, sin, sqrt

from van_shape import ALLOY, AXLE, CHROME, INK, O, PAINT, PEWTER, SEAL, TRIM, path, soft, tone, unit
from van_body import panels


MINT=0x89BBB2
SHADE=0x579188
ROOF=0xF3EDE0
STEEL=0xA6B0AC
RUBBER=0x252D32
CENTRE=.286
FLARE=.384
TOP=.683
CROWN=.908
HAUNCH=1.506
CORNER=.161
FRONT=HAUNCH+CORNER
LOW=(.199,.217,.265,CENTRE,.359,.481,.592,TOP)
ARCH_TRIM=((.335,None),(.335,-.015),(.337,.007),(.342,.012))
ARCH_PAINT=((.342,.012),(.346,.017),(.354,.019),(.362,.014),(.376,.003),(FLARE,0.))
SHAPE=((0.,0.),(.071,.00004),(.181,.00073),(.413,.0022),(.572,.001),
       (.721,-.0011),(.771,-.0056),(.81,-.0062),(.874,-.0081),
       (.941,-.0165),(.984,-.033),(1.,-.052))


def width(z):
    hip=.015*exp(-((abs(z)-1.109)/.328)**2)
    return .775-.023*(z/FRONT)**2+hip


def skirt(z,y):
    if y>=TOP:return width(z)
    v=max(0.,min(1.,(TOP-y)/(TOP-LOW[0])))
    return width(z)-.014*v**2-.038*v**7+.0045*exp(-((y-.413)/.108)**2)


def crown(z):
    front=max(0.,(z-1.036)/.631)
    back=max(0.,(-z-1.375)/.292)
    return CROWN-.093*front**1.86-.035*back**1.9


def cap(z):
    r=max(0.,(abs(z)-HAUNCH)/CORNER)
    return width(z)-.052-CORNER*(1.-sqrt(max(0.,1.-r*r)))


def bonnet(x,z):
    a=abs(x/cap(z))
    rib=exp(-((a-.736)/.083)**2)*max(0.,min(1.,(z-.792)*2.62))
    return crown(z)+(.038+.017*rib)*(1.-a**3.54)


def flare(p,s,cz):
    """The liner, exposed gasket, metal return and actual opening share the arc."""
    angles=[pi*k/44 for k in range(45)]
    def edge(r,dx,a):
        z=cz+r*cos(a)
        y=CENTRE+r*sin(a)
        w=skirt(z,y)+dx if dx is not None else .512
        return s*w,y,z
    for pigment,mat,profile in (
        (0x161E24,TRIM,ARCH_TRIM),(MINT,PAINT,ARCH_PAINT)):
        rows=[[edge(r,x,a) for a in angles] for r,x in profile]
        panels(p,rows,s,pigment,mat)
        for end in (-1,1):
            rows=[[(s*(.512 if x is None else skirt(cz+end*r,y)+x),y,cz+end*r)
                   for y in LOW[:4]] for r,x in profile]
            panels(p,rows,s*end,pigment,mat)
    lip=[edge(FLARE,0.,a) for a in angles]
    rows=[]
    for h in LOW[3:]:
        f=(h-CENTRE)/(TOP-CENTRE)
        row=[]
        for _,y,z in lip:
            t=y+(TOP-y)*f
            row.append((s*skirt(z,t),t,z))
        rows.append(row)
    panels(p,rows,s,MINT,PAINT)
    liner=[edge(.335,None,a) for a in angles]
    liner.extend(((s*.512,LOW[0],cz-.335),(s*.512,LOW[0],cz+.335)))
    p.face(liner[::-s],INK,TRIM)
    return [k[2] for k in lip[::-1]]


def skin(p,s):
    back=flare(p,s,-AXLE)
    nose=flare(p,s,AXLE)
    between=[k*(AXLE-FLARE)/15 for k in range(-15,16)]
    for span in ([-HAUNCH,back[0]],between,[nose[-1],HAUNCH]):
        panels(p,[[(s*skirt(z,y),y,z) for z in span] for y in LOW],-s,MINT,PAINT)
    stations=[-HAUNCH]+back+between[1:-1]+nose+[HAUNCH]
    rows=[[(s*(width(z)+dx),TOP+(crown(z)-TOP)*v,z) for z in stations]
          for v,dx in SHAPE]
    panels(p,rows,-s,MINT,PAINT)
    q=p.yaw(O,s*pi/2)
    # Lower rocker, rolled metal edge and a thin stone guard behind each arch.
    soft(q,0.,.213,.734,1.482,.082,.097,SHADE,PAINT,.028)
    soft(q,0.,.236,.779,1.413,.011,.008,STEEL,ALLOY,.005,steps=2)
    soft(q,0.,.185,.757,1.398,.019,.039,RUBBER,TRIM,.007)
    for z in (-1.461,.744):
        soft(q,-s*z,.197,.695,.035,.134,.132,RUBBER,TRIM,.014,steps=2)
    doors(q,s)
    return stations


def endcap(p,end,stations):
    angles=[pi*k/32 for k in range(17)]
    def outlines(a):
        z=end*(HAUNCH+CORNER*sin(a))
        inset=CORNER*(1-cos(a))
        profile=[(skirt(z,y)-inset,y,z) for y in LOW[:-1]]
        profile.extend((width(z)+dx-inset,TOP+(crown(z)-TOP)*v,z) for v,dx in SHAPE)
        return profile
    flanks=[outlines(a) for a in angles]
    for s in (-1,1):
        rows=[[(s*x,y,z) for x,y,z in col] for col in zip(*flanks)]
        panels(p,rows,-s*end,MINT,PAINT)
    # The rolled corners rise directly to the arched bonnet. A single
    # row of crest vertices closes the face without zero-area end caps.
    cuts=(-1.,-.962,-.887,-.797,-.741,-.682,-.526,-.33,-.158,0.,
           .158,.33,.526,.682,.741,.797,.887,.962,1.)
    rows=[[(w*u,y,z) for u in cuts] for w,y,z in flanks[-1]]
    panels(p,rows,end,MINT,PAINT)
    # Close the undertray exactly from the wheel liner to the rolled
    # return. Its shallow slope falls behind the main chassis floor.
    edge=[]
    for rad,dx in ARCH_TRIM+ARCH_PAINT[1:]:
        z=end*(AXLE+rad)
        edge.append((.512 if dx is None else skirt(z,LOW[0])+dx,LOW[0],z))
    edge.extend(col[0] for col in flanks)
    loop=edge+rows[0][-2:0:-1]+[(-x,y,z) for x,y,z in edge[::-1]]
    for a,b in zip(loop,loop[1:]):
        p.face([(0.,.185,end*1.508),a,b][::end],0x252C31,TRIM)
    rim=rows[-1]
    tip=[(x,bonnet(x,z),z) for x,y,z in rim]
    for k in range(len(cuts)-1):
        verts=[rim[k],rim[k+1],tip[k+1],tip[k]]
        if k==0:verts.pop()
        elif k+2==len(cuts):verts.pop(2)
        p.face(verts[::end],MINT,PAINT)
    # The back deck is shorter than the bonnet. Do not cap over the
    # interior, even when seen through the windscreen from above.
    levels=[z for z in stations[::end] if (1.001 if end>0 else 1.411)<end*z<HAUNCH]
    levels.extend(end*(HAUNCH+CORNER*sin(a)) for a in angles)
    roof=[[(u*cap(z),bonnet(u*cap(z),z),z) for u in cuts] for z in levels]
    panels(p,roof,-end,MINT,PAINT)
    if end>0:
        for s in (-1,1):
            seam=[]
            for z in levels:
                if z<1.12:continue
                x=s*cap(z)*.887
                seam.append((x,bonnet(x,z)+.0003,z))
            path(p,seam,.0027,SEAL,TRIM,6)
            path(p,[(x,bonnet(x,1.65)+.001,1.65)
                    for x in [s*j*cap(1.65)*.887/16 for j in range(17)]],.0028,SEAL,TRIM,6)


def doors(q,s):
    """Two real door reveals, individual recessed cups and machined handles."""
    for start,finish in ((-.673,-1.035),(-.054,-.054),(.669,.997)):
        gap=[]
        for y in (.254,.31,.357,.419,.467,.514,.557,.599,.641,TOP):
            v=max(0.,(y-.34)/.566)
            z=start+(finish-start)*v*v*(3.-2*v)
            gap.append((-s*z,y,skirt(z,y)+.0017))
        for u,dx in SHAPE[1:]:
            y=TOP+u*(CROWN-TOP)
            v=min(1.,(y-.34)/.566)
            z=start+(finish-start)*v*v*(3.-2*v)
            gap.append((-s*z,y,width(z)+dx+.0017))
        path(q,gap,.0039,INK,TRIM,6)
    for z in (-.846,.122):
        center=-s*z
        w=width(z)-.002
        soft(q,center,.772,w,.203,.071,.012,tone(MINT,.58),PAINT,.035,steps=5,back=False)
        soft(q,center,.775,w+.006,.139,.054,.009,tone(SHADE,.62),PAINT,.026,steps=4,back=False)
        for side in (-1,1):
            soft(q,center+side*.071,.782,w+.016,.036,.031,.035,SEAL,TRIM,.014,steps=3)
        soft(q,center,.782,w+.036,.178,.031,.027,CHROME,ALLOY,.015,steps=5)
        soft(q,center,.777,w+.049,.132,.006,.002,STEEL,ALLOY,.002,steps=2,back=False)
        if z>0:
            q.pipe((center+s*.066,.782,w+.046),(center+s*.066,.782,w+.052),.0062,SEAL,TRIM,n=12)
            q.box(center+s*.066,.782,w+.052,.002,.006,.002,PEWTER,ALLOY)
    # A body-colour rubbing moulding and a restrained sliver of brightwork.
    soft(q,0.,.353,.779,1.414,.046,.013,tone(MINT,.795),PAINT,.021)
    soft(q,0.,.365,.786,1.362,.006,.005,STEEL,ALLOY,.002,steps=2,back=False)
    if s<0:
        x=s*1.308
        soft(q,x,.773,width(-1.308)+.001,.148,.12,.006,SEAL,TRIM,.038,steps=5,back=False)
        soft(q,x,.773,width(-1.308)+.004,.138,.11,.007,MINT,PAINT,.034,steps=5,back=False)


def shoulder_normals(batch):
    """Carry continuous clear-coat highlights over each stamped door."""
    shares={}
    for i,vertex in enumerate(batch.vertices):
        x,y,z=vertex[:3]
        if abs(y-TOP)<1.e-7 and abs(vertex[3])>.87:
            shares.setdefault((round(x,6),round(z,6)),[]).append(i)
    for ids in shares.values():
        if len(ids)<2:continue
        n=unit(tuple(sum(batch.vertices[i][k] for i in ids) for k in (3,4,5)))
        for i in ids:
            v=batch.vertices[i]
            batch.vertices[i]=(*v[:3],*n,*v[6:])


def body(p):
    for s in (-1,1):stations=skin(p,s)
    for end in (-1,1):endcap(p,end,stations)
    shoulder_normals(p.batches[PAINT])
    # Underside and full wheel-well backs. Keep the running gear below
    # the cabin floor so no light leaks through the open footwells.
    p.box(0.,.243,-.014,1.062,.14,3.23,INK,TRIM,bevel=.023)
    p.box(0.,.231,0.,1.435,.082,1.484,SEAL,TRIM,bevel=.019)
    p.box(0.,.329,-.147,1.21,.112,2.587,0x343638,TRIM,bevel=.012)
    for z in (-AXLE,AXLE):
        p.pipe((-.669,CENTRE,z),(.669,CENTRE,z),.041,INK,TRIM,n=14)
    p.pipe((.435,.196,-.909),(.435,.196,-1.631),.029,PEWTER,ALLOY,n=14)
    p.pipe((.435,.196,-1.631),(.435,.196,-1.66),.021,INK,TRIM,n=14)
