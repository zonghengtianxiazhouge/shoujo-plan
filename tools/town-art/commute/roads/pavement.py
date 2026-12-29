"""Re-cut the surveyed lane, rounds at the two inside elbows and segmented L-drains."""
from math import atan2, cos, hypot, pi, sin, tan, tau
from pathlib import Path
from struct import unpack
import json
import numpy as np
import shapely as sg
from shapely.ops import substring

from aggregate import PRECAST
from lane_finish import LIDS, asphalt
from mesh import Frame, Y, add, box, dot, mul, pin, pipe, sub, tint, turn

Y_ROAD=.015
WEST,EAST,SOUTH=-241.,-197.,-134.7


def read_lane(path,east=EAST):
    # Read the existing road surface, rather than offsetting a second, nearly
    # coincident copy of the navigation polyline. Only the two arrays are read.
    with Path(path).open('rb') as f:
        size=unpack('<5I',f.read(20))[3]
        g=json.loads(f.read(size))
        base=f.tell()+8
        def load(i,n):
            a=g['accessors'][i];v=g['bufferViews'][a['bufferView']]
            dt=np.dtype({5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']])
            assert v.get('byteStride',n*dt.itemsize)==n*dt.itemsize
            f.seek(base+v.get('byteOffset',0)+a.get('byteOffset',0))
            return np.frombuffer(f.read(a['count']*n*dt.itemsize),dt).reshape(-1,n)

        q=next(m for m in g['meshes'] if m['name']=='roadSheet_lane')['primitives'][0]
        tri=load(q['attributes']['POSITION'],3)[load(q['indices'],1).reshape(-1,3)]
        tri=tri[(tri[:,:,0].min(1)<east)&(tri[:,:,0].max(1)>WEST)&
                (tri[:,:,2].min(1)<SOUTH)&(tri[:,:,2].max(1)>-166)]
        assert np.allclose(tri[:,:,1],.012),'lane elevation changed'
        poly=sg.union_all(sg.polygons(tri[:,:,[0,2]])).intersection(sg.box(WEST,-166.,east,SOUTH))
    # The routes meet only once. The three artificial crop lines have no kerb.
    points=list(sg.orient_polygons(poly,exterior_cw=True).exterior.coords)[:-1]
    def cut(p,q):
        a,b=p;x,z=q
        return (a==x and a in {WEST,east}) or b==z==SOUTH
    starts=[(i+1)%len(points) for i,p in enumerate(points) if cut(p,points[(i+1)%len(points)])]
    assert len(starts)==3, 'lane topology changed'
    edges=[]
    for i,j in zip(starts,starts[1:]+starts[:1]):
        path=(points+points)[i:(j if i<j else j+len(points))]
        edges.append(fillet(path))
    # GEOS may choose a different starting vertex after the eastern recut.
    first=next(i for i,path in enumerate(edges) if path[0][0]==WEST)
    edges=edges[first:]+edges[:first]
    rounded=sg.Polygon(sum(edges,[]))
    assert rounded.is_valid and 0<rounded.area-poly.area<.6
    return rounded,edges


def extended_lane(town,base=None):
    """Extend to a perpendicular cut through the bend, 7.3 m beyond the blue car.

    Retain the first three kerb station origins for the entrance flags and
    verges. Only the new east section is cut from the longer town survey.
    """
    _,base_edges=base or read_lane(town)
    _,survey=read_lane(town,east=-180.8)
    cross=sg.LineString([(-179.083,-158.85),(-186.217,-146.81)])
    edges=[base_edges[0]]
    for i in (1,2):
        line=sg.LineString(survey[i])
        end=line.intersection(cross)
        original=base_edges[i]
        join=sg.Point(original[-1 if i==1 else 0])
        assert end.geom_type=='Point' and join.distance(line)<.0001
        section=list(substring(line,line.project(join),line.project(end)).coords)[1:]
        edges.append(original+section if i==1 else section[::-1]+original)
    poly=sg.Polygon(sum(edges,[]))
    assert poly.is_valid
    return poly,edges


def fillet(path):
    def direction(p,q): return atan2(q[1]-p[1],q[0]-p[0])
    result=[path[0]]
    for a,b,c in zip(path,path[1:],path[2:]):
        t=direction(a,b)
        sweep=(direction(b,c)-t+pi)%tau-pi
        if sweep<.5:
            result.append(b);continue
        r=1.
        d=r*tan(sweep/2)
        center=(b[0]-d*cos(t)-r*sin(t),b[1]-d*sin(t)+r*cos(t))
        for f in np.linspace(0,1,17):
            result.append((center[0]+r*sin(t+sweep*f),center[1]-r*cos(t+sweep*f)))
    return result+[path[-1]]


def fade(lo,hi,v):
    t=min(1,max(0,(v-lo)/(hi-lo)))
    return t*t*(3-2*t)


class Edge:
    """Stationing and shoulder mitres in the horizontal plane."""
    def __init__(self,path):
        self.path=np.array(path,dtype='f8')
        ds=np.diff(self.path,axis=0)
        length=np.linalg.norm(ds,axis=1)
        self.mark=np.r_[0.,np.cumsum(length)]
        self.length=self.mark[-1]
        ns=np.stack((-ds[:,1],ds[:,0]),axis=1)/length[:,None]
        bisectors=.5*(ns[:-1]+ns[1:])
        self.normals=np.vstack([ns[:1],bisectors/(bisectors*bisectors).sum(1)[:,None],ns[-1:]])
        self.plot=path[0][0]==WEST
        self.north=path[0][0]==EAST

    def frame(self,s):
        i=np.clip(np.searchsorted(self.mark,s)-1,0,len(self.mark)-2)
        t=(s-self.mark[i])/(self.mark[i+1]-self.mark[i])
        x,z=self.path[i]*(1-t)+self.path[i+1]*t
        nx,nz=self.normals[i]*(1-t)+self.normals[i+1]*t
        return Frame((x,0,z),axes=((nz,0,-nx),Y,(nx,0,nz)))

    def height(self,s):
        x,_,z=self.frame(s).origin
        if self.north: a=[-201.54]
        elif self.plot: a=[-235.08]
        else: a=[-200.78]
        lowered=min(fade(.93,1.51,abs(x-entry)) for entry in a)
        # Low dropped crossing opposite each lamp. The side lane has no raised
        # walking surface, so the kerb falls back to flush at each cut end.
        transition=min(fade(0.,.83,s),fade(0.,.83,self.length-s))
        if self.north: transition=min(transition,fade(-228.12,-227.26,x))
        if self.plot: transition=min(transition,fade(.45,.93,abs(z+147.18)))
        return .031+.033*lowered*transition


class BendEdge(Edge):
    def __init__(self,path,car_side):
        super().__init__(path)
        self.north=False
        self.car_side=car_side

    def width(self,s):
        t=self.length-s
        # 11.8 cm is the smallest measured road-to-apron clearance. Thin the
        # dropped kerb gradually while retaining the full watercourse inside it.
        if self.car_side:return .20-.104*fade(3.56,7.64,t)*fade(9.4,8.05,t)
        return .20

    def height(self,s):
        t=self.length-s if self.car_side else s
        heel=fade(.0,1.28,t)*fade(.0,1.55,self.length-t)
        if self.car_side:
            low=fade(1.86,.75,t)+fade(10.21,11.52,t)
            return .031+(.034*low-.004)*heel
        at_gates=min(fade(.72,1.31,abs(t-stop)) for stop in (3.24,10.86))
        return .031+.031*heel*at_gates


def extrusion(batch,edge,s0,s1,profile,color,chamfer=0.,tex=PRECAST):
    """Cast one short unit along an offset polyline, including the cut ends."""
    stations=[s0,s1]
    if chamfer: stations+=[s0+chamfer,s1-chamfer]
    stations+=[s for s in edge.mark if all(abs(s-t)>.001 for t in stations) and s0<s<s1]
    if edge.north:
        # Hold the lowered section level across the full entrance.
        stations+=[s for s in (3.67,5.55) if all(abs(s-t)>.001 for t in stations) and s0<s<s1]
    stations.sort()
    rings=[];frames=[];height=[];shades=[]
    for i,s in enumerate(stations):
        f=edge.frame(s)
        frames.append(f)
        section=profile(edge.height(s)) if callable(profile) else profile
        if isinstance(edge,BendEdge):
            span=edge.width(s)/.20
            t=edge.length-s if edge.car_side else s
            settle=1.-.23*fade(edge.length-1.13,edge.length,t)
            section=[(v*span if v>0 else v,y*settle if y>0 else y,c) for v,y,c in section]
        end=chamfer if i in (0,len(stations)-1) else 0.
        height.append([(v,y-end*min(1,max(0,(y-.009)/.01))) for v,y,_ in section])
        shades.append([v[2] for v in section])
        rings.append([f(0,y,v) for v,y in height[-1]])
    for i in (0,-1):
        # The watercourse is slightly concave and the wall has an extra point
        # for its damp transition. Fan from a point inside the casting, not an
        # endpoint with collinear neighbours or an exposed sloping top edge.
        vv,yy=zip(*height[i])
        v0=.5*(min(vv)+max(vv))
        y0=.61*min(yy)+.39*max(yy)
        center=frames[i](0.,y0,v0)
        direction=mul(frames[i].x,-1 if i==0 else 1)
        uv=[(v/tex,-y/tex) for v,y in height[i]]
        for j in range(len(rings[i])):
            batch.face((center,rings[i][j-1],rings[i][j]),color,direction,
                       ((v0/tex,-y0/tex),uv[j-1],uv[j]),
                       shades=(.63,shades[i][j-1],shades[i][j]))
    for i in range(len(stations)-1):
        uv0=0.
        for j in range(len(rings[i])):
            k=(j+1)%len(rings[i])
            v0,y0=height[i][j];v1,y1=height[i][k]
            outward=add(mul(frames[i].z,y0-y1),mul(Y,v1-v0))
            uv1=uv0+hypot(v1-v0,y1-y0)/tex
            t,u=stations[i]/tex,stations[i+1]/tex
            batch.face([rings[i][j],rings[i+1][j],rings[i+1][k],rings[i][k]],color,
                       outward,[(t,uv0),(u,uv0),(u,uv1),(t,uv1)],
                       shades=[shades[i][j],shades[i+1][j],shades[i+1][k],shades[i][k]])
            uv0=uv1


def grate(m,f):
    # Two ledges carry the removable iron grate over an actual recess.
    iron=m.iron
    box(m.dark,f,'272e32',(0,.0135,-.110),(.482,.008,.213))
    for z in (-.209,-.011):
        box(iron,f,'716e66',(0,.022,z),(.466,.010,.016),.0016)
    for x in (-.228,.228):
        box(iron,f,'676761',(x,.022,-.110),(.015,.010,.201),.0015)
    for i in range(-6,7):
        # Small changes in worn upper arrises make the highlights less uniform.
        tone=('969b96','a2a298','949893','aba99d')[(i+6)%4]
        box(iron,f,tone,(i*.0334,.02265,-.110),(.0153,.009,.188),.0016)
    for z in (-.148,-.072):
        box(iron,f,'6b706e',(0,.0209,z),(.439,.0054,.011))
    for x in (-.164,.164):
        box(iron,f,'767d77',(x,.024,-.022),(.057,.005,.018),.001)
    for x in (-.228,.228):
        for z in (-.173,-.046):
            pin(iron,f(x,.026,z),f(x,.029,z),.0055,'bab69e',6,smooth=False)


def drainage(m,path,car_side=None):
    edge=Edge(path) if car_side is None else BendEdge(path,car_side)
    end=edge.length
    if edge.north: end=sg.LineString(path).project(sg.Point(-228.13,-161.05))
    units=round(end/.965)
    length=end/units
    rng=np.random.default_rng(9183+units)
    # The lip and the watercourse remain separate castings. Dark mortar
    # underneath is visible only through the 7 mm joints between units.
    # A rolled nosing and a shallow service channel give the two cast pieces
    # separate highlights. The darker wetted toe lies where the invert meets it.
    curb=lambda h:[(.002,-.023,.32),(.002,.015,.49),(.002,h-.009,.77),
                   (.006,h-.003,.92),(.014,h,.994),(.185,h,1.02),
                   (.195,h-.004,.94),(.200,h-.011,.83),(.200,-.024,.51)]
    inner=lambda h:[(.008,-.021,.6),(.008,h-.014,.95),(.192,h-.014,.95),(.192,-.021,.6)]
    gutter=[(-.220,.004,.43),(-.220,.020,.63),(-.214,.026,.82),
            (-.202,.027,.994),(-.116,.024,.949),(-.073,.022,.84),
            (-.044,.021,.714),(-.018,.022,.623),(-.003,.0227,.503),(-.003,.004,.37)]
    under=[(-.217,.004,.43),(-.217,.017,.65),(.002,.017,.57),(.002,.004,.34)]
    # Per-corner and per-side drain positions in station order, in metres.
    drains=[4.,10.,16.5,21.4,33.,39.2] if edge.plot else (
            [5.,12.,17.5,26.] if edge.north else [5.,12.,19.,26.,33.])
    if car_side is not None:
        drains=[end-1.45,end-12.246] if car_side else [5.36,11.071]
    for i in range(units):
        a=i*length;b=(i+1)*length;s=(a+b)/2
        f=edge.frame(s)
        c=tint('dad6cb',rng.uniform(.931,1.065))
        near=min(abs(q-s) for q in drains)
        wash=.948+.052*fade(.11,1.27,near)
        g=tint('b8b6ac',rng.uniform(.923,1.042)*wash)
        extrusion(m.curb,edge,a,b,inner,'787267')
        extrusion(m.curb,edge,a+.0035,b-.0035,curb,c,.005)
        has_drain=any(abs(q-s)<length*.5 for q in drains)
        if any(abs(t-s)<.29 for t in edge.mark): has_drain=False
        for u,v in ([(a,s-.236),(s+.236,b)] if has_drain else [(a,b)]):
            extrusion(m.curb,edge,u,v,under,'726e68')
            extrusion(m.curb,edge,u+.0035,v-.0035,gutter,g,.003)
        if has_drain: grate(m,f)
        # The strip meets the outside of the drop kerb at the west house.
        # Trim the first piece to the approach instead of paving over it.
        if edge.plot and i>=7:
            for j in range(2):
                u=a+length*.5*j+.0025;v=u+length*.5-.005
                if i==7 and j==0: u+=.139
                c=tint(('d5cbbb','d2cabb','dbd1c1','d7cebf')[rng.integers(4)],
                       rng.uniform(.937,1.027))
                slab=lambda h:[(.201,-.024,.47),(.201,h-.009,.86),(.208,h-.004,.98),
                               (.668,h-.010,1),(.675,h-.016,.87),(.675,-.024,.68)]
                extrusion(m.curb,edge,u,v,slab,c,.004)
                if i==19 and j==0: valve(m,edge.frame((u+v)/2))
        # Pair of brass survey points marking the corner's two tangents.
        if edge.plot and i in (22,25):
            base=f(0,.064,.106)
            turn(m.dark,base,Y,[(-.004,.024),(.0005,.024)],'6c695d',16)
            turn(m.steel,base,Y,[(.0004,.021),(.002,.019)],'b29c73',16)
            pin(m.dark,add(base,(0,.0017,0)),add(base,(0,.0025,0)),.003,'504b40',8)


def apron_joint(m,edge):
    """Scribe the narrow bedding strip to the blue car's existing angled apron."""
    car=Frame((-189.93318,0.,-160.57004),-.258)
    def section(t):
        s=edge.length-t
        f=edge.frame(s)
        # The outer rim in carport.apron ends at local z=2.394. Leave expansion
        # space for that existing apron and for the castings on both sides.
        recess=(2.394-dot(sub(f.origin,car.origin),car.z))/dot(f.z,car.z)
        u=dot(sub(f(0.,0.,recess),car.origin),car.x)
        front=edge.width(s)+.007
        back=recess-.0028
        assert -4.284<u<1.483 and back-front>.003
        return (f(0.,.0179,front),f(0.,.0154,back),
                f(0.,-.015,back),f(0.,-.015,front))
    marks=list(np.linspace(2.284,8.024,11))
    marks+= [t for t in edge.length-edge.mark if 2.30<t<8.]
    marks.sort()
    for a,b in zip(marks,marks[1:]):
        left,right=section(a+.002),section(b-.002)
        g=edge.frame(edge.length-(a+b)*.5)
        for j,n in enumerate((Y,g.z,mul(Y,-1.),mul(g.z,-1.))):
            k=(j+1)%4
            points=[left[j],right[j],right[k],left[k]]
            m.curb.face(points,'adaba0',n)
        for ring,side in ((left,1.),(right,-1.)):
            m.curb.face(ring,'777a72',mul(g.x,side))


def valve(m,f):
    # Hand-size water shutoff, set flush in a single paving unit.
    center=f(0,0,.437)
    turn(m.dark,center,Y,[(.052,.118),(.059,.118),(.061,.111)],'555954',32)
    turn(m.iron,center,Y,[(.058,.111),(.062,.111),(.064,.108),(.064,.093),
                         (.061,.09)],'90968e',32,False)
    turn(m.paint,center,Y,[(.059,.087),(.062,.087),(.063,.081)],'3d7b87',32)
    g=Frame(center,axes=(f.x,Y,f.z))
    for side in (-1,1):
        pin(m.steel,g(.099*side,.063,0),g(.099*side,.066,0),.006,'9a9e96',6,smooth=False)
        box(m.dark,g,'213c42',(0,.063,.069*side),(.029,.0025,.009))
    # Embossed water drop over the recessed keyhole.
    pipe(m.steel,[g(x,.065,z) for x,z in [(0,.043),(-.024,.011),(-.028,-.006),
                  (-.019,-.023),(0,-.029),(.019,-.023),(.028,-.006),(.024,.011),
                  (0,.043)]],.0038,'bcc4b7')
    pin(m.dark,g(0,.063,-.004),g(0,.065,-.004),.012,'274b50',8)
    pin(m.steel,g(0,.064,-.004),g(0,.067,-.004),.008, 'b7b5a0',4,smooth=False)


def cover(m,x,z,a):
    origin=(x,0,z)
    # Cast iron cover with alternating rings of cleats, recessed bolt wells
    # and the town's hill-and-river mark. All heights are under 14 mm above tar.
    turn(m.dark,origin,Y,[(.013,.396),(.017,.396),(.018,.366)],'4e504c',64)
    turn(m.iron,origin,Y,[(.017,.371),(.020,.371),(.024,.364),(.024,.333),
                          (.021,.327),(.018,.327)],'938f87',64,False)
    turn(m.dark,origin,Y,[(.017,.327),(.0195,.327)],'343b3b',64)
    turn(m.iron,origin,Y,[(.017,.318),(.021,.318),(.022,.308)],'666e71',64)
    for r,w in ((.306,.006),(.276,.004),(.124,.006),(.096,.004)):
        turn(m.iron,origin,Y,[(.022,r+w),(.0255,r+w-.0015),(.0255,r-w+.0015),(.022,r-w)],
             'a1a29a',52,False)
    for j,(r,n) in enumerate(((.153,16),(.198,20),(.244,24))):
        for i in range(n):
            t=a+tau*(i+(j%2)*.5)/n
            f=Frame((x+r*sin(t),0,z+r*cos(t)),t+(-1 if j%2 else 1)*.73)
            box(m.iron,f,'9c9c94',(0,.024,0),(.044,.005,.013),.0015)
    for i in range(4):
        t=a+pi/4+pi*i/2
        p=(x+.348*sin(t),0,z+.348*cos(t))
        turn(m.dark,p,Y,[(.023,.012),(.025,.012)],'303631',12)
        turn(m.iron,p,Y,[(.024,.009),(.026,.008)],'acab99',6,True,False)
    f=Frame(origin,a)
    for j in range(2):
        box(m.dark,f,'313437',(0,.0225,(-1)**j*.292),(.067,.0028,.016))
    pipe(m.iron,[f(-.042,.024,-.014),f(0,.024,-.067),f(.042,.024,-.014)],.006,'b2b3a6')
    for k in (.001,.024,.047):
        pipe(m.iron,[f(w,.024,k+o) for w,o in [(-.060,.009),(-.02,-.007),
             (.024,.007),(.060,-.009)]],.005,'adafa4')


def make(m,town):
    poly,edges=read_lane(town)
    surface,runs=extended_lane(town,(poly,edges))
    asphalt(m,surface,runs,Y_ROAD)
    for path in edges: drainage(m,path)
    drainage(m,runs[1][len(edges[1])-1:],False)
    bank=runs[2][:len(runs[2])-len(edges[2])+1]
    drainage(m,bank,True)
    apron_joint(m,BendEdge(bank,True))
    for x,z,angle in LIDS:cover(m,x,z,angle)
    return poly,edges
