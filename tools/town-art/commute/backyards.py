"""Small, multi-leader trees and hand-pruned shrubs around inhabited lots."""
import json
import sys
from pathlib import Path

import cv2
import numpy as np

from nature.gltf import Asset, Geometry, local, transform
from nature.lawn import lawn
from nature.meadow import UP, TAU, direction
from nature.porch import porch
from nature.wood import branch, spray, tube

# Keep the hole in the meadow and both walks through the new rows open.
# Each tree is anchored between rear boundaries, out from under the cables.
# x, z, height, terminal radius, palette
TREES = [
    (-231.07, -140.09, 4.36, 1.63, 0),
    (-237.86, -138.23, 3.59, 1.42, 1),
    (-198.61, -140.57, 3.77, 1.27, 0),
    (-191.414, -136.963, 4.74, 1.75, 0),
    (-195.05, -145.28, 3.06, 1.06, 1),
    (-192.98, -166.44, 3.93, 1.24, 0),
    (-183.45, -160.04, 3.09, 1.17, 0),
]
# x, z, length, width, clipped height, rotation, palette
BORDERS = [
    (-229.77,-141.33, 3.00,.76,1.27,-1.534,0),
    (-229.90,-137.45, 3.95,.90,1.08,-1.63, 0),
    (-232.31,-136.69, 2.97,.95, .81, .074,1),
    (-234.80,-141.81, 3.74,.87,1.04, .046,0),
    (-239.51,-140.17, 3.23,1.1,1.31,1.43,0),
    (-208.33,-143.54, 2.36,.68, .71,.033,0),
    (-209.19,-136.45, 1.79,.74, .85,.078,1),
    (-198.43,-142.94, 2.22,.73, .89,-.108,1),
    (-197.58,-140.29, 3.72,1.04,1.24,-1.66,0),
    (-198.07,-135.19, 2.08,.86, .96,.072,1),
    (-192.6,-139.48, 3.05,.88,1.16,-.457,0),
    (-194.98,-142.89, 2.48,.83, .92,1.07,0),
    (-191.78,-150.03, 2.62,.79, .85,-1.15,1),
    (-193.18,-168.73, 2.72,.88,1.27,-1.585,0),
    (-184.69,-159.44, 3.23,.87, .81,-.258,0),
    (-181.42,-160.49, 3.64,.96,1.07,1.31,1),
    (-195.54,-166.96, 2.77,.84, .84,1.31,0),
    (-182.80,-172.86, 3.99,.92,1.33,-.258,0),
]


def survey():
    # Collide only with the woody core. Soft foliage spills past the edge.
    return [[x,z,.29,.29,-.03,round(h*.72,3),0] for x,z,h,*_ in TREES]+[
        [x,z,round(w-.19,3),round(d*.71,3),-.03,round(h*.87,3),a] for x,z,w,d,h,a,_ in BORDERS]


def mulch(soil, root, length, depth, angle, rng):
    """An irregular lozenge of dark soil rolled into the surrounding turf."""
    u, v = direction(angle), direction(angle+TAU/4)
    n = 32
    rays = []
    for a in np.arange(n)*TAU/n:
        x, y = np.cos(a), np.sin(a)
        rays.append((u*length*np.sign(x)*abs(x)**.56+v*depth*np.sign(y)*abs(y)**.56)
                    *rng.uniform(.46,.52))
    pts = [root+UP*.054]
    colors = [[.053,.035,.019]]
    faces = []
    for k, (width, height) in enumerate(((.68,.041),(.96,.014),(1.11,-.043))):
        for j, ray in enumerate(rays):
            pts.append(root+ray*width+UP*(height+rng.uniform(-.008,.008)))
            colors.append(np.array([.077,.05,.031])*rng.uniform(.69,1.16))
            i, next_i = 1+k*n+j, 1+k*n+(j+1)%n
            if k:
                faces.extend([[i-n,i,next_i], [i-n,next_i,next_i-n]])
            else:
                faces.append([0,i,next_i])
    soil.add(pts,faces,colors)


def leaders(x,z,h,r,style,rng):
    root = local(x,z)
    phase = rng.uniform(0,TAU)
    for j in range(3):
        a = phase+j*2.346
        offset = direction(a)*r
        start = root+offset*.049-UP*.027
        tips=[]
        for k in range(3):
            b = a+(k-1)*1.13
            lateral = direction(b)*r
            axis = offset*.31+lateral*.387
            if j==0 and k==1:
                axis = offset*.135
            rise = h*(.853-.081*j-rng.uniform(-.022,.064))
            tips.append(root+axis+UP*rise)
        yield start, root+offset*.16+UP*h*(.38-j*.082), tips


def plant(asset):
    bark = asset.plant_material('volunteer-zelkova',2048,woody=True)
    cuticle = asset.plant_material('volunteer-crown-018',2048)
    trunks, earth = Geometry(), Geometry()
    shoots = [[] for _ in range(6)]
    bark_tint = [.478,.456,.421]
    for i,(x,z,h,r,style) in enumerate(TREES):
        rng = np.random.default_rng(63724+i)
        mulch(earth,local(x,z),.98,1.12,.63,rng)
        for start, fork, tips in leaders(x,z,h,r,style,np.random.default_rng(236+i)):
            branch(trunks,start,fork,h*.017,rng,bark_tint)
            for pivot in tips:
                branch(trunks,fork,pivot,h*.009,rng,bark_tint)
                for j in range(4):
                    a = j*1.55+rng.uniform(-.32,.32)
                    end = pivot+(direction(a)*r*.226 if j else UP*h*.071)
                    end += UP*rng.uniform(-.13,.19)
                    branch(trunks,pivot,end,.014,rng,bark_tint)
                    tone = (2 if j==0 else rng.integers(0,2))+style*3
                    shoots[tone].append(transform(end,a,rng.uniform(.52,.72)*r))
    for i,(x,z,w,d,h,a,style) in enumerate(BORDERS):
        root, along, across = local(x,z), direction(a), direction(a+TAU/4)
        rng = np.random.default_rng(4481+i)
        mulch(earth,root,w,d,a,rng)
        n = round(w/.35)
        for j in range(n):
            t = j/(n-1)-.5
            stem = root + t*(w-.44)*along + rng.uniform(-.05,.05)*across
            high = h*(1.-.9*t*t)+rng.uniform(-.048,.048)
            for s in (-1,1,0):
                tip = stem + (across*s*d*.219+along*rng.uniform(-.083,.083))
                tip += UP*high*(rng.uniform(.33,.57) if s else .77)
                mid = stem*.43+tip*.57+along*rng.uniform(-.073,.073)
                tube(trunks,[stem-.024*UP,mid,tip],[.024,.016,.007],bark_tint,5)
                tint = (rng.integers(1,3) if not s else rng.integers(0,2))+style*3
                shoots[tint].append(transform(tip,a+rng.uniform(-1.1,1.1)+s*1.8,
                                     np.array([.55,d*.59,.72*high])*(1.14 if not s else .95)))
    earth.emit(asset,'GardenSoil',asset.material('Garden soil',rough=.98))
    trunks.emit(asset,'GardenTrunks',bark)
    # Linear multipliers for deep shade, the middle canopy and spring tips.
    colors = [[.101,.235,.546],[.21,.367,.69],[.398,.58,.764],
              [.242,.286,.365],[.426,.424,.497],[.692,.65,.64]]
    for j, poses in enumerate(shoots):
        stalks, leaves = spray(1453+j,colors[j])
        stalks.emit(asset,'GardenStems'+str(j),bark,poses)
        leaves.emit(asset,'GardenLeaves'+str(j),cuticle,poses,tilt=.16)


if __name__=='__main__':
    cv2.setNumThreads(1)
    cv2.ocl.setUseOpenCL(False)
    asset = Asset(sys.argv[1])
    plant(asset)
    porch(asset)
    lawn(asset)
    asset.save(sys.argv[2])
    output = Path(__file__).with_name('nature')/'gardens-walls.json'
    output.write_text('[\n  '+',\n  '.join(json.dumps(row,separators=(',',':')) for row in survey())
                      +'\n]\n',encoding='utf8')
