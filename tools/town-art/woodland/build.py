"""Build the optional Waterwheel forest, without loading the rest of the town."""
import os
import sys
from pathlib import Path

if __name__ == '__main__':
    for option in ('OMP_NUM_THREADS', 'MKL_NUM_THREADS', 'OPENBLAS_NUM_THREADS',
                   'OPENCV_FOR_THREADS_NUM'):
        os.environ[option] = '1'
    if sys.platform=='win32':
        import ctypes
        ctypes.windll.kernel32.SetPriorityClass(ctypes.c_void_p(-1), 0x40)

from collections import defaultdict
import json
from math import cos, sin
from random import Random
import re

import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
DATA = HERE.parents[2]/'assets/life3d'
sys.path.insert(0,str(HERE.parent/'commute'))
from nature.gltf import Asset, local, transform, unit
from paint import materials
from trees import Tree, fern_bank


class Forest(Asset):
    """Reuse the project writer, without any dependency on a Blender cache."""
    def __init__(self):
        self.doc = dict(asset={'version': '2.0', 'generator': 'Aoniwa / Waterwheel forest'},
                        scene=0, scenes=[{'nodes': []}], nodes=[], meshes=[], materials=[],
                        images=[], textures=[], bufferViews=[], accessors=[])
        self.blob = bytearray()
        self.textures = {}
        self.triangles = 0


def selected():
    plan = json.loads((DATA/'plan.json').read_bytes())
    roots = []
    for name,x,y,z,a in plan['items']:
        if not (-760<=x<=-628 and 52<=z<=196 and y==0):
            continue
        if not re.fullmatch('tree(Wood[0-7]|[0-3])',name):
            continue
        style = int(name[-1])+(0 if 'Wood' in name else 8)
        roots.append((style,x,z,a))
    assert len(roots)==192 and len(set(item[1:3] for item in roots))==192
    return roots


def street_side(tree, yaw):
    """Train the two trees in the alley between no. 8 and the overhead line.

    The corridor is fitted to the actual two roof ends and the municipal
    conductor axis. Keep a high branch reaching into the garden and away
    from the line instead of cropping off complete fans at an arbitrary box.
    """
    local_to_world = np.array([[cos(yaw),-sin(yaw)],[-sin(yaw),-cos(yaw)]])
    axis = unit(np.array([.407,.913]))
    road = np.array([[axis[1],axis[0]],[-axis[0],axis[1]]])
    matrix = local_to_world@road
    for group in (tree.branches,tree.shoots):
        p = group.p[0]
        u,h,v = np.column_stack([p[:,:2]@matrix,p[:,2]])[:,[0,2,1]].T
        t = np.clip((h-.642)/2.51,0.,1.)
        if tree.style==11:
            leader = np.clip((h-5.95)/1.31,0.,1.)
            u += t*(.952+.672*leader-u*(.526+.134*leader))
            v += t*(.763-.617*v)
        else:
            u += t*(.826-.314*u)
        p[:,:2] = np.column_stack([u,v])@matrix.T
        # With a street close by, hold the lowest shoots above head height.
        low = np.clip((p[:,2]-.89)/.58,0.,1.)*np.clip((3.93-p[:,2])/1.73,0.,1.)
        p[:,2] += low*.437


def groups():
    rng = Random(72931)
    blocks = defaultdict(list)
    ferns = []
    for style,x,z,yaw in selected():
        variant = rng.randrange(2)
        if (x,z) in ((-645.72135,58.32625),(-636.29774,75.7604)):
            variant = 2
        # The isolated western verge lamp sits 4.14 m from this tree.
        scale = [.91,.91,1.] if x==-724.7825 else 1.
        blocks[style,variant].append((x,z,yaw,transform(local(x,z),yaw,scale)))
        if variant!=2 and rng.random()>.19:
            ferns.append(transform(local(x,z),yaw+rng.uniform(-.8,.8),rng.uniform(.78,1.25)))
    return blocks, ferns


def woodland(asset, mats):
    blocks, ferns = groups()
    for (style,variant), places in sorted(blocks.items()):
        tree = Tree(style,variant)
        suffix = str(style)+('', 'B', 'Pruned')[variant]
        if variant==2:
            assert len(places)==1
            street_side(tree,places[0][2])
        copies = [p[3] for p in places]
        asset.mesh('WoodlandTrunks'+suffix,mats['Bark'],*tree.branches.points(),instances=copies)
        kind = 'Needles' if tree.pine else 'Broadleaf'
        tree.shoots.emit(asset,'Woodland'+kind+suffix,mats[kind],copies,tilt=.33)
    fern_bank().emit(asset,'WoodlandUnderstory',mats['Fern'],ferns,tilt=.287)
    stable = {'WoodlandTrunks0','WoodlandBroadleaf0','WoodlandNeedles6','WoodlandUnderstory'}
    assert stable.issubset({node['name'] for node in asset.doc['nodes']})


def greenbelt(asset,mats):
    from sites import Sites
    from terrain import extra_materials, terrain, rim, root_beds
    from herbs import plant
    from fronts import fronts
    roots = selected()
    sites = Sites(roots)
    extra_materials(asset,mats)
    terrain(asset,sites,mats['Mat'])
    rim(asset,sites,mats['Bund'])
    root_beds(asset,mats['Root'],roots)
    plant(asset,sites,mats,roots)
    fronts(asset,mats)


def main():
    cv2.setNumThreads(1)
    cv2.ocl.setUseOpenCL(False)
    asset = Forest()
    mats = materials(asset)
    woodland(asset,mats)
    greenbelt(asset,mats)
    asset.save(DATA/'ultra-woodland.glb')


if __name__ == '__main__':
    main()
