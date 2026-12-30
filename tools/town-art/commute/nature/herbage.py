"""Leaf-space pigment, cuticle normal and roughness. UV runs from the sheath
to the tip and is independent of the instance's world-space heading.
"""
import numpy as np
from PIL import Image

UP = np.array([0., 0., 1.])


def cuticle(asset, name):
    # Raised midrib, flattened lamina and a slow change to a drier apex.
    # Keep the albedo subtle. The canopy's tone and exposure are vertex data.
    t, x = np.mgrid[1.:0.:512j, -1.:1.:192j]
    rib = np.exp(-((x-.023*np.sin(5.*t))/.114)**2)
    border = np.exp(-((np.abs(x)-.91)/.104)**2)
    channel = np.exp(-((np.abs(x)-.31)/.13)**2)
    stria = np.cos((x+.07*t)*19.)*(1.-np.abs(x))
    luma = 1.+.044*rib+.017*border-.025*channel+.008*stria
    dry = t**5*(.82+.18*x)
    pigment = luma[:,:,None]*[235.,244.,237.] + dry[:,:,None]*[14.,3.,-29.]
    bevel = .006*stria + .032*rib - .008*channel + .082*x*x
    dy, dx = np.gradient(bevel, 1./511., 2./191.)
    normals = np.stack([-dx, -dy*.04, np.ones_like(t)], 2)
    normals /= np.linalg.norm(normals, axis=2, keepdims=True)
    frost = 255.*(.77+.104*(1.-t)**2-.087*rib-.025*border+.086*dry)

    def layer(key, data):
        image = Image.fromarray(np.clip(data+.5,0.,255.).astype('u1'))
        return asset.texture('Fescue-'+key, bitmap=image, quality=96)

    mat = asset.material(name, layer('cuticle',pigment), layer('normal',127.5*(normals+1.)),
                         strength=.57, rough=1.)
    pbr = asset.doc['materials'][mat]['pbrMetallicRoughness']
    pbr['metallicRoughnessTexture'] = layer('roughness',frost)
    return mat


def strip(g, left, right, t, colors, tip=None):
    """Bilateral profile with either a cut end or a true terminal point."""
    pts, uv, shades = [], [], []
    for l,r,v,hue in zip(left,right,t,colors):
        pts.extend([l,r])
        uv.extend([(.013,v),(.987,v)])
        shades.extend([hue*[.964,.984,.985], hue])
    if tip is not None:
        pts.append(tip)
        uv.append((.5,.993))
        shades.append(colors[-1]*[1.12,1.038,.945])
    faces = [(k,k+2,k+1) if k%2==0 else (k,k+1,k+2) for k in range(len(pts)-2)]
    g.add(pts,faces,shades,uv)


def sickle(g, root, heading, reach, rise, width, arch, bend, roll, color, lawn=False):
    axis = np.array([np.cos(heading), np.sin(heading), 0.])
    side = np.array([-axis[1],axis[0],0.])
    if lawn:
        t, w = np.array([.006,.36,.715,.991]), np.array([.59,1.,.88,.47])
    else:
        t, w = np.array([.006,.225,.49,.705,.89]), np.array([.62,.935,1.,.787,.46])
    middle = root + np.outer(reach*t*(.25+.75*t),axis) + np.outer(reach*bend*t*t,side)
    middle += np.outer(rise*t+4.*t*(1.-t)*arch, UP)
    # Gently roll around the growing blade. Rotating in the ground plane
    # alone would give steep and hanging blades the same flat cross section.
    pitch = np.arctan2(rise+4.*(1.-2.*t)*arch,reach*(.25+1.5*t))
    normal = np.outer(np.cos(pitch),UP)-np.outer(np.sin(pitch),axis)
    twist = roll*(1.28*t-.35)
    span = width*w[:,None]*(np.outer(np.cos(twist),side)+normal*np.sin(twist[:,None]))
    light = .567 + .74*(1.-(1.-t)**1.68)
    hue = np.outer(light,color)*np.column_stack([.905+.18*t,1.-.015*t,1.144-.212*t])
    tip = None if lawn else root+axis*reach+side*(reach*bend)+UP*rise
    strip(g,middle-span,middle+span,t,hue,tip)


def trifoliate(g, p, azimuth, size, tint):
    """Three notched, rounded leaflets with a soft, pale crescent."""
    hue = np.asarray(tint)
    for k in range(3):
        a = azimuth+k*(np.pi*2./3.)
        d = np.array([np.cos(a),np.sin(a),0.])*size
        v = np.array([-d[1],d[0],0.])*.47
        rows = [(.02,.072),(.38,.68),(.61,.975),(.78,.983),(.943,.59)]
        pts,colors,uv,tri = [],[],[],[]
        for j,(t,w) in enumerate(rows):
            c = p+d*t+UP*size*(.37*t-.145*t*t)
            for u in (-1.,0.,1.):
                tip = (.092 if u else -.035) if j==4 else -.079 if not u and j==2 else 0.
                pts.append(c+v*u*w + d*tip + UP*size*(abs(u)-.5)*w*.094)
                colors.append(hue*(.69+.39*t+.19*(j==2)+.065*(u==0.)))
                uv.append((.5+.48*u,t))
            if j:
                for s in (0,1):
                    b = (j-1)*3+s
                    tri.extend([(b,b+3,b+1),(b+1,b+3,b+4)])
        g.add(pts,tri,colors,uv)
