"""Drain installations at the surveyed street inlets and residential turnouts."""
from math import atan2
from random import Random

import numpy as np
import shapely as sg

from aggregate import foundry, precast
from channels import grating
from mesh import Frame, box, pin, tint
from pavement import Edge, extrusion
from utilities import lid, plate_atlas


def ironwork(m,name,metal,locations):
    m.iron=m.batch(name+'Iron',.86,.71,metal,.84)
    m.dark=m.batch(name+'Packing',.91,.065)
    m.steel=m.batch(name+'Steel',.435,.67)
    for part in (m.iron,m.dark,m.steel):part.placements=locations


def storm_drain(m):
    # A 750 x 300 mm trench over a real opening, including the cast inner
    # walls and two picking slots. Cross spacers sit below the bearing bars.
    f=Frame((0.,0.,0.))
    box(m.dark,f,'1a1d19',(0,-.018,0),(.733,.008,.278))
    for sign in (-1,1):
        box(m.dark,f,'393632',(0,-.011,sign*.127),(.718,.036,.019),.002)
        box(m.iron,f,'67665e',(0,.001,sign*.136),(.75,.012,.028),.0024)
        box(m.iron,f,'8a8b78',(0,.0071,sign*.126),(.749,.004,.006),.0014)
        box(m.iron,f,'726c60',(sign*.357,-.005,0),(.036,.026,.246),.002)
        box(m.steel,f,'888d86',(sign*.343,.0077,0),(.005,.004,.242),.0008)
        for z in (-.09,.09):
            x=sign*.361
            pin(m.dark,(x,.007,z),(x,.0088,z),.0098,'454642',16)
            pin(m.steel,(x,.008,z),(x,.0105,z),.0074,'999687',6,smooth=False)
        box(m.dark,f,'525245',(0,-.003,sign*.051),(.693,.006,.0095),.0007)
        box(m.steel,f,'797977',(0,.002,sign*.114),(.68,.006,.0085),.0012)
    rng=Random(7716)
    for j in range(-11,12):
        x=j*.02955
        color=tint('a1a597',rng.uniform(.849,1.13))
        if j in (-9,9):
            # The lift key slips through these two gaps at the rounded ends.
            for sign in (-1,1):
                box(m.iron,f,color,(x,.002,sign*.079),(.012,.013,.09),.00153)
        else:
            box(m.iron,f,color,(x,.002,0),(.012,.013,.248),.00153)
        for z in (-.075,.075):
            box(m.steel,f,'9d9c90',(x,.0086,z),(.009,.0014,.0033),.0005)


def network_fittings(m,plan,data,check):
    sheets={k:sg.union_all(sg.polygons(data[k][1])) for k in ('main','street')}
    for shape in sheets.values():sg.prepare(shape)
    locations={'grate':[],'sewer':[]}
    holes=[]
    for k,x,y,z,a,*_ in plan['items']:
        if k not in locations:continue
        expected=y+(.021 if k=='grate' else .024)
        levels=[data[key][0] for key,shape in sheets.items() if sg.contains_xy(shape,x,z)]
        assert any(abs(h-expected)<.00001 for h in levels)
        # At the two junctions where road sheets coincide, use the upper one.
        height=max(levels)
        if k=='grate':
            f=Frame((x,0.,z),a)
            holes.append(sg.Polygon([f(u,0.,v)[::2] for u,v in
                 ((-.352,-.127),(.352,-.127),(.352,.127),(-.352,.127))]))
        else:
            # The cast ring begins at 12 mm in the lane lid's local frame.
            height-=.016
        locations[k].append((x,height,z,a))
    assert len(holes)==614 and len(locations['sewer'])==208
    hole=sg.union_all(holes)
    assert len(sg.get_parts(hole))==len(holes)
    cut={}
    for key in ('main','street','lane'):
        intact=sheets.get(key)
        if intact is None:intact=sg.union_all(sg.polygons(data[key][1]))
        # Triangulate the clipped pavement. Keep its original uncut outline
        # for the wheel tracks: a drain should never create its own lane.
        trimmed=sg.difference(intact,hole)
        faces=sg.get_parts(sg.constrained_delaunay_triangles(trimmed))
        assert abs(sg.area(faces).sum()-trimmed.area)<1.e-6
        assert all(sg.get_num_coordinates(faces)==4)
        cut[key]=sg.get_coordinates(faces).reshape(-1,4,2)[:,:3]
    metal={} if check else foundry()
    ironwork(m,'Inlet',metal,locations['grate'])
    storm_drain(m)
    ironwork(m,'Rain',metal,locations['sewer'])
    m.utility=m.batch('RainMedallion',.88,.59,{} if check else plate_atlas(),.93)
    m.utility.placements=locations['sewer']
    lid(m,0.,0.,0.)
    home_edges(m,data,metal,check)
    return cut


def home_edges(m,data,metal,check):
    # Follow the exact bends and T junctions. Only ease the mitres of the
    # shoulders at sharp corners, never round off or extend a walking route.
    lane=sg.union_all(sg.polygons(data['lane'][1]))
    paths=sg.line_merge(lane.boundary.intersection(sg.box(-334,-205,-241.012,-139)))
    sg.prepare(lane)
    curb=m.batch('SideKerb',.98,0.,{} if check else precast())
    ironwork(m,'Side',metal,None)
    toe=[(-.220,.003,.47),(-.220,.015,.67),(-.216,.020,.90),(-.208,.021,.995),
         (-.099,.018,.844),(-.048,.016,.68),(-.006,.017,.54),(-.006,.003,.33)]
    roll=[(-.004,-.019,.39),(-.004,.018,.71),(.000,.023,.94),(.008,.025,1.),
          (.127,.025,.986),(.137,.022,.91),(.142,.015,.744),(.142,-.023,.52)]
    key=[(-.217,.007,.39),(-.217,.0132,.80),(.136,.0132,.74),(.136,-.017,.37)]
    rng=Random(56437)
    count=0
    lengths=0.
    for segment in sg.get_parts(paths):
        if segment.length<.59:continue
        vertices=np.asarray(segment.coords)
        p,q=vertices[:2]
        d=(q-p)/np.linalg.norm(q-p)
        if lane.covers(sg.Point((q+p)/2+.1*np.array([-d[1],d[0]]))):
            vertices=vertices[::-1]
        # Hold the offset and tangent exact at the inlet frames, even on
        # long straight pieces with a 90 degree bend at either end.
        path=[vertices[0]]
        for a,b in zip(vertices[:-1],vertices[1:]):
            dist=np.linalg.norm(b-a)
            if dist>1.12:path.extend((a+(b-a)*(.44/dist),b-(b-a)*(.44/dist)))
            path.append(b)
        edge=Edge(path)
        if np.array_equal(vertices[0],vertices[-1]):
            bisector=.5*(edge.normals[0]+edge.normals[-1])
            edge.normals[0]=edge.normals[-1]=bisector/np.dot(bisector,bisector)
        n=max(1,round(edge.length/.978))
        next_drain=rng.uniform(2.7,5.1)
        lengths+=edge.length
        for i in range(n):
            a,b=i*edge.length/n,(i+1)*edge.length/n
            s=(a+b)*.5
            f=edge.frame(s)
            assert lane.covers(sg.Point(f(0.,0.,-.11)[::2]))
            inlet=(s>next_drain and abs(edge.mark-s).min()>.268
                   and abs(np.linalg.norm(f.x)-1.)<.00001)
            if inlet:next_drain=s+rng.uniform(6.85,9.1)
            oxidation=.904 if inlet else 1.
            shade=tint('bbb8ac',rng.uniform(.943,1.083)*oxidation)
            extrusion(curb,edge,a+.0003,b-.0003,key,'625e55')
            extrusion(curb,edge,a+.004,b-.004,roll,tint('dad6cb',rng.uniform(.95,1.061)),.003)
            for u,v in ((a,s-.236),(s+.236,b)) if inlet else ((a,b),):
                extrusion(curb,edge,u+.0035,v-.0035,toe,shade,.00245)
            if inlet:
                grating(m,Frame(f(0.,-.0035,0.),atan2(-f.x[2],f.x[0])),count)
                count+=1
    print('Drainage:',round(lengths,2),'m,',count,'inlets',flush=True)
