"""Four original, walk-in commercial interiors. All distances are in metres."""

import math
import random

import bpy
from mathutils import Vector

import town_kit as K


C=K.C
FIX='Shop fixtures'
STOCK='Merchandise'
DETAIL='Shop fittings'
CEIL='Ceiling equipment'
OUT='Street view'
PI=math.pi
TAU=math.tau


def begin(sid,title,w,d,h):
    sc=K.begin(sid,title,w,d,h)
    for key,color in {
        'shelf_grey':'9CA8A4','stock_ivory':'D5CDB9','stock_sand':'B8986E','stock_ochre':'B58A53',
        'stock_red':'A3625B','stock_green':'738774','stock_teal':'5D8181','stock_navy':'4B6578',
        'stock_blue':'8095A2','stock_plum':'8C747A','stock_kraft':'B39A79','stock_mark':'435352',
        'backbar_tile':'B2BCAC','grip_black':'2F3939','coffee':'513F36','caramel':'AA8051',
        'citrus':'B99A49','tomato':'A95F51','zucchini':'65734C','fruit_green':'90A16B',
        'lemon':'C4AF64','book_spine_warm':'B5A17F','bank_tile':'526F66','ceiling_grey':'A4ACAA',
        'window_block':'A5B7B5','window_recess':'7C969B','brushed_housing':'748388'
    }.items():
        C.M[key]=C.make_material('retail_'+key,color,.70,.45 if key=='brushed_housing' else 0)
    C.M['panel_light']=C.make_material('retail_panel_lamp','DFE9DF',.6,emission=1.3)
    C.M['cafe_light']=C.make_material('retail_amber_diffuser','FFDC9D',.5,emission=1.4)
    C.M['shop_floor_tile']=C.make_material('retail_satin_tile','8C948D',.81)
    return sc


class Parts:
    """One selectable, multi-material mesh for one shelf, product row, or machine."""
    def __init__(self):
        self.verts=[]; self.faces=[]; self.indices=[]; self.smooth=[]; self.materials={}

    def add(self,verts,faces,mat,smooth=False):
        first=len(self.verts); self.verts.extend(tuple(v) for v in verts)
        mat=C.material(mat)
        if mat not in self.materials: self.materials[mat]=len(self.materials)
        faces=list(faces)
        self.faces.extend(tuple(first+j for j in f) for f in faces)
        self.indices.extend([self.materials[mat]]*len(faces))
        self.smooth.extend([smooth]*len(faces) if isinstance(smooth,bool) else smooth)

    def box(self,loc,size,mat,yaw=0):
        x,y,z=loc; a,b,c=(v/2 for v in size); co,sn=math.cos(yaw),math.sin(yaw)
        corners=[(-a,-b,-c),(a,-b,-c),(a,b,-c),(-a,b,-c),(-a,-b,c),(a,-b,c),(a,b,c),(-a,b,c)]
        vs=[(x+u*co-v*sn,y+u*sn+v*co,z+h) for u,v,h in corners]
        self.add(vs,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],mat)

    def poly(self,points,mat):
        self.add(points,[range(len(points))],mat)

    def lathe(self,loc,profile,mat,n=12):
        x,y,z=loc
        vs=[(x+r*math.cos(TAU*i/n),y+r*math.sin(TAU*i/n),z+h) for r,h in profile for i in range(n)]
        fs=[tuple(reversed(range(n)))]; top=(len(profile)-1)*n
        for j in range(len(profile)-1):
            fs.extend((j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i) for i in range(n))
        fs.append(tuple(top+i for i in range(n)))
        self.add(vs,fs,mat,[False]+[True]*(len(fs)-2)+[False])

    def ovoid(self,loc,scale,mat,n=10):
        x,y,z=loc; a,b,c=scale
        vs=[(x,y,z-c)]
        for j in range(1,5):
            angle=-PI/2+PI*j/5
            vs.extend((x+a*math.cos(angle)*math.cos(TAU*i/n),y+b*math.cos(angle)*math.sin(TAU*i/n),z+c*math.sin(angle)) for i in range(n))
        top=len(vs); vs.append((x,y,z+c)); fs=[(0,1+(i+1)%n,1+i) for i in range(n)]
        for j in range(3):
            first=1+j*n; fs.extend((first+i,first+(i+1)%n,first+n+(i+1)%n,first+n+i) for i in range(n))
        fs.extend((top-n+i,top-n+(i+1)%n,top) for i in range(n)); self.add(vs,fs,mat,True)

    def rod(self,a,b,radius,mat,n=7):
        a,b=Vector(a),Vector(b); axis=(b-a).normalized(); u=axis.orthogonal().normalized(); v=axis.cross(u)
        ring=[radius*(u*math.cos(TAU*i/n)+v*math.sin(TAU*i/n)) for i in range(n)]
        fs=[tuple(reversed(range(n))),tuple(range(n,n*2))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
        self.add([p+r for p in (a,b) for r in ring],fs,mat,[False,False]+[True]*n)

    def finish(self,name,group=STOCK,loc=(0,0,0),yaw=0):
        materials=list(self.materials)
        ob=C.mesh(name,self.verts,self.faces,materials[0],group)
        for mat in materials[1:]: ob.data.materials.append(mat)
        ob.data.polygons.foreach_set('material_index',self.indices)
        ob.data.polygons.foreach_set('use_smooth',self.smooth)
        ob.location=loc; ob.rotation_euler.z=yaw
        return ob


def place(start,loc,yaw=0):
    C.transform(C.created[start:],loc,yaw)


def box(name,loc,size,mat='stock_ivory',group=FIX,bevel=.0015,rot=0):
    return C.box(name,loc,size,mat,group,bevel,rot)


def label(name,words,loc,size=.08,mat='stock_ivory',yaw=0,group=DETAIL):
    ob=C.text(name,words,loc,size,mat,(PI/2,0,yaw),group)
    ob.data.extrude=0
    return ob


def storefront(w,d,h,windows,entry,wood=False):
    center,span=entry
    opening=(center-span/2,center+span/2,0,min(2.63,h-.24),'open')
    windows=dict(windows); windows['south']=list(windows.get('south',[]))+[opening]
    K.shell(w,d,h,wood,windows,door=None)
    if not wood:
        floor=next(ob for ob in C.created if ob.name.startswith(C.PREFIX+'__Floor_finish'))
        # Each scene gets its own finish, preserving shared kit assets used elsewhere.
        floor.data=floor.data.copy(); floor.data.materials[0]=C.material('shop_floor_tile')
    y=-d/2-.014; header=opening[3]
    frame=Parts()
    for x in [center-span/2,center,center+span/2]:
        frame.box((x,y,header/2),(.038,.075,header),'paint_blue')
    for z,t in [(.052,.083),(2.14,.046),(header,.075)]:
        frame.box((center,y,z),(span,.072,t),'paint_blue')
    for side in [-1,1]:
        x=center+side*span/4
        frame.box((x,y,1.155),(span/2-.055,.008,2.00),'glass')
        frame.box((x,y,(header+2.14)/2),(span/2-.055,.008,header-2.19),'glass')
        frame.box((x,y+.006,1.07),(span/2-.055,.004,.022),'stock_ivory')
        u=center+side*.105
        frame.rod((u,y+.063,.96),(u,y+.063,1.24),.010,'silver',10)
        for z in [.971,1.229]: frame.rod((u,y,z),(u,y+.063,z),.008,'silver',8)
    frame.finish('Street entrance | glazed leaves, pulls and transom',DETAIL)
    box('Street entrance | inset walk-off mat',(center,-d/2+.55,.016),(span+.22,.78,.010),'fabric_gray',DETAIL,.001)
    kerb=Parts()
    kerb.box((0,-d/2-1.02,-.065),(w+1.4,2,.13),'concrete')
    kerb.box((0,-d/2-4.25,-.17),(w+15,4.5,.16),'asphalt')
    for side in [-1,1]:
        # The eye-height side views see the foot of the far buildings and road.
        # Keep their foundations on the pavement visible through those windows.
        kerb.box((side*(w/2+.94),0,-.038),(1.88,d+20,.076),'concrete')
        kerb.box((side*(w/2+5.12),0,-.113),(6.49,d+20,.13),'asphalt')
        kerb.box((side*(w/2+14.18),0,-.041),(11.63,d+20,.082),'concrete')
        for j in range(2):
            x=side*(w/2+12.4+j*3.4); y0=.3+j*4.5
            kerb.box((x,y0,1.55+j*.37),(2.55,5.25,3.1+j*.74),'window_block')
            kerb.box((x,y0,3.13+j*.74),(2.75,5.40,.10),'window_recess')
            for q in range(4):
                kerb.box((x-side*1.285,y0-1.7+q*1.08,1.8),(.02,.66,.91),'window_recess')
    kerb.finish('Street | paving and distant building fronts',OUT)


def finish_shop(loc,target,lens,front_x,side_window,warm=False):
    """Light entering existing front/side glazing; the rear cases use local luminaires."""
    sc=C.scene; w,d,h=sc['dimensions_m']; area=w*d
    C.set_world(sc,'#ADBDCB',.14)
    sun=bpy.data.lights.new(C.PREFIX+'_StreetSun','SUN');sun.energy=1.45 if warm else 1.21
    sun.color=(1,.83,.65) if warm else (1,.91,.80);sun.angle=.071
    ob=C.register(bpy.data.objects.new('Street sun',sun),'Street sun',None,'Lighting')
    ob.rotation_euler=Vector((.54,.82,-.66)).to_track_quat('-Z','Y').to_euler()
    K.area('Daylight | street storefront',(front_x,-d/2+.13,1.83),(front_x,-d*.10,.92),
           min(260,area*1.35),min(5.4,w*.53),(.86,.93,1),'Lighting',1.82)
    side,side_y=side_window
    K.area('Daylight | side glazing',(side*(w/2-.12),side_y,1.89),(side*w*.15,side_y+.44,.94),
           min(155,area*.94),min(3.8,d*.30),(.82,.92,1),'Lighting',1.53)
    sc=K.finish(loc,target,lens,light=False)
    sc.view_settings.exposure=-.48 if warm else -.54
    return sc


def suspended_strip(name,x,y,z,length,h,yaw=0):
    start=len(C.created); g=Parts()
    for u in [-length*.36,length*.36]:
        g.rod((u,0,z+.035),(u,0,h-.005),.003,'steel')
    g.box((0,0,z),(length,.091,.050),'brushed_housing')
    g.box((0,0,z-.025),(length-.030,.078,.015),'panel_light')
    g.finish(name,CEIL)
    place(start,(x,y,0),yaw)


def ceiling_grid(w,d,h):
    g=Parts()
    for i in range(1,round(w/.64)):
        x=-w/2+i*w/round(w/.64);g.box((x,0,h-.002),(.006,d,.004),'ceiling_grey')
    for i in range(1,round(d/1.24)):
        y=-d/2+i*d/round(d/1.24);g.box((0,y,h-.002),(w,.006,.004),'ceiling_grey')
    g.finish('Ceiling | acoustic panel reveals',CEIL)


def price_rail(g,length,edge,z,side):
    g.box((0,edge,z),(length,.017,.031),'shelf_grey')
    n=max(3,round(length/.31))
    for i in range(n):
        x=(i+.5-n/2)*length/n; y=edge+side*.009
        g.box((x,y,z),(.063,.0015,.023),'stock_ivory')
        g.box((x-.009,y+side*.0012,z+.001),(.029,.001,.005),'stock_mark')
        g.box((x+.020,y+side*.0012,z-.004),(.010,.001,.006),'stock_red')


SKU=['stock_teal','stock_ochre','stock_red','stock_green','stock_ivory','stock_navy','stock_sand','stock_plum','stock_blue']


def product_row(g,kind,length,y,z,side,seed):
    rng=random.Random(seed)
    pitch={'bottles':.097,'cans':.086,'cartons':.127,'boxes':.145,'bags':.132,'meal':.162,'jars':.108,'bread':.174}[kind]
    count=max(2,int(length/pitch)); pitch=length/count
    for i in range(count):
        if count>24 and (i+seed)%27==4: continue
        x=(i+.5-count/2)*pitch; yy=y+rng.uniform(-.007,.007)
        color=SKU[(seed//7+i//4*3)%len(SKU)]; secondary=SKU[(seed+i//4+3)%len(SKU)]
        front=lambda amount: yy+side*amount
        if kind=='bottles':
            h=.207+.019*((i//5+seed)%3); r=.0328+.004*((i//5+seed)%2)
            body='stock_green' if (seed+i//4)%4==0 else color
            g.lathe((x,yy,z),[(r*.88,0),(r,.011),(r,h*.69),(r*.87,h*.75),(r*.48,h*.84),(r*.44,h*.96)],body,10)
            g.lathe((x,yy,z),[(r*1.009,h*.25),(r*1.009,h*.60)],'stock_ivory' if color!='stock_ivory' else secondary,10)
            g.lathe((x,yy,z),[(r*.50,h*.94),(r*.50,h)],color,10)
            g.box((x,front(r*.982),z+h*.45),(r*1.34,.003,.016),color)
        elif kind in ['cans','jars']:
            jar=kind=='jars'; r=.042 if jar else .0335; h=(.113 if jar else .123)+.014*((seed+i//5)%2)
            g.lathe((x,yy,z),[(r*.91,0),(r,.007),(r,h-.010),(r*.94,h-.003)],color,10)
            g.lathe((x,yy,z),[(r*1.015,h-.007),(r*1.015,h+.003)],'brass' if jar else 'silver',10)
            g.box((x,front(r*.98),z+h*.55),(r*1.46,.0035,h*.31),'stock_ivory')
            g.box((x,front(r+.003),z+h*.56),(r*.91,.002,.006),secondary)
        elif kind in ['boxes','cartons']:
            w=min(pitch*.84,.114); dep=.063 if kind=='boxes' else .072
            h=(.153 if kind=='boxes' else .187)+.018*((seed+i//3)%3)
            g.box((x,yy,z+h/2),(w,dep,h),color)
            face=front(dep/2+.0008)
            g.box((x,face,z+h*.69),(w*.80,.0025,h*.22),'stock_ivory')
            g.box((x-w*.05,face+side*.0018,z+h*.70),(w*.47,.0017,.010),'stock_mark')
            g.box((x,face,z+h*.21),(w*.73,.0025,.011),secondary)
            if kind=='cartons':
                a=w/2; b=dep/2; hh=h+.027
                coords=[(x-a,yy-b,z+h),(x+a,yy-b,z+h),(x+a,yy+b,z+h),(x-a,yy+b,z+h),
                        (x-a,yy,z+hh),(x+a,yy,z+hh)]
                g.add(coords,[(0,1,5,4),(1,2,5),(2,3,4,5),(3,0,4)],'stock_ivory')
                g.box((x,yy,z+hh+.004),(w,.005,.008),color)
        elif kind=='meal':
            a=.059; b=.025; h=.112
            vs=[(x+u,yy+v,z+zz) for v in [-b,b] for u,zz in [(-a,0),(a,0),(0,h)]]
            g.add(vs,[(0,1,2),(3,5,4),(0,3,4,1),(1,4,5,2),(2,5,3,0)],'stock_ivory')
            g.box((x,front(b+.001),z+.043),(.037,.003,.082),'dark_green')
            g.box((x,front(b+.003),z+.065),(.027,.002,.015),color)
        elif kind=='bags':
            half=.051; h=.126+.012*((i//3+seed)%2)
            verts=[(x+sx*xx,yy+sy*yy0,z+zz) for xx,yy0,zz in [(half*.77,.032,0),(half,.040,h*.42),(half*.91,.012,h)] for sx,sy in [(-1,-1),(1,-1),(1,1),(-1,1)]]
            fs=[(0,3,2,1),(8,9,10,11)]+[(k+j,k+(j+1)%4,k+4+(j+1)%4,k+4+j) for k in [0,4] for j in range(4)]
            g.add(verts,fs,color);g.box((x,yy,z+h+.002),(half*1.91,.014,.009),color)
            g.box((x,front(.037),z+h*.45),(.061,.003,.037),'stock_ivory')
        else:
            g.box((x,yy,z+.005),(.14,.095,.01),'stock_ivory')
            g.ovoid((x,yy,z+.038),(.060,.038,.031),'caramel',10)
            for j in [-1,0,1]:g.rod((x+j*.023-.007,yy-.008,z+.065),(x+j*.023+.004,yy+.010,z+.065),.002,'stock_sand',5)


def reserve_stock(g,kind,length,y,z,seed):
    """The second row reads through gaps in the primary retail facing."""
    rng=random.Random(seed); count=max(2,int(length/.144)); pitch=length/count
    for i in range(count):
        if (i+seed)%13 in (3,4):continue
        xx=(i+.5-count/2)*pitch;yy=y+rng.uniform(-.010,.010);color=SKU[(seed//7+i//4*3)%len(SKU)]
        if kind in ('cans','jars','bottles'):
            r=.038;hh=.191 if kind=='bottles' else .122
            profile=[(r*.90,0),(r,.009),(r,hh*.71),(.021 if kind=='bottles' else r,hh*.87),(.018 if kind=='bottles' else r*.95,hh)]
            g.lathe((xx,yy,z),profile,color,8)
        elif kind in ('cartons','boxes','bags'):
            hh=.13 if kind=='bags' else .173;g.box((xx,yy,z+hh/2),(.1,.057,hh),color)
        else:
            g.box((xx,yy,z+.021),(.11,.074,.042),'stock_kraft')


def gondola(name,x,y,length,kinds,seed,yaw=0,double=True,depth=.80):
    levels=len(kinds); dz=.335 if levels<5 else .346; shelf_z=[.205+j*dz for j in range(levels)]
    h=shelf_z[-1]+.265; sides=(-1,1) if double else (-1,)
    fixture=Parts(); spine=0 if double else depth/2-.018
    fixture.box((0,spine,h/2+.042),(length-.02,.018,h-.07),'shelf_grey')
    fixture.box((0,0,.119),(length,.84*depth,.160),'shelf_grey')
    bays=max(2,round(length/.92))
    for i in range(bays+1):
        xx=-length/2+i*length/bays
        fixture.box((xx,spine,h/2),(.029,.039,h),'steel')
        for z in [.41,.78,1.13,1.47]:
            if z<h-.05:fixture.box((xx,spine-.023,z),(.006,.004,.033),'stock_mark')
    for level,z in enumerate(shelf_z):
        fixture.box((0,0,z),(length,depth,.019),'stock_ivory')
        stock=Parts()
        for side in sides:
            edge=side*depth/2; price_rail(fixture,length,edge,z-.004,side)
            product_row(stock,kinds[level],length-.09,edge-side*.082,z+.011,side,seed+31*level+4*(side+1))
            if depth>.67:reserve_stock(stock,kinds[level],length-.11,edge-side*.191,z+.011,seed+31*level+4*(side+1))
        stock.finish(name+' | stock level '+str(level+1),STOCK,(x,y,0),yaw)
    fixture.finish(name+' | folded shelves and uprights',FIX,(x,y,0),yaw)
    return h


def cold_bank(name,x,y,length,bays,seed,yaw=0,food=False):
    h=2.10; dep=.76; front=-dep/2; f=Parts()
    f.box((0,dep*.43,1.12),(length,.064,1.77),'shelf_grey')
    f.box((0,.015,.155),(length,dep,.28),'stock_ivory')
    f.box((0,0,1.990),(length,dep,.21),'paint_blue')
    f.box((0,front-.012,1.902),(length-.04,.018,.024),'panel_light')
    for i in range(bays+1):
        xx=-length/2+i*length/bays
        f.box((xx,front,1.092),(.037,.042,1.61),'brushed_housing')
        if i in (0,bays):f.box((xx,0,1.10),(.037,dep,1.97),'stock_ivory')
    for i in range(bays):
        xx=-length/2+(i+.5)*length/bays; width=length/bays-.038
        f.box((xx,front+.005,1.09),(width,.006,1.59),'glass')
        handle=xx+width*.395
        f.rod((handle,front-.036,.86),(handle,front-.036,1.30),.011,'steel',8)
        for z in [.86,1.30]:f.rod((handle,front-.035,z),(handle,front+.007,z),.009,'steel',8)
        for j in range(8):f.box((xx+(j-3.5)*width*.105,front-.004,.136),(.024,.007,.053),'stock_mark')
    for j,kind in enumerate(['meal','cartons','jars','bread'] if food else ['bottles','cans','cartons','bottles']):
        z=.331+j*.369; f.box((0,-.02,z),(length-.06,.62,.022),'stock_ivory')
        f.box((0,front+.052,z),(length-.10,.019,.033),'shelf_grey')
        g=Parts();product_row(g,kind,length-.12,front+.145,z+.012,-1,seed+j*19)
        g.finish(name+' | refrigerated row '+str(j+1),STOCK,(x,y,0),yaw)
    f.finish(name+' | glazed doors, compressor and cabinet',FIX,(x,y,0),yaw)


def register_unit(name,x,y,z=0,yaw=0):
    start=len(C.created)
    box(name+' | terminal foot',(0,0,z+.022),(.21,.17,.033),'steel',FIX,.006)
    box(name+' | terminal riser',(0,.015,z+.105),(.047,.042,.154),'steel',FIX,.003)
    box(name+' | register screen cabinet',(0,.010,z+.222),(.295,.034,.185),'paint_blue',FIX,.005,(-.14,0,0))
    box(name+' | till readout',(0,-.009,z+.222),(.266,.004,.158),'screen',FIX,.002,(-.14,0,0))
    terminal=Parts()
    for i in range(3):terminal.box((-.041,-.022-.003*i,z+.264-i*.025),(.166-i*.030,.002,.004),'stock_teal')
    terminal.box((.155,-.105,z+.018),(.076,.117,.032),'grip_black')
    terminal.box((.155,-.091,z+.035),(.055,.041,.003),'screen')
    for j in range(3):
        for i in range(3):terminal.box((.137+i*.017,-.130+j*.011,z+.035),(.011,.007,.002),'shelf_grey')
    terminal.finish(name+' | keys and card reader',DETAIL)
    place(start,(x,y,0),yaw)


def till_counter(name,x,y,length=2.25,yaw=0,belt=False):
    start=len(C.created); d=.72; h=.90; g=Parts()
    g.box((0,0,.075),(length-.12,d-.11,.12),'grip_black')
    g.box((0,0,.482),(length-.035,d-.03,.73),'shelf_grey' if belt else 'stock_kraft')
    g.box((0,0,h-.024),(length+.026,d+.025,.048),'brushed_housing' if belt else 'oak')
    g.box((0,-d/2-.001,.72),(length-.11,.011,.031),'paint_blue' if belt else 'stock_ivory')
    for i in range(1,4):g.box((-length/2+i*length/4,-d/2+.008,.44),(.004,.008,.62),'steel' if belt else 'oak_edge')
    if belt:
        g.box((-.23,0,.905),(length*.57,d-.12,.015),'rubber')
        for side in [-1,1]:g.box((-.23,side*(d/2-.04),.919),(length*.60,.025,.033),'silver')
        g.box((length*.20,0,.908),(.24,.28,.018),'steel')
        g.box((length*.20,0,.920),(.11,.15,.006),'screen')
    g.finish(name+' | joinery and work surface',FIX)
    register_unit(name,length*.32,-.02,h,0)
    place(start,(x,y,0),yaw)


def department_sign(name,words,x,y,z,width,h,yaw=0):
    start=len(C.created); panel=Parts()
    for dx in [-width*.32,width*.32]:panel.rod((dx,0,z+.095),(dx,0,h-.01),.0035,'steel')
    panel.box((0,0,z),(width,.025,.20),'dark_green')
    panel.box((-width*.39,-.014,z),(.012,.004,.112),'stock_sand');panel.finish(name+' | hanging sign',DETAIL)
    label(name+' | lettering',words,(.035,-.017,z),.086,'stock_ivory')
    place(start,(x,y,0),yaw)


def hot_counter_case(x,y,z):
    g=Parts();width=.62;depth=.38;h=.40
    g.box((0,0,.037),(width,depth,.074),'brushed_housing');g.box((0,0,h),(width,depth,.045),'paint_blue')
    g.box((0,-depth/2+.01,h-.023),(width-.017,.012,.012),'cafe_light')
    for xx in [-width/2+.013,width/2-.013]:
        for yy in [-depth/2+.013,depth/2-.013]:g.box((xx,yy,.20),(.016,.016,.36),'brushed_housing')
    for side in [-1,1]:g.box((side*(width/2-.010),0,.218),(.005,depth-.021,.302),'glass')
    g.box((0,-depth/2+.009,.218),(width-.018,.005,.302),'glass')
    for j,level in enumerate([.086,.234]):
        g.box((0,0,level),(width-.048,depth-.065,.012),'brushed_housing')
        for row in range(2):
            for col in range(4):
                px=(col-1.5)*.113;py=(row-.5)*.111
                g.ovoid((px,py,level+.037),(.047,.039,.030),'caramel' if j else 'stock_sand',10)
                g.rod((px-.016,py-.009,level+.064),(px+.01,py+.01,level+.063),.0021,'stock_ivory',5)
    g.finish('Counter | hot snack display cabinet',FIX,(x,y,z),-PI/2)


def hand_baskets(x,y):
    g=Parts()
    for z in [.035,.11,.143,.176,.209]:
        w=.408;d=.28
        for s in [-1,1]:g.box((0,s*d/2,z),(w,.012,.018),'stock_teal');g.box((s*w/2,0,z),(.012,d,.018),'stock_teal')
    for side in [-1,1]:
        for i in range(11):g.rod(((i-5)*.034,side*.118,.036),((i-5)*.038,side*.140,.212),.004,'stock_teal')
        for i in range(7):g.rod((side*.173,(i-3)*.034,.036),(side*.204,(i-3)*.040,.212),.004,'stock_teal')
    for i in range(5):g.box((0,(i-2)*.044,.035),(.337,.011,.007),'stock_teal')
    for yy in [-.093,.093]:g.rod((-.194,yy,.22),(.194,yy,.22),.005,'steel')
    g.finish('Entrance | stack of hand baskets',DETAIL,(x,y,0),.10)


def build_convenience():
    w,d,h=9.,12.,3.08; sc=begin('convenience','便利店',w,d,h)
    storefront(w,d,h,{'north':[(2.95,3.86,0,2.13,'door')],
        'south':[(-4.08,-1.38,.28,2.62,'window'),(.77,4.04,.28,2.62,'window')],
        'west':[(-5.13,-1.43,.50,2.61,'window')]},(-.32,1.88))
    ceiling_grid(w,d,h)
    for x in [-3.05,-.36,2.43]:
        for y in [-2.95,2.02]:suspended_strip('Convenience | paired LED batten',x,y,2.88,3.45,h,PI/2)
    cold_bank('Rear drinks cabinet',-.66,5.48,6.33,8,38)
    label('Refrigerator | department','COLD DRINKS',(-.66,5.07,2.00),.12,'stock_ivory')
    cold_bank('Fresh meal case',-4.08,2.67,3.61,5,42,PI/2,True)
    gondola('Rice and pantry aisle',-2.00,.40,4.18,['boxes','meal','bags','boxes'],30,PI/2,True,.77)
    gondola('Snacks and tea aisle',.85,.42,4.22,['boxes','cans','bags','cartons'],64,PI/2,True,.77)
    gondola('Household wall shelf',4.21,2.48,4.06,['cartons','jars','boxes','bags','boxes'],106,-PI/2,False,.48)
    till_counter('Entrance cashier',2.95,-3.45,2.45,PI/2)
    hot_counter_case(2.97,-3.90,.904);hand_baskets(-1.73,-4.99)
    gondola('Counter confectionery rack',3.63,-1.0,1.18,['boxes','bags','jars'],81,0,True,.61)
    fascia=Parts();fascia.box((-.65,5.923,2.48),(6.38,.046,.265),'stock_teal');fascia.box((-.65,5.895,2.355),(6.38,.019,.021),'stock_sand')
    fascia.finish('Convenience | painted service fascia',DETAIL)
    label('Convenience | cold foods header','Drinks   /   ready meals',(-.65,5.895,2.49),.120,'stock_ivory')
    K.area('Ceiling | sales floor bounce',(0,.3,2.86),(0,.3,.2),143,4.2,(.93,.96,1.0),'Lighting')
    K.area('Cold case | frontal wash',(-.48,3.85,2.38),(-.45,5.35,1.10),82,4.0,(.84,.93,1.0),'Lighting')
    K.camera('Counter_detail',(.48,-4.66,1.53),(2.86,-3.29,1.15),31)
    sc['centre_aisle_clear_m']=2.85-.77
    sc['aisle_measurement']='Clear distance between the two convenience-store gondola shelf edges.'
    return finish_shop((-.40,-4.67,1.56),(-.22,3.70,1.29),30,-.45,(-1,-3.28))


def produce_island(name,x,y,nx,ny,seed,yaw=0):
    rng=random.Random(seed); cw,cd=.61,.44; length=nx*cw+.10; depth=ny*cd+.09
    fixture=Parts()
    fixture.box((0,0,.085),(length-.23,depth-.22,.14),'grip_black')
    fixture.box((0,0,.435),(length-.09,depth-.07,.59),'walnut')
    for i in range(nx*3):
        xx=-length/2+.05+(i+.5)*(length-.10)/(nx*3)
        fixture.box((xx,-depth/2+.025,.43),((length-.10)/(nx*3)-.006,.023,.55),'oak')
    fixture.box((0,0,.721),(length,depth,.041),'steel')
    fruit_materials=['tomato','citrus','fruit_green','lemon','zucchini','stock_plum']
    for jy in range(ny):
        for ix in range(nx):
            xx=(ix+.5-nx/2)*cw; yy=(jy+.5-ny/2)*cd
            fruit=Parts(); c=fruit_materials[(seed+ix+2*jy)%len(fruit_materials)]
            fixture.box((xx,yy,.753),(cw-.020,cd-.020,.026),'grip_black')
            for s in [-1,1]:
                fixture.box((xx+s*(cw/2-.019),yy,.799),(.017,cd-.022,.094),'stock_kraft')
                for zz in [.776,.821]:fixture.box((xx,yy+s*(cd/2-.019),zz),(cw-.038,.013,.025),'stock_kraft')
            for row in range(4):
                for col in range(6):
                    fx=xx+(col-2.50)*.086+rng.uniform(-.006,.006); fy=yy+(row-1.5)*.087+rng.uniform(-.007,.007)
                    radius=rng.uniform(.037,.043); fz=.778+radius*.61+rng.uniform(-.005,.006)
                    fruit.ovoid((fx,fy,fz),(radius,radius*.92,radius*(.92 if c!='zucchini' else .64)),c,8)
                    if (col+row)%3==0:
                        fruit.rod((fx,fy,fz+radius*.72),(fx+.003,fy-.002,fz+radius*.97),.0018,'stock_mark',5)
            if (jy+ix+seed)%3:
                for j in range(4):
                    xx2=xx+(j-1.5)*.085; fruit.ovoid((xx2,yy+.012,.848),(.042,.041,.039),c,8)
            fruit.finish(name+' | produce crate '+str(jy*nx+ix+1),STOCK,(x,y,0),yaw)
            fixture.box((xx,yy-cd/2-.001,.821),(.117,.015,.060),'stock_ivory')
            fixture.box((xx-.012,yy-cd/2-.010,.824),(.051,.004,.008),'stock_mark')
    fixture.finish(name+' | slatted market island and crate rims',FIX,(x,y,0),yaw)
    start=len(C.created)
    for ix in [0,nx-1] if nx>2 else [0]:
        xx=(ix+.5-nx/2)*cw; yy=depth*.34
        marker=Parts();marker.rod((xx,yy,.776),(xx,yy,.979),.0035,'steel')
        marker.box((xx,yy,.991),(.194,.010,.083),'stock_ivory');marker.finish(name+' | produce card',DETAIL)
        label(name+' | produce lettering',['TOMATO','CITRUS','APPLES','LEMON','SQUASH','PLUMS'][(seed+ix+2*(ny-1))%6],(xx,yy-.006,.995),.025,'stock_mark')
    place(start,(x,y,0),yaw)


def shopping_cart(name,x,y,yaw):
    basket=Parts(); w=.53; length=.76
    top=[(-w/2,-length/2,.915),(w/2,-length/2,.915),(w/2,length/2,.995),(-w/2,length/2,.995)]
    lower=[(-.195,-.25,.635),(.195,-.25,.635),(.195,.255,.63),(-.195,.255,.63)]
    for ring in (top,lower):
        for i in range(4):basket.rod(ring[i],ring[(i+1)%4],.0060,'brushed_housing',8)
    for i in range(4):
        a,b=Vector(top[i]),Vector(top[(i+1)%4]); c,d=Vector(lower[i]),Vector(lower[(i+1)%4]); count=12 if i%2 else 9
        for j in range(count+1):
            t=j/count; basket.rod(c.lerp(d,t),a.lerp(b,t),.0027,'brushed_housing',6)
        for t in [.30,.63]:basket.rod(c.lerp(a,t),d.lerp(b,t),.0025,'brushed_housing',6)
    for side in [-1,1]:
        xx=side*.201
        basket.rod((xx,-.245,.15),(xx,.32,.87),.011,'brushed_housing')
        basket.rod((xx,.30,.14),(xx,.43,1.012),.011,'brushed_housing')
        basket.rod((xx,-.26,.15),(xx,.30,.15),.013,'brushed_housing')
        for yy in [-.250,.29]:
            basket.rod((xx-.016,yy,.062),(xx+.016,yy,.062),.042,'rubber',12)
            basket.rod((xx,yy,.09),(xx,yy,.15),.010,'steel')
    basket.rod((-.253,.439,1.012),(.253,.439,1.012),.019,'dark_green',10)
    basket.finish(name,FIX,(x,y,0),yaw)


def build_supermarket():
    w,d,h=20.,16.,4.36; sc=begin('supermarket','超市',w,d,h)
    storefront(w,d,h,{'north':[(7.98,9.13,0,2.19,'door')],
        'south':[(-9.50,-4.67,.25,2.95,'window'),(-1.73,2.28,.25,2.95,'window'),(2.64,9.39,.25,2.95,'window')],
        'west':[(-6.80,-2.45,.71,3.02,'window')], 'east':[(-6.20,-2.65,.76,2.92,'window')]},(-3.19,2.46))
    frame=Parts()
    for y in [-5.9,-1.65,2.60,6.70]:
        frame.box((0,y,4.18),(w,.15,.25),'shelf_grey')
        frame.box((0,y,4.05),(w,.29,.033),'brushed_housing')
    for x in [-7.5,-2.65,2.65,7.5]:
        for y in [-4.0,3.7]:suspended_strip('Market | long suspended luminaire',x,y,3.84,5.18,h,PI/2)
    frame.finish('Market | ceiling beams and flange plates',CEIL)
    cold_bank('Dairy freezer bank',-.13,7.49,10.6,13,31)
    label('Market | dairy header','Dairy   /   chilled',(-.13,7.09,2.00),.128)
    cold_bank('Fresh meat and meals',-9.55,3.73,5.08,6,79,PI/2,True)
    for i,(x,kinds) in enumerate([(-5.72,['jars','cans','cartons','boxes','bags']),
                                  (-2.25,['boxes','bags','jars','boxes','cans']),
                                  (1.23,['cartons','boxes','bags','jars','boxes']),
                                  (4.70,['bottles','cans','bottles','cartons','boxes'])]):
        gondola('Grocery aisle %02d'%(i+1),x,2.55,5.72,kinds,95+i*23,PI/2,True,.90)
        department_sign('Market aisle marker',f'0{i+1}   /   '+['Pantry','Grains','Household','Beverages'][i],x,.02,2.70,1.40,h)
    produce_island('Produce | entrance display',-5.97,-3.04,4,2,17,-.10)
    produce_island('Produce | seasonal display',-2.25,-2.92,4,2,39,-.10)
    produce_island('Produce | herbs and vegetables',-8.48,-.53,2,3,13,0)
    for i,x in enumerate([4.03,6.48,8.91]):
        till_counter(f'Checkout {i+1}',x,-4.30,2.59,PI/2,True)
        department_sign('Lane number',f'0{i+1}',x,-4.46,2.41,.45,h)
    for i in range(2):shopping_cart('Nested wire cart '+str(i+1),.53+i*.12,-6.75+i*.43,-.12)
    K.area('Market floor | neutral overhead',(-3,-1.1,3.93),(-3,.5,.1),334,7.,(.95,.97,1),'Lighting')
    K.area('Checkout | ceiling bounce',(6,-3.1,3.94),(6,-2,.1),166,5.,(1,.92,.81),'Lighting')
    K.area('Rear cold cases | ceiling wash',(1,5.90,3.60),(1,7.20,.98),258,6.0,(.86,.94,1),'Lighting')
    K.camera('Checkout_detail',(1.26,-7.12,1.57),(6.45,-3.43,1.12),33)
    sc['grocery_aisle_clear_m']=3.47-.90
    sc['aisle_measurement']='Narrower edge-to-edge distance between adjacent grocery gondolas.'
    return finish_shop((-5.13,-6.77,1.62),(.33,3.50,1.30),27,-2.53,(-1,-4.53))


BOOK_COLORS=['book_blue','book_spine_warm','paper','book_red','book_olive','paint_blue','sage','stock_plum','stock_ivory','stock_teal']


def book_wall(name,x,y,length,height,bays,seed,yaw=0,double=False):
    frame=Parts(); depth=.57 if double else .31; rng=random.Random(seed)
    frame.box((0,0,.060),(length,depth-.045,.095),'walnut')
    frame.box((0,(0 if double else depth/2-.009),height/2),(length,.014,height-.05),'oak_edge')
    rows=4 if height<1.55 else 6
    zs=[.137+i*(height-.177)/(rows-1) for i in range(rows)]
    for j in range(bays+1):
        xx=-length/2+j*length/bays
        frame.box((xx,0,height/2),(.023,depth,height),'oak')
    for j,z in enumerate(zs):
        frame.box((0,0,z),(length,depth+.005,.021),'oak')
        if j==rows-1:continue
        for i in range(bays):
            shelf=Parts(); left=-length/2+i*length/bays+.032; right=-length/2+(i+1)*length/bays-.026
            for side in ([-1,1] if double else [-1]):
                cursor=left+.005; slot=0
                while cursor+.048<right:
                    thick=rng.uniform(.014,.044); depth_book=rng.uniform(.136,.177); bh=rng.uniform(.203,.272)
                    if slot%9==5:cursor+=rng.uniform(.003,.022)
                    if cursor+thick>right:break
                    color=BOOK_COLORS[(seed+j*3+i*2+slot//2*3+slot%4)%len(BOOK_COLORS)]
                    ink='stock_mark' if color in ['paper','book_spine_warm','stock_ivory','sage','book_olive'] else 'stock_ivory'
                    yy=side*(depth/2-depth_book/2-.014-rng.uniform(0,.014)); xx=cursor+thick/2; bottom=z+.011
                    shelf.box((xx,yy,bottom+bh/2),(thick-.0025,depth_book-.003,bh-.0025),'paper_edge')
                    for s in [-1,1]:shelf.box((xx+s*(thick-.0013)/2,yy,bottom+bh/2),(.0013,depth_book,bh),color)
                    face=yy+side*depth_book/2
                    shelf.box((xx,face,bottom+bh/2),(thick,.0027,bh),color)
                    for k in range(2):
                        shelf.box((xx,face+side*.0019,bottom+bh*(.18+.51*k)),(thick*(.63+.22*k),.0016,.0036+k*.003),ink)
                    if slot%4 in (0,1):shelf.box((xx,face+side*.0020,bottom+bh*.53),(thick*.20,.002,.032),ink)
                    cursor+=thick+.0025;slot+=1
            shelf.finish(name+f' | books bay {i+1}, row {j+1}',STOCK,(x,y,0),yaw)
    frame.finish(name+' | shelves and stile joinery',FIX,(x,y,0),yaw)
    if double:
        start=len(C.created); display=Parts(); edge=-length/2-.015
        for row,level in enumerate([.33,.84]):
            display.box((edge-.055,0,level),(.137,depth-.045,.019),'walnut')
            display.box((edge-.117,0,level+.027),(.013,depth-.065,.057),'oak_edge')
            for col,u in enumerate([-.122,.122]):
                color=['book_red','stock_ivory','stock_teal','book_spine_warm'][(seed+row+col)%4]
                ink='stock_mark' if color in ('stock_ivory','book_spine_warm') else 'paper'
                cover(name+' | face-out end display',(edge-.100,u,level+.011),.164,.237+.014*col,color,ink,row*2+col,-PI/2,-.19)
        display.box((edge-.003,0,height-.135),(.008,.335,.078),'book_spine_warm')
        display.finish(name+' | end shelves and ticket holder',FIX)
        label(name+' | shelf ticket','Selected titles',(edge-.009,0,height-.134),.036,'stock_mark',-PI/2)
        place(start,(x,y,0),yaw)


def cover(name,loc,width,height,material,ink,seed,yaw=0,tilt=-.20):
    g=Parts(); t=.019; bottom=.003; d=-t/2-.0012
    g.box((0,0,height/2),(width-.004,t-.002,height-.005),'paper_edge')
    for s in [-1,1]:g.box((0,s*t/2,height/2),(width,.0017,height),material)
    g.box((-width/2,0,height/2),(.0024,t,height),material)
    for k in [0,1]:g.box((-.12*width,d,height*(.80-.038*k)),(width*(.59-.10*k),.0016,height*.011),ink)
    if seed%3==0:
        for k in range(3):
            r=width*(.34-k*.054); points=[(r*math.cos(i*PI/19),d-.001,height*.41+r*math.sin(i*PI/19)) for i in range(20)]
            for a,b in zip(points,points[1:]):g.rod(a,b,.0015,ink,5)
    elif seed%3==1:
        for k in range(5):
            points=[(-width*.40+i*width*.8/11,d-.001,height*.37+k*.007+math.sin(i*.5+k*.5)*.011) for i in range(12)]
            for a,b in zip(points,points[1:]):g.rod(a,b,.0013,ink,5)
    else:
        for k in range(7):g.box(((k-3)*width*.077,d-.001,height*.43),(.003,.0012,height*(.30-.025*abs(3-k))),ink)
    ob=g.finish(name,STOCK,loc,yaw);ob.rotation_euler=(tilt,0,yaw)
    return ob


def pendant(name,x,y,shade_z,h,radius=.18):
    C.rod(name+' | fabric cord',(x,y,shade_z+.120),(x,y,h-.012),.0042,'ink',CEIL)
    profile=[(.024,shade_z+.125),(.041,shade_z+.114),(radius*.41,shade_z+.096),
             (radius*.79,shade_z+.056),(radius,shade_z+.012),(radius,shade_z)]
    g=Parts()
    for i,((r0,z0),(r1,z1)) in enumerate(zip(profile,profile[1:])):
        n=30;outer=[(r*math.cos(TAU*j/n),r*math.sin(TAU*j/n),z) for r,z in [(r0,z0),(r1,z1)] for j in range(n)]
        faces=[(j,n+j,n+(j+1)%n,(j+1)%n) for j in range(n)];g.add(outer,faces,'paint_blue' if radius<.20 else 'dark_green',True)
    n=30;g.poly([(radius*.947*math.cos(TAU*i/n),radius*.947*math.sin(TAU*i/n),shade_z+.008) for i in reversed(range(n))],'cafe_light')
    g.lathe((0,0,h-.03),[(.045,0),(.048,.017)],'steel',20);g.finish(name+' | spun shade and rose',CEIL,(x,y,0))
    K.warm_light(name+' | downlight',(x,y,shade_z-.013),(x,y,.7),42 if radius<.20 else 58,radius*1.55)


def build_bookstore():
    w,d,h=8.,11.,3.15;sc=begin('bookstore','书店',w,d,h)
    storefront(w,d,h,{'north':[(2.69,3.64,0,2.14,'door')],
        'south':[(-3.62,-.89,.52,2.63,'window'),(.94,3.56,.52,2.63,'window')],
        'east':[(.25,3.55,.71,2.63,'window')], 'west':[(-4.72,-2.68,.84,2.60,'window')]},(.00,1.60),True)
    book_wall('North reference wall',-.57,5.29,6.03,2.30,6,79)
    book_wall('West paperback wall',-3.83,1.24,6.32,2.17,6,241,PI/2)
    book_wall('Fiction double-sided island',-1.19,1.55,3.22,1.38,3,291,PI/2,True)
    book_wall('Short essay island',1.19,1.83,2.47,1.34,2,57,PI/2,True)
    K.table('New titles | display table',-.82,-2.09,1.70,.88,.78,'walnut')
    for j,(xx,zz,material,ink,word) in enumerate([(-1.41,.0,'book_red','paper','Tide'),(-1.04,.0,'book_blue','paper','Notes'),
                (-.68,.0,'book_olive','stock_mark','Field'),(-.32,.0,'stock_ivory','book_red','Folio')]):
        rear=-1.91; g=Parts()
        g.rod((xx-.053,rear-.025,.785),(xx-.053,rear+.059,.936),.003,'brass')
        g.rod((xx+.053,rear-.025,.785),(xx+.053,rear+.059,.936),.003,'brass')
        g.finish('Feature table | wire book stand',DETAIL)
        cover('Featured jacket | '+word,(xx,rear-.012,.781),.168+.010*(j%2),.242+.016*(j%2),material,ink,j,0,-.25)
        for k in range(2+j%2):
            cover('Feature table | flat stock '+word,(xx,-2.44,.791+k*.021),.150,.209,material,ink,j+1,.045*(j-1),-PI/2)
    till_counter('Bookseller counter',2.64,-2.34,2.05,PI/2)
    K.bench('Reading window bench',3.51,1.66,-PI/2)
    K.table('Reading window | side table',3.15,3.05,.49,.43,.49,'walnut')
    for j,color in enumerate(['book_blue','paper']):
        cover('Reading window | book', (3.14,2.97,.503+j*.020),.144,.187,color,'stock_mark' if j else 'paper',1+j,.06-.12*j,-PI/2)
    for x in [-2.6,.15,2.62]:
        suspended_strip('Books | recessed track',x,2.75,2.97,3.01,h,PI/2)
    for x in [-1.42,-.31]:pendant('Books | reading pendant',x,-2.08,2.18,h,.149)
    label('Book wall | brass lettering','Literature   /   Essays',(-.58,5.455,2.62),.126,'stock_mark')
    K.area('Books | shelf wash',(-.3,3.30,2.90),(-.4,5.10,1.1),108,3.30,(1,.88,.74),'Lighting')
    K.area('Books | near ceiling bounce',(.1,-3.5,2.85),(0,-1.75,.55),64,3.3,(1,.89,.76),'Lighting')
    K.camera('Reading_window',(1.51,-.39,1.49),(3.42,1.85,.99),31)
    sc['centre_aisle_clear_m']=2*1.19-.575
    sc['aisle_measurement']='Edge-to-edge width between the two double-sided book islands.'
    return finish_shop((.88,-4.79,1.56),(-.48,2.38,1.26),30,-1.30,(1,1.78),True)


def espresso(name,x,y,z):
    start=len(C.created); machine=Parts()
    for xx in [-.29,.29]:
        for yy in [-.175,.175]:machine.lathe((xx,yy,0),[(.020,0),(.023,.004),(.023,.020)],'grip_black',12)
    machine.box((0,.004,.054),(.73,.49,.067),'brushed_housing')
    machine.box((0,-.110,.094),(.65,.227,.016),'steel')
    for i in range(28):machine.box(((i-13.5)*.0215,-.111,.104),(.0044,.202,.005),'silver')
    machine.box((0,.167,.222),(.69,.104,.302),'paint_blue')
    machine.box((0,.00,.365),(.714,.39,.085),'bank_tile')
    machine.box((0,-.196,.357),(.679,.016,.057),'brushed_housing')
    machine.box((0,.013,.409),(.652,.344,.012),'brushed_housing')
    for s in [-1,1]:
        xx=s*.344
        section=[(-.215,.073),(-.217,.102),(-.137,.106),(-.072,.306),(-.181,.316),(-.201,.341),(-.177,.405),(.185,.405),(.220,.372),(.220,.073)]
        vs=[(xx+dx,yy,zz) for dx in [-.010,.010] for yy,zz in section];n=len(section)
        machine.add(vs,[tuple(reversed(range(n))),tuple(range(n,2*n))]+[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)],'bank_tile')
    for xx in [-.159,.108]:
        machine.lathe((xx,-.114,0),[(.038,.273),(.039,.282),(.046,.285),(.047,.300),(.034,.309),(.035,.326)],'silver',20)
        machine.rod((xx,-.113,.282),(xx+.023,-.206,.271),.009,'brushed_housing',10)
        machine.rod((xx+.023,-.206,.271),(xx+.043,-.276,.265),.013,'grip_black',12)
        machine.rod((xx-.020,-.114,.271),(xx-.020,-.119,.249),.004,'silver')
        machine.rod((xx+.020,-.114,.271),(xx+.020,-.119,.249),.004,'silver')
        for j in range(4):machine.box((xx+(j-1.5)*.019,-.208,.361),(.012,.007,.009),'stock_ivory')
    for xx in [-.284,.277]:
        pts=[(xx,-.089,.313),(xx,-.131,.248),(xx+(.033 if xx<0 else -.025),-.157,.145)]
        for a,b in zip(pts,pts[1:]):machine.rod(a,b,.0050,'silver',10)
        machine.lathe((xx,-.081,0),[(.016,.302),(.018,.309),(.016,.321)],'steel',12)
    machine.rod((-.308,.120,.440),(.308,.120,.440),.005,'silver')
    for side in [-1,1]:machine.rod((side*.305,-.130,.429),(side*.305,.123,.441),.005,'silver')
    machine.finish(name+' | two-group machine and drip tray',FIX)
    for j,(radius,yy,mat) in enumerate([(.026,-.207,'brass'),(.022,-.212,'stock_ivory')]):
        C.cylinder(name+' | pressure gauge',(.252,yy,.364),radius,.004,mat,DETAIL,24,(PI/2,0,0))
    C.rod(name+' | gauge needle',(.252,-.215,.364),(.263,-.215,.375),.0015,'stock_mark',DETAIL)
    for i in range(3):cup(name+' | warming cup',-.154+i*.116,-.006,.418,.70,False)
    place(start,(x,y,z),0)


def grinder(name,x,y,z):
    g=Parts()
    g.box((0,.012,.028),(.168,.220,.055),'steel');g.box((0,.044,.153),(.137,.111,.232),'bank_tile')
    g.lathe((0,.043,0),[(.064,.254),(.068,.269),(.061,.288)],'brushed_housing',22)
    g.lathe((0,.043,0),[(.029,.282),(.067,.320),(.075,.411),(.074,.444)],'glass',24)
    g.lathe((0,.043,0),[(.027,.285),(.062,.318),(.068,.373),(.067,.384)],'coffee',22)
    g.lathe((0,.043,0),[(.074,.442),(.077,.449),(.071,.457)],'grip_black',24)
    g.box((0,-.027,.215),(.066,.07,.053),'steel');g.box((0,-.056,.162),(.071,.045,.009),'brushed_housing')
    g.finish(name,FIX,(x,y,z))


def cup(name,x,y,z,scale=1.0,filled=True):
    g=Parts(); s=scale
    profile=[(.024,0),(.027,.003),(.031,.010),(.037,.060),(.039,.072),(.039,.077),(.036,.077),(.035,.069),(.031,.022),(.026,.011)]
    g.lathe((0,0,0),[(a*s,b*s) for a,b in profile],'ceramic',22)
    coords=[(-.035,0,.058),(-.047,0,.063),(-.056,0,.054),(-.055,0,.038),(-.046,0,.026),(-.032,0,.028)]
    coords=[tuple(v*s for v in p) for p in coords]
    for a,b in zip(coords,coords[1:]):g.rod(a,b,.0037*s,'ceramic',7)
    if filled:
        g.lathe((0,0,0),[(.0344*s,.062*s),(.0351*s,.063*s)],'coffee',22)
    g.finish(name,DETAIL,(x,y,z))


def pastry_case(name,x,y,z):
    f=Parts(); width=.99; depth=.54; ht=.43
    f.box((0,0,.037),(width,depth,.073),'oak_edge'); f.box((0,0,.085),(width-.035,depth-.026,.022),'brushed_housing')
    for side in [-1,1]:
        xx=side*(width/2-.014)
        front=(xx,-depth/2+.027,.093); high=(xx,-depth/2+.121,ht); back=(xx,depth/2-.015,ht)
        f.rod(front,high,.007,'brass');f.rod(high,back,.007,'brass');f.rod(back,(xx,depth/2-.015,.092),.007,'brass')
        f.poly([front,high,back,(xx,depth/2-.015,.093)],'glass')
    f.poly([(-width/2+.014,-depth/2+.027,.093),(width/2-.014,-depth/2+.027,.093),
            (width/2-.014,-depth/2+.121,ht),(-width/2+.014,-depth/2+.121,ht)],'glass')
    for yy,zz,ma in [(-depth/2+.121,ht,'brass'),(depth/2-.015,ht,'brass'),(-depth/2+.025,.09,'brushed_housing')]:
        f.rod((-width/2+.012,yy,zz),(width/2-.012,yy,zz),.006,ma)
    f.box((0,.045,ht),(width-.036,.384,.005),'glass')
    f.box((0,.047,.264),(width-.053,.358,.005),'glass')
    for zz in [.100,.273]:
        f.box((-.212,-.002,zz),(.393,.319,.009),'stock_ivory');f.box((.209,-.002,zz),(.377,.319,.009),'stock_ivory')
    f.finish(name+' | sloped glazing and brass frame',FIX,(x,y,z))
    food=Parts()
    for i in range(4):
        xx=-.339+(i%2)*.155; yy=-.087+(i//2)*.139
        for k in range(7):
            ang=.20*PI+k*.60*PI/6; px=xx+.058*math.cos(ang);py=yy+.053*math.sin(ang)
            s=1-.40*abs(k-3)/3;food.ovoid((px,py,.124+.010*s),(.027*s,.030*s,.018*s),'caramel' if k%2 else 'stock_ochre',8)
    for i in range(6):
        xx=.099+(i%3)*.095;yy=-.07+(i//3)*.133
        food.lathe((xx,yy,.103),[(.030,0),(.039,.008),(.040,.021),(.034,.025)],'stock_ochre',12)
        food.lathe((xx,yy,.103),[(.030,.024),(.029,.030)],'stock_ivory',12)
        food.ovoid((xx,yy,.141),(.012,.012,.015),'tomato',8)
    for i in range(5):
        xx=-.38+i*.162; yy=-.018
        pts=[(xx-.054,yy-.061),(xx+.055,yy-.057),(xx+.010,yy+.060)]
        for level,(base,height,mat) in enumerate([(.278,.019,'caramel'),(.297,.008,'stock_ivory'),(.305,.023,'stock_kraft'),(.328,.008,'stock_ivory')]):
            verts=[(a,b,base+zz) for zz in [0,height] for a,b in pts]
            food.add(verts,[(0,2,1),(3,4,5),(0,1,4,3),(1,2,5,4),(2,0,3,5)],mat)
        food.ovoid((xx+.005,yy+.003,.344),(.014,.012,.008),'tomato',8)
    food.finish(name+' | baked pastries and sliced cakes',STOCK,(x,y,z))


def pedestal_table(name,x,y,radius=.34):
    g=Parts();g.lathe((x,y,0),[(.192,.011),(.194,.018),(.172,.026),(.062,.044),(.041,.061)],'steel',28)
    g.lathe((x,y,0),[(.032,.050),(.032,.703),(.071,.715)],'steel',20)
    g.lathe((x,y,0),[(radius-.005,.717),(radius,.721),(radius,.741),(radius-.002,.744)],'oak',44)
    g.finish(name,FIX)


def hand_brew_station(x,y,z):
    g=Parts();g.box((0,.027,.008),(.442,.218,.016),'walnut')
    g.box((-.087,.020,.024),(.168,.138,.022),'steel')
    g.lathe((-.087,.019,0),[(.039,.036),(.046,.046),(.045,.102),(.029,.127),(.027,.130)],'glass',22)
    g.lathe((-.087,.019,0),[(.037,.040),(.043,.046),(.042,.060)],'coffee',22)
    g.rod((-.042,.019,.108),(-.024,.019,.099),.0045,'grip_black');g.rod((-.024,.019,.099),(-.032,.019,.064),.0045,'grip_black')
    g.lathe((-.087,.019,0),[(.022,.129),(.053,.132),(.053,.138),(.022,.140),(.054,.203),(.056,.207),(.052,.210),(.018,.150)],'ceramic',22)
    g.lathe((.106,.022,.014),[(.032,0),(.042,.014),(.045,.065),(.035,.094),(.027,.098)],'brushed_housing',22)
    g.rod((.077,.021,.067),(.052,.021,.097),.006,'silver');g.rod((.052,.021,.097),(.040,.021,.121),.004,'silver')
    g.rod((.141,.021,.088),(.160,.021,.087),.005,'grip_black');g.rod((.160,.021,.087),(.160,.021,.050),.005,'grip_black')
    g.finish('Coffee bar | pour-over brewer, glass server and kettle',DETAIL,(x,y,z))


def build_cafe():
    w,d,h=9.,8.5,3.32;sc=begin('cafe','咖啡馆',w,d,h)
    storefront(w,d,h,{'north':[(-3.97,-1.77,1.04,2.71,'window'),(3.13,4.02,0,2.12,'door')],
        'south':[(-4.08,-1.26,.57,2.73,'window'),(.72,4.14,.51,2.72,'window')],
        'west':[(-3.37,1.07,.79,2.78,'window')], 'east':[(-3.35,-.14,.72,2.71,'window')]},(-.26,1.62),True)
    bar=Parts(); center=1.01; length=5.20; front_y=1.39; dep=.79
    bar.box((center,front_y,.084),(length-.18,dep-.15,.14),'walnut')
    bar.box((center,front_y,.532),(length-.038,dep-.034,.80),'bank_tile')
    bar.box((center,front_y,.963),(length+.048,dep+.042,.055),'walnut')
    bar.box((center,front_y-.001,.997),(length+.054,dep+.044,.014),'oak')
    for i in range(1,round(length/.17)):
        xx=center-length/2+i*length/round(length/.17);bar.box((xx,front_y-dep/2+.015,.529),(.003,.005,.785),'grip_black')
    for zz in [.315,.552,.783]:bar.box((center,front_y-dep/2+.014,zz),(length-.039,.005,.003),'grip_black')
    bar.box((.585,3.742,.130),(4.60,.50,.19),'oak_edge');bar.box((.585,3.742,.495),(4.71,.60,.70),'stock_kraft')
    bar.box((.585,3.74,.866),(4.77,.65,.041),'brushed_housing')
    for i in range(7):
        xx=-1.39+i*.64;bar.box((xx,3.435,.513),(.004,.007,.623),'oak_edge');bar.box((xx+.14,3.425,.735),(.177,.020,.012),'brushed_housing')
    for xx in [-.84,.79,2.46]:bar.box((xx,4.172,1.256),(1.61,.018,.717),'backbar_tile')
    for i in range(22):bar.box((-1.62+i*.22,4.159,1.256),(.003,.004,.707),'stock_ivory')
    for zz in [.99,1.16,1.33,1.50]:bar.box((.71,4.157,zz),(4.63,.004,.003),'stock_ivory')
    bar.finish('Coffee bar | tiled customer front and rear preparation counter',FIX)
    espresso('Coffee bar',1.63,3.53,.888)
    grinder('Coffee bar | burr grinder, bean hopper and dosing fork',1.048,3.54,.888)
    grinder('Coffee bar | second grinder',2.191,3.56,.888)
    pastry_case('Patisserie case',-.863,1.40,1.004)
    register_unit('Coffee counter',2.83,1.35,1.006,PI)
    hand_brew_station(.66,1.38,1.005)
    cup('Coffee bar | waiting cappuccino',1.85,1.31,1.005,.92,True)

    rail=Parts();rail.box((-1.09,4.087,1.79),(1.15,.235,.024),'walnut');rail.box((.27,4.087,1.79),(1.48,.235,.024),'walnut')
    for i in range(5):
        xx=-1.50+i*.17;rail.lathe((xx,4.083,1.805),[(.047,0),(.049,.011),(.047,.116),(.049,.121),(.049,.128)],['stock_ivory','book_olive','stock_kraft'][i%3],16)
    for i in range(5):cup('Coffee bar | shelf cup',-.18+i*.151,4.073,1.803,.76,False)
    rail.finish('Coffee bar | jar shelf and tea tins',DETAIL)
    box('Coffee bar | menu board',(1.87,4.155,2.132),(1.54,.038,.866),'chalkboard',DETAIL,.003)
    label('Coffee menu | title','Coffee', (1.87,4.131,2.384),.108,'stock_ivory')
    for j,(word,price) in enumerate([('Espresso','3.0'),('Filter coffee','4.0'),('Latte','4.5')]):
        label('Coffee menu | item',word,(1.58,4.131,2.228-j*.135),.072,'stock_ivory')
        label('Coffee menu | price',price,(2.26,4.131,2.228-j*.135),.068,'stock_ivory')
    for x in [-1.05,.86,2.64]:pendant('Coffee counter | enamel pendant',x,1.38,2.23,h,.226)

    start=len(C.created); booth=Parts(); bl=3.34
    booth.box((0,0,.222),(bl,.55,.405),'walnut')
    for i in range(4):
        xx=(i-1.5)*bl/4
        box('Window banquette | individual seat',(xx,-.012,.447),(bl/4-.010,.543,.071),'fabric_cream',FIX,.014)
        box('Window banquette | stitched back',(xx,.224,.690),(bl/4-.010,.076,.433),'sage',FIX,.010,(-.076,0,0))
    booth.finish('Window banquette | timber plinth',FIX);place(start,(-4.135,-.763,0),PI/2)
    for j,yy in enumerate([-1.64,.13]):
        pedestal_table('Window | round two-top '+str(j+1),-3.43,yy,.331)
        K.chair('Window | dining chair',-2.76,yy,-PI/2,'walnut')
    for j,(xx,yy) in enumerate([(.53,-2.44),(2.98,-1.94)]):
        K.table('Freestanding two-top',xx,yy,.70,.63,.742,'oak')
        K.chair('Cafe | dining chair',xx,yy-.60,PI,'walnut');K.chair('Cafe | dining chair',xx,yy+.60,0,'walnut')
    saucer=Parts();saucer.lathe((-3.43,-1.64,.746),[(.040,0),(.062,.003),(.067,.008),(.062,.009),(.040,.004)],'ceramic',26)
    saucer.finish('Window table | stoneware saucer',DETAIL);cup('Window table | coffee cup',-3.43,-1.64,.751,.91,True)
    K.area('Coffee bar | warm task lighting',(1.49,3.02,2.86),(1.60,3.62,.96),71,1.95,(1,.85,.69),'Lighting')
    K.area('Cafe | window wall bounce',(-2.52,-.08,2.94),(-1,-.03,.75),68,3.1,(1,.89,.76),'Lighting')
    K.camera('Espresso_detail',(.38,2.12,1.47),(1.58,3.57,1.12),42)
    K.camera('Window_seating',(3.71,-.48,1.52),(-3.28,-.74,1.04),32)
    sc['barista_aisle_clear_m']=(3.74-.65/2)-(front_y+(dep+.044)/2)
    sc['aisle_measurement']='Clear working aisle between the front counter and the espresso preparation counter.'
    return finish_shop((-2.98,-3.54,1.55),(.39,2.55,1.28),29,-.95,(-1,-1.15),True)


BUILDERS={'convenience':build_convenience,'supermarket':build_supermarket,'bookstore':build_bookstore,'cafe':build_cafe}


def build_all():
    return [builder() for builder in BUILDERS.values()]
