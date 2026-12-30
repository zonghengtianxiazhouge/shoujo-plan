"""Tapering soil and verge at registered street-tree coordinates."""
import numpy as np
from .gltf import local
from .meadow import direction, TAU
from .soil import mix
from .wood import STATIONS


def bed_profile(t):
    return -.005 + .042 * (1. - t) ** 2 + .014 * np.exp(-((t - .245) / .22) ** 2)


def tree_beds(asset, stations=STATIONS, name='TreeBeds', soil=None):
    rng = np.random.default_rng(4639)
    points, faces, uv, colors, verge = [], [], [], [], []
    sides = 49
    for k, (x, z, *_rest) in enumerate(stations):
        origin = local(x, z)
        radius = .56 if k == 4 else 1.46
        base = len(points)
        for j, a in enumerate(np.arange(sides) * TAU / (sides - 1)):
            wave = .947 + .047*np.sin(3.*a+.8*k) + .064*np.sin(5.*a-.47*k) + .036*np.cos(11.*a)
            for n in range(10):
                t = (n + .1) / 9.1
                p = origin + direction(a) * radius * t * wave
                p[2] = bed_profile(t)
                points.append(p)
                uv.append(p[:2] * .328)
                amount = mix((t-.19+.065*np.sin(4.*a+k))/.63)
                tone = (1 - amount) * np.array([.647, .533, .403]) + amount * np.array([.482, .796, .378])
                color = tone * (.774+.235*mix(t*2.47))*rng.uniform(.927,1.056)
                colors.append([*color, mix((.995-t)/.627)])
                if n and j:
                    i = base + j * 10 + n
                    faces.extend([[i - 11, i - 10, i], [i - 11, i, i - 1]])
        for _ in range(154 if k != 4 else 23):
            t = rng.uniform(.3, .96)
            a = rng.uniform(0, TAU)
            p = origin + direction(a) * radius * t
            p[2] = bed_profile(t) - .006
            verge.append((p, rng.uniform(.19, .64) * (.86 + .3 * np.sin(a * 3.))))
    if soil is None:
        soil = asset.material('Mulched roots', asset.texture('ecology-dirt-color',1536),
                              asset.texture('ecology-dirt-relief',1536), rough=.93, blend=True, double=False)
    asset.mesh(name, soil, points, faces, colors, uv)
    return verge
