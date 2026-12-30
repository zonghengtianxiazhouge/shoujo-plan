"""Export the replaceable street section. See README.md in this folder."""
from pathlib import Path
import json
import argparse

import aggregate
import finishes
import pavement
import utilities
from mesh import Model

ROOT=Path(__file__).resolve().parents[4]
ASSET=ROOT/'assets/life3d'


def build(output,frontage_enabled=True):
    m=Model()
    m.asphalt=m.batch('LaneAsphalt',1.,0.,aggregate.dense_mix(),1.03)
    m.edge=m.batch('LaneAsphaltEdge',1.,0.,m.asphalt.maps,1.03)
    m.edge.material.update(alphaMode='BLEND')
    m.mastic=m.batch('LaneMastic',.84,0.,aggregate.sealant(),.92)
    m.cast=m.batch('KerbConcrete',1.,0.,finishes.stone('Aoniwa cement',False),.83)
    m.curb=m.batch('KerbDrainage',.98,0.,aggregate.precast(),1.)
    m.iron=m.batch('CastIron',.845,.63,aggregate.foundry(),.81)
    m.dark=m.batch('JointSeal',.94,.02)
    m.paint=m.batch('PorcelainEnamel',.42,.16)
    m.steel=m.batch('GalvanisedSteel',.44,.55)
    m.opal=m.batch('LampOpal',.57,.02,glow=[.96,.78,.46])
    m.marker=m.batch('TownMarkers',.54,.08,finishes.signs())
    m.utility=m.batch('UtilityEnamel',.88,.59,utilities.plate_atlas(),.93)
    poly,edges=pavement.make(m,ASSET/'town.glb')
    plan=json.loads((ASSET/'plan.json').read_text(encoding='utf-8'))
    if frontage_enabled:
        import frontage
        import planters
        frontage.build(m,poly,edges)
        planters.build(m,plan)
    from furniture import make
    make(m,plan)
    utilities.locator(m,plan)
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
