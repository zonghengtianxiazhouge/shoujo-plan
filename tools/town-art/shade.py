"""Small, local contact shadows in linear vertex colours; the game supplies the light."""
import math

from mathutils import Vector
from mathutils.bvhtree import BVHTree
import numpy as np


def refine(corners):
    """Split broad interior panels for vertex AO, not the thin edges or distant skyline."""
    pending = corners.reshape(-1, 3, 9)
    complete = []
    while len(pending):
        edges = np.roll(pending[:,:,:3], -1, axis=1) - pending[:,:,:3]
        cross = np.cross(edges[:,0], edges[:,1])
        area2 = np.linalg.norm(cross, axis=1)
        large = (area2 > .23) & (area2 < 340)
        complete.append(pending[~large])
        split = pending[large]
        k = (edges[large]**2).sum(axis=2).argmax(axis=1)
        i = np.arange(len(k))
        a,b,c = (split[i,(k+j)%3] for j in range(3))
        mid = (a+b)*.5
        pending = np.concatenate([np.stack(tri,axis=1) for tri in ((a,mid,c),(mid,b,c))])
    return np.concatenate(complete).reshape(-1,9)


def bake(corners):
    positions = corners[:, :3]
    tris = np.arange(len(corners)).reshape(-1, 3)
    surface = BVHTree.FromPolygons(positions.tolist(), tris.tolist(), all_triangles=True)
    # Same surface patch and normal: same estimate. This also keeps bevels continuous.
    keys = np.rint(corners[:, :6] * [75, 75, 75, 5, 5, 5]).astype(np.int16)
    _, unique, restore = np.unique(keys.view("V12").ravel(), return_index=True, return_inverse=True)
    directions = []
    up = Vector((0, 1, 0))
    for i in range(12):
        radius = math.sqrt((i + .5) / 12)
        angle = i * 2.39996323
        directions.append(Vector((radius * math.sin(angle), math.sqrt(1-radius*radius),
                                  radius * math.cos(angle))))

    def occlusion(vertex):
        normal = Vector(vertex[3:6])
        p = Vector(vertex[:3]) + .005 * normal
        rotation = up.rotation_difference(normal)
        amount = 0
        for v in directions:
            *_, distance = surface.ray_cast(p, rotation @ v, .60)
            if distance is not None:
                amount += (1 - distance / .60) ** 1.25
        return min(.50, .74 * amount / len(directions))

    shadows = np.array([occlusion(v) for v in corners[unique]])[restore]
    corners[:, 6:9] *= 1 - shadows[:, None] * [1., .93, .82]
