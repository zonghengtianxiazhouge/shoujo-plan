"""Rebuild the shop row and paired lane houses, separately from the registered residences.

Original geometry for Aoniwa, 2026-12-29. No external models, images or fonts.
Run python -B tools/town-art/commute/homes/infill.py --publish from the repo root.
Use --check to rebuild in memory and compare both outputs. All coordinates are
metres, +Y up, +Z toward each entrance, with the root at the footprint centre.
"""
import argparse
import json
import os
from math import cos, pi, sin
from pathlib import Path

for variable in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'MKL_NUM_THREADS',
                 'NUMEXPR_NUM_THREADS', 'VECLIB_MAXIMUM_THREADS'):
    os.environ[variable] = '1'

from infill_narrow import narrow
from infill_terrace import residence
from infill_workshop import workshop
from model import GLB


HERE = Path(__file__).resolve().parent
ART = HERE.parents[3]/'assets'/'life3d'
ASSET, WALLS = ART/'commute-infill.glb', HERE/'infill-walls.json'


def separation(a, b):
    """Largest separating-axis gap between two yawed boxes at overlapping heights."""
    x, z, w, d, _, _, r = a
    u, v, i, j, _, _, q = b
    return max(abs((x-u)*cos(phi)-(z-v)*sin(phi)) -
               (w*abs(cos(phi-r))+d*abs(sin(phi-r))+i*abs(cos(phi-q))+j*abs(sin(phi-q)))/2
               for phi in (r, r+pi/2, q, q+pi/2))


def validate(site, registered):
    x, _, z = site.xyz
    near = [b for b in registered if abs(b[0]-x) < 8+(b[2]+b[3])/2
            and abs(b[1]-z) < 8+(b[2]+b[3])/2]
    gap, _, close = min((separation(a, b), a, b) for a in site.walls for b in near
                        if a[4] < b[5] and b[4] < a[5])
    assert gap > .01, (site.name, 'existing solid', close)
    p = site.root
    for batch in p.batches.values():
        batch.ids.clear()
    print(site.name, len(p.batches), 'batches', sum(len(b.indices)//3 for b in p.batches.values()),
          'triangles', len(site.walls), 'bounds, nearest existing solid gap %.3f m' % gap)


def build():
    registered = json.loads((ART/'plan.json').read_text(encoding='utf-8'))['walls']
    out = GLB()
    walls, adjoining = [], {}
    for make in (residence, workshop, narrow):
        site = make()
        # The tapered service wing shares the shop wall. Its rectangular
        # collision envelope extends inside that shop at the street end.
        validate(site, registered+[b for i, b in enumerate(walls) if adjoining.get(i) != site.name])
        for i, name in adjoining.items():
            if name == site.name:
                shared = walls[i]
                assert any(separation(shared, b) < 0 and b[4] < .01 for b in site.walls)
        adjoining.update({len(walls)+i: name for i, name in site.party.items()})
        walls.extend(site.walls)
        out.house(site.name, site.xyz, site.yaw, site.root)
        # The original GLB writer names leaf nodes from a four-letter home ID.
        # Use the full new root ID for this asset, keeping the material prefix.
        for items in (out.doc['meshes'], out.doc['nodes']):
            for item in items:
                if item['name']=='HomeFoliage_'+site.name[4:]:
                    item['name']='HomeFoliage_'+site.name
        del site
    entries = [json.dumps(b, separators=(',', ':')) for b in walls]
    payload = ('[\n  '+',\n  '.join(entries)+'\n]\n').encode()
    binary = out.binary()
    print('%.2f MiB, %d materials, %d maps' %
          (len(binary)/1048576, len(out.doc['materials']), len(out.doc['images'])))
    return binary, payload


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    actions = cli.add_mutually_exclusive_group(required=True)
    actions.add_argument('--publish', action='store_true', help='write the GLB and its collision boxes')
    actions.add_argument('--check', action='store_true', help='compare both files without writing')
    args = cli.parse_args()
    binary, bounds = build()
    for target, data in ((ASSET, binary), (WALLS, bounds)):
        if args.publish:
            target.write_bytes(data)
        elif (target.read_bytes() if target==ASSET else target.read_text(encoding='utf-8').encode()) != data:
            raise SystemExit(f'{target.name} differs from source')
    if args.check:
        print('Geometry and bounds match the exported files')


if __name__ == '__main__':
    main()
