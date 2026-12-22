"""Cut the map into buildable parcels, paths, crossings and paving in metres.
Run outside Blender (Python 3.11+, Shapely 2.1+). No image sampling.
"""
import json, math, os, random, subprocess
from pathlib import Path
from math import sin,cos,pi,hypot,atan2
import shapely as g
from shapely.ops import substring
from shapely.affinity import rotate

here=Path(__file__).resolve().parent
out=Path(os.environ['AONIWA_OUT'])
out.mkdir(exist_ok=True,parents=True)
P=json.loads(subprocess.check_output(['node','--input-type=module','-e',
    "import {makeTown} from './layout.mjs';process.stdout.write(JSON.stringify(makeTown({plant:true})))"],cwd=here).decode('utf8'))
frame=P['frame']
MAP_YAW=frame['angle'];cx,cz=frame['origin'];ox,oz=frame['anchor']
def world(p):
    dx,dz=p[0]-cx,p[1]-cz
    a=MAP_YAW
    return [round(ox+cos(a)*dx+sin(a)*dz,4),round(oz-sin(a)*dx+cos(a)*dz,4)]
def pts(seq):return [world(p) for p in seq]
def rounded(line):return [[round(x,4),round(z,4)] for x,z in line.coords]
def parts(shape):
    if shape.is_empty:return
    if hasattr(shape,'geoms'):
        for item in shape.geoms:yield from parts(item)
    else:yield shape
def edge(line,s):
    p=line.interpolate(max(0,min(s,line.length)))
    l=line.interpolate(max(0,s-.45));r=line.interpolate(min(line.length,s+.45))
    return p.x,p.y,-atan2(r.y-l.y,r.x-l.x)
def along(line,s,side=0):
    x,z,t=edge(line,s)
    return [x+side*sin(t),z+side*cos(t)]
def measure(seq):
    p=seq[0];s=0
    for q in seq:
        s+=math.dist(p,q)
        yield [*q,round(s,5)]
        p=q
def lot(c,w,d,t):
    x,z=c
    return rotate(g.box(x-w/2,z-d/2,x+w/2,z+d/2),-t,origin=c,use_radians=True)
def triangles(poly):
    for b in parts(g.constrained_delaunay_triangles(g.make_valid(poly))):
        yield rounded(b.exterior)[:3]

if P['unit']!='m' or len(P['places'])!=40:raise ValueError('Expected an Aoniwa metre survey')
district={b['type']:g.Polygon(pts(b['poly'])).buffer(0) for b in P['lots']}
reserve=g.Polygon(pts([[-60,8],[1230,8],[1230,853],[-60,853]]))
wide=reserve.buffer(180,join_style=2)
ground=reserve.buffer(690,join_style=2)
streets=[]
for r in P['roads']:
    path=g.LineString(pts(r['path'])).intersection(wide).simplify(.045)
    for l in parts(path):
        if l.length>1:streets.append((r['name'],r['type'],r['w'],l))
roads={name:line for name,_,_,line in streets}
landmarks={k:world(p['p']) for k,p in P['places'].items()}
lots=[]
for b in P['buildings']:
    p=world(b['p']);t=MAP_YAW-b['t']+(pi if b.get('side',-1)==1 else 0)
    lots.append([b.get('id'),b['type'],p[0],p[1],t,b['w'],b['d'],b['style']])
mainRiver=g.Polygon(pts(P['north']+P['south'][::-1])).buffer(0).intersection(wide).simplify(.16)
lake=district['lake']
mill=g.LineString(pts(P['millRace'])).buffer(1.45,quad_segs=4).union(district['millpond']).buffer(0).simplify(.06)
streams=g.union_all([mainRiver,lake,mill])
rail=g.LineString(pts(P['railway'])).intersection(wide).simplify(.012)
station=rail.project(g.Point(world(next(b['p'] for b in P['buildings'] if b.get('id')=='station'))))
# Use arc distance from the stopping mark, negative on the approach. Existing
# train time functions use -5 m as the centre of the stopped consist.
s0=station+5
railPath=[[x,z,round(d-s0,4)] for x,z,d in measure(rounded(rail))]
crossings=[]
for name,typ,w,l in streets:
    for cross in parts(l.intersection(rail)):
        s=rail.project(cross)
        if not reserve.covers(cross) or any(abs(s-k)<8 for k in crossings):continue
        if mainRiver.distance(cross)<3:continue
        crossings.append(s)
crossings.sort()
rails=[[round(v-s0,4),*edge(rail,v)] for v in crossings]
print('Level crossings (station chainage):', [v[0] for v in rails])
bridges=[]
for b in P['bridges']:
    deck=g.LineString(pts([b['start'],b['end']]))
    # Match the actual road surface, rather than drawing a second conflicting
    # straight beam where the old highway eases in to the bank.
    road={'stone':'东麓道','vermillion':'桥通','wood':'水车桥'}.get(b['type'])
    align=rail if b['type']=='rail' else roads[road]
    start,end=[align.project(g.Point(p)) for p in deck.coords]
    width={'stone':11.4,'vermillion':10.85,'wood':4.6,'rail':5.6}[b['type']]
    line=substring(align,start,end)
    # Parapets stop short of both towpaths, including where the railway
    # passes over the water. A ramp continues on the approach pavement.
    wet=line.intersection(mainRiver)
    lo,hi=sorted(line.project(g.Point(p)) for p in (wet.coords[0],wet.coords[-1]))
    line=substring(line,max(0,lo-3.47),min(line.length,hi+3.47))
    bridges.append((b['type'],width,line))
# The sluice below the mill crosses the towpath. Its small walkovers
# are genuinely load-bearing; an apparent path painted on water is not.
for name,kind,w,line in streets:
    if kind!='foot':continue
    for piece in parts(line.intersection(mill.buffer(.72))):
        if piece.length<.25 or not piece.intersects(mill):continue
        i,j=[line.project(g.Point(p)) for p in (piece.coords[0],piece.coords[-1])]
        bridges.append(('plank',w+.8,substring(line,max(0,i-1.5),min(line.length,j+1.5))))
decks=g.union_all([l.buffer(w*.5,cap_style=1 if kind=='plank' else 2) for kind,w,l in bridges if kind!='rail'])
# The physical water boundary minus the decks is the same one used for picking,
# collision and the underside of the bridge. The rail bridge is not a footway.
waterMask=streams.difference(decks.buffer(-.16))
# Triangulation, rather than a giant ground plane under the water, leaves
# sky-lit banks and the actual 2.48 m drop visible from all three bridges.
surfaces={}
def pave(name,shape):
    surfaces[name]=list(triangles(shape.simplify(.028)))
pave('ground',ground.difference(streams))
# An inset contour gives the ripple shader a true distance to either
# curved bank without a repeated terrain lookup in each pixel.
inner=mainRiver.buffer(-2.84,quad_segs=2).simplify(.12)
surfaces['riverWater']=list(triangles(mainRiver.difference(inner)))+list(triangles(inner))
pave('millPond',mill)
pave('lake',lake)
roadbed=[];elements=[];ribbons=[];guide=[];stripes=[]
R=random.Random(34183)
def item(name,x,z,t=0,y=0):elements.append([name,x,y,z,t])
def strip(name,line,width):
    if line.length>.08:ribbons.append([name,width,rounded(line)])
def footwalk(line):
    if line.length>.2:guide.append(rounded(line.simplify(.089)))
def paths(lines):
    return g.union_all(lines).buffer(0)
for name,typ,w,line in streets:
    if name=='校内通路':continue
    curb=1.72 if typ=='main' else 1.04 if typ=='street' else .18 if typ=='lane' else .1
    roadbed.append(line.buffer(w*.5+curb,quad_segs=4))
    if typ in ['main','street']:
        # Slip lanes have an independent pavement in each direction.
        for side in [-1,1]:
            sidewalk=line.offset_curve(side*(w/2+curb*.55),quad_segs=5)
            for path in parts(sidewalk):footwalk(path)
    else:
        footwalk(line)
# A single union prevents shimmering where two paths merge. Street centres
# and kerbs are separate surfaces, including their real junction cutouts.
dirtPaths={'田间步道','田埂入口','上山道','山间参拜道','水车古道'}
for typ in ['main','street','lane','foot','earth']:
    lines=[(w,l) for n,k,w,l in streets if ('earth' if n in dirtPaths else k)==typ and n!='校内通路']
    bed=paths([l.buffer(w/2,quad_segs=4) for w,l in lines])
    pave(typ,bed)
# Entrance paving meets the street. Terraces, bicycle stands and station
# queues belong outside the carriageway, with their own walking space.
courts=[lot([56,-34],8.2,5.2,0)]
# Gravel shoulders, earthen gardens and shop aprons fitted to real plots.
# Preserve the pedestrian lane and keep the riverbank clear behind the houses.
yardsByFinish=[[],[],[]]
for b,(_,kind,x,z,t,w,d,_) in zip(P['buildings'],lots):
    if 'door' not in b:continue
    if kind not in ('apartment','shop','store','studio','stall','house'):continue
    door=world(b['door'])
    front=math.dist([x,z],door)
    # Commercial terraces span the shop front. Houses retain front gardens.
    wideDoor=kind not in ('house','apartment')
    if front>26:continue
    left=(w+.84 if b.get('id') else w+.19) if wideDoor else (2.54 if b.get('id') else 1.44)
    length=front+.85
    courts.append(lot([x+sin(t)*length*.48,z+cos(t)*length*.48],left,length,t))
    pad=min(4.6,max(.7,front-d/2-1.5))
    variant=0 if wideDoor else (1+b['style']%2)
    yardsByFinish[variant].append(lot([x+sin(t)*pad*.41,z+cos(t)*pad*.41],max(w,8.32)+2.94,max(d,7.9)+2.3+pad,t))
sx,sz,theta=edge(rail,station)
courts.append(lot([sx+sin(theta)*16.78,sz+cos(theta)*16.78],29.4,10.51,theta))
courts.append(lot([sx+sin(theta)*17.98,sz+cos(theta)*17.98],17.2,12.18,theta))
courts.extend([lot([-.92,-122.68],6.25,115,.0),lot([-6.35,-67],14.32,4.19,.0)])
apron=paths(roadbed+courts).difference(streams.difference(decks))
pave('apron',apron)
excluded=paths([streams.buffer(.6),rail.buffer(3.4),apron,*[l.buffer(w/2) for _,w,l in bridges]])
for name,plots in zip(['stoneYard','sandYard','mossYard'],yardsByFinish):
    band=paths(plots).difference(excluded)
    pave(name,band)
    excluded=excluded.union(band)
# Obstacles for landscaping. Keep furniture, trees, zebra markings and utility
# poles clear of all intersections, entrances, and station sight lines.
tree=g.STRtree([l for *_,l in streets])
for i,(name,typ,w,line) in enumerate(streets):
    if typ not in ['main','street']:continue
    intersects=[]
    for j in tree.query(line,predicate='dwithin',distance=3):
        n,k,d,l=streets[j]
        if i==j:continue
        for p in parts(l.intersection(line)):
            s=line.project(p);intersects.append(s)
        for p in [g.Point(l.coords[0]),g.Point(l.coords[-1])]:
            if p.distance(line)<3:intersects.append(line.project(p))
    intersects.sort()
    if typ=='main':
        for s in range(4,int(line.length-3),9):
            p=line.interpolate(s)
            if min((abs(s-b) for b in intersects),default=50)>9 and p.distance(rail)>6:
                strip('dash',substring(line,s,s+3.28),.105)
    # Keep pavements connected across minor side streets and provide marked
    # walking connections across the two traffic lanes, not a highway shortcut.
    prev=-50
    for s in intersects:
        if s<5 or s>line.length-6 or s-prev<18:continue
        prev=s
        for d in [-7.6,7.6]:
            at=s+d
            if at<2 or at>line.length-2:continue
            x,z,t=edge(line,at)
            if rail.distance(g.Point(x,z))<8:continue
            off=w*.5+(1.72 if typ=='main' else 1.04)*.55
            footwalk(g.LineString([along(line,at,-off),along(line,at,off)]))
            if d<0 or typ=='street':continue
            stripes.append([x,z,t,w])
    # Cast-iron covers follow the kerb on both sides. Never put them on
    # deck timbers or across rails; a slot, not a decal, catches the light.
    height=.033 if typ=='main' else .023
    for seq,s in enumerate(range(7,int(line.length),13)):
        pt=line.interpolate(s)
        if any(abs(s-v)<6 for v in intersects) or pt.distance(rail)<6 or pt.distance(streams)<8:continue
        t=edge(line,s)[2]
        item('grate',*along(line,s,(w/2-.417)*(-1 if seq%2 else 1)),t,height-.021)
        if seq%3==1:item('sewer',*along(line,s,-.977),t,height-.024)
    avoid=[(v-5.9,v+5.9) for v in intersects]
    for p in parts(line.intersection(rail)):
        s=line.project(p);avoid.append((s-6,s+6))
    at=0
    for u,v in sorted(avoid)+[(line.length,line.length)]:
        if u>at+.45:
            sub=substring(line,at,u)
            for side in [-1,1]:
                for p in parts(sub.offset_curve(side*(w/2-.127))):strip('edge',p,.091)
                for p in parts(sub.offset_curve(side*(w/2+.064))):strip('curb',p,.129)
        at=max(at,v)
# A 1.7 m pavement has a narrow inside edge beside the gutter. The two
# parallel lines let the walking graph pass a lamp without entering traffic.
for name,typ,w,line in streets:
    if typ not in ('main','street'):continue
    for side in [-1,1]:
        for path in parts(line.offset_curve(side*(w/2+.47),quad_segs=3)):footwalk(path)
# Join to the road at each end of a bridge, clear of parapets.
for kind,w,l in bridges:
    if kind=='rail':continue
    for s in [0,l.length]:
        footwalk(g.LineString([along(l,s,-w/2+.44),along(l,s,w/2-.44)]))
# The entrance paths actually meet the line into the tree-lined school drive.
# Split at the true intersections, including T-junctions where a narrow
# alley meets a wide highway without reaching the opposite pavement.
guide=[rounded(piece) for piece in parts(g.node(g.MultiLineString(guide))) if piece.length>.02]
# Ties, signs, and fence openings on the same measured centre as both trains.
for s in range(6,int(rail.length)-5,12):
    x,z,t=edge(rail,s)
    item('rail',x,z,t)
    if s%24==6 and min(abs(s-v) for v in crossings)>8:item('pylon',x,z,t)
for s in range(1,int(rail.length),2):
    if min(abs(s-v) for v in crossings)<6.06:continue
    x,z,t=edge(rail,s)
    for side in (-1,1):
        if side==1 and abs(s-station)<21:continue
        item('fence',*along(rail,s,side*3.14),t)
for _,x,z,t in rails:
    item('railwalk',x,z,t)
    for side in (-1,1):
        for q in (-1,1):
            item('signal',x+5.306*q*cos(t)+3.756*side*sin(t),z-5.306*q*sin(t)+3.756*side*cos(t),t+(pi if side<0 else 0))
# Road traffic runs on the left. Round the corners before sampling the arc
# table; no vehicle interpolates through the middle of a building or river.
def drive(segments):
    seq=[]
    for name,start,end in segments:
        line=roads[name]
        u,v=[line.project(g.Point(world(p))) for p in (start,end)]
        center=substring(line,u,v)
        side=center.offset_curve(-1.37)
        seq.append(side)
    route=[]
    for j,line in enumerate(seq):
        prev=seq[j-1];p=prev.interpolate(prev.length-4);q=line.interpolate(4)
        a,b=prev.coords[-1],line.coords[0]
        for k in range(12):
            f=k/12;e=1-f
            route.append([(p.coords[0][i]*e**3+3*a[i]*f*e*e+3*b[i]*e*f*f+q.coords[0][i]*f**3) for i in [0,1]])
        route.extend(substring(line,4,line.length-4).coords)
    arcs=[]
    for (x,z),(X,Z) in zip(route,route[1:]+route[:1]):
        d=hypot(X-x,Z-z)
        if d>.001:arcs.append([x,z,d,atan2(X-x,Z-z)])
    return arcs
A=(485,311);B=(1090,325);C=(923,515);D=(532,446);E=(868,676);F=(588,612)
# Only reserve intersections at which cars actually change roads.
# Locking every alley mouth lets oncoming cars hold two adjacent blocks
# against each other forever, even when they are on parallel lanes.
joins=[world(p) for p in (A,B,C,D,E,F)]
carways=[]
for ring in [[(A,'北麓旧道'),(B,'东麓道'),(C,'沿河旧街'),(D,'桥通')],
             [(D,'沿河旧街'),(C,'东麓道'),(E,'南岸道'),(F,'桥通')]]:
    steps=[(tag,p,q) for (p,tag),(q,_) in zip(ring,ring[1:]+ring[:1])]
    for route in [steps,[(n,b,a) for n,a,b in reversed(steps)]]:
        carways.append(drive(route))
# Keep the full width of the pedestrian apron. Restrict garden dressing
# using the nearest street, even on a corner with two frontages.
footprints=[l.buffer(w/2+(1.58 if t=='main' else 1 if t=='street' else .32),quad_segs=3) for n,t,w,l in streets]
roadIndex=g.STRtree(footprints)
yards=[]
for id,typ,x,z,t,w,d,_ in lots:
    p=g.Point(x,z)
    yards.append(round(p.distance(footprints[roadIndex.nearest(p)]),3))
# The circular park run, the three short excursions and the angles of the
# actual seats are measured here, not hand-keyed in the playback renderer.
def path_between(line,start,end,offset=0):
    n=max(1,math.ceil(abs(end-start)/1.72))
    return [[round(x,4) for x in along(line,start+(end-start)*j/n,offset)] for j in range(n+1)]
def towards(line,mark,extent,offset=0):
    a=line.project(g.Point(mark))
    return [mark]+path_between(line,a+math.copysign(1.4,extent),max(0,min(a+extent,line.length)),offset)
def at_mark(key,dx=0,dz=0):
    x,z=landmarks[key]
    return [round(x+dx,4),round(z+dz,4)]
trails={}
loop=roads['公园散步道']
spur=roads['喷泉小径']
junction=min(parts(loop.intersection(spur)),key=lambda p:p.y)
assert loop.is_ring and loop.distance(streams)>2
startLoop=loop.project(junction)
trails['loop']=rounded(substring(loop,startLoop,loop.length).segmentize(1.72))[:-1]+rounded(substring(loop,0,startLoop).segmentize(1.72))
trails['entry']=[at_mark('park')]+path_between(spur,spur.project(g.Point(landmarks['park']))-1.2,spur.project(junction))
quay=roads['南堤']
s=quay.project(g.Point(landmarks['river']))
trails['quay']=towards(quay,landmarks['river'],-51)
trails['benches']=[]
for d in [-34,-19,-42,-9,6]:
    x,z=along(quay,s+d,2.37)
    trails['benches'].append([round(x,4),round(z,4),round(edge(quay,s+d)[2]+pi,5)])
ducks=[[*along(quay,s+6+j*1.035,-17+.68*sin(j)),j] for j in range(4)]
assert all(mainRiver.contains(g.Point(x,z)) for x,z,_ in ducks)
trails['street']=towards(roads['北麓旧道'],at_mark('street',4.93,-3.775),-89,-4.84)
trails['commerce']=towards(roads['沿河旧街'],at_mark('commerce',6.86,3.97),38,4.24)
trails['residential']=towards(roads['桥通'],at_mark('residential'),-24,-4.51 if roads['桥通'].offset_curve(-4.51).distance(g.Point(at_mark('residential')))<3 else 4.51)
trails['leisure']=towards(roads['公园西口'],at_mark('leisure',6.47,2.84),17.7)
# Plant the margins in groups, not at every metre of an artificial grid.
mask=[l.buffer(w/2+(1.84 if t=='main' else 1.14 if t=='street' else .23),quad_segs=3) for n,t,w,l in streets]
mask.extend([lot([x,z],max(w,8.8)+1.6,max(d,8.2)+1.6,t) for id,typ,x,z,t,w,d,_ in lots])
mask.extend([rail.buffer(4),streams,district['campus'],district['square'],district['yard'],
    lot(landmarks['inaho'],48,38,.0)])
mask.extend([g.Point(p).buffer(3) for p in landmarks.values()])
mask.extend([g.Point(x,z).buffer(4.5) for x,z,t in trails['benches']])
mask.extend([g.LineString(p).buffer(2.67 if k in ('entry','loop') else 1.24) for k,p in trails.items() if k!='benches'])
x,z=landmarks['park']
mask.extend([lot([x,z+6],23,15,0),lot([x-8,z-6],19,14,0),*courts[:1],*courts[-2:]])
for b in P['buildings']:
    if 'door' in b:mask.append(g.LineString(pts([b['p'],b['door']])).buffer(1.69))
maskTree=g.STRtree(mask)
# Curved, irrigated strips use the same ridges as the printed map. Keep
# aprons, front doors, public paths, shrine access and the millrace dry.
fieldBeds=[]
for farm in P['farms']:
    ridges=[pts(path) for path in farm['ridges']]
    for k,(top,bottom) in enumerate(zip(ridges,ridges[1:])):
        strip0=g.Polygon(top+bottom[::-1]).buffer(0)
        margins=[mask[i] for i in maskTree.query(strip0,predicate='intersects')]
        usable=strip0.difference(g.union_all(margins)).buffer(-.32).buffer(.19).simplify(.054)
        if usable.area<8:continue
        # Stop the player at the narrow raised berm, not at an invisible
        # rectangle that can stick out across a hairpin bend.
        fieldBeds.append(usable);mask.append(usable)
        wet=farm['shade']=='rice'
        shape=('riceBed' if wet else 'dryBed')+str(k%2)
        surfaces.setdefault(shape,[]).extend(triangles(usable))
        for boundary in parts(usable.boundary):strip('bund',boundary,.19)
        for edgeIndex in range(1,6):
            f=edgeIndex/6
            trace=g.LineString([(x+(u-x)*f,z+(v-z)*f) for (x,z),(u,v) in zip(top,bottom)])
            for section in parts(trace.intersection(usable)):
                if section.geom_type=='LineString':strip('riceFurrow' if wet else 'dryFurrow',section,.094)
        # The same instanced sprouts used by the stall's demonstration bed.
        spine=g.LineString([(x*.5+u*.5,z*.5+v*.5) for (x,z),(u,v) in zip(top,bottom)])
        g.prepare(usable)
        span=math.dist(top[0],bottom[0])
        rows=max(1,int(span/3.26))
        for j in range(int(spine.length/4)):
            s=1.97+4*j
            t=edge(spine,s)[2]
            for i in range(rows):
                x,z=along(spine,s,(i-(rows-1)*.5)*3.26)
                if usable.covers(g.Point(x,z)) and usable.boundary.distance(g.Point(x,z))>1.39:
                    item('seedRows' if wet else 'wheatRows',x,z,t,.073)
maskTree=g.STRtree(mask)
waterMask=waterMask.union(g.union_all(fieldBeds))
print('Farmed',round(sum(b.area for b in fieldBeds)),'m²')
taken={}
def vacant(p,margin=1.1):
    l,m=p
    if len(maskTree.query(g.Point(l,m),predicate='dwithin',distance=margin)):return False
    i,j=int(l//7),int(m//7)
    for x in range(i-2,i+3):
        for z in range(j-2,j+3):
            for u,v,r in taken.get((x,z),[]):
                if hypot(l-u,m-v)<r+margin:return False
    taken.setdefault((i,j),[]).append((l,m,margin))
    return True
for name,typ,w,l in streets:
    if name=='校内通路':continue
    surface=w/2+dict(main=1.72,street=1.04,lane=.18,foot=.1)[typ]
    for s in range(8,int(l.length),23 if typ!='foot' else 31):
        p=along(l,s,R.choice([-1,1])*(surface+.74))
        if not reserve.covers(g.Point(p)) or not vacant(p,.32):continue
        t=edge(l,s)[2]
        item('lamp' if typ!='foot' else 'gardenPathLight',*p,t)
    for s in range(5,int(l.length),7):
        side=R.choice([-1,1])
        p=along(l,s,side*(surface+R.uniform(1.42,3.94)))
        if not reserve.covers(g.Point(p)) or not vacant(p,1.29):continue
        t=edge(l,s)[2]
        name0=R.choice(['tree1','tree0','tree3','tree2'] if typ!='foot' else ['tree0','tree3','tree1','willow'])
        if R.random()<.74:item(name0,*p,R.random()*6)
        else:item('hedge'+str(R.randrange(4)),*p,t)
        for u in [s-1.73,s+1.69]:
            q=along(l,u,side*(surface+.77))
            if vacant(q,.83):item(R.choice(['meadow0','meadow1','meadow2','hydrangea1','hydrangea3','hedge1']),*q,t)
    if typ in ('lane','main','street'):
        # Telephone wires are built between the neighbouring existing poles.
        pairs=[];last=None
        for s in range(6,int(l.length),29):
            p=along(l,s,-surface-.73)
            if not reserve.covers(g.Point(p)) or not vacant(p,.26):continue
            item('wirepole',*p,edge(l,s)[2])
            if last and math.dist(last,p)<39:pairs.append([last,p])
            last=p
        for p,q in pairs:ribbons.append(['wire',0,[p,q]])
# On the far kerb facing the left-hand approach, clear of the white lines.
for idx,(x,z,t,w) in enumerate(stripes):
    for side in [-1,1]:
        u,v=side*2.22,side*(w*.5+2.46)
        p=x+u*cos(t)+v*sin(t),z-u*sin(t)+v*cos(t)
        if reserve.covers(g.Point(p)) and vacant(p,.397):
            item('crosswalkSign',*p,t+side*pi/2,-.018)
    if idx%2==0:
        p=(x-2.77*cos(t)+(w*.5+2.96)*sin(t),z+2.77*sin(t)+(w*.5+2.96)*cos(t))
        if reserve.covers(g.Point(p)) and vacant(p,.65):item('poleMirror',*p,t-.71*pi,-.018)
# Tree roots follow the same north-up frame as the forest edge.
for k in range(10850):
    u,v=R.uniform(-168,1362),R.uniform(-102,999)
    dist=min(u-63,1125-u,v-107,765-v)
    p=world((u,v))
    if dist>0 and R.random()<.44:continue
    if not vacant(p,2.54):continue
    if dist<0:
        if not reserve.covers(g.Point(p)):item('hillTree'+str(R.randrange(6)),*p,R.random()*6)
        else:item('treeWood'+str(R.randrange(8)),*p,R.random()*6)
    elif min(v,860-v)<187 or u<319 or u>950:item('tree'+str(R.randrange(4)),*p,R.random()*6)
    elif R.random()<.35:item(R.choice(['tree0','tree1','tree3','citrus']),*p,R.random()*6)
# Taller cedars and broadleaves occupy the same seeded woodland as the
# printed atlas. Each one has a trunk, a collider and a distant silhouette.
for u,v,size,pine in P.pop('woods'):
    if size<3.43:continue
    p=world((u,v))
    if not vacant(p,1.51 if pine else 1.83):continue
    style=6+int(size>5.8) if pine else (3 if size>5.92 else 0)+R.randrange(3)
    item('treeWood'+str(style),*p,R.random()*6.283)
# Short local errands. A purposeful stop at both ends, no stepping on to
# a level crossing or wandering along the centre of the carriageway.
walks=[]
for name,ref,off,length in [
 ('沿河旧街',[502,451],3.83,30),('沿河旧街',[560,441],4.19,37),
 ('沿河旧街',[401,465],-3.59,44),('商店街里巷',[448,422],.74,31),
 ('公寓前巷',[527,266],-.73,54),('梅木坂',[563,238],1.08,53),
 ('南堤',[689,562],.33,49),('北麓旧道',[578,317],-4.21,43),
 ('南岸道',[644,601],-4.02,38),('站前广场',[568,406],.93,44),
 ('铁路花径',[728,388],.03,63)]:
    road=roads[name]
    s=road.project(g.Point(world(ref)))
    path=substring(road,max(0,s-length/2),min(road.length,s+length/2))
    walks.append(rounded(path.offset_curve(off).simplify(.12).segmentize(6)))
# Water, transit and lines needed at run time. The atlas is rendered from P.
hub=world(P['millHub'])
assert mill.contains(g.Point(hub))
data=dict(millHub=hub,walks=walks,trails=trails,ducks=ducks,yards=yards,frame=frame,landmarks=landmarks,lots=lots,domain=rounded(reserve.exterior),
          surface=surfaces,ribbons=ribbons,elements=elements,stripes=stripes,
          roads=[[n,t,w,rounded(l)] for n,t,w,l in streets],guide=guide,rail=railPath,railStops=rails,
          railOrigin=edge(rail,station),carways=carways,junctions=joins,
          bridges=[[k,w,rounded(l)] for k,w,l in bridges],brook=pts(P['millRace']),
          banks=[[h,rounded(poly.exterior)] for h,water in [(-2.48,mainRiver),(-.51,lake),(-.46,mill)] for poly in parts(water)],
          exclusion=[rounded(r) for poly in parts(waterMask) for r in [poly.exterior,*poly.interiors]])
for file,record in [('survey.json',data),('atlas.json',P)]:
    (out/file).write_text(json.dumps(record,ensure_ascii=False,separators=(',',':')),encoding='utf8')
print(len(streets),'streets,',len(lots),'parcels,',len(elements),'fixtures,',sum(map(len,surfaces.values())),'ground triangles')
