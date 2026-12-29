"""Export the replaceable street section. See README.md in this folder."""
from pathlib import Path
import json
import argparse

import aggregate
import finishes
import pavement
from mesh import Model

ROOT=Path(__file__).resolve().parents[4]
ASSET=ROOT/'assets/life3d'


def build(output,frontage_enabled=True):
    m=Model()
    m.asphalt=m.batch('LaneAsphalt',1.,0.,aggregate.dense_mix(),.96)
    m.edge=m.batch('LaneAsphaltEdge',1.,0.,m.asphalt.maps,.96)
    m.edge.material.update(alphaMode='BLEND')
    m.cast=m.batch('KerbConcrete',1.,0.,finishes.stone('Aoniwa cement',False),.83)
    m.curb=m.batch('KerbDrainage',.98,0.,aggregate.precast(),.91)
    m.iron=m.batch('CastIron',.84,.54,finishes.iron(),.79)
    m.dark=m.batch('JointSeal',.94,.02)
    m.paint=m.batch('PorcelainEnamel',.42,.16)
    m.steel=m.batch('GalvanisedSteel',.44,.55)
    m.opal=m.batch('LampOpal',.57,.02,glow=[.96,.78,.46])
    m.marker=m.batch('TownMarkers',.54,.08,finishes.signs())
    poly,edges=pavement.make(m,ASSET/'town.glb')
    plan=json.loads((ASSET/'plan.json').read_text(encoding='utf-8'))
    if frontage_enabled:
        import frontage
        import planters
        frontage.build(m,poly,edges)
        planters.build(m,plan)
    from furniture import make
    make(m,plan)
    if frontage_enabled:
        from bend_path import approach
        approach(m,plan,ASSET/'town.glb')
    m.save(output)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',nargs='?',type=Path,default=ASSET/'commute-roads.glb')
    parser.add_argument('--frontage',action=argparse.BooleanOptionalAction,default=True,
                        help='Include the adjoining courtyard surfaces (default: on)')
    options=parser.parse_args()
    build(options.output,options.frontage)
