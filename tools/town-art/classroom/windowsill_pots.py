"""Classroom stoneware, reading room window box and supporting dishes."""
from math import sin,cos,tau,pi
from random import Random
from workshop import add, unit, tone, rgb, laminate
from windowsill_plant import hydrangea,houseplant


def thrown(p,profile,rx,rz,h,cap,segments):
    """Wheel-thrown glazed section, real interior wall and rolled lip."""
    rows=[]
    start=len(p.batches['glaze'].vertices) if 'glaze' in p.batches else 0
    for r,y,col in profile:
        rows.append([((rx*r*sin(tau*(j%segments)/segments),h*y,
                       rz*r*cos(tau*(j%segments)/segments)),1) for j in range(segments+1)])
    st=iter([(j/segments*4,-h*y/.27)
             for _,y,_ in profile for j in range(segments+1)])
    p.patch(rows,0xffffff,'glaze',uv=lambda _:next(st))
    vertices=p.batches['glaze'].vertices
    for j,(_,_,col) in enumerate(profile):
        i=start+(segments+1)*j
        seam=unit(add(vertices[i][3:6],vertices[i+segments][3:6]))
        for k in range(segments+1):
            v=vertices[i+k]
            normal=seam if k in (0,segments) else v[3:6]
            vertices[i+k]=(*v[:3],*normal,*v[6:8],*rgb(col))
    if cap:
        p.face([v for v,_ in rows[0][:-1]][::-1],profile[0][2],'glaze')
        p.face([v for v,_ in rows[-1][:-1]],profile[-1][2],'glaze')


def pot(p,variant,kind,compact=False):
    blue=kind==3
    rx,rz,h=(.094,.094,.15) if blue else (
            (.073,.162,.248) if compact else (.201,.201,.316))
    n=32 if blue else 48
    body=((0xbb7251,0xb4684d) if kind==0 else
          (0x568795,0x4a8090,0x537d89) if blue else
          (0xa2846b,0x98735d,0x987966,0xa58165))
    c=body[variant%len(body)]
    glaze=tone(c,.667 if blue else .834)
    ring=0x355e6c if blue else 0xe9d7ad
    foot=tone(c,.56)
    # The unglazed foot touches the broad centre of the catch basin.
    thrown(p,[(.654,0,foot),(.71,.012,foot),(.824,.044,glaze),(.892,.118,glaze),
              (.889,.131,c),(.867,.139,c),(.841,.136,c),(.795,.09,glaze),
              (.73,.062,foot),(.69,.061,foot)],rx,rz,h,True,n)
    # The inside lip rolls back down to the earth. No cap over the soil.
    belly=.895 if variant%3 else .946
    thrown(p,[(.654,.061,foot),(.671,.089,foot),(.675,.133,glaze),(.698,.146,c),
              (.742,.211,c),(.843,.421,c),(belly,.647,c),(.926,.748,c),
              (.929,.79,glaze),(.937,.796,foot),(.985,.808,glaze),
              (1.,.826,c),(1.,.875,c),(1.,.881,ring),(1.,.897,ring),
              (1.,.903,c),(1.,.951,c),(.998,.983,c),(.986,.998,c),
              (.966,1,c),(.934,.993,c),(.917,.973,glaze),(.913,.924,glaze),
              (.894,.879,foot),(.863,.826,foot)],rx,rz,h,False,n)
    y=.913*h
    q=p.local((0,y,0))
    # Slight crown towards the planted centre. Dark contact at the root ball.
    centre=(0,.004,0)
    for j in range(n):
        def rim(i):
            a=tau*(i%n)/n
            return (rx*.921*sin(a),0,rz*.921*cos(a))
        q.face([centre,rim(j),rim(j+1)],0x6f513d,'compost',
               uv=[(x/.148,z/.148) for x,_,z in (centre,rim(j),rim(j+1))],
               shade=[.921,.758,.758])
    rng=Random(79+variant)
    for j in range(9 if blue else 24):
        a=j*2.39996
        t=rng.uniform(.281,.837)
        f=q.yaw((rx*t*sin(a),.004*(1-t/.921),rz*t*cos(a)),a)
        r=rng.uniform(.0023,.0054)*(.61 if blue else 1)
        f.roll((0,0,0),.294).pipe((0,-r*.428,0),(0,r*.78,0),r,
                                rng.choice((0x977153,0x96674f,0xc3a082)),'compost',n=6)
    if blue:
        houseplant(p,variant,y)
    else:
        hydrangea(p,variant,kind,y,compact)


def library_box(p):
    # Four feet rest either on the library runner or on exposed oak.
    wood=0xa66446
    strap=0x644737
    for s in (-1,1):
        foot=.004 if s<0 else 0.
        for t in (-1,1):
            p.box(.418*s,.043-foot*.5,.187*t,.116,.086+foot,.105,strap,
                  'woodcase',bevel=.009)
    laminate(p,0,.077,0,1.354,.041,.527,.026,strap,'woodcase',.007)
    laminate(p,0,.246,0,1.293,.316,.48,.026,strap,'woodcase',.005)
    for s in (-1,1):
        for k in range(3):
            y=.147+k*.109
            c=tone(wood,.968+.059*k)
            p.box(0,y,.247*s,1.301,.105,.034,c,'woodcase',bevel=.004)
            p.yaw((.661*s,y,0),s*pi/2).box(0,0,0,.53,.105,.038,c,'woodcase',bevel=.004)
            for side in (-1,1):
                a=side*.595
                p.pipe((a,y,s*.263),(a,y,s*.271),.009,0xb09b72,'rivet',n=9)
        p.box(0,.427,.245*s,1.39,.043,.058,wood,'woodcase',bevel=.005)
        p.yaw((.664*s,.427,0),s*pi/2).box(0,0,0,.433,.043,.061,wood,
                                         'woodcase',bevel=.004)
    p.box(0,.401,0,1.286,.027,.466,0x6d4f39,'compost')
    for j in range(4):
        x,z=(j-1.5)*.319,(-1)**j*.039
        # The lower window-box cultivar remains underneath the sill.
        start={k:len(b.vertices) for k,b in p.batches.items()}
        hydrangea(p.yaw((0,0,0),.485*j),j+12,1+j%2,0.)
        for k,b in p.batches.items():
            for i in range(start.get(k,0),len(b.vertices)):
                px,py,pz,*tail=b.vertices[i]
                b.vertices[i]=(x+.795*px,.412+.795*py,z+.795*pz,*tail)
