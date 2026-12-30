"""Build the exterior garden set in metres at the four town addresses."""
import argparse
import hashlib
import json
import os
from pathlib import Path

for variable in ('OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','OMP_NUM_THREADS'):
    os.environ[variable]='1'
import cv2

from yard_stock import DATA, Yard, families, write_layout
from yard_hardscape import hardscape
from yard_flowers import shrubs
from yard_trees import grove
from yard_poles import standards
from outbuildings import detailed
from yard_check import clear


def gardens(sites,draft=False,layout=False):
    cv2.setNumThreads(1)
    m=Yard(sites,draft)
    hardscape(m)
    walls=detailed(m,draft)
    asset=m.asset()
    standards(m,asset,[row for h in sites for row in h.poles],draft)
    del m
    shrubs(asset,sites)
    grove(asset,sites)
    clear(asset,sites)
    dest=Path(__file__).resolve().parent.parent/'commute/roads/outbuildings-walls.json'
    if layout:
        dest.write_text('[\n'+',\n'.join(' '+json.dumps(r,separators=(',',':')) for r in walls)+
                        '\n]\n',encoding='utf-8',newline='\n')
        write_layout(sites)
    else:
        assert walls==json.loads(dest.read_bytes()),'Update the common block survey using --layout'
    return asset


def build():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--output',type=Path,default=DATA/'ultra-yards.glb')
    p.add_argument('--check',action='store_true',help='Check the geometry, do not write a GLB.')
    p.add_argument('--layout',action='store_true',help='Refresh the exact original placement filter.')
    args=p.parse_args()
    sites=families()
    asset=gardens(sites,args.check,args.layout)
    if not args.check:
        asset.save(args.output)
        print(hashlib.sha256(args.output.read_bytes()).hexdigest())


if __name__=='__main__':build()
