"""Graded banks, neighbourhoods and bridges fitted to the V2 curved waterline."""
from functools import cache
from math import sin, cos, pi
from random import Random

import numpy as np

from public import INK, CLOUD, HONEY, ROSE, LAKE, frame, hills, label, planting, lattice
from detail import rgb
from town import house, tree


@cache
def survey():
    import bpy
    source=bpy.data.objects["river__River_water_at_normal_level"]
    p=np.array([source.matrix_world@v.co for v in source.data.vertices])
    x=np.unique(p[:,0])
    edges=[-p[p[:,0]==u,1] for u in x]
    return x,[v.min() for v in edges],[v.max() for v in edges]


def bank(x,side):
    u,a,b=survey()
    return np.interp(x,u,b if side>0 else a)


def adjust(name,group,p):
    if name.startswith(("Broken_bridge_and_eaves_reflection","Ripples_","Distant_wooded",
                        "High_evening_wisp","Far_bank_willow","Trees_at_the_bend")):
        return False
    x,y,z=p.T
    if name.startswith(("Submerged_toe","Stone_bank","Grass_levee","Bank_masonry","River_water_","Waterside_sedges")):
        # Widen the channel at normal level, leaving the crown and the path fixed.
        s=np.sign(z-(bank(x,-1)+bank(x,1))*.5)
        z+=s*np.clip((.94-y)/1.87,0,1)*1.15
    if name.startswith("Riverside_home_"):
        z-=5.91
    if name.startswith(("Telephone_","Sagging_service_line")):
        z-=2.5
    if name.startswith("Railing_"):
        y[:]=.94+.89*(y-.94)
    if name.startswith("Riverside_seat"):
        y[:]=.947+.90*(y-.94)


def embankment(d):
    # The houses above the south bank share a street 1.62m above the promenade.
    for side in [-1,1]:
        x=np.linspace(-109,70 if side>0 else 54,168)
        # Both windings face up.
        if side>0:x=x[::-1]
        base=bank(x,side)
        def ribbon(offsets,heights,palette,kind):
            z=base[None,:]+np.asarray(offsets)[:,None]*side
            xyz=np.empty((*z.shape,3))
            xyz[:,:,0]=x
            xyz[:,:,1]=np.array(heights)[:,None]
            xyz[:,:,2]=z
            lattice(d,xyz,[0,1,0],np.array([rgb(c)for c in palette])[:,None,:],kind)
        if side>0:
            ribbon([8.7,12.83,13.91],[.939,2.57,2.57],["548050","849c57","66844f"],"Grass")
            ribbon([13.9,19.77],[2.57,2.57],["535971","45495b"],"Asphalt")
            ribbon([19.76,20.8,34,34.1],[2.57,2.627,2.63,.86],
                   ["bda695","c6b6a6","858378","848473"],"Outside")
            for u in [-33,6.8,37]:
                # The terrace slope runs underneath the solid street steps.
                with frame(d,(u,.944,bank(u,1)+8.41)) as b:
                    for i in range(10):
                        b.box((0,.0815*(i+1),.394*i+.194),(2.05,.163*(i+1),.402),"b2a595","Stucco")
                    b.box((0,1.51,4.645),(2.04,.24,1.51),"b2a595","Asphalt")
                    b.box((0,0,-.79),(2.05,.012,1.62),"b2a595","Asphalt")
                    for v in [-.91,.91]:
                        for j in range(4):
                            b.line([(v,.14+.489*j,1.183*j),(v,.972+.489*j,1.183*j)],.048,INK)
                        b.line([(v,.935,-.118),(v,2.439,3.549),(v,2.439,4.12)],.058,INK,"Metal")
        else:
            ribbon([8.97,13.91],[.946,.946],["454b56","4d525b"],"Asphalt")
        # A narrow coping and darker edges keep the path readable in evening light.
        ribbon([4.11,4.17,4.29,4.34],[.946,.956,.956,.946],
               ["897767","c3b195","c8b7a2","998978"],"Asphalt")
        for u in range(-42,47,5):
            edge=bank(u,side)
            d.line([(u,.95,edge+side*4.35),(u,.95,edge+side*6.81)],.009,"8f8879")
            if u%2==0:
                # Weep pipes, with streaks following the face down to the water.
                v=edge+side*1.982
                with frame(d,(u,-.37,v),pi if side>0 else 0) as f:
                    f.soft((0,0,0),(.32,.32,.47),"716965","Studio",1)
                    f.soft((0,-.023,.19),(.237,.23,.13),INK,"Studio",1)
                    f.quad([(-.04,-.112,-.02),(.066,-.117,-.02),
                            (.04,-.553,.479),(-.02,-.53,.459)],"586658")


def crossings(d):
    # Original steel arch, fitted bearing pads and paired cantilevered piers.
    for z in [-5.39,4.31]:
        d.box((6.8,-.585,z),(2.14,2.92,.46),"957c71","Stucco")
        d.box((6.8,.929,z),(2.76,.184,.586),INK)
        d.box((6.8,-1.103,z),(2.42,.394,.683),"645753","Stucco")
    for z in [-14.362,13.277]:
        for x in [5.455,8.145]:
            with frame(d,(x,.946,z)) as a:
                a.box((0,.545,0),(.344,1.173,.31),"b69c85","Stucco")
                a.box((0,1.12,0),(.424,.103,.377),"dcc7a3")
                a.box((0,.659,.166),(.231,.644,.036),INK)
                label(a,(0,.644,.186),"歩道橋",.142,HONEY,vertical=True)
                a.box((0,1.188,0),(.313,.068,.247),INK)
                a.box((0,1.313,0),(.221,.184,.197),"ffe0a3","Lamp")
                a.box((0,1.44,0),(.32,.081,.255),INK)
                for u in [-.107,.107]:
                    for v in [-.095,.095]:
                        a.box((u,1.304,v),(.024,.201,.024),INK)
    # Low path lights contained in the original truss posts.
    for x in (5.455,8.145):
        for z in [-5.148,4.068]:
            d.box((x,2.29,z),(.135,.217,.173),INK)
            s=1 if x<6 else -1
            d.box((x+s*.073,2.267,z),(.019,.108,.108),HONEY,"Lamp")
    # A farther through-arch road bridge passes over BOTH riverside walks.
    x=74.35
    mid=(bank(x,1)+bank(x,-1))*.5
    with frame(d,(x,0,mid)) as a:
        z=np.linspace(-21.63,21.63,27)
        crown=4.59+5.69*(1-(z/21.63)**2)
        a.box((0,3.59,0),(7.5,.55,44),"7d6464","Outside")
        a.box((0,3.868,0),(6.6,.033,44),"494c5b","Asphalt")
        for s in [-1,1]:
            a.box((0,.471,s*20.5),(7.52,5.783,2.214),"bb9d8c","Outside")
            a.box((0,3.289,s*20.6),(7.55,.204,2.63),INK,"Outside")
            a.quad([(-3.74,3.884,s*22),(-3.74,.943,s*46),
                    (3.74,.943,s*46),(3.74,3.884,s*22)],"505367","Asphalt")
            for u in [-3.74,3.74]:
                a.quad([(u,3.878,s*22),(u,.936,s*46),(u,.63,s*46),(u,.63,s*22)],"87665c","Outside")
            u=3.38*s
            a.box((u,4.33,0),(.274,.939,44),"a05b45","Outside")
            a.line([(u,v,k) for v,k in zip(crown,z)],.347,"da744d","Outside")
            for k,v in zip(z[1:-1:2],crown[1:-1:2]):
                a.line([(u,4.636,k),(u,v,k)],.077,INK,"Outside")
                a.box((u+.166*s,4.66,k),(.039,.182,.162),HONEY,"LampCity")
        for k,v in zip(z[6:-6:2],crown[6:-6:2]):
            a.line([(-3.38,v,k),(3.38,v,k)],.157,"a74d3b","Outside")


def meadow(d):
    rng=Random(744)
    for side in [-1,1]:
        for i in range(27):
            x=-81+i*6.35+rng.uniform(-2.24,2.24)
            if abs(x-74)<5:continue
            if side>0:
                if min(abs(x-v) for v in [-33,6.8,37])<2.28:continue
                z=bank(x,side)+9.01
                y=.953
            else:
                z=bank(x,side)-7.64
                y=.90
            if i%3 or side>0:
                tree(d,x,y,z,rng.uniform(4.13,7.42),i+138)
            planting(d,x,y,z,2.27,.656,1.11,i,"ee9b9d" if i%5==2 else None)
        for j in range(324):
            x=rng.uniform(-47,48)
            if abs(x-6.8)<1.96:continue
            h=rng.uniform(-.152,.84)
            z=bank(x,side)+side*(2.36+1.44*(h+.19)/1.13)
            if j%11==0:
                planting(d,x,h-.122,z,rng.uniform(.62,1.88),.6,.592,j)
            # Irregular spear-leaved rushes, tipped with pale seed heads.
            base=np.array([x,h-.05,z])
            for i in range(rng.randint(6,10)):
                t=i*2.4
                edge=np.array([sin(t),0,cos(t)])*.032
                tip=np.array([.217*cos(t),rng.uniform(.25,.71),-.217*sin(t)])
                knee=base+tip*[.292,.52,.292]
                d.quad([base,knee+edge,base+tip,knee-edge],
                       ["698145","4d713a","9ea746","a99951"][i%4],"Leaf")
                if i%5==1:
                    p=base+tip
                    d.quad([p-tip*.21,p-.45*edge,p+tip*.161,p+.45*edge],"d7aa70","Leaf")


def river(d):
    hills(d,131,70)
    # Continuous ground beneath the bends, including margins beyond the old
    # survey extents. Its top remains below the reflective water surface.
    d.box((0,-1.86,0),(386,1,276),"728060","Outside")
    embankment(d)
    crossings(d)
    meadow(d)
    # A wooded turn continues beyond the road bridge.
    for i in range(8):
        x=85+i*5.1
        for s in [-1,1]:
            tree(d,x,.87,bank(x,s)+s*9.65,8.78+3*sin(i*2.2),309+i)
    for i in range(4):
        x=95+i*8
        house(d,x,.939,bank(x,1)+19,7,7.69+i,7,127+i,pi,False)
    rng=Random(127)
    # The residents' road and its driveways follow the same curve as the water.
    for x in range(-78,62,9):
        z=bank(x,1)+25.26
        house(d,x,2.623,z,rng.uniform(6,7.34),rng.uniform(5.17,8),7.18,x+128,pi,abs(x)<29)
    for i,x in enumerate(range(-55,55,9)):
        z=-43-i%3
        base=2.18+(i%3)*1.05
        d.box((x,base/2-.74,z),(9.03,base+1.48,12.67),"887973","Outside")
        house(d,x,base,z,7.72,6.32+.42*(i%5),9.29,89+i,0,True)
    for x,z,c,name in [(-11.52,-27.847,LAKE,"CAFE"),(15.856,-29.25,ROSE,"本屋")]:
        for j in range(12):
            a=x-2.41+.401*j
            d.quad([(a,3.316,z),(a,2.923,z+.935),(a+.403,2.923,z+.935),(a+.403,3.316,z)],
                   c if j%2 else CLOUD)
        d.box((x,3.617,z+.086),(3.014,.525,.194),c)
        label(d,(x,3.604,z+.194),name,.325,CLOUD,"LampCity")
    # Bench pads at promenade level and planted returns behind them.
    for i,(x,z) in enumerate([(-28,17.55),(-15.70,17.23),(-2.5,16.66),(14.1,15.91),(27.5,15.53)]):
        d.box((x,.924,z-.067),(2.734,.047,1.018),"bea898","Asphalt")
        planting(d,x,.929,z+.884,2.174,.779,.679,i,"ffbca9")
