"""School soda machines and court water dispenser. Coordinates in metres, front at +Z, Y up."""
import ctypes
from math import pi, sin, cos, tau
import os
from pathlib import Path
import sys

if __name__ in ('__main__','kiosk'):
    for setting in ('OPENBLAS_NUM_THREADS','OMP_NUM_THREADS','MKL_NUM_THREADS','OPENCV_FOR_THREADS_NUM'):
        os.environ[setting] = '1'
    if os.name=='nt':
        ctypes.windll.kernel32.SetPriorityClass(ctypes.c_void_p(-1),0x40)

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
DATA = ROOT/'assets/life3d'
TARGET = DATA/'ultra-kiosk.glb'
LAYOUT = ROOT/'src/life3d/walk/kiosk-layout.ts'
sys.path[:0] = [str(HERE.parent/'homes'),str(HERE.parents[1]/'interiors')]

import cv2
import numpy as np
from model import FINISH, Batch, Frame, GLB, mul, rgb, tone
from craft import disk, column, leaf, slab, lathe, edge, path
from printwork import GOODS, artwork, coord
from water import WATER, fountain, water_ink

cv2.setNumThreads(1)
cv2.ocl.setUseOpenCL(False)
# These are local material slots for the existing geometric primitives. The
# exporter owns a single process so the residential exporter is untouched.
FINISH.update({
    'case': ('KioskEnamel','coat',.328,.114,.481),
    'metal': ('KioskMetal','zinc',.429,.629,.533),
    'trim': ('KioskPolymer','coat',.346,.021,.198),
    'seal': ('KioskGasket','pebble',.738,.008,.426),
    'window': ('KioskGlass','pane',.098,.047,1.),
    'goods': ('KioskLabel','ink',.368,.047,1.),
    'power': ('KioskOpal','led',.317,0.,1.),
    'chrome': ('KioskChrome','coat',.156,.886,.352),
    'mark': ('KioskWaterPrint','ink',.385,.025,1.),
})
WHITE, IVORY, DARK, RUBBER = 0xF8F8F3,0xEFEFDF,0x253437,0x1D2429
SILVER, GUN, EDGE = 0xCFD8D8,0x657479,0x929FA3
SUNK, TEAL = 0x0F1B21,0x246F71
LED = (0xE0F8FF,0x69BCEF,0xF19855,0x73DEB5,0xFCBD48)
SITES = (
    ('KioskA',38.102,.011,-44.014),
    ('KioskB',39.392,.011,-44.014),
    ('KioskCourt',49.,0.,-116.334),
)
# Left to right, lower to upper. Preserve the nine selector centres per
# row. All products are the same price as the old single-price display.
ORDER = (
    ((8,8,9,10,11,15,15,13,13),(2,0,0,4,7,14,3,12,1),(5,1,1,5,5,0,6,6,2)),
    ((13,13,15,15,9,11,10,8,8),(12,12,3,1,1,7,2,4,14),(0,6,6,0,0,2,5,5,1)),
    ((8,10,9,9,11,15,15,13,13),(0,0,6,7,4,2,12,3,12),(5,5,5,1,1,1,5,2,2)),
)


class KioskGLB(GLB):
    def __init__(self):
        super().__init__()
        self.doc['asset']['generator'] = 'Aoniwa / UMIKAZE'
        self.inks = artwork()

    def material(self,key):
        if key in self.materials:
            return self.materials[key]
        if key not in ('goods','mark','window','power'):
            ident = super().material(key)
            mat = self.doc['materials'][ident]
            mat['normalTexture']['scale'] = {'metal':.507, 'case':.684, 'trim':.39, 'seal':.874, 'chrome':.134}[key]
            return ident
        name,_,roughness,metal,_ = FINISH[key]
        pbr = {'metallicFactor':metal,'roughnessFactor':roughness}
        mat = {'name':name,'pbrMetallicRoughness':pbr}
        if key in ('goods','mark'):
            # Independent print sheets keep the bottle wraps and safety
            # decals mip-safe. Limit embossing to broad islands of ink.
            label = 'Umikaze' if key=='goods' else 'CampusWater'
            ink = self.inks if key=='goods' else water_ink()
            pbr['baseColorTexture'] = self.texture(ink,label+'Print')
            size = 1024 if key=='goods' else 512
            paper = cv2.resize(ink,(size,size),interpolation=cv2.INTER_AREA)
            paper = cv2.cvtColor(paper,cv2.COLOR_RGB2GRAY).astype('f')/255
            orm = np.full((size,size,3),255,dtype=np.uint8)
            orm[:,:,1] = np.rint(78.+paper*31.).astype(np.uint8)
            relief = np.full_like(orm,255)
            for axis in (0,1):
                grad = np.roll(paper,1,axis)-np.roll(paper,-1,axis)
                relief[:,:,1-axis] = np.rint(127.5+(-6. if axis==0 else 6.)*grad).astype(np.uint8)
            mat['normalTexture'] = self.texture(relief,label+'InkRelief')
            pbr['roughnessFactor'] = 1.
            pbr['metallicRoughnessTexture'] = self.texture(orm,label+'InkGloss')
            self.inks = None
        if key=='window':
            mat['alphaMode'] = 'BLEND'
            mat['doubleSided'] = True
            pbr['baseColorFactor'] = [1.,1.,1.,.137]
        if key=='power':
            strip = np.array([[(c>>16)&255,(c>>8)&255,c&255] for c in LED],dtype=np.uint8)
            strip = np.tile(np.repeat(strip,16,axis=0)[None,:,:],(16,1,1))
            mat['emissiveTexture'] = self.texture(strip,'UmikazeLED')
            mat['emissiveFactor'] = [.821,.824,.812]
        self.materials[key] = self.append('materials',mat)
        return self.materials[key]


def print_plate(q,key,x,y,z,w,h,c=WHITE):
    uv = [coord(key,u,v) for u,v in ((0,1),(1,1),(1,0),(0,0))]
    q.plane(x,y,z,w,h,c,'goods',uv=uv)


def glow(q,x,y,z,w,h,index):
    uv = ((index+.5)/len(LED),.5)
    q.plane(x,y,z,w,h,LED[index],'power',uv=[uv]*4)


def pin(q,x,y,z,r=.005):
    # A small cross recess catches light at a different angle than its rim.
    p = q.local((x,y,z))
    disk(p,0.,0.,0.,r,.00186,SILVER,n=12)
    # Three non-overlapping arms, clear of the disk by .36 mm.
    t = p.roll((0.,0.,0.),pi*.25)
    t.plane(0.,0.,.00222,r*1.36,r*.233,DARK,'seal')
    for k in (-1,1):
        t.plane(0.,r*.39825*k,.00222,r*.233,r*.5635,DARK,'seal')


def sleeve(q,index,lo,hi,r,rings):
    """Index the front of the wrap at u = .5 and keep the seam behind."""
    batch = q.batches.setdefault('goods',Batch())
    first = len(batch.vertices)
    for k in range(rings+1):
        a = (k+rings//4)%rings*tau/rings
        normal = (cos(a),0.,-sin(a))
        for h,v in ((lo,1.),(hi,0.)):
            p = q.point((r*normal[0],h,r*normal[2]))
            t = coord(index,k/rings,v)
            batch.vertices.append((*p,*q.vector(normal),*t,1.,1.,1.))
        if k:
            i = first+2*k
            batch.indices.extend((i-2,i,i+1,i-2,i+1,i-1))


def vessel(q,profile,colour,mat,top=False):
    # Wrapped label and shell have identical ring coordinates. There is
    # no inner cylinder behind the ink and no closing face at a sleeve end.
    lathe(q,profile,colour,mat,32)
    if top:
        h,r = profile[-1]
        q.face([(r*cos(j*tau/32),h,-r*sin(j*tau/32)) for j in range(32)],colour,mat)


def sample(q,index):
    """Actual shelf samples with rolled can ends or a molded neck and cap."""
    *_,cap,style = GOODS[index]
    cap = int(cap,16)
    if style in ('can','mini'):
        r = .0324 if style=='can' else .0271
        h = .132 if style=='can' else .107
        vessel(q,[(0.,r-.0038),(.0019,r-.003),(.0049,r-.001),(.007,r)],SILVER,'metal')
        sleeve(q,index,.007,h-.011,r,32)
        vessel(q,[(h-.011,r),(h-.009,r-.00016),(h-.005,r-.003),
                 (h-.0039,r-.0039),(h-.003,r-.003),(h-.001,r-.0024),
                 (h,r-.00364),(h-.0009,r-.0048),(h-.002,r-.0056)],
              cap if style=='mini' else SILVER,'metal',True)
        # Stamped opening and a ring pull. Keep the carbonated drink tops
        # bright enough to separate from the white tray above.
        column(q,0.,h-.002,.007,.0087,.00057,GUN,'metal',16)
        column(q,0.,h-.00143,.007,.0081,.00031,EDGE,'metal',16)
        pts = [(.0056*sin(t),h-.00069,-.005+.0095*cos(t)) for t in np.arange(14)*tau/14]
        path(q,pts,.00116,SILVER,'metal',5,True)
        column(q,0.,h-.0023,-.001,.0026,.0026,SILVER,'metal',12)
        return h
    r = .0338 if style=='sport' else .0327
    h = {'sport':.190,'pet':.184,'tall':.195}[style]
    low = .036 if style=='tall' else .028
    hi = h-.067 if style=='tall' else h-.057
    body = {0:0x9DCBD6,1:0xBAD6E1,2:0xEDD689,3:0xBF7337,4:0xF9E6C8,5:0xD0E4ED,
            7:0xEB9D31,12:0xC2AA42,13:0xA4632C,15:0xD4AB71}[index]
    # Rounded foot and two reinforcing ribs.
    vessel(q,[(0.,r-.007),(.001,r-.003),(.005,r-.0005),(.009,r-.0002),
             (.012,r-.0007),(.015,r-.0024),(.017,r-.0021),(.019,r),(.021,r-.00052),
             (.023,r-.0014),(.025,r-.00066),(low,r)],body,'trim')
    sleeve(q,index,low,hi,r,32)
    vessel(q,[(hi,r),(hi+.003,r-.00115),(hi+.006,r-.0002),
             (hi+.009,r-.0005),(hi+.013,r-.0017),
             (h-.033,.024),(h-.027,.0162),(h-.022,.013)],
          body,'trim')
    vessel(q,[(h-.022,.013),(h-.021,.016),(h-.020,.0164),(h-.019,.0138),
             (h-.017,.01448),(h-.016,.01408),(h-.015,.0151),(h-.002,.0151),
             (h-.0005,.0141),(h,.0127)],cap,'trim',True)
    for k in range(16):
        p = q.yaw((0.,0.,0.),k*tau/16)
        p.box(0.,h-.0084,.0151,.0012,.0106,.00061,tone(cap,.925),'trim')
    return h


def pilot(q,x,y,z,w,h,index):
    points = [(x+u,y-v,z) for u,v in edge(w,h,h*.487,4)]
    uv = ((index+.5)/len(LED),.5)
    q.face(points,LED[index],'power',uv=[uv]*len(points))


def lens(q,x,y,z,colour):
    # Pushbutton with a sprung inner bezel and a separate position LED.
    leaf(q,x,y,z,.073,.035,.008,RUBBER,'seal',r=.015,bevel=.0016,sides=6)
    leaf(q,x,y,z+.006,.067,.030,.006,EDGE,'metal',r=.014,bevel=.0016,sides=5)
    leaf(q,x,y,z+.01,.061,.024,.008,WHITE,'trim',r=.011,bevel=.002,sides=5)
    rim = (0x4599C2 if colour==1 else 0xDE8241)
    leaf(q,x,y,z+.0142,.042,.008,.001,rim,'trim',r=.0039,bevel=.00037,sides=4)
    pilot(q,x,y,z+.01497,.036,.0047,colour)
    disk(q,x+.044,y,z-.0024,.0052,.0022,GUN,'metal',16)
    pilot(q,x+.044,y,z+.0001,.0069,.0069,3)


def reflector(q,y):
    # Rolled side edges of the light well. The first derivative, and thus
    # the highlight, turns gradually from the rear wall towards the lens.
    section = ((.045,.197,.877),(.053,.182,.917),(.063,.171,.946),
               (.078,.164,.968),(.093,.1623,.984),(.196,.1623,.99),
               (.214,.165,.984),(.233,.174,.991),(.245,.187,1.),
               (.251,.213,1.),(.2535,.273,.96))
    grid = [[((x,y+h,z),light*(1.-.092*(abs(x)/.544)**6)) for x in (-.544,-.483,-.343,.343,.483,.544)]
            for h,z,light in section]
    q.patch(grid,0xDCE7E2,'trim',lambda v:(v[0]/.28,-(v[1]+.46*v[2])/.28))
    for i in (-1,1):
        # End stops cap the fluorescent bar, leaving its original position
        # and both the forward and downward emitting faces unchanged.
        q.box(i*.530,y+.246,.317,.013,.018,.029,GUN,'metal',bevel=.0012)
        q.box(i*.536,y+.249,.269,.012,.014,.078,IVORY,'trim',bevel=.0012)


def socket(q,style):
    # Physical sample holder. Keep the rim below the reinforcing bead
    # and the bottom of the can clear of the hard stops.
    r = {'mini':.0271,'can':.0324,'sport':.0338}.get(style,.0327)
    lathe(q,[(.0,r+.0046),(.0031,r+.0044),(.0056,r+.0037),
             (.006,r+.0022),(.00547,r+.0009),(.0001,r+.00076)],0x97ADAE,'trim',24)
    column(q,0.,-.0001,0.,r+.001,.00065,0x8DA09D,'trim',24)


def selection(q,style):
    # Physical milk-white liner, angled lamp baffle and retaining bar.
    for row,products in enumerate(ORDER[style]):
        y = .886+.298*row
        led = 2 if row==0 else 1
        reflector(q,y)
        q.box(0.,y+.033,.263,1.092,.024,.208,IVORY,'case',bevel=.003)
        q.box(0.,y+.260,.246,1.085,.013,.171,WHITE,'trim',bevel=.002)
        # Lamp faces the back row, with a narrow visible opal strip.
        q.box(0.,y+.247,.318,1.057,.014,.026,0xCCDEDD,'trim',bevel=.002)
        glow(q,0.,y+.247,.33121,1.045,.0081,0)
        glow(q.tilt((0.,y+.2398,.317),pi/2),0.,0.,0.,1.045,.020,0)
        q.box(0.,y+.046,.359,1.083,.008,.006,SILVER,'metal',bevel=.001)
        # The shelf projects outside the glazed compartment and carries
        # the selector strip. A brush gasket closes each horizontal joint.
        q.box(0.,y,.382,1.105,.088,.089,0xE4E6DA,'case',bevel=.004)
        q.box(0.,y+.041,.425,1.091,.0034,.008,EDGE,'metal',bevel=.001)
        q.box(0.,y-.042,.419,1.09,.003,.016,RUBBER,'seal')
        q.box(0.,y-.026,.428,1.09,.026,.004,0xA0B2AE,'metal',bevel=.0005)
        for col,index in enumerate(products):
            x = (col-4)*.119
            theta = .046*sin(3.4*row+3.18*col+1.681*style)
            item = q.yaw((x,y+.045,.269+.003*sin(col*2.7)),theta)
            socket(item,GOODS[index][-1])
            h = sample(item.local((0.,.00055,0.)),index)
            assert h+.045<.2535
            print_plate(q,'cold' if row else 'hot',x,y+.022,.4268,.098,.031)
            lens(q,x,y-.017,.432,led)
        q.plane(0.,y+.149,.397,1.093,.210,0xE6F3F8,'window')
        for s in (-1,1):
            q.box(s*.546,y+.149,.399,.008,.217,.011,DARK,'seal',bevel=.001)


def louvers(q,x,y,z,w,h,count,side=False):
    """Folded, projecting ventilation slots over a dark metal recess."""
    step = h/count
    depth = .0043 if side else .009
    leaf(q,x,y,z+depth*.25,w+.016,h+.012,depth*.78,DARK,'seal',r=.007,bevel=.001)
    for j in range(count):
        rib = q.tilt((x,y+(j-(count-1)*.5)*step,z+depth),-.244 if side else -.574)
        rib.box(0.,0.,0.,w,step*.87,.003,GUN,'metal',bevel=.0008)
        rib.box(0.,-step*.406,.0009,w-.002,step*.127,.0036,EDGE,'metal',bevel=.0005)
    for i in range(1+int(w>.5)):
        q.box((i-.5)*w*.356+x if w>.5 else x,y,z+depth*1.18,.008,h+.004,
              depth*.82,EDGE,'metal',bevel=.001)


def base(q,style):
    # The pair sits on turf at -.0025 with blades up to .11, the court
    # machine on CampusFlags at .012. Cast the riser inside the old plinth.
    if style!=2:
        slab(q,0.,.044,0.,1.246,.126,.748,0x989895,'seal',r=.023,bevel=.006)
        bottom = .107
    else:
        bottom = .011
    for i in (-1,1):
        for j in (-1,1):
            p = q.local((i*.497,bottom,j*.263))
            slab(p,0.,.006,0.,.176,.012,.141,DARK,'seal',r=.009,bevel=.002)
            slab(p,0.,.014,0.,.173,.005,.137,EDGE,'metal',r=.009,bevel=.001)
            for k in (-1,1):
                column(p,k*.065,.0165,0.,.009,.006,SILVER,'metal',6)
            if style==2:
                column(p,0.,.016,0.,.032,.036,GUN,'metal',12)
                column(p,0.,.025,0.,.039,.016,SILVER,'metal',6)
                p.box(0.,.083,0.,.102,.071,.089,DARK,'metal',bevel=.003)
            else:
                p.box(0.,.020,0.,.081,.010,.079,DARK,'metal',bevel=.002)
    q.box(0.,.142,0.,1.211,.020,.707,DARK,'seal',bevel=.004)
    if style==2:
        q.box(0.,.083,0.,1.056,.083,.492,SUNK,'seal',bevel=.003)
        q.box(0.,.107,.288,.902,.048,.019,GUN,'metal',bevel=.003)
        for i in range(19):
            q.box((i-9)*.044,.106,.299,.032,.013,.005,SUNK,'seal',bevel=.001)


def chassis(q,style,coat):
    # Full-thickness folded sides and rain cap. The top cabinet is empty
    # between the liner and glass, leaving real clearance for each sample.
    q.box(0.,.996,-.113,1.162,1.688,.522,coat,'case',bevel=.006)
    for sign in (-1,1):
        side = q.yaw((0.,0.,0.),sign*pi/2)
        leaf(side,0.,.999,.602,.752,1.694,.045,coat,'case',r=.017,bevel=.006,sides=5)
        # Side poster is inside the rounded returns, leaving the 41 mm
        # shared air gap between both front-gate cabinets untouched.
        print_plate(side,'side'+str(int(style==1)),.0,1.076,.62482,.615,1.233)
        side.box(0.,1.747,.625,.669,.016,.0025,IVORY,'case',bevel=.0006)
        louvers(side,0.,.302,.6246,.463,.172,8,side=True)
        for i in (-1,1):
            for y in (.205,1.797):
                pin(side,i*.317,y,.62461,.006)
        # Tapering warm white side walls inside the vitrine.
        q.box(sign*.564,1.305,.261,.032,.961,.23,IVORY,'case',bevel=.004)
        q.box(sign*.581,1.308,.388,.062,1.019,.045,coat,'case',bevel=.005)
        q.box(sign*.552,1.308,.405,.007,1.002,.014,EDGE,'metal',bevel=.0016)
        for yy in (.481,1.071,1.69):
            p = q.local((sign*.614,yy,.353))
            column(p,0.,-.05,.017,.0124,.102,EDGE,'metal',14)
            for h in (-.046,-.007,.031):
                column(p,0.,h,.017,.014,.019,coat,'case',14)
    # The folded cap overhangs the door; dark reveal continues around
    # the shoulders and is still legible in the distant rear view.
    slab(q,0.,1.842,.002,1.235,.014,.751,DARK,'seal',r=.013,bevel=.003)
    slab(q,0.,1.8615,.003,1.256,.025,.772,coat,'case',r=.016,bevel=.004,sides=5)
    q.box(0.,1.817,.279,1.162,.043,.262,coat,'case',bevel=.004)
    q.box(0.,1.798,.263,1.096,.016,.286,WHITE,'trim',bevel=.003)
    q.box(0.,1.763,.287,1.102,.054,.234,IVORY,'case',bevel=.003)
    q.box(0.,1.7373,.391,1.097,.006,.041,RUBBER,'seal',bevel=.001)
    q.box(0.,1.767,.405,1.084,.008,.003,EDGE,'metal',bevel=.001)
    q.box(0.,1.774,.405,1.084,.003,.003,TEAL,'trim')
    for side in (-1,1):
        q.box(side*.582,.477,.377,.012,.641,.008,EDGE,'metal',bevel=.001)
        for y in (.182,.778):
            pin(q,side*.582,y,.3813,.0043)
    q.box(0.,.821,.272,1.158,.042,.289,coat,'case',bevel=.006)
    q.box(0.,.841,.361,1.119,.008,.118,DARK,'seal',bevel=.001)
    for side in (-1,1):
        pin(q,.579*side,1.777,.41069)
        pin(q,.579*side,.835,.41069)


def service(q,style,coat):
    rear = q.yaw((0.,0.,0.),pi)
    # A bolted access door, filtered compressor intake and separate outlet.
    leaf(rear,0.,.991,.377,1.146,1.601,.007,RUBBER,'seal',r=.021,bevel=.001)
    leaf(rear,0.,.991,.382,1.135,1.590,.009,coat,'case',r=.016,bevel=.002)
    print_plate(rear,'back'+str(int(style==1)),0.,.994,.38687,1.038,1.112)
    for sign in (-1,1):
        for y in (.221,.502,.987,1.481,1.761):
            pin(rear,sign*.548,y,.3866,.0069)
    louvers(rear,-.113,.318,.3867,.748,.167,6)
    louvers(rear,.0,1.664,.3867,.909,.141,5)
    print_plate(rear,'spec',.412,.364,.38689,.176,.092)
    print_plate(rear,'caution',.412,.266,.38689,.161,.084)
    # Recessed cable pass-through, below the maintenance panel.
    disk(rear,.444,.171,.374,.017,.011,DARK,'seal',16)
    disk(rear,.444,.171,.384,.011,.004,GUN,'metal',16)
    path(rear,[(.444,.17,.387),(.445,.154,.394),(.446,.146,.394),
               (.454,.14,.391),(.482,.139,.383),(.498,.127,.362),
               (.498,.117,.314)],.006,RUBBER,'seal',9)


def collection(q,coat):
    # Real recess behind the self-closing flap; the handle returns inwards
    # before meeting the two side cheeks, leaving a distinct lower shadow.
    q.box(0.,.174,.259,1.16,.044,.221,coat,'case',bevel=.004)
    q.box(.42,.308,.259,.32,.224,.221,coat,'case',bevel=.004)
    q.box(-.55,.308,.259,.06,.224,.221,coat,'case',bevel=.004)
    q.box(0.,.610,.259,1.16,.38,.221,coat,'case',bevel=.005)
    door = q.local((-.130,.308,0.))
    door.box(0.,0.,.157,.777,.219,.018,SUNK,'seal')
    for i in (-1,1):
        door.box(i*.383,0.,.26,.014,.221,.193,DARK,'trim')
        door.box(0.,i*.105,.263,.751,.014,.198,DARK,'trim')
    door.rim(0.,0.,.372,.846,.252,.021,.047,DARK,'seal',bevel=.003)
    door.rim(0.,0.,.397,.838,.244,.011,.014,EDGE,'metal',bevel=.002)
    door.rim(0.,0.,.367,.813,.220,.025,.039,SUNK,'seal',bevel=.003)
    door.pipe((-.361,.088,.342),(.361,.088,.342),.012,EDGE,'metal',n=16)
    for i in (-1,1):
        door.box(.342*i,.083,.343,.032,.031,.043,GUN,'metal',bevel=.003)
    flap = door.tilt((0.,.079,.34),.126)
    leaf(flap,0.,-.074,0.,.735,.154,.017,0x52696B,'trim',r=.009,bevel=.003,sides=4)
    leaf(flap,0.,-.082,.0081,.363,.094,.006,INK_PLATE,'seal',r=.009,bevel=.0008)
    print_plate(flap,'take',0.,-.081,.0114,.311,.089)
    door.box(.0,-.092,.303,.753,.008,.191,SILVER,'metal',bevel=.001)
    door.box(.0,-.087,.397,.756,.019,.017,GUN,'metal',bevel=.002)
    door.box(.0,-.091,.4051,.743,.006,.003,SILVER,'metal',bevel=.001)
    for i in (-1,1):
        door.box(i*.327,-.086,.372,.044,.006,.012,RUBBER,'seal',bevel=.0012)
    for s in (-1,1):
        pin(door,s*.410,.0,.4044)


def display(q,x,y,z):
    # Segment display for the original 100-yen setting.
    leaf(q,x,y,z,.193,.059,.011,DARK,'seal',r=.006,bevel=.0015)
    leaf(q,x,y,z+.006,.183,.052,.005,SUNK,'trim',r=.006,bevel=.001)
    for j in range(3):
        dx = x+(j-1)*.031
        for i in (-1,1):
            glow(q,dx+.011,y+i*.0094,z+.00882,.0038,.0156,4)
            if j:
                glow(q,dx-.011,y+i*.0094,z+.00882,.0038,.0156,4)
                glow(q,dx,y+i*.0185,z+.00882,.018,.00353,4)
    for j in range(3):
        glow(q,x-.066,y+(j-1)*.011,z+.00882,.017,.004,3 if j==2 else 1)


def tender(q,style):
    # Beside the recessed door, stagger the cash reader and coin mechanism
    # forward of the fascia. The sales state is inherited from the map.
    p = q.local((.430,0.,.370))
    leaf(p,0.,.587,.009,.27,.397,.029,0x384D54,'trim',r=.021,bevel=.004,sides=6)
    leaf(p,0.,.586,.025,.256,.38,.012,0xCED4D1,'metal',r=.014,bevel=.002,sides=6)
    display(p,.0,.729,.036)
    print_plate(p,'coin',-.056,.678,.03146,.111,.031)
    disk(p,-.056,.622,.031,.041,.009,DARK,'seal',28)
    disk(p,-.056,.622,.040,.035,.007,EDGE,'metal',28)
    disk(p,-.056,.622,.047,.030,.003,SILVER,'metal',28)
    leaf(p,-.056,.622,.051,.0052,.044,.0023,SUNK,'seal',r=.002,bevel=.0003)
    # Coin return paddle, lock collar and a small relief arrow.
    disk(p,.058,.631,.031,.039,.009,RUBBER,'seal',24)
    disk(p,.058,.631,.040,.034,.004,0xB04B34,'trim',24)
    arm = p.roll((.058,.632,.045),-.42)
    leaf(arm,0.,-.011,.006,.019,.061,.017,0xE17649,'trim',r=.008,bevel=.002)
    for i in range(4):
        arm.box(0.,-.025+i*.006,.015,.013,.0022,.002,0xBD5534,'trim',bevel=.0007)
    disk(arm,0.,.007,.0144,.0051,.0013,0xF3BD87,'trim',n=16)
    disk(p,.056,.685,.031,.013,.006,SILVER,'metal',20)
    p.plane(.056,.685,.03742,.015,.002,SUNK,'seal')
    for a in (-1,1):
        pin(p,.113*a,.741,.0311,.0043)
    # Banknote slot and contactless target. The two hood planes shade a
    # real gap between them; the upper edge receives a pale green LED.
    leaf(p,0.,.485,.035,.217,.127,.020,SUNK,'seal',r=.012,bevel=.002)
    leaf(p,0.,.523,.048,.204,.021,.018,GUN,'metal',r=.005,bevel=.001)
    p.box(0.,.494,.054,.201,.014,.026,EDGE,'metal',bevel=.001)
    p.box(0.,.507,.058,.187,.004,.014,RUBBER,'seal')
    glow(p,0.,.522,.0573,.145,.0039,3)
    print_plate(p,'cash',0.,.463,.0453,.113,.031)
    print_plate(q,'change',.43,.359,.36984,.121,.035)
    leaf(q,.43,.282,.371,.185,.102,.013,DARK,'seal',r=.019,bevel=.002)
    leaf(q,.43,.279,.378,.153,.075,.009,SUNK,'trim',r=.013,bevel=.001)
    q.box(.43,.247,.394,.149,.012,.038,GUN,'metal',bevel=.002)
    q.box(.43,.303,.387,.128,.017,.012,GUN,'metal',bevel=.002)
    leaf(q,.43,.280,.384,.132,.021,.009,0x0A151A,'seal',r=.006,bevel=.001)
    q.box(.43,.270,.393,.137,.006,.016,EDGE,'metal',bevel=.0013)
    leaf(q,.208,.628,.376,.133,.179,.021,DARK,'seal',r=.018,bevel=.003,sides=5)
    leaf(q,.208,.637,.388,.117,.129,.009,TEAL,'trim',r=.013,bevel=.001)
    print_plate(q,'contact',.208,.637,.393,.107,.075)
    for i in range(4):
        pilot(q,.173+i*.023,.562,.387,.014,.004,3)
    print_plate(q,('A-01','A-02','T-01')[style],.211,.480,.37,.076,.062)
    print_plate(q,'guide',.430,.197,.37,.161,.047)


INK_PLATE = 0x153749


def cabinet(style):
    q = Frame()
    coat = (0xCC4239,0xF2F1E7,0xC43A35)[style]
    base(q,style)
    chassis(q,style,coat)
    service(q,style,coat)
    collection(q,coat)
    tender(q,style)
    leaf(q,-.226,.610,.371,.674,.210,.009,coat,'case',r=.021,bevel=.001)
    print_plate(q,'brand'+str(int(style==1)),-.226,.609,.37594,.645,.172)
    selection(q,style)
    return q


def survey():
    import json
    town = json.loads((DATA/'plan.json').read_bytes())
    for _,x,y,z in SITES:
        assert ['vending',x,y,z,0] in town['items']
        assert [x,z,1.249,.755,round(y+.038,3),round(y+1.874,3),0] in town['walls']
        assert [x,round(y+1.252,3),round(z+.849,3),1.783,.254,1,0] in town['lamps']
    school = [r for r in town['items'] if r[0]=='vending' and 0<r[1]<245 and -210<r[3]<-40]
    assert len(school)==len(SITES)
    _,x,y,z=WATER
    assert ['waterStation',x,y,z,0] in town['items']
    assert [x,z,.879,.517,.0005,1.2175,0] in town['walls']
    return town


def build(geometry=False):
    survey()
    g=KioskGLB()
    if geometry:
        g.material=lambda key:0
    for style,(name,x,y,z) in enumerate(SITES):
        q=cabinet(style)
        allpts=np.vstack([np.asarray(batch.vertices)[:,:3] for batch in q.batches.values()])
        lo,hi=allpts.min(0),allpts.max(0)
        assert lo[0]>=-.634 and hi[0]<=.634 and lo[2]>=-.408 and hi[2]<=.546,(lo,hi)
        assert abs(hi[1]-1.874)<1e-6 and abs(lo[1]-(.011 if style==2 else -.019))<1e-6
        assert len(q.batches['window'].indices)==18
        assert all(len(row)==9 for row in ORDER[style]) and len(ORDER[style])==3
        for batch in q.batches.values():
            batch.ids.clear()
        g.house(name,[x,y,z],0.,q)
        print(name,sum(len(b.indices)//3 for b in q.batches.values()),'triangles',lo.round(4),hi.round(4))
        del q
    name,x,y,z=WATER
    q=fountain(pin,pilot,louvers)
    allpts=np.vstack([np.asarray(batch.vertices)[:,:3] for batch in q.batches.values()])
    lo,hi=allpts.min(0),allpts.max(0)
    assert (lo>=[-.4395,.01099,-.2585]).all() and (hi<=[.4395,1.492,.44201]).all(),(lo,hi)
    assert abs(lo[1]-.011)<.00001
    g.house(name,[x,y,z],0.,q)
    print(name,sum(len(b.indices)//3 for b in q.batches.values()),'triangles',lo.round(4),hi.round(4))
    return None if geometry else g.binary()


if __name__=='__main__':
    import argparse
    import hashlib
    cli=argparse.ArgumentParser(description=__doc__)
    flags=cli.add_mutually_exclusive_group()
    flags.add_argument('--geometry',action='store_true',help='Check placement and geometry only')
    flags.add_argument('--check',action='store_true',help='Compare with the published model in memory')
    flags.add_argument('--publish',action='store_true',help='Write only ultra-kiosk.glb')
    args=cli.parse_args()
    binary=build(args.geometry)
    if binary:
        print(len(binary),'bytes',hashlib.sha256(binary).hexdigest())
        if args.publish:
            tmp=TARGET.with_suffix('.glb.part')
            with tmp.open('xb') as out:
                out.write(binary)
            tmp.replace(TARGET)
        elif args.check:
            assert TARGET.read_bytes()==binary
