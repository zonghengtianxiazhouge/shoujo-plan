"""Stepping stones and the two grass courts at the bend. Coordinates use the door frames."""
from math import cos, sin, tau
from random import Random

import cv2
import numpy as np
import shapely as sg
from PIL import Image

from finishes import encode
from mesh import Y, tint

# Each step is set out separately. A shallow turn follows the edge of the
# hydrangea beds and opens onto the existing street paving, not the driveway.
# u,v along the house, bearing in the court, radii across the two axes.
STEPS = (
    (4.39, 1.182, .81, .211, .302, 'b2aea1'),
    (4.88, 1.493, .28, .222, .247, '9a9b94'),
    (5.45, 1.564,-.14, .259, .314, 'b5b3a8'),
    (6.02, 1.486, .12, .210, .271, 'a19f98'),
    (6.39, 1.879, .91, .212, .253, 'b1aaa0'),
    (6.54, 2.34, 1.49, .179, .241, '959995'),
    (6.74, 2.733,1.24, .168, .284, 'b9b2a3'),
)

# The two borders have different uses. The first passes around the service
# corner and takes some foot traffic. The opposite one is a dry drip edge.
SEVEN = (
    (1.02,2.06), (1.67,2.18), (2.11,2.23), (2.84,2.13), (3.55,2.15),
    (4.08,1.96), (4.49,1.57), (4.94,1.21), (5.37,1.02), (5.91,.73),
    (6.164,-.12), (6.69,-1.27), (6.64,-2.22), (6.16,-2.93),
    (6.09,-3.71), (6.29,-4.58), (6.19,-5.44), (5.61,-6.30),
    (5.32,-7.14), (5.23,-7.98),
)
TEN = (
    (-4.78,2.47),(-5.19,2.20),(-5.41,1.53),(-5.92,.87),(-6.33,.40),
    (-6.46,-.67),(-6.73,-1.76),(-7.39,-2.59),(-7.63,-3.01),
    (-7.24,-3.54),(-6.26,-3.91),(-5.73,-4.51),(-5.49,-5.73),(-5.36,-6.50),
)


def world(f, u, v):
    x,_,z = f(u,0,v)
    return x,z


def soften(points, weight=.225):
    """Trim corners without rounding the entire flag into an ellipse."""
    return [((1-t)*a+t*b,(1-t)*u+t*v) for (a,u),(b,v)
            in zip(points,points[1:]+points[:1]) for t in (weight,1-weight)]


def flags(m,frame):
    rng = Random(73215)
    outlines = []
    for j,(u,v,angle,radius,width,color) in enumerate(STEPS):
        base = []
        n = (7,6,8,7,6,8,7)[j]
        phase = rng.uniform(-.22,.22)
        for k in range(n):
            a = tau*k/n+phase+rng.uniform(-.107,.107)
            # Superelliptic blocks split across the grain, minus one corner.
            x,z = cos(a),sin(a)
            d = (abs(x)**3+abs(z)**3)**(-1/3)
            d *= rng.uniform(.91,1.016) if k!=j%n else .798
            p,q = radius*d*x,width*d*z
            base.append(world(frame,u+p*cos(angle)-q*sin(angle),v+p*sin(angle)+q*cos(angle)))
        base = soften(soften(base,.178),.206)
        cx,cz = world(frame,u,v)
        crown = rng.uniform(.012,.016)
        rings = [[],[],[],[]]
        for i,(x,z) in enumerate(base):
            ex,ez = x-cx,z-cz
            chip = rng.uniform(.04,.091) if i%8 else rng.uniform(.10,.164)
            for ring,r,h in zip(rings,(.96,1.015,1.,1.-chip),
                                (-.016,.0004,crown*.55,crown-.0016)):
                y = h + rng.uniform(-.0013,.0012) + .0021*ex
                ring.append((cx+r*ex,y,cz+r*ez))
        # An oxidised lip on the broken edge and a paler rubbed walking face.
        for i in range(len(base)):
            a,b = rings[1][i-1],rings[1][i]
            outward = (b[2]-a[2],0,a[0]-b[0])
            for k,(r,s) in enumerate(zip(rings,rings[1:])):
                verts=(r[i-1],r[i],s[i],s[i-1])
                shade=(.29,.49,.81,.97)
                # Unroll the side bevels so the microrelief follows the grain.
                uv=[((x+.37*y)/.913,(z-.71*y)/.913) for x,y,z in verts]
                m.stones.face(verts,tint(color,rng.uniform(.91,1.053)),outward,uv,
                              shades=[shade[k],shade[k],shade[k+1],shade[k+1]])
            face=((cx,crown,cz),rings[-1][i-1],rings[-1][i])
            m.stones.face(face,color,Y,[(x/.913,z/.913) for x,_,z in face],
                          shades=(1.052,.97,.97))
        outlines.append([(x,z) for x,_,z in rings[1]])
    return outlines


def granite():
    """Granular, cut stone with faint cleft seams and mica, on a periodic tile."""
    n=512
    gen=np.random.default_rng(3467)
    coords=np.arange(n,dtype='f')/n
    x,z=np.meshgrid(coords,coords)
    def noise(w,d):
        data=gen.standard_normal((d,w),dtype='f')
        return cv2.remap(data,x*w,z*d,cv2.INTER_CUBIC,borderMode=cv2.BORDER_WRAP)
    light=noise(5,4)*5.5+noise(25,28)*3.2
    grit=noise(183,244)
    pits=np.maximum(0.,-grit-.77)
    split=np.abs(np.sin(tau*(x*2+z*3+noise(4,4)*.052+noise(42,32)*.008)))
    seam=np.maximum(0.,1.-split*15.)
    value=221.+light+grit*8.6+noise(512,512)*8.4-pits*22.-seam*15.
    warm=noise(8,7)*2.8
    albedo=np.dstack([value+warm,value,value-warm])
    return encode('Split granite',Image.fromarray(np.uint8(np.clip(albedo,0,255))))


def garden_patch(grid,selected,frame,style,maps,outlines):
    """Bake just the affected cells. Keep the original opaque triangles intact.

    Sample their UVs and linear vertex colours at texel centres, so an irregular
    earthen path or moss fringe needs no transparent sheet above the lawn.
    """
    cells_per_side=40
    pad=10
    x0,x1,z0,z1=map(int,selected)
    ny,nx=grid.shape[:2]
    sx=(grid[0,-1,0]-grid[0,0,0])/(nx-1)
    sz=(grid[-1,0,2]-grid[0,0,2])/(ny-1)
    step=cells_per_side
    w,h=2*pad+step*(x1-x0),2*pad+step*(z1-z0)
    iy,ix=np.mgrid[:h,:w].astype('f')
    gx=x0+(ix+.5-pad)/step
    gz=z0+(iy+.5-pad)/step
    x=grid[0,0,0].item()+sx.item()*gx
    z=grid[0,0,2].item()+sz.item()*gz
    px=step/sx.item()
    ox=grid[z0,x0,0]
    oz=grid[z0,x0,2]
    def image_coords(points):
        return np.int32(np.round([((a-ox)*step/sx+pad-.5,(b-oz)*step/sz+pad-.5)
                                  for a,b in points]))
    def distance(points,closed=False):
        stencil=np.ones((h,w),dtype='u1')
        points=image_coords(points)
        if closed:
            cv2.fillPoly(stencil,[points],0)
        else:
            cv2.polylines(stencil,[points],False,0,1)
        return cv2.distanceTransform(stencil,cv2.DIST_L2,5)/px

    def smooth(a,b,val):
        t=np.clip((val-a)/(b-a),0.,1.)
        return t*t*(3.-2.*t)

    def local(points):
        return [world(frame,u,v) for u,v in points]

    def curve(points):
        # Chaikin with open ends, so that a contour never crosses the station.
        a=points
        for _ in range(3): a=[a[0]]+soften(a)[:-2]+[a[-1]]
        return local(a)

    gen=np.random.default_rng(610+style)
    def noise(k):
        r=gen.standard_normal((max(3,h//k),max(3,w//k)),dtype='f')
        return cv2.resize(r,(w,h),interpolation=cv2.INTER_CUBIC)

    def sample(image,u,v):
        return cv2.remap(image,u*image.shape[1]-.5,v*image.shape[0]-.5,cv2.INTER_LINEAR,
                         borderMode=cv2.BORDER_WRAP).astype('f')

    def mix(a,b,f):
        return a+(b-a)*f[...,None]

    # Let both soils feather into the original texture before any patch boundary.
    inset=np.minimum(np.minimum(ix,w-ix),np.minimum(iy,h-iy))-pad
    blend=smooth(.015,.52,inset/px)
    broad=noise(71)
    fine=noise(15)
    flecks=noise(4)
    grit=noise(1)
    curve_pts=SEVEN if style==7 else TEN
    d=distance(curve(curve_pts))
    border=d+.029*fine+.015*flecks+.009*grit+.029*broad
    end=np.minimum(distance(local([curve_pts[0],curve_pts[0]])),
                   distance(local([curve_pts[-1],curve_pts[-1]])))
    # Gravel disperses into moss at both ends, around the old flower clusters.
    tail=smooth(.0,.82,end)
    mass=smooth(.35,.038,border)*(.41+.59*tail)
    stone=smooth(.178,.053,border)*(.44+.56*tail)
    moss=smooth(.55,.06,d+.09*fine+.076*broad)*(1.-stone*.7)
    scuff=.13*mass
    shade=np.ones_like(x)
    if style==7:
        route=[(4.36,.87)]+[(a,b) for a,b,*_ in STEPS]+[(6.795,3.03)]
        travel=distance(curve(route))
        scuff=smooth(.548,.147,travel+.06*broad+.024*fine+.01*grit)
        stone=np.maximum(stone*(1.-.85*scuff),scuff*.154)
        mass=np.maximum(mass,scuff)
        # The worn shortcut survives as a softer meandering trace beyond the stones.
        worn=distance(curve([(6.68,1.97),(6.94,.92),(7.478,-.15),(7.45,-2.21),
                             (7.151,-4.25),(7.55,-5.17),(7.035,-6.88)]))
        scuff=np.maximum(scuff,.37*smooth(.795,.066,worn+.072*fine+.102*broad))
        mask=np.ones((h,w),dtype='u1')
        for rim in outlines:cv2.fillPoly(mask,[image_coords(rim)],0)
        around=cv2.distanceTransform(mask,cv2.DIST_L2,5)/px
        shade*=1.-.21*np.exp(-around*39.)
        moss=np.maximum(moss,smooth(.163,.023,around+.039*fine+.014*grit)*.57)
    else:
        # A narrow rain shadow under the west-facing eaves. The open ground
        # beyond the tenanted frontage stays free of a second footpath.
        stone*=.74
        mass*=.82
    # Keep the surveyed paths and masks at their authored scale. Sample the
    # actual blade and aggregate textures at 220 texels per metre in strips.
    # The separate roughness map distinguishes waxy blades, dried litter,
    # bare compacted earth and porous, washed aggregate.
    out_step,out_pad=66,17
    width=2*out_pad+out_step*(x1-x0)
    height=2*out_pad+out_step*(z1-z0)
    out=np.empty((height,width,3),dtype='u1')
    normals=np.empty_like(out)
    optical=np.empty((height,width),dtype='u1')
    soil=np.maximum(scuff*.91,mass*.79)
    # Occlusion here is the few centimetres beneath each stone. The
    # lighting pass supplies the shadow of the house and nearby plants.
    shade*=1.-.064*mass-.035*stone
    masks=np.dstack([blend,soil,moss,stone,shade,broad,fine])
    del ix,iy,gx,gz,x,z,blend,soil,stone,mass,moss,shade,broad,fine,grit,flecks
    data=grid[:,:,6:11].astype('f')
    source,relief=maps[True]
    chips,rough=maps[False]

    def prefilter(tile):
        border=cv2.copyMakeBorder(tile,3,3,3,3,cv2.BORDER_WRAP)
        return cv2.GaussianBlur(border,(7,7),.91)[3:-3,3:-3]
    source,relief,sheen=map(prefilter,(source,relief,maps['cuticle']))
    def raw(a):
        return np.clip(np.rint(a),0,255).astype('u1')
    for start in range(0,height,112):
        rows=slice(start,min(start+112,height))
        iy,ix=np.mgrid[rows,:width].astype('f')
        gx=(ix+.5-out_pad)/out_step
        gz=(iy+.5-out_pad)/out_step
        fields=cv2.remap(masks,gx*step+pad-.5,gz*step+pad-.5,cv2.INTER_LINEAR,
                         borderMode=cv2.BORDER_REPLICATE)
        blend,soil,moss,stone,shade,broad,fine=np.moveaxis(fields,2,0)
        x,z=gx*sx.item()+ox.item(),gz*sz.item()+oz.item()
        gx+=x0
        gz+=z0
        # Barycentric interpolation across the exact diagonal of each face.
        a,b=gx.astype('i'),gz.astype('i')
        s,t=gx-a.astype('f'),gz-b.astype('f')
        lower=s+t>1.
        sampled=(data[b+lower,a+lower]*np.abs(1.-s-t)[...,None]+
                 data[b,a+1]*np.minimum(s,1.-t)[...,None]+
                 data[b+1,a]*np.minimum(t,1.-s)[...,None])
        u,v=sampled[:,:,0],sampled[:,:,1]
        tint=np.maximum(.001,sampled[:,:,2:])**(1/2.4)
        lawn=(sample(source,u,v)+14.025)*tint-14.025
        leaf_n=sample(relief,u,v)
        wax=sample(sheen,u,v)
        gravel=sample(chips,x/2.36,z/2.36)
        stones_n=sample(rough,x/2.36,z/2.36)
        field=lawn*(.985+.025*broad+.017*fine)[...,None]
        # A fine soil bed survives below the shortcut and scattered stones.
        # Distinguish the ochre compacted centre from the dry grass margin.
        grain=sample(chips,(x+.11*z)/1.13,(z-.11*x)/1.13)[:,:,1]-198.
        earth=np.array([153.,131.,99.],dtype='f')+(4*broad+4*fine+.24*grain)[...,None]
        field=mix(field,earth,soil)
        margin=moss*(1.-soil)*.42
        felt=field*np.array([1.07,.972,.905],dtype='f')
        field=mix(field,felt,margin)
        pebble=gravel*np.array([.869,.803,.693],dtype='f')
        field=mix(field,pebble,stone*.91)
        out[rows]=raw(mix(lawn,field*shade[...,None],blend))
        mineral=blend*np.minimum(1.,.91*stone+.46*soil)
        normals[rows]=raw(mix(leaf_n,stones_n,mineral))
        earth_r=205.+6.*fine+26.*stone+.16*grain
        optical[rows]=raw(wax+(earth_r-wax)*np.maximum(soil,stone)*blend)
    return out,normals,optical,out_pad,out_step


def mulch_reserve(beds):
    patches=[]
    for x,z,rx,rz,a,_ in beds:
        if not -215.<x<-200.:continue
        n=max(19,int(11*(rx+rz)))
        points=[]
        for j in range(n):
            t=tau*j/n
            r=1.14*(1.+.127*sin(3*t)+.065*cos(5*t)+.041*sin(8*t))
            u,v=rx*r*cos(t),rz*r*sin(t)
            points.append((x+cos(a)*u+sin(a)*v,z-sin(a)*u+cos(a)*v))
        patches.append(sg.Polygon(points))
    return sg.union_all(patches)


def gravel(m,grid,frame,style,no_go):
    """Scattered little half-buried stones. Height follows the original sod."""
    rng=Random(493+style)
    line=SEVEN if style==7 else TEN
    for _ in range(3):line=[line[0]]+soften(line)[:-2]+[line[-1]]
    border=sg.LineString(line)
    low=grid[0,0,:3]
    dx=grid[0,1,0]-low[0]
    dz=grid[1,0,2]-low[2]
    centers=[]
    for _ in range(220 if style==7 else 134):
        pt=border.interpolate(rng.uniform(.27,border.length-.27))
        u=pt.x+rng.gauss(0,.067)
        v=pt.y+rng.gauss(0,.074)
        if style==7:
            if u<3.81 and v<2.012:continue
            if u<5.12 and v<.938:continue
        elif u> -5.16 and v<.947:continue
        x,z=world(frame,u,v)
        t=sg.Point(x,z)
        r=.012+.048*rng.random()**2
        if no_go.distance(t)<r+.037:continue
        if any((X-x)**2+(Z-z)**2<(R+r)**2 for X,Z,R in centers):continue
        centers.append((x,z,r))
        a=(x-low[0])/dx
        b=(z-low[2])/dz
        i,j=int(a),int(b)
        s=a-i;v=b-j
        p=grid[j:j+2,i:i+2,1]
        # Diagonal runs from vertex (0,1) to (1,0) on every original cell.
        if s+v<=1:y=p[0,0]*(1-s-v)+p[0,1]*s+p[1,0]*v
        else:y=p[1,1]*(s+v-1)+p[0,1]*(1-v)+p[1,0]*(1-s)
        turn=rng.uniform(-.37,.37)
        cap=(x+.13*r,y+r*.28,z-.09*r)
        tone=rng.choice(('716d5e','afa690','898372','b2ad9c','9a9383','8c8b79'))
        body=[(x+cos(turn+tau*k/6)*r,y-.004,z+sin(turn+tau*k/6)*r*.68) for k in range(6)]
        for k in range(6):
            m.trim.face([body[k-1],body[k],cap],tone,Y,shades=(.54,.61,.98))


def courts(m,grid,faces,nx,houses,sources,road,beds):
    """Reassign opaque cells to one small pair of texture maps, with no overlays."""
    m.stones=m.batch('GardenLawnStone',.93,0,{**m.cast.maps,'baseColor':granite()},.83)
    frame=houses['house7'][0]
    rims=flags(m,frame)
    blocked=mulch_reserve(beds)
    stone_area=sg.MultiPolygon([sg.Polygon(rim) for rim in rims])
    assert stone_area.is_valid and blocked.disjoint(stone_area)
    assert stone_area.distance(road)>.971
    blocked=sg.union_all((blocked,road.buffer(1.094),stone_area))
    source=grid.reshape(-1,nx,12)
    xs,zs=source[0,:,0],source[:,0,2]
    center=grid[faces,:][:,:,[0,2]].mean(1)
    cells=[]
    remaining=np.ones(len(faces),dtype=bool)
    for style,limits in ((7,(-210.54,-201.27,-156.85,-143.31)),
                         (10,(-212.58,-204.41,-171.17,-161.27))):
        x0,x1,z0,z1=limits
        i0,i1=np.searchsorted(xs,(x0,x1))
        j0,j1=np.searchsorted(zs,(z0,z1))
        mask=(center[:,0]>xs[i0])&(center[:,0]<xs[i1])&(center[:,1]>zs[j0])&(center[:,1]<zs[j1])
        remaining&=~mask
        frame=houses['house'+str(style)][0]
        color,normals,wear,pad,step=garden_patch(source,(i0,i1,j0,j1),frame,style,sources,rims)
        gravel(m,source,frame,style,blocked)
        ids,idx=np.unique(faces[mask].ravel(),return_inverse=True)
        vertices=grid[ids].copy()
        vertices[:,6]=pad+step*(ids%nx-i0)
        vertices[:,7]=pad+step*(ids//nx-j0)
        vertices[:,8:11]=1.
        cells.append((color,normals,wear,vertices,idx))
    # Give each island a gutter in addition to its baked feather. Continue
    # the shorter court all the way down: its lowest UVs otherwise fetch black
    # from the unused rectangle at oblique angles and in coarse mip levels.
    gutter=14
    width=sum(c.shape[1]+2*gutter for c,*_ in cells)
    height=max(c.shape[0] for c,*_ in cells)+2*gutter
    color=np.empty((height,width,3),dtype='u1')
    normals=np.empty_like(color)
    wear=np.empty((height,width),dtype='u1')
    base=offset=0
    pts=[];idx=[]
    for c,n,r,v,i in cells:
        h=c.shape[0]
        w=c.shape[1]+2*gutter
        for atlas,tile in ((color,c),(normals,n),(wear,r)):
            atlas[:,offset:offset+w]=cv2.copyMakeBorder(
                tile,gutter,height-gutter-h,gutter,gutter,cv2.BORDER_REPLICATE)
        v[:,6]=(v[:,6]+offset+gutter)/width
        v[:,7]=(v[:,7]+gutter)/height
        pts.append(v)
        idx.append(i+base)
        base+=len(v)
        offset+=w
    ground=m.batch('GardenLawnCourt',.94,0,{
        'baseColor':encode('Two courts',Image.fromarray(color)),
        'normal':encode('Worn gravel',Image.fromarray(normals)),
        'metallicRoughness':encode('Turf and track wear',Image.fromarray(wear))},.69)
    ground.v=np.vstack(pts)
    ground.f=np.concatenate(idx).tolist()
    assert 3*np.count_nonzero(~remaining)==len(ground.f)
    return faces[remaining]
