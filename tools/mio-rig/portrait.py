"""Replace three cut loops in the V1 skin with animatable lids and lips.
Loops are ordered edges of Mio_OriginalGeometry, NOT glTF vertex IDs.
"""
from math import cos, sin, tau

import bpy
import numpy as np

from pigments import CX, iris_uv, skin_uv, soft, swatch

EYES = {
    1: [18580,18581,18610,18609,18613,18608,20794,20793,20878,20902,
        20917,20989,21009,21017,19442,20122,20121,20108,20106,20105,
        19269,19257,19061,19058,19026,18778,18617,18615,18578],
    -1: [6301,6302,6303,6404,6403,6387,6308,7873,7872,7856,7642,
         7606,7662,7578,7567,5419,6953,6954,6945,6971,6970,5500,5491,
         5493,5536,6117,6151,6028,6290,6298],
}
LIPS = [5871,5872,18240,18241,18242,18282,18283,18285,18290,18487,
        18501,18502,18393,18498,18397,18387,18380,18323,18321,18301,
        5934,5932,5921,5927,5881,5877,5885,5884,5807,5851,5866]
FACE_KEYS = ["BlinkL","BlinkR","LookLeft","LookRight","LookUp","LookDown",
             "MouthA","MouthI","MouthU","MouthE","MouthO",
             "Smile","Tired","Sad","Surprise","Upset"]


class Portrait:
    def __init__(self):
        self.verts = []
        self.uv = []
        self.polys = []
        self.paint = []
        self.old = {}
        self.deltas = {k: {} for k in FACE_KEYS}

    def point(self, xyz, uv=None, moves=None):
        i = len(self.verts)
        self.verts.append(np.array(xyz))
        self.uv.append(skin_uv(xyz) if uv is None else uv)
        if moves:
            for name,d in moves.items():
                self.deltas[name][i] = np.array(d)
        return i

    def panel(self, ids, colour=None, front=True):
        # In Blender -Y is forward. These are open patches, not closed
        # solids; orient mirrored patches explicitly, including thin wings.
        ids = list(ids)
        if front:
            a = np.array([self.verts[i] for i in ids])
            if np.cross(a,np.roll(a,-1,axis=0)).sum(axis=0)[1]>0:
                ids.reverse()
        self.polys.append(ids)
        self.paint.append([swatch(colour) if colour else self.uv[i] for i in ids])

    def strip(self,a,b,colour=None,closed=True):
        for i in range(0 if closed else 1,len(a)):
            self.panel([a[i-1],a[i],b[i],b[i-1]],colour)

    def bridge(self, inner, refs, cx, cz, ratio):
        # Triangulate the annulus from a uniform loop to the irregular cut,
        # preserving the cut order even on the concave outer temples.
        outer = [self.old[j] for j in refs]
        def angles():
            x,_,z = np.array([self.verts[i] for i in outer]).T
            return np.unwrap(np.arctan2((z-cz)*ratio,x-cx))
        ph = angles()
        if ph[-1] < ph[0]:
            outer.reverse()
            ph = angles()
        ph = np.maximum.accumulate(ph)
        step = tau/len(inner)
        k = round(ph[0]/step)
        stop = k+len(inner)
        for j,a in enumerate(outer):
            b = outer[(j+1)%len(outer)]
            q = round(ph[j+1]/step) if j+1<len(outer) else stop
            mid = (k+q)//2
            for i in range(k,q):
                self.panel([inner[i%len(inner)],inner[(i+1)%len(inner)],a if i<mid else b])
            self.panel([a,b,inner[mid%len(inner)]])
            k = q

    def finish(self, rig, source, material):
        data = bpy.data.meshes.new("Mio • Lids & lips")
        data.from_pydata(self.verts, [], self.polys)
        data.materials.append(material)
        layer = data.uv_layers.new(name="UVMap")
        layer.uv.foreach_set("vector", np.concatenate(self.paint).astype(np.float32).ravel())
        for poly in data.polygons:
            poly.use_smooth = True
        face = bpy.data.objects.new("Mio_Face",data)
        bpy.context.collection.objects.link(face)
        face.parent = rig
        groups = {k: face.vertex_groups.new(name=k) for k in ("head","neck","chest")}
        orig = {dst:src for src,dst in self.old.items()}
        for i in range(len(data.vertices)):
            if i not in orig:
                groups["head"].add([i],1.,"REPLACE")
            else:
                # Copy the original jaw/neck gradient at the boundary.
                for entry in source.data.vertices[orig[i]].groups:
                    name = source.vertex_groups[entry.group].name
                    groups[name].add([i],entry.weight,"REPLACE")
        face.modifiers.new("Skin","ARMATURE").object = rig
        face.shape_key_add(name="Basis")
        for name,moves in self.deltas.items():
            key = face.shape_key_add(name=name, from_mix=False)
            key.value = 0
            for i,d in moves.items():
                key.data[i].co = self.verts[i] + d
        return face


def eye(p,s):
    n = 56
    x0,z0 = CX+s*.0458,1.301
    blink = "BlinkL" if s>0 else "BlinkR"

    def depth(u,z):
        return -.1187 + .0091*u + .0042*u*u - .173*z

    def lid(theta):
        u,h = s*cos(theta),sin(theta)
        arch = .0004*u
        edge = arch + (.01165 if h>=0 else .01305)*h*abs(h)**.20*(1-.058*u)
        sealed = arch - .0056*h*h
        delta = sealed - edge
        shifts = {
            blink: delta,
            "Smile": .0011*h*h + .095*delta,
            "Sad": (-.003*u-.0019)*h*h + .32*delta,
            "Tired": -.0028*h*h + .425*delta,
            "Surprise": .0015*h*h,
            "Upset": (.003*u-.0012)*h*h + .19*delta,
        }
        moves = {k: (0,-.173*dz,dz) for k,dz in shifts.items()}
        return u,h,edge,moves

    bottom,ridge,outer = [],[],[]
    for i in range(n):
        theta = tau*i/n
        u,h,z,moves = lid(theta)
        x = x0 + s*.0233*u
        y = depth(u,z)
        thick = .0016+.00185*u+.003*abs(h) if h>=0 else .00028+.0015*max(0,u)**9
        thick = max(thick,.00014)
        a = np.array([x,y,z0+z])
        width = np.array([s*u*.82,-.39,h])*thick
        bottom.append(p.point(a,moves=moves))
        ridge.append(p.point(a+width*.67, moves=moves))
        outer.append(p.point(a+width, moves=moves))
    for j in range(n):
        u,h = s*cos(tau*(j-.5)/n),sin(tau*(j-.5)/n)
        deep = "lash" if h>=0 or u>.74 else "lower"
        p.panel([bottom[j-1],bottom[j],ridge[j],ridge[j-1]],deep)
        p.panel([ridge[j-1],ridge[j],outer[j],outer[j-1]],"root" if deep=="lash" else "lower")
    p.bridge(outer,EYES[s],x0,z0,1.36)

    # A separate, fine lid crease follows the curved upper edge.
    low, high = [], []
    for theta in np.linspace(.65,2.7,19):
        u,h,z,moves = lid(theta)
        lift = .0068*h + .0016
        xyz = np.array((x0+s*.024*u,depth(u,z+lift)-.0046,z0+z+lift))
        width = .00047*sin((theta-.64)*1.5)
        low.append(p.point(xyz,moves=moves))
        high.append(p.point(xyz+[0,0,width],moves=moves))
    p.strip(low,high,"crease",False)

    for k,width,rise in [(2,.0056,.0013),(5,.0048,.0022),(8,.0031,.0026)]:
        j = k if s>0 else n//2-k
        a,b = (ridge[j-s],outer[j+s]) if k==2 else (ridge[j],outer[j+s])
        tip = p.verts[outer[j]] + [s*width,-.0010,rise]
        end = p.point(tip,moves=lid(tau*j/n)[3])
        p.panel([a,b,end],"lash")

    # Tiny lower-lid glints follow the eyelid during blinks, broadening
    # into a wet meniscus only for sadness.
    for u0,rx,rz in ((.61,.0023,.00065),(.44,.00078,.00048)):
        theta = -np.arccos(u0*s)
        u,h,z,moves = lid(theta)
        center = np.array((x0+s*.0233*u,depth(u,z)-.001,z0+z-.00031))
        rim = []
        for j in range(14):
            x = rx*cos(j*tau/14)
            dr = np.array((s*x, .46*x, .46*x+rz*sin(j*tau/14)))
            shifts = dict(moves,Sad=moves["Sad"]+.8*dr)
            rim.append(p.point(center+.2*dr,(.53,.53),shifts))
        p.panel(rim)

    # Sclera and iris follow the same shallow concave depth field; each iris
    # travels along the socket, behind the lids, without shifting the whites.
    rows = []
    for h in (-.019,-.007,0,.021):
        row = []
        for u in np.linspace(-1.23,1.23,23):
            turn = .087*max(0,u-.92)**2 + 2*max(0,u-.62)*max(0,-h-.007)
            xyz = (x0+s*.0233*u, depth(u,h)+.0058+turn, z0+h)
            row.append(p.point(xyz,uv=(.53,.622+h*4.5)))
        if rows:
            p.strip(rows[-1],row, closed=False)
        rows.append(row)

    def iris_point(u,h):
        x = .01555*u - s*.0021
        z = .01575*h
        def location(dx,dz):
            return np.array((x0+x+dx,depth(s*(x+dx)/.0233,z+dz)+.0034,z0+z+dz))
        base = location(0,0)
        shifts = {"LookLeft":(.0064,0), "LookRight":(-.0064,0),
                  "LookUp":(0,.0047), "LookDown":(0,-.0048),
                  "Upset":(.004,-.001), "Sad":(-.0025,-.0047), "Tired":(0,-.0036)}
        return p.point(base, iris_uv(s,u,h),{k:location(*d)-base for k,d in shifts.items()})
    center = iris_point(0,0)
    prev = None
    for radius in (.42,.77,1):
        ring = [iris_point(radius*cos(tau*j/n),radius*sin(tau*j/n)) for j in range(n)]
        if prev:
            p.strip(prev,ring)
        else:
            for j in range(n):
                p.panel([center,ring[j-1],ring[j]])
        prev = ring

    # Thin brows can lower in front of the forehead plane, under the fringe.
    low,high = [],[]
    for t in np.linspace(.005,.995,28):
        x = .020+.053*t
        z = 1.3338 + .0046*sin(t*tau*.5) - .006*t
        y = -.149 + .03*t + .004*t*t
        shifts = {"Smile":.0034-.001*t, "Tired":-.0064, "Sad":.011-.018*t,
                  "Surprise":.0095+.002*sin(t*tau*.5), "Upset":-.013+.018*t}
        moves = {k:(-.002*s*(1-t) if k in ('Sad','Upset') else 0,
                    -.59*dz,dz) for k,dz in shifts.items()}
        thickness = .0025*(1-.45*t)*sin(t*tau*.5)**.43
        for ring,sign in ((low,-1),(high,1)):
            ring.append(p.point((CX+s*x,y,z+sign*thickness*.5),moves=moves))
    p.strip(low,high,"brow",False)


# Half-width change, opening, curvature and vertical displacement in millimetres.
MOUTH = {
    "MouthA": (.7,6.9,0,0), "MouthI": (1.25,1.9,0,0),
    "MouthU": (-3.35,2.7,0,.14), "MouthE": (1.,4.4,0,0),
    "MouthO": (-3.9,5.1,0,0), "Smile": (0,0,2.15,.15),
    "Tired": (-.95,.35,-.57,-.42), "Sad": (-.9,0,-1.32,-.15),
    "Surprise": (-2.15,3.6,0,0), "Upset": (-1.1,0,-1.22,.28),
}


def lips(p):
    n = 48
    z0 = 1.24145
    inside,rim,outer = [],[],[]

    def shape(x,h):
        dz = .00011*h + .00014*x*x
        xyz = np.array((CX+.01025*x, -.1237+.0016*x*x-.60*dz, z0+dz))
        moves = {}
        for key,(width,opening,curve,height) in MOUTH.items():
            dx = width*.001*x
            lift = curve*x*x + height + opening*(.5*h-.115)
            if key=='Upset':
                lift += x*.3
            lift *= .001
            moves[key] = (dx, .36*x*dx - .6*lift, lift)
        return xyz,moves

    # A softly coloured, recessed cavity. Concentric
    # rings bend with the smile instead of spanning it as a straight fan.
    center,moves = shape(0,0)
    tip = p.point(center + [0,.004,0],(.25,.125),moves)
    for radius in (.35,.7,1.):
        inner = []
        for j in range(n):
            x,h = radius*cos(tau*j/n),radius*sin(tau*j/n)
            base,moves = shape(x,h)
            xyz = base + [0,.004*(1-radius*radius),0]
            inner.append(p.point(xyz, (.25+.212*x,.125+.109*h),moves))
        if inside:
            p.strip(inside,inner)
        else:
            for j in range(n):
                p.panel([tip,inner[j-1],inner[j]])
        inside = inner
    for j in range(n):
        x,h = cos(tau*j/n),sin(tau*j/n)
        base,moves = shape(x,h)
        rim.append(p.point(base+[x*.00035,-.00008,h*.00037],moves=moves))
        outer.append(p.point(base+[x*.0015,.00048*x*x-.00114*h,h*.0019],moves=moves))
    p.strip(inside,rim,"lip")
    p.strip(rim,outer)
    p.bridge(outer,LIPS,CX,z0,1.8)


def model(rig,obj,v,edges,parts,components,material):
    patch = parts[1]
    x,y,z = v[patch].T
    # Follow only the connected lower face, not the locks in front of it.
    # Move shared seam vertices before splitting the portrait from the head.
    jaw = components(edges,patch[(y<-.043)&(z>1.201)&(z<1.294)&(abs(x-CX)<.10)])[0]
    assert set(LIPS).issubset(jaw)
    dx,depth,height = (v[jaw] - (CX,0,0)).T
    taper = soft(1.211,1.236,height) * soft(1.294,1.247,height)
    taper *= soft(.016,.053,abs(dx)) * soft(-.043,-.077,depth)
    v[jaw,0] -= .0028*np.sign(dx)*taper
    for i in jaw[taper>0]:
        obj.data.vertices[int(i)].co.x = v[i,0]
    skin = set(components(edges,patch[(y<-.072)&(z>1.20)&(z<1.410)])[0])
    discard = set()
    for ring,size in ((EYES[1],555),(EYES[-1],555),(LIPS,238)):
        inner = components(edges,np.setdiff1d(patch,ring))[1]
        assert len(inner)==size
        discard.update(inner)
    for sidepiece in (12,13,14,15,16,17,26,27,30,31,32,33):
        discard.update(parts[sidepiece])
    p = Portrait()
    removed = []
    for poly in obj.data.polygons:
        refs = list(poly.vertices)
        if discard.intersection(refs):
            removed.append(poly.index)
        elif skin.issuperset(refs):
            for i in refs:
                if i not in p.old:
                    p.old[i] = p.point(v[i])
            p.panel([p.old[j] for j in refs],front=False)
            removed.append(poly.index)
    for side in (1,-1):
        eye(p,side)
    lips(p)
    p.finish(rig,obj,material)
    return removed
