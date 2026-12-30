"""Original periodic finishes for the river crossing, Aoniwa 2026-12.
Colours are multiplied by stock grades in railbed.py. Maps are generated
with metre-scale UVs and neutral directional light, including the ballast.
"""
import numpy as np

from court_finish import Surface


def rolled():
    # Rolling direction is +U, 1.92 × .384 m. Cast parts reuse this at smaller scale.
    a = Surface(1600, 320, 37674)
    fibre = .73*a.grain(7, 241)+.31*a.grain(19, 148)
    milling = a.grain(21, 32)
    mottling = a.grain(9, 5)
    shot = a.grain(a.w, a.h)
    edge = a.grain(214, 54)
    oxide = np.clip(.67*mottling+.49*milling+.29*edge+.27*shot-1.1, 0., 1.)
    value = 237.+6.5*fibre+3.2*milling+3.*mottling+2.4*shot-18.*oxide
    height = .047*fibre+.023*shot+.062*edge-.15*oxide
    rough = 188.+6.5*milling+9.1*fibre+19.*oxide+5.*shot
    return a.maps('Running edge', (value+5.*oxide, value-3.*oxide, value-7.*oxide),
                  height, rough, 240.-53.*oxide)


def aggregate():
    # Fine sanded concrete, with a restrained scattering of air pockets and feldspar chips.
    a = Surface(1024, 1024, 83073)
    sand = a.grain(1024)
    soft = a.grain(7)
    chips = a.grain(153)
    shot = a.grain(364)
    pockets = np.clip(-.73*chips-.48*shot-.2*sand-1.15, 0., 1.)
    feldspar = np.clip(.64*chips+.52*shot+.17*soft-.83, 0., 1.)
    tint = a.grain(41)
    value = 229.+3.5*soft+3.5*tint+5.6*sand+3.1*shot-40.*pockets+15.*feldspar
    height = .148*chips+.06*sand-.79*pockets+.085*feldspar+.073*shot
    rough = 213.+9.*soft+14.*pockets-11.*feldspar+6.*sand
    return a.maps('Sanded pre-cast', (value+1.8*tint, value, value-2.6*tint), height, rough)


def tread():
    # The slightly rounded diamond groove forms one connected drainage pattern.
    # A rough aggregate bloom crosses the quieter, polished peaks of the tread.
    a = Surface(1536, 1536, 871763)
    x, y = a.x, a.y
    cloud, grit, fibre = a.grain(5), a.grain(1024), a.grain(179)
    fine = a.grain(440)
    blend = np.clip(.41*grit+.53*fibre+.43*fine-.58, 0., 1.)
    du = np.abs((16.*x+20.*y+.5)%1.-.5)
    dv = np.abs((16.*x-20.*y+.5)%1.-.5)
    bevel = np.clip((.088-np.minimum(du, dv))/.071, 0., 1.)
    groove = bevel*bevel*(3.-2.*bevel)
    rubber = 235.+4.1*cloud+3.1*grit+2.8*fine+2.3*fibre+5.2*blend-25.*groove
    height = .035*grit+.044*fine+.058*fibre+.11*blend-1.51*groove
    rough = 193.+6.3*cloud+19.*groove+8.3*fine+12.*blend
    return a.maps('Crossing tread', (rubber+2.*cloud, rubber, rubber-2.2*cloud), height, rough)


def ballast():
    """Angular split rock underlay, wrapped cell neighbours for seamless mipmaps."""
    k, n = 33, 1408
    a = Surface(n, n, 871104)
    x, y = a.x*k, a.y*k
    ix, iy = x.astype('i'), y.astype('i')
    dx, dy = x-ix.astype('f'), y-iy.astype('f')
    scatter = a.rng.uniform(.062, .938, size=(2, k, k)).astype('f')
    nearest = np.full_like(x, 99.)
    second = nearest.copy()
    ids = np.zeros_like(ix)
    for j in range(-1, 2):
        for i in range(-1, 2):
            index = ((iy+j)%k)*k+(ix+i)%k
            qx, qy = scatter.reshape(2, -1)[:, index]
            d = (qx+i-dx)**2+(qy+j-dy)**2
            second = np.minimum(second, np.maximum(nearest, d))
            mask = d<nearest
            ids[mask] = index[mask]
            nearest[mask] = d[mask]
    del ix, iy, x, y, qx, qy, index, mask, d
    grade, warmth, sx, sy = a.rng.standard_normal((4, k*k), dtype='f')[:, ids]
    fine, mineral, dust = a.grain(973), a.grain(353), a.grain(11)
    ridge = (np.sqrt(second)-np.sqrt(nearest)+.025*mineral)
    shoulder = np.clip(ridge*4.42, 0., 1.)
    face = shoulder*shoulder*(3.-2.*shoulder)
    edge = 1.-np.clip(ridge*9.2, 0., 1.)
    slope = np.clip(sx*(dx-.5)+sy*(dy-.5), -.8, .8)
    height = -.68*edge+face*(2.61+.71*grade+1.44*slope)+.083*fine+.155*mineral
    tone = 193.+face*(27.+13.*grade+11.*slope)-20.*edge+4.1*fine+4.8*mineral+4.1*dust
    rough = 216.+4.3*dust+4.9*mineral-8.*face+4.2*fine
    return a.maps('Split andesite', (tone+5.7*warmth, tone, tone-7.5*warmth), height, rough)


def linear():
    # Coarse sawn railway sleepers. Deflect latewood around the knots and open
    # occasional splits down one fibre. One tile covers 2.4 × .6 m.
    a = Surface(2048, 512, 68847)
    x, y = a.x, a.y
    warp = .010*a.grain(4, 5)+.0035*a.grain(15, 9)
    core = np.zeros_like(x)
    for u, v, w in ((.17,.58,.021),(.48,.25,.013),(.77,.69,.015),(.29,.82,.017),(.68,.36,.012)):
        r, t = (x-u)/w, (y-v)/(w*4.)
        mask = np.exp(-.69*(r*r+t*t))
        warp += .089*t*mask
        core += mask
    late = a.grain(6, 53, dy=warp)
    edge = a.grain(18, 277, dy=warp)
    fibre = a.grain(9, 173, dy=warp)
    check = np.clip(1.11*edge+.39*late+.72*fibre-1.78, 0., 1.)
    # Partially open checks live in the wood surface, avoiding sliver
    # triangles just above the bearing plane. They filter with the grain.
    fissure = np.zeros_like(x)
    for u, v, r in a.rng.uniform((0.,0.,.021),(1.,1.,.104),size=(19,3)):
        along = (x-float(u)+.5)%1.-.5
        across = (y-float(v)+.25*warp+.5)%1.-.5
        width = np.clip(1.-np.abs(along)/float(r), 0., 1.)
        cut = np.clip((.0047*width-np.abs(across))*512.+.39, 0., 1.)
        fissure = np.maximum(fissure, cut*width)
    tint = a.grain(3, 7)
    grain = a.grain(753, 198)
    tone = 222.+7.*tint+8.3*late+4.1*fibre+3.*grain-35.*check-42.*core-78.*fissure
    height = .109*late+.107*fibre+.046*grain-.72*check-.65*core-.61*fissure
    rough = 208.+7.*fibre+10.*late+13.*check-10.*tint+23.*fissure
    return a.maps('Seasoned ties', (tone+3., tone-2.3-3.*core, tone-6.7-6.*core), height, rough)
