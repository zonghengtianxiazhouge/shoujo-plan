"""West academic wings. The two rows keep five independently registered solids.
Window coordinates are the original district.py survey, inset from its plaster.
All joints and runs are resolved in metres before the instance groups are built.
"""
from math import pi, atan2
import json
import struct
from collections import defaultdict

import numpy as np

from workshop import DATA, PLAN, FINISH, Frame, layers, tone, tube, rivet, retain
from wing import original
from annex_rooms import dress, dress_end, shade, louvre, exhaust

WEST=-12.
CENTRES=(-84.73,-104.,-123.43,-148.04,-167.36)
STOREY=3.59
WALL=0xe6dfc9
BASE=0x98968a
RIB=0xd4cbb2
SEAL=0x35474a
CORNICE=0x365969


def glass_material(s):
    # The opaque surfaces point directly at the main classroom's tables. Its
    # exterior glazing belongs to ultra-campus. Move the compressed 3-map set
    # once, byte for byte, so the atlas packer recognizes the same material.
    layers['glass']=FINISH['glass']=('CampusGlass','glass',.185,0,1)
    if not s.doc['images']:return  # build --check has no textures
    with (DATA/'ultra-campus.glb').open('rb') as file:
        file.seek(12)
        n,tag=struct.unpack('<2I',file.read(8))
        assert tag==0x4e4f534a
        doc=json.loads(file.read(n))
        start=file.tell()+8
        m,=[a for a in doc['materials'] if a['name']=='CampusGlass']
        p=m['pbrMetallicRoughness']
        for link in (p['baseColorTexture'],p['metallicRoughnessTexture'],m['normalTexture']):
            img=doc['images'][doc['textures'][link['index']]['source']]
            view=doc['bufferViews'][img['bufferView']]
            file.seek(start+view.get('byteOffset',0))
            img['bufferView']=s.view(file.read(view['byteLength']))
            link['index']=s.append('textures',dict(source=s.append('images',img),sampler=0))
    s.materials['glass']=s.append('materials',m)


class Modules:
    """Reuse exactly alike details, including recesses, windows and furnishings."""
    def __init__(self):
        self.calls=defaultdict(list)

    def put(self,name,p,fn,*args):
        assert p.y==(0,1,0)
        self.calls[name,fn,args].append((*p.at,atan2(p.z[0],p.z[2])))

    def emit(self,s):
        names=set()
        for (name,fn,args),positions in self.calls.items():
            assert name not in names,name
            names.add(name)
            p=Frame()
            fn(p,*args)
            s.send('AnnexWest'+name,p,positions)


def shell(p):
    # Exposed aggregate stem wall, two finished floor slabs and the roof.
    p.box(0,.016,0,13.47,.074,18.90,0x999381,'terrazzo')
    for y in (0,STOREY):
        f=p.local((0,y,0))
        f.box(0,.06,0,13.08,.025,18.51,0xc2ac89,'oak')
        f.box(0,3.502,0,13.48,.222,18.91,0xd6d1bd,'acoustic')
        # A circulation core separates opposing rooms. The back of each
        # end classroom turns under the side lintels without a sky crack.
        f.box(0,1.73,0,6.50,3.35,13.36,0xb9af96,'wall')
        for sign in (-1,1):
            side=f.yaw((6.74*sign,0,0),pi/2*sign)
            face(side,7,2.623,18.91,2.249,1.752,1.843)
            side.box(0,.131,-.285,13.54,.148,.042,0x916d50,'trim')
            side.box(0,.94,-.264,18.5,.048,.103,0xc49362,'birch',bevel=.003)
            side.box(0,3.261,-.29,18.51,.109,.086,0xc0b895,'enamel')
            # Classroom reveals are full depth at the two internal piers.
            for j in (-1.5,1.5):
                side.box(j*2.623,1.72,-1.861,.114,3.34,3.29,0xc8c0a8,'wall')
            # The flank windows open into one continuous end room.
            for j in (-1,1):
                g=side.local((j*6.602,0,-1.857))
                g.box(0,1.726,0,.129,3.331,3.27,0xc9c3ab,'wall')
                g.box(0,.168,0,.149,.203,3.27,0x82624a,'trim')


def face(p,n,pitch,length,w,h,y):
    aperture=w+.088
    bottom,top=y-h/2-.044,y+h/2+.044
    # The strips stop at the measured window edges. No opaque underlying
    # plane spans the glass. A deep jamb shades both sill and upper bead.
    p.box(0,bottom/2+.012,-.125,length,bottom-.024,.25,WALL,'wall',
          shade=[.71,.71,.97,.97])
    p.box(0,(3.394+top)/2,-.125,length,3.394-top,.25,WALL,'wall',
          shade=[1.,1.,.737,.737])
    for k in range(n+1):
        a=-length/2 if k==0 else (k-(n+1)/2)*pitch+aperture/2
        b=length/2 if k==n else (k-(n-1)/2)*pitch-aperture/2
        p.box((a+b)/2,y,-.125,b-a,h+.088,.25,WALL,'wall')
    p.box(0,.158,.016,length,.29,.047,BASE,'terrazzo',bevel=.006)
    p.box(0,.321,.026,length,.035,.065,0xb1aa97,'terrazzo',bevel=.006)
    p.box(0,.351,.003,length,.012,.014,0x908874,'enamel')
    for i in range(1,n):
        x=(i-n/2)*pitch
        p.box(x,1.872,.018,.115,3.032,.046,0xd2c8ad,'wall',bevel=.009)
        p.box(x,3.246,.025,.151,.222,.077,0xc3beae,'terrazzo',bevel=.004)


def sash(p,w,h):
    # All dimensions are relative to the centre of one existing pane.
    # A single optical surface sits in a sealed double-running aluminium frame.
    p.plane(0,0,-.111,w,h,0xe3f1f6,'glass',uv=[(0,1),(1,1),(1,0),(0,0)])
    p.rim(0,0,-.116,w+.089,h+.089,.045,.138,0x44615f,'enamel',.004)
    p.rim(0,0,-.089,w-.001,h-.001,.018,.065,0x77908a,'enamel',.002)
    p.rim(0,0,-.104,w-.037,h-.037,.009,.019,0x263c43,'rubber')
    p.rim(0,0,.006,w+.164,h+.163,.041,.041,0xf0e6d1,'terrazzo',.003)
    beam=h/2-.411
    p.box(0,beam,-.089,w-.029,.061,.069,0x537472,'enamel',bevel=.004)
    p.box(0,beam+.022,-.052,w-.026,.009,.011,0xb3bcab,'metal')
    p.box(0,0,-.093,.064,h-.044,.083,0x486969,'enamel',bevel=.004)
    p.box(.019,0,-.049,.013,h-.038,.014,0x99b0a8,'metal')
    p.box(0,-.156,-.038,.043,.157,.022,SEAL,'rubber',bevel=.002)
    p.pipe((0,-.139,-.034),(.084,-.184,-.007),.01,0xb0b5ab,'metal',n=8)
    # Coping, a concealed sill drip and deep interior return.
    p.section(0,-h/2-.066,.028,w+.162,
              [(-.046,-.122),(-.046,.104),(-.008,.122),(.037,.122),(.057,-.122)][::-1],
              0xb6b5a6,'terrazzo')
    p.box(0,-h/2-.106,.125,w+.129,.025,.026,0x737b74,'metal',bevel=.003)
    p.box(0,-h/2-.05,-.211,w+.061,.067,.225,0xb88758,'birch',bevel=.004)
    p.box(0,h/2+.189,.09,w+.232,.062,.245,0x456060,'enamel',bevel=.004)
    p.box(0,h/2+.211,.215,w+.241,.088,.033,0x749389,'enamel',bevel=.006)
    p.box(0,h/2+.259,.105,w+.249,.018,.273,0xbcc6ae,'metal',bevel=.003)
    for s in (-1,1):
        p.box(s*(w/2-.072),h/2+.121,.092,.026,.117,.163,0x456361,'enamel')
        p.box(s*(w/2-.072),h/2+.139,.175,.05,.058,.011,0x90a597,'metal')


def cornice(f,y,w,roof,end=False):
    # Turn each skin through the corner at its own gauge. An ordinary square
    # section of a complete fascia would leave a stone cross-cut on one side.
    def band(dy,z,h,d,c,key,bevel=0):
        if not end:
            f.box(0,y+dy,z,w,h,d,c,key,bevel=bevel)
            return
        inner,outer=max(0,z-d/2),z+d/2
        f.box(0,y+dy,(inner+outer)*.5,w+2*outer,h,outer-inner,c,key,bevel=bevel)
        if inner:
            for side in (-1,1):
                f.box(side*(w*.5+z),y+dy,inner*.5,d,h,inner,c,key,
                      bevel=min(bevel,inner*.22))
    if roof:
        band(-.042,.263,.278,.093,0x637878,'enamel')
        band(-.209,.208,.165,.49,0xbcb49d,'terrazzo')
        band(-.137,.382,.084,.152,0x243946,'enamel',.005)
        band(.011,.364,.254,.194,CORNICE,'enamel',.008)
        band(-.071,.456,.026,.028,0x6c888e,'metal',.003)
        band(.155,.369,.05,.202,0x779497,'enamel',.005)
        band(-.291,.277,.051,.037,0x6b7e73,'enamel',.005)
    else:
        band(-.076,.117,.154,.335,0xb1ae9e,'terrazzo')
        band(-.109,.255,.077,.091,0x697e78,'enamel',.005)
        band(.028,.182,.151,.248,0x8a9e93,'enamel',.005)
        band(.113,.151,.034,.318,0xbfc6ba,'metal',.003)


def roof(p,x0,a,b,north,south):
    # Each roof stops at the shared expansion joint. No stacked eaves.
    centre=(a+b)*.5
    span=b-a
    p.box(x0,7.179,centre,13.484,.177,span,0x98a2a0,'terrazzo')
    p.box(x0,7.267,centre,14.072,.046,span,0x8a9492,'enamel')
    for sign in (-1,1):
        edge=p.yaw((x0+6.74*sign,0,centre),sign*pi/2)
        cornice(edge,3.55,span,False)
        cornice(edge,7.337,span,True)
    for end,enabled,angle in ((a,north,pi),(b,south,0)):
        if not enabled:continue
        f=p.yaw((x0,0,end),angle)
        f.box(0,7.267,.148,14.072,.046,.296,0x8a9492,'enamel')
        cornice(f,3.55,13.48,False,True)
        cornice(f,7.337,13.48,True,True)


def corners(p):
    # The exposed ends have a deep masonry return and a continuous skirting.
    # Stay within 178 mm of the end so the nearest drain shoe remains clear.
    for side in (-1,1):
        for level in (0,STOREY):
            f=p.local((6.533*side,level,0))
            f.box(0,1.733,-.062,.508,3.326,.216,0xd8cfb9,'terrazzo',bevel=.01)
            f.box(0,.159,-.033,.562,.312,.282,BASE,'terrazzo',bevel=.009)
            f.box(0,.332,-.03,.584,.048,.294,0xbeb9a6,'terrazzo',bevel=.005)
            f.box(0,3.301,-.029,.582,.206,.288,RIB,'terrazzo',bevel=.008)
            f.box(0,3.176,-.029,.551,.045,.267,0x9e9b87,'terrazzo',bevel=.005)
            # A shallow inset and a tone change between the cast panels give
            # the arris some scale without another full stack of tile courses.
            for j in range(5):
                f.box(0,.642+.558*j,-.028,.484,.551,.181,
                      (0xddd4bb,0xe0d6c1,0xd8cebc)[j%3],'terrazzo',bevel=.004)
            f.box(.216*side,1.756,.055,.041,2.8,.037,0xbbb29b,'terrazzo',bevel=.005)
            f.box(-.216*side,1.756,.054,.032,2.8,.026,0xbdb29e,'terrazzo',bevel=.004)


def endface(p):
    for floor in (0,STOREY):
        f=p.local((0,floor,0))
        face(f,4,3.,12.98,2.56,1.883,1.913)
        f.box(0,.939,-.231,12.98,.056,.203,0xc08f57,'birch',bevel=.003)


def solid_end(p):
    # Original blind elevation. Deep external louvres and mechanical bays
    # instead of a fictitious playable entrance on a sealed collision block.
    p.box(0,3.565,-.125,12.98,7.08,.25,WALL,'wall')
    p.box(0,.178,.021,12.98,.328,.069,0xa5a18e,'terrazzo')
    for j in (-1,0,1):
        x=j*3.926
        for y in (1.835,5.424):
            f=p.local((x,y,0))
            f.box(0,0,.014,3.546,2.685,.036,0xccc6b4,'wall')
            f.rim(0,0,.036,3.539,2.682,.063,.063,0xe7ddc5,'terrazzo',.004)
            f.box(0,-.581,.036,3.381,.022,.015,0xa59f8e,'terrazzo')


def wing_joint(p):
    # Side faces of the joint meet both existing stems. The weather cover
    # runs up to the underside of the eaves and encloses the two rain lines.
    for y in (0,STOREY):
        f=p.local((0,y,0))
        f.box(0,1.706,.061,.678,3.371,.123,0xbca58b,'terrazzo',bevel=.013)
        f.box(0,1.856,.105,.502,2.991,.068,0xa67351,'tile',bevel=.006)
        for i in range(16):
            f.box(0,.472+i*.183,.144,.491,.174,.014,
                  (0xb58157,0xb37350,0xbb8260,0xa9785b)[i%4],'tile',bevel=.003)
        f.box(0,.169,.079,.744,.339,.163,0x969383,'terrazzo',bevel=.009)
        f.box(0,3.29,.11,.727,.175,.156,RIB,'terrazzo',bevel=.005)
        for x in (-.236,.236):
            f.box(x,1.829,.15,.024,2.958,.021,0x815739,'enamel',bevel=.002)
    p.box(0,7.36,.46,.052,.302,.019,0x789193,'metal',bevel=.003)


def pipe(p):
    # Banded cast rainwater pipe with a dog-leg and a drain shoe.
    for y in (0,STOREY):
        f=p.local((0,y,0))
        tube(f,[(0,.137,.077),(0,3.291,.077),(0,3.339,.089),(0,3.38,.155),
                (0,3.406,.215)],.041,0x597b76,'enamel',12)
        for h in (.334,1.525,2.984):
            f.box(0,h,.025,.092,.05,.053,0x49595c,'metal',bevel=.004)
            tube(f,[(0,h-.017,.077),(0,h+.017,.077)],.046,0x45565a,'metal',12)
        tube(f,[(0,.174,.077),(0,.263,.077)],.047,0x436262,'enamel',12)
    p.box(0,.08,.077,.153,.17,.144,0x969885,'terrazzo',bevel=.005)
    p.box(0,3.802,.082,.139,.268,.156,0x587973,'enamel',bevel=.009)


def nameplate(p):
    # The precise existing six school glyphs from the entrance lintel.
    old=original('schoolWing')
    xyz=old['p'][old['tri']]
    centre=xyz.mean(1)
    sel=(abs(centre[:,0])<2.9)&(abs(centre[:,1]-3.755)<.343)&(np.max(abs(xyz[:,:,2]-3.978),1)<.001)
    assert sel.sum()==1077
    old['p']=(old['p']-[0,3.755,3.978])*.417+[0,0,.108]
    retain(p,old,sel,'print')
    p.box(0,0,.053,2.693,.498,.097,0x204c50,'enamel',bevel=.014)
    p.rim(0,0,.102,2.601,.422,.013,.015,0xd3ac65,'brass',.002)
    for sign in (-1,1):
        p.box(sign*1.118,0,-.022,.105,.379,.070,0x776949,'metal')
        for s in (-1,1):rivet(p,sign*1.246,s*.145,.103,.008)


def assemble(s):
    positions=[(x,y,z,a) for k,x,y,z,a in PLAN['items'] if k=='annexWest']
    assert positions==[(WEST,0,z,0) for z in CENTRES]
    assert all([x,z,13.81,19.3,0,7.421,a] in PLAN['walls'] for x,_,z,a in positions)
    glass_material(s)
    modules=Modules()
    put=modules.put
    unique=Frame()
    for i,(x,_,z,_) in enumerate(positions):
        block=Frame().local((x,0,z))
        put('Shell',block,shell)
        north=i==len(CENTRES)-1 or z-CENTRES[i+1]>20
        south=i==0 or CENTRES[i-1]-z>20
        a=z-9.455 if north else (z+CENTRES[i+1])*.5
        b=z+9.455 if south else (z+CENTRES[i-1])*.5
        roof(unique,x,a,b,north,south)
        if not north:
            gap=z-CENTRES[i+1]-18.91
            unique.box(x,3.547,a,13.479,7.108,gap,0xbab49b,'wall')
            for sign in (-1,1):
                put('Masonry',Frame().yaw((x+sign*6.74,0,a),sign*pi/2),wing_joint)
        for edge in (-1,1):
            transverse=block.yaw((0,0,edge*9.455),pi if edge<0 else 0)
            for floor in (0,STOREY):
                dress_end(put,transverse.local((0,floor,0)),(i+int(floor>0)+int(edge<0))%2)
        if north:
            # Recess the plant-room return by 128 mm. Even the lower fan
            # guards fit within the original +/-9.65 m passage boundary.
            cap=block.yaw((0,0,-9.327),pi)
            put('Return',cap,solid_end)
            put('Corner',block.yaw((0,0,-9.455),pi),corners)
            for j in (-1,0,1):
                for floor in (0,STOREY):
                    station=cap.local((j*3.926,1.943+floor,.067 if j else .046))
                    if j==0:
                        put('Grille',station,louvre)
                    else:put('Extractor',station,exhaust)
        if south:
            end=block.local((0,0,9.455))
            put('Gable',end,endface)
            put('Corner',end,corners)
            for floor in (0,STOREY):
                for j in range(4):
                    o=end.local((j*3-4.5,floor+1.913,0))
                    put('EndSash',o,sash,2.56,1.883)
                    shade(put,o,True,i*3+j+(5 if floor else 0))
            put('Plaque',end.local((0,4.085,.05)),nameplate)
        for sign in (-1,1):
            side=block.yaw((6.74*sign,0,0),pi*sign/2)
            for j in range(-3,4):
                for floor in (0,STOREY):
                    o=side.local((2.623*j,1.843+floor,0))
                    put('Sash',o,sash,2.249,1.752)
                    shade(put,o,False,(i*5+sign*3+j*13+(4 if floor else 0))%17)
            if sign==1 and i in (1,4):
                put('Plaque',side.local((0,4.082,.05)),nameplate)
            for j in (-1,1):
                put('Rain',side.local((j*9.18,0,0)),pipe)
            dress(put,side,i,sign)
    modules.emit(s)
    s.send('AnnexWestFascia',unique,[(0,0,0,0)])
    print('West Annex:',len(positions),'blocks,',len(modules.calls),'kits',flush=True)
