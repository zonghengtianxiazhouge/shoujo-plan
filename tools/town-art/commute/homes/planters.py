"""Window and rail planters. Dimensions in aperture coordinates, no loose leaf cards."""
from math import cos, pi, sin
from random import Random
from model import O, Y, Batch, Frame, add, cross, mul, rgb, sub, tone, unit

# Vessel, lip, leaf base, leaf tips, blossom. Pigment changes with the household,
# while a shared leaf shader keeps all the plants under the same sky.
GARDENS={
    1:(0xB6BAB2,0xD0D0C4,0x447D61,0x91A952,0xFFF0CC),
    3:(0x789997,0xC3CFBA,0x3B765C,0x8EB56C,0xE8AF87),
    5:(0xBD8A60,0xD19C73,0x427462,0x809B63,0xD4BBDD),
    7:(0xB46E4D,0xD8926D,0x3B7046,0x92A84C,0xF0906A),
    10:(0xAE7455,0xD49672,0x456E4B,0x9CB154,0xF5C293),
    11:(0xAAB7BC,0xD0D6D3,0x397355,0x8AB663,0xF1BDC6),
}


def outline(width,depth,y,r):
    ring=[]
    for i,(sx,sz) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1))):
        x,z=sx*(width*.5-r),sz*(depth*.5-r)
        for j in range(3):
            a=i*pi/2+j*pi/4
            ring.append((x+r*cos(a),y,z+r*sin(a)))
    return ring


def vessel(p,profile,mat):
    """Follow a section up the outer shell, over the lip and down the return."""
    prev=None
    for w,d,y,r,c in profile:
        ring=outline(w,d,y,r)
        if prev is None:
            p.face(ring,tone(c,.61),mat)
        else:
            for j in range(len(ring)):
                p.face([prev[j-1],ring[j-1],ring[j],prev[j]],c,mat,shade=[.849,1,1,.849])
        prev=ring
    return ring


def soil(p,w,level,rng):
    rim=outline(w-.054,.218,level,.024)
    center=(0,level+.012,0)
    for j in range(len(rim)):
        p.face([center,rim[j],rim[j-1]],0x67513B,'stone',shade=[.94,.53,.53])
    for j in range(8):
        a=2.4*j
        x=w*(rng.random()-.5)*.831
        z=.087*sin(a)
        radius=rng.uniform(.008,.018)
        crown=(x,level+.014+rng.random()*.007,z)
        ring=[(x+radius*cos(i*pi/2+a),level+.007,z+.74*radius*sin(i*pi/2+a)) for i in range(4)]
        for i in range(4):
            p.face([crown,ring[i],ring[i-1]],0x887052 if j%3 else 0xAF9676,'stone')


def pot(p,w,style,rail,rng):
    body,edge,*_=GARDENS[style['id']]
    if w<.8 and p.at[0]>.01:
        body,edge=0x748F8B,0x91AAA5
    body=tone(body,rng.uniform(.87,1.08))
    glazed=style['id'] in (1,3,11)
    mat='enamel' if glazed else 'clay'
    trim=style['trim']
    # Two arched bearers bridge the folded sill. The collector pan clears its
    # highest point even at the narrow wooden sliding shutter.
    lift=.023 if rail else .091
    for s in (-1,1):
        x=s*w*.351
        p.box(x,lift/2,.041,.073,lift,.144,trim,bevel=.004)
        p.box(x,lift-.009,.016,.098,.018,.222,tone(trim,1.34),bevel=.003)
    tray=tone(trim,1.21)
    vessel(p,[(w-.026,.242,lift,.024,trim),
              (w,.264,lift+.008,.029,tray),
              (w+.006,.271,lift+.034,.033,tray),
              (w-.013,.253,lift+.038,.026,tone(tray,1.4)),
              (w-.021,.244,lift+.012,.021,tray)],'metal')
    p.box(0,lift+.009,0,w-.044,.009,.23,trim,back=False)
    b=lift+.013
    top=.244 if rail else .258
    vessel(p,[(w-.102,.189,b,.023,body),
              (w-.081,.196,b+.025,.026,tone(body,.92)),
              (w-.039,.243,top-.042,.031,body),
              (w-.014,.267,top-.034,.038,edge),
              (w-.009,.271,top-.009,.038,edge),
              (w-.016,.264,top,.035,tone(edge,1.15)),
              (w-.051,.224,top-.002,.025,edge),
              (w-.061,.213,top-.036,.023,tone(body,.55))],mat)
    soil(p,w,top-.024,rng)
    # One shallow maker's stamp, drain slots and two low tabs securing the pan.
    if not glazed:
        p.box(-w*.341,top-.079,.117,.067,.048,.013,tone(body,.77),mat,bevel=.005)
        p.box(-w*.341,top-.079,.124,.041,.011,.003,edge,mat)
    for s in (-1,1):
        p.plane(w*s*.373,lift+.022,.135,.061,.008,tone(trim,.43))
        p.box(w*s*.334,lift+.013,.138,.026,.047,.011,trim,bevel=.003)
    return top


def mix(a,b,t):
    """Interpolate pigments in the same linear space as the glTF vertex colours."""
    return add(mul(rgb(a),1-t),mul(rgb(b),t))


def surface(p,rows):
    """A tapered, indexed strip, with continuous normals across the midrib."""
    batch=p.batches.setdefault('foliage',Batch())
    offset=len(batch.vertices)
    vs=[]
    faces=[]
    for row in rows:
        current=list(range(len(vs),len(vs)+len(row)))
        if vs:
            if len(prev)==1:
                faces.extend((prev[0],b,a) for a,b in zip(current,current[1:]))
            elif len(current)==1:
                faces.extend((a,b,current[0]) for a,b in zip(prev,prev[1:]))
            else:
                for a,b,c,d in zip(prev,prev[1:],current,current[1:]):
                    faces.extend(((a,b,d),(a,d,c)))
        vs.extend(row)
        prev=current
    normals=[O]*len(vs)
    for i,j,k in faces:
        a,b,c=vs[i][0],vs[j][0],vs[k][0]
        n=unit(cross(sub(b,a),sub(c,a)))
        for v in (i,j,k):
            normals[v]=add(normals[v],n)
            batch.indices.append(offset+v)
    for (pos,uv,color),n in zip(vs,normals):
        batch.vertices.append((*p.point(pos),*p.vector(unit(n)),*uv,*color))


def leaf(p,base,angle,length,slope,pigment,rng,fine):
    # A bent, asymmetric lamina with its own tilt around the growing axis.
    # Larger leaves have a distinct raised vein and a longer rolled tip.
    axis=unit((cos(angle),slope,sin(angle)))
    lateral=unit(cross(axis,Y))
    normal=cross(lateral,axis)
    twist=-cos(angle)*rng.uniform(.32,.95)+rng.uniform(-.31,.29)
    side=add(mul(lateral,cos(twist)),mul(normal,sin(twist)))
    up=cross(side,axis)
    width=length*rng.uniform(.295,.427)
    roll=rng.uniform(-.21,.21)
    skew=rng.uniform(-.126,.126)
    spring=rng.uniform(.113,.194)
    broad=fine and length>.097
    if broad:
        profile=((0,0),(.066,.422),(.166,.712),(.318,.932),(.487,1),(.642,.9),(.775,.681),(.912,.307),(1,0))
    elif fine:
        profile=((0,0),(.174,.64),(.39,.978),(.61,.913),(.805,.58),(1,0))
    else:
        profile=((0,0),(.219,.772),(.488,1),(.782,.601),(1,0))
    rows=[]
    for t,r in profile:
        row=[]
        arc=sin(pi*t)
        along=add(mul(axis,length*t),mul(side,length*skew*arc))
        center=add(base,add(along,mul(up,spring*length*arc*(1.13-.294*t))))
        ink=mix(pigment,0xC9D66C,.026+.204*t*t)
        cols=(-1,-.023,.023,1) if broad else (-1,0,1)
        for u in cols if r else (0,):
            crease=width*r*(roll*u*(2*t-1)-.202*abs(u))
            x=width*r*u*(1+.089*u*sin(pi*t*2))
            pos=add(center,add(mul(side,x),mul(up,crease)))
            light=(.664+.462*t)*(.91+.084*u if abs(u)>.3 else 1.19)
            row.append((pos,(.5+.459*u*r,.026+.935*t),tone(ink,light)))
        rows.append(row)
    surface(p,rows)


def shoot(p,base,offset,bow,color,steps,radius):
    """Taper a stem along an arc. Child shoots start at actual arc vertices."""
    pts=[base]
    for j in range(1,steps+1):
        t=j/steps
        pos=add(base,add(mul(offset,t),mul(bow,4*t*(1-t))))
        p.pipe(pts[-1],pos,radius*(1-.46*t),tone(color,.81+.33*t),'fabric',n=3,caps=False)
        pts.append(pos)
    return pts


def blossom(p,tip,axis,color,r,rng,fine):
    """Cupped five-petal bloom. The throat and pollen dome face the sky together."""
    m=p.yaw(tip,axis).tilt(O,-rng.uniform(.256,.791)).roll(O,rng.random()*pi)
    throat=mix(color,0xE08649,.49)
    edge=mix(color,0xFFF5DB,.397)
    profile=((.042,0),(.254,.258),(.563,.454),(.786,.429),(.942,.284),(1,0)) if fine else (
             (.043,0),(.396,.342),(.747,.433),(1,0))
    for j in range(5):
        q=m.roll(O,2*pi*j/5+rng.uniform(-.049,.049))
        size=r*rng.uniform(.88,1.09)
        curl=rng.uniform(.168,.321)
        rows=[]
        for t,w in profile:
            row=[]
            c=mix(throat,color,t/.6) if t<.6 else mix(color,edge,(t-.6)/.4)
            for u in ((-1,0,1) if w else (0,)):
                spread=w*u+.055*sin(pi*t)*t
                height=curl*t*t+.152*abs(u)*w+.083*u*w+.056*sin(t*pi*1.72)
                point=mul((spread,t,height),size)
                # Sample the smooth outer margin of the leaf map for petals.
                row.append((point,(.194+u*.123,.13+.733*t),tone(c,.864+.226*t+.076*u)))
            rows.append(row)
        surface(q,rows)
    # Raised calyx behind the flower and a fluted two-tone pollen centre.
    m.pipe((0,0,-.116*r),(0,0,.061*r),.154*r,0x82984D,'fabric',n=6)
    def button(origin,rad,c,n):
        top=add(origin,(0,0,.676*rad))
        pts=[top]+[add(origin,(rad*cos(i*2*pi/n),rad*sin(i*2*pi/n),0)) for i in range(n)]
        m.blade(pts,c,[1.314]+[.816+.136*sin(i*1.76) for i in range(n)],[(.5,.295)]*(n+1))
    button((0,0,.058*r),.224*r,0xF5AE37,9)
    if fine:
        for j in range(5):
            a=j*2*pi/5
            button((.13*r*cos(a),.13*r*sin(a),.124*r),.063*r,0xFFE888,5)


def bud(p,tip,a,r,petal):
    # A young flower, still held at the base by a green cup.
    m=p.yaw(tip,a).tilt(O,-1.03)
    m.pipe((0,0,-.33*r),(0,0,.12*r),r*.537,0x7B9C52,'fabric',n=6)
    for j in range(5):
        q=m.roll(O,j*2*pi/5)
        q.face([(-.311*r,.421*r,0),(.311*r,.421*r,0),(.445*r,.609*r,.853*r),
                (.112*r,.154*r,1.66*r),(-.112*r,.154*r,1.66*r),(-.445*r,.609*r,.853*r)],
               petal,'foliage',shade=[.63,.72,.995,1.26,1.22,.889],uv=[(.5,.3)]*6)


def cyme(p,base,ink,rng,fine,weight):
    # Unequal pedicels turn away from the centre and then rise to the light.
    sign=rng.choice((-1,1))
    poses=[(.008*sign,.069,.029,.045),(.063*sign,.023,.069,.036)]
    if fine and weight>1:
        poses.append((-.073*sign,.037,.047,.032))
    elif fine and weight<.85:
        poses[1]=(-.067*sign,.062,.044,.026)
    for j,(x,y,z,r) in enumerate(poses):
        delta=(x*weight+rng.uniform(-.011,.011),y*weight+rng.uniform(-.007,.009),z)
        bend=(x*.136,-.013,rng.uniform(-.009,.012))
        tip=shoot(p,base,delta,bend,0x719350,3,.0029)[-1]
        color=mix(ink,0xFFDFBC,j*.144)
        blossom(p,tip,x*7+rng.uniform(-.31,.31),color,r*weight,rng,fine)
    end=shoot(p,base,(-sign*.044,.058,-.008),(-.009,-.011,.007),0x8BA655,3,.0024)[-1]
    bud(p,end,-.66*sign,.016*weight,ink)


def crown(p,base,height,drift,pigment,ink,rng,fine,weight):
    # Each bush grows from one crown. Laterals fork at different
    # heights and fan out over the bare lower part of the main shoot.
    x,z=drift
    sign=rng.choice((-1,1))
    stem=mix(pigment,0x8E9652,.29)
    main=shoot(p,base,(x,height,z),(.037*sign,.019,-.021),stem,6,.005)
    phase=rng.uniform(0,2*pi)
    for i,point in enumerate(main[1:]):
        a=phase+2.4*i+rng.uniform(-.35,.35)
        length=rng.uniform(.102,.142)*(1-.071*i)
        hue=mix(pigment,0xABC959,.042*i)
        leaf(p,point,a,length,rng.uniform(-.055,.285)+.044*i,hue,rng,fine)
    for j,s in enumerate((sign,-sign)):
        branch=main[1+j]
        length=rng.uniform(.061,.106)
        sweep=(s*length,height*rng.uniform(.275,.574),rng.uniform(.026,.082))
        path=shoot(p,branch,sweep,(.024*s,-.014,.013),stem,4,.0036)
        for k,pt in enumerate(path[1:]):
            a=phase+2.344*k+j*1.565
            scale=rng.uniform(.077,.124)
            hue=mix(pigment,0xA0B559,.096+.079*k)
            leaf(p,pt,a,scale,rng.uniform(-.398,.283)+.116*k,hue,rng,fine)
        if not ink and j==0:
            leaf(p,path[-1],phase+.771,.085,.733,0x98B860,rng,fine)
    if ink:
        cyme(p,main[-1],ink,rng,fine,weight)
    else:
        for j in (-1,1):
            leaf(p,main[-1],phase+j*1.26,.079,.692,mix(pigment,0xABC663,.487),rng,fine)


def trail(p,x,y,sign,pigment,rng,fine):
    # The growing point crests the lip in a shallow arc and hangs forward.
    root=(x,y-.035,.042)
    stem=tone(pigment,.896)
    rise=shoot(p,root,(.033*sign,.094,.093),(-.012*sign,.026,-.012),stem,4,.0041)
    length=rng.uniform(.153,.209) if x<0 else rng.uniform(.083,.123)
    tail=shoot(p,rise[-1],(.096*sign,-length,.071),(.04*sign,.013,.041),stem,6,.0037)
    nodes=rise[2:]+tail[1:]
    for j,node in enumerate(nodes):
        a=(.29 if j%2 else pi-.296)+rng.uniform(-.42,.42)
        scale=rng.uniform(.077,.099)*(1-.028*j)
        slope=rng.uniform(-.438,.416)-.066*j
        leaf(p,node,a,scale,slope,mix(pigment,0x9FBD6D,.05*j),rng,fine)
    leaf(p,tail[-1],1.49,.075,-1.131,0x85A958,rng,fine)


def bed(p,w,y,style,rng,rail):
    """Arrange uneven mounds with two or three flowering shoots facing outside."""
    near=p.at[1]<1.5 and not rail
    compact=w<.84
    dark,lime,bloom=GARDENS[style['id']][2:]
    # Relative root positions, stem heights, lateral lean and flower size.
    # Taller shoots have little neighbours spreading across their feet.
    if compact:
        roots=[(-.264,.022,.128,.013,0),(.016,-.046,.191,-.052,.88),(.24,.007,.147,.05,0)]
    elif near and style['id']==7 and abs(p.z[0])>.5:
        roots=[(-.379,.014,.142,.028,.811),(-.269,-.021,.18,.052,0),
               (-.102,-.021,.209,-.019,1.04),(.092,.017,.127,.024,0),
               (.322,-.029,.173,.016,.92)]
    elif near:
        roots=[(-.376,-.033,.189,.037,.901),(-.252,.042,.114,-.062,0),
               (-.038,-.037,.229,-.063,1.09),(.108,.028,.149,.022,0),
               (.324,-.014,.181,.043,.828)]
    else:
        roots=[(-.347,-.045,.173,.056,.934),(-.112,.021,.129,-.054,0),
               (.064,-.037,.212,.065,1),(.334,.031,.144,-.031,0)]
    mirror=rng.choice((-1,1))
    bed=Frame()
    for j,(u,z,h,lean,weight) in enumerate(roots):
        root=(mirror*w*(u+rng.uniform(-.032,.032)),y-.036,z+rng.uniform(-.015,.015))
        drift=(mirror*lean,rng.uniform(.008,.061))
        color=mix(dark,lime,rng.uniform(.048,.34))
        color=tone(mix(color,0x669D7C,.18 if j%2 else .038),1.32)
        ink=None
        if weight:
            ink=mix(bloom,0xFFEBC6,.73 if j==0 else rng.uniform(.026,.147))
        crown(bed,root,h*rng.uniform(.917,1.124),drift,color,ink,rng,near,weight)
    if near:
        # Low, irregular whorls fill the soil line. Let dark soil peek through
        # between the clumps instead of making a uniform green band.
        for u in (-.18,.031,.267):
            root=(mirror*w*u,y-.033,.061)
            neck=shoot(bed,root,(.016,.081,.032),(.006,.001,.01),dark,2,.004)[-1]
            if u==.031:
                tip=shoot(bed,neck,(-.044*mirror,.062,.057),(-.018,.009,.006),dark,3,.0029)[-1]
                blossom(bed,tip,.4*mirror,mix(bloom,0xFFC79B,.55),.031,rng,True)
                bud_tip=shoot(bed,neck,(.006,.085,.037),(-.012,-.008,.014),dark,3,.0023)[-1]
                bud(bed,bud_tip,.15,.014,bloom)
            for j in range(5):
                leaf(bed,neck,2.4*j+mirror*.82,rng.uniform(.062,.098),rng.uniform(.172,.712),
                     mix(dark,0xA2BC6F,rng.uniform(.21,.585)),rng,True)
    if not compact and (not rail or style['id']==3):
        trail(bed,-mirror*w*.314,y,-mirror,mix(dark,0x668953,.29),rng,near)
        if near:
            trail(bed,mirror*w*.122,y,mirror,mix(dark,0x65925D,.44),rng,True)
    # Scale the whole planting, never disconnected leaves, into the individual
    # clearances. Keep the original pot, shelf, soil and AC positions fixed.
    points=[v for batch in bed.batches.values() for v in batch.vertices]
    sx=min(1,(w*.5+(.039 if near else -.021))/max(abs(v[0]) for v in points))
    sz=min(1,.147/max(-v[2] for v in points),.292/max(v[2] for v in points))
    for key,src in bed.batches.items():
        dst=p.batches.setdefault(key,Batch())
        start=len(dst.vertices)
        for v in src.vertices:
            xyz=p.point((v[0]*sx,v[1],v[2]*sz))
            n=p.vector(unit((v[3]/sx,v[4],v[5]/sz)))
            dst.vertices.append((*xyz,*n,*v[6:]))
        dst.indices.extend(i+start for i in src.indices)


def planter(p,style,w,rail=False):
    if rail and style['id']==11 and w>1:
        # Two separately drained ceramic tubs break up the broad upper guard.
        for s in (-1,1):
            planter(p.local((s*w/4,0,0)),style,w/2-.043,rail=True)
        return
    seed=style['id']*91313+round(p.at[0]*173)+round(p.at[1]*71)+round(p.at[2]*331)
    rng=Random(seed)
    y=pot(p,w,style,rail,rng)
    bed(p,w,y,style,rng,rail)


def shelf(p,style,kind):
    """Top of the existing sill support is local Y=0, exterior wall is Z=0."""
    trim,wood=style['trim'],style['wood']
    w,d,pot_width=1.435,.426,1.291
    z=.246 if abs(p.z[0])>.5 else .227
    if kind=='beside_ac':
        # Home10: shift the box with the narrower support, including the rim.
        p=p.local((-.073,0,0))
        w,pot_width=1.34,1.196
    elif kind=='compact':
        # Home1's old planter occupied the condenser. Keep the floor and locate
        # a compact planter to its left, just ahead of the raised window sill.
        w,d,pot_width,z=1.054,.501,.943,.327
    p.box(0,-.017,d/2-.006,w,.034,d,wood,'wood',bevel=.005)
    p.box(0,-.01,d-.011,w+.023,.054,.027,trim,bevel=.004)
    for s in (-1,1):
        x=s*w*.388
        p.box(x,-.15,.026,.043,.293,.053,trim)
        p.box(x,-.059,d/2-.002,.043,.047,d-.012,trim)
        p.pipe((x,-.24,.043),(x,-.065,d-.08),.014,trim,n=6)
        p.pipe((x,-.274,.052),(x,-.274,.062),.011,0xA59E89,n=6)
    planter(p.local((0,0,z)),style,pot_width)
