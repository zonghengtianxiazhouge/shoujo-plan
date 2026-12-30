"""Export directly from the registered Aoniwa town and its seat/door plan."""
import os
for name in ('OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','OMP_NUM_THREADS','OPENCV_FOR_THREADS_NUM'):
    os.environ[name]='1'
if os.name=='nt':
    import ctypes
    ctypes.windll.kernel32.SetPriorityClass(ctypes.c_void_p(-1),0x40)
import argparse
import hashlib
import re
from math import cos
from surface import layers
from workshop import School, DATA, PLAN, poses
from seating import student_desk,class_chair,oak_chair,long_table,satchel
from hall import shell,stair
from entry import lockers,drinking,umbrellas
from study import school_light,homeroom,hanging_fabric,chalkboard
from library import lamp,bookcase,library,cubbies,cart
from rooms import faculty,photo,art,kitchen,mess_hall
import gym
import field
import terrace
import kit
import annex


def audit(s):
    target=DATA.parents[1]/'src/life3d/walk/classroom-layout.ts'
    sets=re.findall(r'new Set\(\[(.*?)\]\);',target.read_text('utf-8-sig'),re.S)
    names=set(re.findall(r"'([^']+)'",' '.join(sets)))|{'lamp','bench','schoolAgenda','schoolClubs'}
    assert s.placed.keys()==names, names^s.placed.keys()
    for name,count in dict(homeroom=3,classDesk=90,classChair=96,chairA=100,stairHand=2,
                           schoolLight=147,pleat=78,drinkSink=4,shoeLockers=6,
                           schoolAgenda=2,schoolClubs=1,gymHall=1,gymTruss=11,sportsLight=20,scoreboard=1,hoop=2,bench=29,
                           roadOval=1,athletics=1,fieldStand=7,lamp=5,spotTower=4,goalNet=2,
                           smallGoal=3,dugout=2,hurdleCart=8,trackMarker=26,landingMat=1,distancePins=1,
                           streetPlanter=6,pot0=1,pot1=4,pot2=1,pot3=1,deckTable=2,
                           trough0=4,trough1=3,trough2=3,backpack=1,dailyBooks=1,
                           hydrangea0=4,hydrangea1=34,hydrangea2=22,hydrangea3=4,
                           clubBag=8,bibs=8,waterStation=2,teaBucket=5).items():
        assert s.placed[name]==count,name
    for kind,x,y,z,yaw in PLAN['schoolSeats']:
        pupil=kind.startswith('pupil')
        height,seat=(.454,'classChair') if pupil else (.458,'chairA')
        anchors=[(dx,dy,dz,a) for dx,dy,dz,a in poses(seat)
                 if (abs(dx-x)+abs(dy+height-y)+abs(dz-z)<.0001 and cos(yaw-a)<-.99999)]
        assert len(anchors)==1,(kind,x,y,z)
    assert len(PLAN['schoolSeats'])==75
    markers={n['name'] for n in s.doc['nodes']}
    assert len(markers)==len(s.doc['nodes'])
    assert {'SchoolHall_print','SchoolHall_terrazzo','SchoolPartitions1_terrazzo',
            'classDesk0_birch','chalkFront0_chalk','GymCourt_maple','hoop0_net',
            'athletics0_turf','FieldDrains_metal','goalNet0_net','fieldStand0_enamel'}<=markers
    assert {'ClassBirch','ClassTerrazzo','ClassSlate','ClassOpal'}<={m['name'] for m in s.doc['materials']}


def main():
    args=argparse.ArgumentParser(description=__doc__)
    args.add_argument('--check',action='store_true',help='check the mesh and anchors without generating maps or writing a file')
    check=args.parse_args().check
    s=School()
    if check:
        def plain(key):
            if key not in s.materials:s.materials[key]=s.append('materials',dict(name=layers[key][0]))
            return s.materials[key]
        s.material=plain
    shell(s)
    print('wing',s.authored,flush=True)
    make=s.furnish
    make('stairHand',stair)
    make('drinkSink',drinking)
    make('shoeLockers',lockers,2)
    make('umbrellaRack',umbrellas,2)
    make('schoolLight',school_light)
    hanging_fabric(s)
    make('homeroom',homeroom)
    make('chalkFront',chalkboard)
    make('classDesk',student_desk,5)
    make('classChair',class_chair,3)
    make('satchel',satchel,3)
    make('cubbies',cubbies,3)
    print('classrooms',s.authored,flush=True)
    make('libraryRoom',library)
    make('readingDesk',long_table,1,True)
    make('smallLamp',lamp)
    make('returnCart',cart,3)
    for j in range(3):make('bookshelf'+str(j),bookcase,1,j)
    make('chairA',oak_chair,3)
    make('canteenTable',long_table,1,False)
    make('kitchenBay',kitchen,4)
    make('messHall',mess_hall)
    make('medRoom',faculty,1,'clinic')
    make('staffRoom',faculty,1,'staff')
    make('broadcastRoom',faculty,1,'broadcast')
    make('photoClub',photo)
    make('artRoom',art)
    gym.assemble(s)
    print('gym',s.authored,flush=True)
    field.assemble(s)
    kit.kit(s)
    terrace.assemble(s)
    annex.assemble(s)
    audit(s)
    print('triangles',s.authored,'with instances',s.instances,'placements',sum(s.placed.values()),
          'nodes',len(s.doc['nodes']),'materials',len(s.materials),'images',len(s.doc['images']),flush=True)
    if check:return
    out=DATA/'ultra-classroom.glb'
    data=s.binary()
    tmp=out.with_suffix('.glb.tmp')
    tmp.write_bytes(data)
    tmp.replace(out)
    print(out.name,len(data),hashlib.sha256(data).hexdigest(),flush=True)


if __name__=='__main__':
    main()
