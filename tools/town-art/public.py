"""Shared V3 exterior geometry. All sets use glTF metres (Y up, front +Z)."""
from collections import defaultdict
from contextlib import contextmanager
from importlib import import_module
from math import cos, sin, pi, tau
from random import Random

import numpy as np

from detail import Draw, rgb

INK = "293852"
CLOUD = "faead1"
HONEY = "ffcf82"
LAKE = "206e76"
ROSE = "da6853"


def location(place):
    return import_module("outdoor_" + ("campus" if place in ("rooftop", "field") else place))


def adjust(place, name, group, p):
    return location(place).adjust(name, group, p)


def dress(place, d):
    getattr(location(place), place)(d)


@contextmanager
def frame(d, at, yaw=0):
    """Build a local prop then transform its positions AND shading normals."""
    c, s = cos(yaw), sin(yaw)
    matrix = np.array([[c,0,-s], [0,1,0], [s,0,c]], "f")
    local = Draw(defaultdict(list))
    yield local
    for key, parts in local.batches.items():
        verts = np.concatenate(parts)
        verts[:, :3] = verts[:, :3] @ matrix + at
        verts[:, 3:6] = verts[:, 3:6] @ matrix
        d.batches[key].append(verts)


def lattice(d, xyz, n, color, batch):
    """Continuous surface with custom vertex shading."""
    v = np.empty(xyz.shape[:2]+(9,), "f")
    v[:, :, :3], v[:, :, 3:6], v[:, :, 6:] = xyz, n, color
    for tri in [(v[:-1,:-1],v[:-1,1:],v[1:,1:]), (v[:-1,:-1],v[1:,1:],v[1:,:-1])]:
        d.batches[batch].append(np.stack(tri, axis=-2).reshape(-1,9))


def hills(d, width, depth, base=-2):
    """An enclosing basin. Ridges overlap and fade through the actual scene fog."""
    u = np.linspace(0,tau,381)
    for k, (shadow, sunlit) in enumerate([("23485c","638b70"),("304b70","77839c")]):
        v = u+1.44*k
        ridge = (10.4+2.25*np.cos(v*4)+5*np.sin(v*8)+2.5*np.cos(22*v+2)
                 +1.8*np.sin(v*34)+np.sin(v*70)+.69*np.cos(v*152))
        # The superellipse leaves room in the four corners for the last blocks.
        r = ((np.sin(u)/width)**6 + (np.cos(u)/depth)**6)**(-1/6)
        depth_profile = r + np.array([0,8,16])[:,None] + k*23
        height = (ridge+10*k+2)*np.array([0,.55,1.0])[:,None] + base
        pos = np.stack([-np.sin(u)*depth_profile,height,np.cos(u)*depth_profile],axis=-1)
        shade = .35+.5*(.6*np.sin(27*v)+.26*np.cos(75*v)) + .35*np.arange(3)[:,None]/2
        color = rgb(shadow) + (rgb(sunlit)-rgb(shadow))*shade[:,:,None]
        lattice(d,pos,[0,1,0],color,"Outside")


def planting(d,x,y,z,width,height,depth,seed,blossom=None):
    """An irregular bank of shrubbery; individual leaves break its silhouette."""
    rng = np.random.default_rng(seed)
    a,b = np.meshgrid(np.linspace(0,tau,13),np.linspace(-.61,pi/2,6))
    n = np.stack((np.sin(a)*np.cos(b),np.sin(b),np.cos(a)*np.cos(b)),axis=-1)
    noise = rng.random(a.shape)
    noise[:,-1] = noise[:,0]
    noise[-1] = .45
    at = np.array([x,y+height*.28,z])
    radius = np.array([width*.5,height*.74,depth*.5])
    pos = at+n*radius*(.77+.32*noise[:,:,None])
    palette = ["8ec45f","739e57","a1b65b","69a876"]
    light = rgb(palette[seed%4])
    dark = rgb("204659")
    mix = (.29+.55*n[:,:,1])*(noise+.22)
    lattice(d,pos,n,dark+(light-dark)*mix[:,:,None],"Leaf")
    size = min(width,height,depth)
    # Start at the solid crown; taper to small blade tips just outside it.
    for i in range(3,5):
        for j in range(12):
            p = pos[i,j]
            u = np.array([cos(a[i,j]),.30,-sin(a[i,j])])
            t = (u*.05+n[i,j]*.065)*size
            s = np.array([-t[2]*.41,t[0]*.12,t[0]*.41])
            d.quad([p-t,p+s,p+t,p-s],palette[(j+seed)%4],"Leaf")
            if blossom and i == 4:
                flower(d,p+t,n[i,j],min(.062,size*.115),blossom)


def flower(d,at,axis,size,tint):
    a = np.asarray(axis)
    u = np.cross(a,[1,0,0])
    u *= size/np.linalg.norm(u)
    v = np.cross(a,u)
    for i in range(5):
        angle = i*tau/5
        t = cos(angle)*u + sin(angle)*v
        s = (sin(angle)*u - cos(angle)*v)*.36
        p = at+t*.72+a*size*.26
        d.quad([at,p+s,p+t*.32,p-s],tint,"Leaf")
    p = at+a*size*.085
    d.quad([p-.22*u,p-.22*v,p+.22*u,p+.22*v],HONEY,"Leaf")


def garden(d,x,y,z,dx,dz,count,seed=0,flowers=True):
    r = Random(seed)
    tints = ["fa8693","ffcbab","edf8fa","9dc3ef"]
    for i in range(count):
        h = r.uniform(.46,1)
        xx,zz = x+i*dx+r.uniform(-.15,.15), z+i*dz+r.uniform(-.14,.14)
        tint = tints[(i//4+seed)%4] if flowers and i%5!=0 else None
        planting(d,xx,y,zz,1.27*h,.68*h,1.38*h,seed+i,tint)


def waterpoint(d, x,y,z, yaw=0):
    with frame(d,(x,y,z),yaw) as f:
        f.box((0,.37,0),(.47,.74,.35),"abb6ae","Stucco")
        f.box((0,.13,.18),(.28,.07,.01),"646870")
        for i in range(5):
            f.box((0,.28+i*.031,.18),(.31,.009,.007),INK)
        f.soft((0,.723,0),(.6,.112,.44),"bdc5cb","Metal")
        f.soft((0,.767,.01),(.455,.037,.33),"637d8d","Metal")
        f.line([(.219,.765,.089),(.219,.844,.089),(.17,.866,.087)],.034,"d2d4c9","Metal")
        f.box((-.04,.786,0),(.054,.006,.054),INK)
        f.soft((.147,.639,.175),(.052,.052,.04),CLOUD,"Metal",.82)


def vending(d,x,y,z,yaw=0):
    with frame(d,(x,y,z),yaw) as f:
        f.box((0,.94,0),(1.02,1.75,.59),"c04638","Stucco")
        f.box((0,.049,0),(.93,.098,.5),INK)
        f.box((-.062,1.23,.301),(.827,.871,.016),"d7f7fc","LampCity")
        for row in range(3):
            h=.86+.26*row
            f.box((-.062,h,.343),(.827,.053,.079),"67778c")
            for i in range(9):
                u=-.426+.09*i
                tint=[LAKE,HONEY,CLOUD,ROSE,INK][(row+i//2)%5]
                f.box((u,h+.108,.342),(.055,.161,.057),tint)
                f.box((u,h+.108,.373),(.053,.072,.006),CLOUD)
                f.box((u,h+.113,.377),(.04,.022,.004),tint)
                f.box((u,h+.194,.342),(.031,.019,.031),CLOUD)
                f.box((u,h,.395),(.051,.021,.026),"90cfda","Lamp")
        f.box((-.062,1.235,.381),(.82,.865,.003),"d9f0ed","Glass")
        for u in [-.48,.36]:
            f.box((u,1.23,.344),(.023,.907,.087),CLOUD)
        f.box((0,.259,.306),(.69,.17,.032),INK)
        f.box((.316,.635,.313),(.26,.215,.04),INK)
        f.box((.361,.67,.337),(.089,.047,.007),"618985","Lamp")
        f.box((.265,.646,.339),(.033,.081,.014),"949c9c","Metal")
        label(f,(-.176,.56,.299),"DRINK",.065,CLOUD)


# Original monoline wayfinding. Each pair is x,y on a 0..9 grid.
# The lettering is geometry: no font installation or network requests.
GLYPHS = {
    "水":"40483928 03332507 8264 436697",
    "月":"0926222181887868 2383 2585",
    "公":"3104 6194 431877 6589",
    "園":"0090990900 2272 4143 1383 2474752524 4517 363857 8566 5588",
    "高":"4051 0191 2272732322 0905959979 3666683836",
    "校":"2029 0343 2307 2446 6062 4292 5345 8395 5599 8449",
    "学":"1022 4052 8163 05039395 2474454928 0696",
    "上":"4048 4383 0898",
    "屋":"091621918323 2494 543685 7596 5659 3787 2999",
    "本":"4049 0292 4207 4297 2767",
    "花":"0191 3033 6063 3407 2529 5458699998 9457",
    "川":"101708 4147 8089",
    "橋":"2029 0343 2306 2345 8051 4292 6244 7394 53737454 49459599 66767767",
    "町":"0141480801 2128 0444 5191 71786958",
    "口":"1181881811",
    "北":"3039 0333 0736 60688997 9265",
    "南":"4043 0191 1913838988 2435 7465 2575 2777 4549",
    "中":"1282861612 4049",
    "住":"3004 2229 5061 3393 6368 4585 3898",
    "宅":"4041 04029294 7324 0695 44487887",
    "街":"2002 2205 1419 3262 4044 2464 2666 4548 2968 7191 7393 838978",
    "等":"2003 1141 2132 6043 5191 7182 1383 4345 0595 1797 656959 2738",
    "の":"4244372818070513316183958768",
    "歩":"4044 4282 2324 0494 444737 2507 7597 66573919",
    "道":"1021 04242809 284999 4051 8071 3292 6253 4383874743 4585 4686",
    "山":"4048 12188882",
    "小":"40474828 2306 7397",
    "店":"4042 09272292 5356 5494 3686883836",
    "書":"4045 21717323 0292 2484 0595 2676792926 2777",
    "日":"1181881811 1484",
    "〒":"1181 1393 4349",
    "→":"0494 619467",
    "←":"9404 310437",
    "0":"306081876838171130",
    "1":"225058 2888",
    "2":"12407082841888",
    "3":"1171845484876818",
    "4":"7078 701595",
    "5":"8010146485876818",
    "6":"7121141868866414",
    "7":"118138",
    "8":"341331618364341628688664",
    "9":"851523316183855818",
    "A":"184088 2676",
    "B":"181161836414 64866818",
    "C":"813113163888",
    "E":"81111888 1464",
    "F":"181181 1464",
    "M":"1811448188",
    "O":"316183866838161331",
    "P":"18116183846414",
    "R":"18116183846414 4488",
    "S":"813112133464868818",
    "T":"0191 4148",
    "U":"111638688681",
    "N":"18118881",
    "Y":"114481 4448",
    "I":"2181 5158 2888",
    "K":"1118 8115 3488",
    "L":"111888",
    "D":"18116183866818",
    "W":"1128456881",
    "V":"114881",
    "G":"8131131638888454",
    "H":"1118 8188 1484",
}


def label(d,at,text,size,tint=CLOUD,batch="Scenery",vertical=False):
    """Ink faces +Z, centred on at. Use frame() for other orientations."""
    a = np.array(at)
    axis = np.array([0,-1,0]) if vertical else np.array([1.,0,0])
    for i,ch in enumerate(text):
        if ch==" ":
            continue
        center = a+axis*(i-.5*(len(text)-1))*size*1.22
        for stroke in GLYPHS[ch].split():
            points = [center+size/10*np.array([int(x)-4.5,4.5-int(y),0])
                      for x,y in zip(stroke[::2],stroke[1::2])]
            for p,q in zip(points,points[1:]):
                if np.array_equal(p,q):
                    continue
                r = (q-p)*(.035*size/np.linalg.norm(q-p))
                s = np.array([-r[1],r[0],0])
                d.quad([p-s-r,q-s+r,q+s+r,p+s-r],tint,batch)


def flowering_tree(d,x,y,z,h,seed):
    """Spring azalea-pink canopy with deep blue-violet cool shadows."""
    from town import tree
    with frame(d,(x,y,z)) as f:
        tree(f,0,0,0,h,seed)
        for part in f.batches["Leaf"]:
            w = np.clip((part[:,7:8]-.053)*2.7,.08,1)
            part[:,6:] = rgb("714873") + (rgb("ffbfae")-rgb("714873"))*w


def bench(d,x,y,z,yaw):
    with frame(d,(x,y,z),yaw) as b:
        for j in (-.63,.63):
            b.line([(j,.01,.18),(j,.37,.18),(j,.37,-.16),(j,.02,-.16)],.054,INK,"Metal")
            b.line([(j,.34,-.16),(j,.82,-.29)],.049,INK,"Metal")
        timber = "WoodZ" if abs(sin(yaw))>.65 else "WoodX"
        for k in range(5):
            b.box((0,.401,.181-k*.091),(1.82,.038,.08),"ba7351",timber)
        for v in [.54,.655,.77]:
            b.box((0,v,-.175-.25*(v-.49)),(1.82,.092,.034),"bc7650",timber)
