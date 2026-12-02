"""Dress the interactive set in world metres (+Y up), before the AO pass."""
import math
import numpy as np

CREAM = "f1dec0"
OAK = "ae7248"
STEEL = "52657b"
INK = "214055"
TEAL = "5ba89f"
PINK = "ea8768"
GOLD = "ffcc73"


def rgb(hex_value):
    return (np.array(list(bytes.fromhex(hex_value))) / 255) ** 2.2


class Draw:
    def __init__(self, batches):
        self.batches = batches
        self.prints = None

    def quad(self, points, color, batch="Studio"):
        p = np.asarray(points, dtype="f")[[0, 1, 2, 0, 2, 3]]
        normal = np.cross(p[2]-p[0], p[5]-p[1])
        normal /= max(np.linalg.norm(normal), 1e-10)
        verts = np.empty((6,9), "f")
        verts[:,:3], verts[:,3:6], verts[:,6:9] = p, normal, rgb(color)
        self.batches[batch].append(verts)

    def box(self, at, size, color, batch="Studio"):
        p = np.array(at)
        sides = np.diag(size)*.5
        for axis in range(3):
            for sign in (-1, 1):
                c = p + sides[axis] * sign
                x, y = sides[(axis+1)%3], sides[(axis+2)%3] * sign
                self.quad([c-x-y,c+x-y,c+x+y,c-x+y], color, batch)

    def soft(self, at, size, color, batch="Studio", power=.36):
        """Rounded stitched cushion, or a sphere at power 1."""
        t = np.arange(17)*math.tau/16
        s = np.linspace(-math.pi/2, math.pi/2,9)
        unit = np.stack([np.outer(np.cos(s),np.sin(t)),np.outer(np.sin(s),np.ones(17)),
                         np.outer(np.cos(s),np.cos(t))], axis=-1)
        v = np.zeros((9,17,9), "f")
        v[:,:,:3] = at + np.sign(unit)*np.abs(unit)**power * np.asarray(size)*.5
        normal = np.sign(unit)*np.abs(unit)**(2-power) / size
        v[:,:,3:6] = normal/np.linalg.norm(normal, axis=-1, keepdims=True)
        v[:,:,6:9] = rgb(color)
        for tri in [(v[:-1,:-1],v[:-1,1:],v[1:,1:]),(v[:-1,:-1],v[1:,1:],v[1:,:-1])]:
            self.batches[batch].append(np.stack(tri,axis=-2).reshape(-1,9))

    def line(self, points, width, color, batch="Studio"):
        points = np.asarray(points)
        for a, b in zip(points, points[1:]):
            n = b - a
            n = n/np.linalg.norm(n)
            x = np.cross(n, np.eye(3)[np.abs(n).argmin()])
            x *= .5*width/np.linalg.norm(x)
            y = np.cross(n,x)
            ring = [x,y,-x,-y,x]
            for v,w in zip(ring,ring[1:]):
                self.quad([a+v,a+w,b+w,b+v],color,batch)


def drying(d, x, y, z):
    d.line([(x-.65,y,z),(x-.65,y+1.62,z),(x+.75,y+1.62,z),(x+.75,y,z)],.021,STEEL)
    # Leave the middle clear for the moving hanger.
    for side in (-1, 1):
        mid=x+side*.46
        tint = "dbe8ee" if side<0 else "93bdd7"
        for i in range(9):
            for j, c in enumerate([tint, CREAM, tint, CREAM, tint]):
                def pt(i,j):
                    height = [1.61,1.20,1.18,1.16,1.15,1.12][j]
                    return (mid-.14+i*.031,y+height+.007*math.sin(i*.8),z+.006*math.cos(i*2))
                d.quad([pt(i,j),pt(i,j+1),pt(i+1,j+1),pt(i+1,j)],c,"Cloth")
        for u in (-.105, .105):
            d.box((mid+u,y+1.619,z),(.012,.055,.028),CREAM)


def pot(d,x,y,z,scale=1):
    d.soft((x,y+.103*scale,z),(.23*scale,.22*scale,.23*scale),"cb7755")
    d.soft((x,y+.195*scale,z),(.26*scale,.055*scale,.26*scale),"eb9973")
    for i in range(8):
        a, h = i*2.4, scale*(.54-.035*i)
        f = np.array([math.cos(a),0,math.sin(a)])*scale
        s = np.array([-math.sin(a),0,math.cos(a)])*scale
        base = np.array([x,y+h,z])
        d.line([(x,y+.2*scale,z),base],.003*scale,"43684c")
        tip = base + f*.165 - [0,.019*scale,0]
        mid = base + f*.078 + [0,.045*scale,0]
        d.quad([base,mid+s*.052,tip,mid],"6d995d","Leaf")
        d.quad([base,mid,tip,mid-s*.052],"438472","Leaf")


def poster(d,at,w,flip=False):
    """Small original prints: the river at dusk and the morning sun."""
    x,y,z = at
    sign = -1 if flip else 1
    d.box((x,y,z),(.012,w*1.35,w),OAK)
    d.box((x+sign*.006,y,z),(.006,w*1.30,w*.95),CREAM)
    d.box((x+sign*.009,y,z),(.003,w*1.1,w*.79),"798ac3" if flip else "eca885")
    d.soft((x+sign*.013,y+w*.27,z-w*.09),(.004,w*.22,w*.22),GOLD,power=1)
    for layer,c in enumerate(("af738b","655484","345780","609ab2")):
        ridge = [math.sin(i*.6+layer*3)*.055-.105*layer for i in range(11)]
        def pt(i,h):
            return [x+sign*(.012+layer*.0007),y+w*h,z+sign*w*(.395-.079*i)]
        for i in range(10):
            d.quad([pt(i,-.55),pt(i+1,-.55),pt(i+1,ridge[i+1]),pt(i,ridge[i])],c)


def room(d):
    # A one-seat sofa in the unused wall bay, between the kitchen and the desk.
    for z in [-.70,.11]:
        for x in [-2.38,-1.90]:
            d.box((x,.108,z),(.044,.216,.044),OAK)
    d.soft((-2.15,.243,-.29),(.65,.19,1.03),"455672","Fabric")
    d.soft((-2.055,.35,-.29),(.48,.14,.87),"6c8ca6","Fabric")
    d.soft((-2.385,.572,-.29),(.17,.526,.99),"6c8ca6","Fabric")
    for z in [-.756,.176]:
        d.soft((-2.155,.424,z),(.62,.23,.098),"536e8c","Fabric")
    d.soft((-2.21,.55,.019),(.24,.29,.23),"de9b78","Fabric",power=.52)
    poster(d,(-2.483,1.49,-.34),.47)
    poster(d,(2.486,1.37,-1.60),.42,True)
    poster(d,(2.486,1.17,-1.12),.25,True)
    strand=[(-2.30+i*.17,1.695-.114*math.sin(i*.25),-2.75)for i in range(14)]
    d.line(strand,.004,STEEL)
    for i,(x,y,z) in enumerate(strand):
        h=.035+(i%3)*.051
        d.line([(x,y,z),(x,y-h,z)],.003,STEEL)
        d.soft((x,y-h,z),(.028,.030,.028),GOLD,"Lamp",1)
    pot(d,1.42,.55,-3.90,.82)
    drying(d,-.66,-.022,-3.86)


def shopping(d):
    for x,tint in [(33,"568f8a"),(42,"a6534f")]:
        for i in range(19):
            a=x-3.80+i*.4
            c = tint if i%2==0 else "f3dbaf"
            d.quad([(a,2.85,-4.61),(a,2.36,-3.75),(a+.4,2.36,-3.75),(a+.4,2.85,-4.61)],c)
            d.soft((a+.2,2.28,-3.75),(.40,.194,.014),c)
        for u in (x-3.33,x+3.47):pot(d,u,.13,-4.08,1.66)
        # Perpendicular lightbox with a hand-drawn shop emblem.
        d.line([(x+4,2.65,-4.65),(x+4,2.65,-3.68)],.051,INK)
        d.soft((x+4,2.39,-4.01),(.13,.52,.47),tint)
        for sign in (-1,1):
            def trace(points):
                d.line([(x+4+sign*.072,2.38+v,-4.01-sign*u) for u,v in points],.015,CREAM,"Lamp")
            if x==33:
                trace([(-.13,.02),(-.11,-.075),(-.068,-.096),(.067,-.096),(.11,-.075),(.13,.02),(-.13,.02)])
                trace([(.12,.005),(.16,.005),(.17,-.043),(.11,-.056)])
                for u in [-.036,.036]:trace([(u,.053),(u-.01,.086),(u,.126)])
            else:
                for u in [-.15,.15]:trace([(0, .07),(u,.11),(u,-.075),(0,-.11),(0,.07)])


def dress(place, buckets):
    d=Draw(buckets)
    if place=="room":
        room(d)
    elif place.endswith("-home"):
        half_depth={"chinatsu-home":4,"rina-home":3.9,"shiori-home":4.3}[place]
        drying(d,-2.29,0,-half_depth-1.01)
    elif place=="street":
        shopping(d)
    elif place=="convenience":
        d.box((-3.11,.71,5.60),(1.48,.04,.5),OAK)
        for x in [-3.70,-2.52]:
            d.box((x,.36,5.64),(.044,.7,.044),STEEL)
        for x in [-3.41,-2.81]:
            d.soft((x,.41,5),(.36,.041,.36),TEAL)
            d.box((x,.195,5),(.045,.388,.045),STEEL)
            d.soft((x,.044,5),(.31,.06,.31),STEEL)
    elif place=="cafe":
        pot(d,-4.45,.78,.41,1.05)
        pot(d,3.38,1.00,-1.33,.82)
    elif place=="classroom":
        pot(d,-3.85,.862,-4.15,.80)
    elif place=="bookstore":
        pot(d,3.32,.49,-3.16,.63)
        pot(d,2.61,.90,3.18,.81)
