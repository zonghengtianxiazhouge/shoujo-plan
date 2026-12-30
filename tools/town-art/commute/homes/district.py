"""Registered street-front pivots, fixtures and shared meshes for two more blocks."""
from collections import defaultdict
import math

from model import Frame


# Ordered by river bank and approach to the four homes. The pivot is the
# threshold, not the block centre. Keep the plan's original yaw and undulation.
LOTS = (
    (8, -648.33947, 51.95417, -1.207),
    (8, -641.06289, 65.0722, -1.143),
    (4, -619.83675, 103.75085, -.979),
    (8, -605.49285, 120.45372, -.844),
    (3, -595.43526, 134.18389, -.823),
    (3, -663.05128, 59.15211, 1.97759),
    (5, -651.95071, 83.13502, 2.08159),
    (6, -632.95372, 115.1641, 2.17459),
    (5, -619.49501, 133.9897, 2.25259),
    (8, -610.15723, 144.83045, 2.35759),
    (6, -274.64793, -191.24646, -.137),
    (8, -259.17467, -189.07373, .024),
    (2, -311.54443, -183.8642, 2.80259),
    (2, -267.01709, -126.86412, 1.242),
    (11, -263.73001, -141.00674, 1.589),
    (8, -245.77038, -203.96671, .964),
    (2, -249.14852, -138.85038, 4.71859),
    (10, -308.30174, -162.65342, -.003),
    (3, -283.93678, -149.12213, 3.16059),
    (3, -290.32786, -133.13246, -1.49),
    (0, -580.80319, 165.59813, 2.47159),
    ('Sento', -641.04094, 102.01587, 2.10859),
)

# The white return outside Shiori's desk and the ochre front visible from
# Chinatsu's veranda. Append their nodes after the existing street and bath.
WINDOW_LOTS = (
    (1, -223.08287, -196.77462, .325),
    (10, -313.63093, -103.7652, 2.83759),
)

SIZES = {'Sento':(10.672,7.837), 0:(8.61,7.73), 1:(7.93,8.02), 2:(9.49,7.84), 3:(8.83,7.44), 4:(7.86,8.24), 5:(9.07,7.93),
         6:(8.93,8.21), 8:(9.41,7.87), 10:(7.81,7.96), 11:(8.18,7.41)}


def fittings(i, x):
    w,d = SIZES[i]
    if i=='Sento':
        yield 'wallAc', w/2+.22, .019, -d*.746
        yield 'airCabinet', -w/2-.145, .578, -d*.313
        for sign in (-1,1):
            yield 'bench', sign*.896*3.943, .022, 1.209
        yield 'cycleSky', -3.689, .02, 3.766
        yield 'cycleInk', 3.304, .02, 3.637
        return
    yield 'airCabinet', w*.446, .612, .201
    yield 'wallAc', -w*.347, .003, .377
    if i in (1,5,11):
        yield 'rainTank', w*.447, 0, -d-.529
    else:
        yield 'wallAc', w*.21, .031, -d-.258
    if i==1:
        yield 'wallAc', (w-.477)*.334, 3.11, .403
    if i in (4,10):
        yield 'wallAc', w*(-.278+.39*.334), 3.15, .403
    if i in (1,4,10):
        yield 'climber', -w*.183, 0, -d-.187
    if i in (0,4,8):
        yield 'climber', -w*.384, 0, .271
    if i==6:
        yield 'wallAc', (w-.477)*.334, 5.991, .403
    if x in (-610.15723,-274.64793,-263.73001):
        yield 'towels', .68, 3.745, .719
    if i in (3,11):
        yield 'terraceHerbs', -w*.287, .88, .227
    if i in (2,6,10):
        yield 'terraceHerbs', w*.287, .88, .227
    if i in (1,5,6,10):
        yield 'terraceHerbs', w*.287*(1 if i in (1,5) else -1), 3.717 if i==6 else 3.545, .227
    if i in (3,6,11):
        yield 'terraceHerbs', 0, 6.845 if i==11 else 3.964, 1.13
    if i==0:
        yield 'terraceHerbs', -w*.278, 4.004, 1.13
    for s,q in {0:((1,.714),),1:((-1,.714),(1,.714)),2:((-1,.26),(1,.26)),3:((-1,.26),),4:((-1,.714),(1,.714)),
                5:((-1,.714),(1,.26)),6:((-1,.26),(1,.26)),8:((-1,.714),(1,.714)),
                10:((-1,.26),),11:((-1,.714),(1,.714))}[i]:
        yield 'terraceHerbs', s*(w*.5+.246), 1.053, -d*q
    if any(x==lot[1] for lot in WINDOW_LOTS):
        from window_views import aerial
        yield 'tvMast', *aerial(i,w,d)


def registry(plan):
    """Every replacement is a single surveyed plan entry. No box/radius cull."""
    groups = defaultdict(list)
    for row in plan['items']:
        groups[row[0]].append(row)
    replace = defaultdict(list)
    for i,x,z,a in LOTS+WINDOW_LOTS:
        kind = 'house'+str(i)
        lot = Frame().yaw((x,0,z),a)
        w,d = SIZES[i]
        cx,_,cz = lot.point((0,0,-d/2))
        if not any(k==kind and math.dist((cx,cz,w,d,a), (u,v,width,depth,yaw))<.001
                   for k,u,v,width,depth,yaw in plan['blocks']):
            raise ValueError(f'{kind} ({x}, {z}) block dimensions changed')
        if not any(tuple(row[1:5])==(x,0,z,a) for row in groups[kind]):
            raise ValueError(f'{kind} ({x}, {z}) pivot changed')
        replace[kind].append((x,z,0))
        for name,u,y,v in fittings(i,x):
            here = lot.point((u,y,v))
            match = [(X,Z,Y) for _,X,Y,Z,*_ in groups[name] if math.dist(here,(X,Y,Z))<.002]
            if len(match)!=1 or match[0] in replace[name]:
                raise ValueError(f'{kind} ({x}, {z}) ambiguous {name} at {here}')
            if i=='Sento' and name in ('bench','cycleSky','cycleInk'):
                angle = a+{'bench':0,'cycleSky':-.239,'cycleInk':.219}[name]
                if not any((x0,z0,y0)==match[0] and abs(a0-angle)<1.e-6
                           for _,x0,y0,z0,a0,*_ in groups[name]):
                    raise ValueError(f'{name} at {here} changed angle')
            replace[name].append(match[0])
    lines = [
        '// Generated by tools/town-art/commute/homes/build.py from surveyed district lots.',
        '// Near and distant models share the exact street pivot. No catchment areas.',
        'const fittings = new Map<string, Set<string>>();',
        'function register(name:string, positions:readonly [number,number,number][]) {',
        ' const group = new Set<string>();',
        ' for (const [x,z,y] of positions) group.add(`${x}:${z}:${y}`);',
        ' fittings.set(name,group);',
        " if(name.startsWith('house')) fittings.set('distantHome'+name.slice(5),group);",
        '}',
    ]
    for name, entries in sorted(replace.items()):
        lines.append(f"register('{name}',[")
        lines += [f' [{x},{z},{y}],' for x,z,y in entries]
        lines.append(']);')
    lines += ['', 'export function replacesDistrict(name:string, x:number, z:number, y:number):boolean {',
              ' return fittings.get(name)?.has(`${x}:${z}:${y}`) ?? false;', '}','']
    print('District plan records:',sum(map(len,replace.values())), 'plus', len(LOTS+WINDOW_LOTS),'distant variants')
    return '\n'.join(lines)


# Hand-specified ratios in linear light. Tint only limewash and upper roof
# pressings. Casework, blinds, metal fixtures and original masters stay intact.
PALETTES = {
    2:  ((.812,.939,1.081), (.446,1.044,1.351)),
    4:  ((1.059,.987,.89), (.798,.866,.796)),
    5:  ((1.083,1.005,.941), (1.223,.835,.781)),
    9:  ((.927,.976,1.122), None),
    10: ((.952,.879,.871), (.787,.814,.886)),
    11: ((.941,1.052,1.127), None),
    12: ((1.074,1.043,.941), (.682,1.082,1.178)),
    14: ((1.063,1.103,1.193), (.817,.976,.982)),
    16: ((.864,.949,.896), (.568,.914,1.061)),
    17: ((.969,.894,.825), (1.237,1.056,.887)),
    19: ((1.054,1.013,1.043), (.874,.982,.764)),
    20: ((.87,.931,1.056), (1.106,.967,.962)),
}


def extract(glb, frame, label):
    """Pack a kit with the same material cache and glass checks as the street."""
    nodes = glb.doc['nodes']
    start = len(nodes)
    for batch in frame.batches.values():
        batch.ids.clear()
    # Keep roof fields distinct from glossy ridge and drip mouldings, without
    # extending the shared material registry used to author the original street.
    fields=[]
    for key,source in (('roof_tile','clay'),('roof_steel','enamel')):
        if key in frame.batches:
            fields.append((key,Frame({source:frame.batches.pop(key)})))
    glb.house(label,[0,0,0],0,frame)
    root = glb.doc['scenes'][0]['nodes'].pop()
    parts = [nodes[j]['mesh'] for j in nodes[root]['children']]
    del nodes[start:]  # Replace temporary origin nodes with registered, named copies.
    for key,roof in fields:
        [m] = extract(glb,roof,label+'Surface')
        glb.doc['meshes'][m]['primitives'][0]['material']=glb.materials[key]
        parts.append(m)
    return parts


def painted(glb, mesh, palette, label, eaves):
    """Reuse all index, UV, position and normal buffers when changing colour."""
    import numpy as np
    doc = glb.doc
    src = doc['meshes'][mesh]['primitives'][0]
    name = doc['materials'][src['material']]['name']
    if name!='HomeLime' and (name not in ('HomeMetal','HomeEnamel','HomeTile','HomeRoofSteel','HomeRoofTile') or palette[1] is None):
        return mesh

    def read(semantic, fmt, width):
        acc = doc['accessors'][src['attributes'][semantic]]
        view = doc['bufferViews'][acc['bufferView']]
        return np.frombuffer(glb.blob,dtype=fmt,offset=view['byteOffset'],
                             count=width*acc['count']).reshape(-1,width)

    col = read('COLOR_0','u1',4).copy()
    if name=='HomeLime':
        ix = slice(None)
        tint = palette[0]
    else:
        ix = read('POSITION','<f4',3)[:,1] >= eaves-.061
        if not np.any(ix):
            return mesh
        tint = palette[1]
    col[ix,:3] = np.rint(np.clip(col[ix,:3]*tint,0,255))
    attrs = dict(src['attributes'],COLOR_0=glb.attr(col,5121,normalized=True))
    return glb.append('meshes',dict(name=label+'_'+name,primitives=[dict(src,attributes=attrs)]))


def roof_materials(glb):
    """Broaden the reflected sun on long slopes, retaining polished cap edges.
    Share the colour/normal fields and use the micro-roughness of matte finishes."""
    mats=glb.doc['materials']
    for key,name,pigment,finish,scale,metal in (
            ('roof_tile','HomeRoofTile','clay','slate',.869,.024),
            ('roof_steel','HomeRoofSteel','metal','stone',.771,.208)):
        src=mats[glb.materials[pigment]]
        rough=mats[glb.materials[finish]]['pbrMetallicRoughness']['metallicRoughnessTexture']
        attrs=dict(src['pbrMetallicRoughness'],metallicRoughnessTexture=rough,
                   roughnessFactor=scale,metallicFactor=metal)
        glb.materials[key]=glb.append('materials',dict(src,name=name,pbrMetallicRoughness=attrs))


def river_roof(glb, mesh, eaves):
    """Route inclined sheets on two existing facades into the coating.
    Neither original primitive nor its vertex attributes are edited."""
    import numpy as np
    doc=glb.doc
    obj=doc['meshes'][mesh]
    src=obj['primitives'][0]
    if src['material']!=glb.materials['metal']:
        return [mesh]

    def read(k,dims):
        a=doc['accessors'][k]
        v=doc['bufferViews'][a['bufferView']]
        code={5126:'<f4',5123:'<u2',5125:'<u4'}[a['componentType']]
        return np.frombuffer(glb.blob,dtype=code,offset=v['byteOffset'],
                             count=dims*a['count']).reshape(a['count'],dims)

    def select():
        pos=read(src['attributes']['POSITION'],3)
        norm=read(src['attributes']['NORMAL'],3)
        tri=read(src['indices'],1).reshape(-1,3)
        v=pos[tri]
        # Leave the windings on rolled seams, gutters, rivets and end caps
        # alone. Only the long skyward faces of the pressed pans are exposed.
        wide=np.linalg.norm(np.cross(v[:,1]-v[:,0],v[:,2]-v[:,0]),axis=1)>.151
        sloped=(norm[tri[:,0],1]>.851)&(norm[tri[:,0],1]<.994)
        sheet=(v[:,:,1].min(1)>eaves-.082)&sloped&wide
        if not sheet.any():
            return None
        return tri[~sheet].ravel(),tri[sheet].ravel()

    portions=select()
    if not portions:
        return [mesh]
    code=doc['accessors'][src['indices']]['componentType']
    parts=[]
    for tag,ix,mat in zip(('Trim','Roof'),portions,(src['material'],glb.materials['roof_steel'])):
        prim=dict(src,indices=glb.attr(ix,code),material=mat)
        parts.append(glb.append('meshes',dict(name=obj['name']+tag,primitives=[prim])))
    return parts


def append_district(glb, originals):
    """After the original eight houses and van, append the two districts.
    Ordinary mesh references let the mirror read each plane in world space.
    """
    from district_parts import FINISH, make, equipment, adjustments
    from window_views import finishes, edge_details, step_return
    nodes, roots = glb.doc['nodes'], glb.doc['scenes'][0]['nodes']
    masters = {nodes[idx]['name']:[nodes[n]['mesh'] for n in nodes[idx]['children']]
               for idx in roots}
    roof_materials(glb)
    styles = {st['id']:st for st in originals}
    parts = {}
    for i in sorted(k for k in SIZES if k not in (1,'Sento')):
        w,d = SIZES[i]
        if i in FINISH:
            styles[i] = dict(FINISH[i],width=w,depth=d)
            parts[i] = extract(glb,make(i),f'HomeDistrict{i}')
        else:
            st = styles[i]
            assert (w,d)==(st['width'],st['depth'])
            service = Frame()
            equipment(service,i,st)
            parts[i] = masters[f'Home{i}']+extract(glb,service,f'HomeDistrict{i}Service')
    total = 0
    for slot,(i,x,z,yaw) in enumerate(LOTS+WINDOW_LOTS,1):
        if i=='Sento':
            from sento import bathhouse
            glb.house('HomeSento',[x,0,z],yaw,bathhouse())
            continue
        view=slot-len(LOTS)
        if view>0:
            label=f'HomeHill{10+view:02d}'
            st,palette=finishes(i,styles[i])
            kit=step_return(glb,masters['Home1East'],label) if i==1 else parts[i]
            kit=[painted(glb,m,palette,label,st['height']) for m in kit]
            changes=edge_details(i,st)
        else:
            label = ('HomeRiver11' if i==0 else
                     f'HomeRiver{slot:02d}' if slot<=10 else f'HomeHill{slot-10:02d}')
            st = styles[i]
            kit = parts[i]
            changes=adjustments(slot,i,st)
        if slot in (6,7):
            kit=[r for m in kit for r in river_roof(glb,m,st['height'])]
        if slot in PALETTES:
            kit = [painted(glb,m,PALETTES[slot],label,st['height']) for m in kit]
        if changes.batches:
            kit = kit + extract(glb,changes,label+'Joinery')
        children = []
        for j,mesh in enumerate(kit):
            prim = glb.doc['meshes'][mesh]['primitives'][0]
            material = glb.doc['materials'][prim['material']]['name']
            name = (material+'_'+label[4:] if material=='HomeFoliage' else label+'_'+material[4:])
            children.append(glb.append('nodes',dict(name=name+'_'+str(j),mesh=mesh)))
            total += glb.doc['accessors'][prim['indices']]['count']//3
        roots.append(glb.append('nodes',dict(name=label,translation=[x,0,z],children=children,
                                            rotation=[0,math.sin(yaw/2),0,math.cos(yaw/2)])))
    print(len(LOTS+WINDOW_LOTS)-1,'district homes', total,'residential triangles and one public bath')
