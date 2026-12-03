"""Three complete domestic layouts and an ordinary residential street.

Only Mio's 30 m² is canonical. Other footprints are editable art proposals; they
do not establish ownership, family income, addresses or new character history.
"""
import math,random
from mathutils import Vector
import town_kit as K
C=K.C
import furniture,bedding,desk_details,apartment

def local_bed(x,y,yaw=0,color='fabric_blue'):
    first=len(C.created)
    K.box('Bed_frame',(0,0,.255),(1.15,2.06,.15),'walnut','Bedroom',.003)
    for dx in [-.45,.45]:
        for dy in [-.80,.80]:K.box('Bed_leg',(dx,dy,.11),(.045,.055,.22),'walnut','Bedroom',.002)
    K.box('Bed_headboard',(0,1.025,.59),(1.16,.035,.88),'oak','Bedroom',.003)
    old=C.M['fabric_blue'];C.M['fabric_blue']=C.material(color)
    cloth=bedding.build_bedding();C.M['fabric_blue']=old
    K.transform(cloth,(-1.48,-1.48,0),0)
    K.transform(C.created[first:],(x,y,0),yaw)

def cup(name,x,y,z,mat='ceramic'):
    n=40;vs=[];faces=[]
    for rr,zz in [(.035,0),(.044,.087),(.039,.087),(.031,.014)]:
        vs.extend((x+rr*math.cos(i*math.tau/n),y+rr*math.sin(i*math.tau/n),z+zz) for i in range(n))
    for j in range(3):
        for i in range(n):a=j*n+i;b=j*n+(i+1)%n;faces.append((a,b,b+n,a+n))
    faces.append(tuple(range(3*n,4*n)));faces.append(tuple(reversed(range(n))))
    ob=K.mesh(name,vs,faces,mat,'Details')
    for p in ob.data.polygons:p.use_smooth=True
    points=[(x+.036+.025*math.sin(t*math.pi),y,z+.052+.028*math.cos(t*math.pi)) for t in [i/15 for i in range(16)]]
    K.curve(name+'_handle',points,.005,mat,'Details')
    K.cyl(name+'_tea',(x,y,z+.069),.036,.002,'walnut','Details',40)

def sofa(x,y,w=1.85,color='fabric_gray',yaw=0):
    start=len(C.created)
    K.box('Sofa_frame',(0,0,.25),(w,.76,.18),'walnut','Living',.006)
    for xx in [-w/2+.12,w/2-.12]:
        for yy in [-.26,.27]:K.rod('Sofa_leg',(xx,yy,.025),(xx,yy,.24),.020,'walnut','Living')
    for xx in [-w/4,w/4]:
        K.box('Sofa_seat',(xx,-.05,.397),(w/2-.045,.61,.14),color,'Living',.033)
        K.box('Sofa_back',(xx,.27,.66),(w/2-.045,.15,.53),color,'Living',.026,rot=(-.13,0,0))
    for xx in [-w/2,w/2]:K.box('Sofa_arm',(xx,0,.50),(.10,.73,.35),color,'Living',.017)
    K.transform(C.created[start:],(x,y,0),yaw)

def cabinet(x,y,w=1.2,h=1.8,yaw=0):
    start=len(C.created)
    K.box('Closet_case',(0,0,h/2),(w,.57,h),'paint_ivory','Storage',.002)
    for xx in [-w/4,w/4]:
        K.box('Closet_door',(xx,-.299,h/2),(w/2-.014,.025,h-.055),'paint_ivory','Storage',.001)
        K.rod('Closet_handle',(xx+(.16 if xx<0 else -.16),-.32,.87),(xx+(.16 if xx<0 else -.16),-.32,1.04),.005,'steel','Storage')
    K.transform(C.created[start:],(x,y,0),yaw)

def kitchenette(x,y,length=2.5):
    K.box('Kitchen_kick',(x,y,.055),(length-.06,.53,.11),'ink','Kitchen',.001)
    K.box('Kitchen_carcass',(x,y,.455),(length,.60,.73),'paint_ivory','Kitchen',.002)
    K.box('Kitchen_counter',(x,y,.838),(length+.035,.65,.035),'ceramic','Kitchen',.003)
    for i in range(5):
        xx=x-length/2+(i+.5)*length/5
        K.box('Kitchen_front',(xx,y-.313,.46),(length/5-.014,.020,.69),'paint_ivory','Kitchen',.001)
        K.rod('Kitchen_handle',(xx-.065,y-.333,.73),(xx+.065,y-.333,.73),.005,'steel','Kitchen')
    sx=x-length*.24
    K.box('Sink_rim',(sx,y,.865),(.53,.43,.018),'silver','Kitchen',.014)
    K.box('Sink_bowl',(sx,y,.876),(.43,.34,.007),'ink','Kitchen',.02)
    K.curve('Faucet',[(sx,y+.17,.88),(sx,y+.17,1.08),(sx,y+.10,1.13),(sx,y-.02,1.13),(sx,y-.04,1.07)],.009,'silver','Kitchen')
    K.box('Stovetop',(x+length*.25,y,.87),(.52,.43,.022),'black','Kitchen',.005)
    for xx in [x+length*.25-.13,x+length*.25+.13]:K.cyl('Stove_ring',(xx,y,.885),.081,.007,'steel','Kitchen',32)
    K.box('Splashback',(x,y+.313,1.15),(length,.014,.58),'tile','Kitchen',0)
    K.box('Upper_cupboard',(x,y+.13,1.96),(length,.35,.58),'paint_ivory','Kitchen',.002)
    for i in range(4):
        xx=x-length/2+(i+.5)*length/4
        K.box('Upper_cupboard_front',(xx,y-.055,1.96),(length/4-.012,.018,.54),'paint_ivory','Kitchen',.001)
    K.box('Cutting_board',(x-.13,y-.12,.867),(.28,.18,.016),'oak','Kitchen',.005)
    cup('Kitchen_cup',x+.18,y+.08,.857)

def bath(w,d):
    x=-w/2+1.05;y=-d/2+1.08;bw=2.0;bd=2.06;h=2.7
    K.box('Bath_tile',(x,y,.016),(bw,bd,.032),'tile','Bathroom',0)
    K.box('Bathroom_east',(x+bw/2,y,h/2),(.09,bd,h),'plaster_warm','Partitions',0)
    # Sliding entry leaves a real opening in the north partition.
    north=y+bd/2;left=x-bw/2;right=x+bw/2;da=x-.40;db=x+.42
    for a,b in [(left,da),(db,right)]:K.box('Bath_north_wall',((a+b)/2,north,h/2),(b-a,.09,h),'plaster_warm','Partitions',0)
    K.box('Bath_lintel',(x+.01,north,2.405),(.82,.09,.59),'plaster_warm','Partitions',0)
    K.box('Bath_sliding_leaf',(x+.01,north+.075,1.04),(.80,.035,2.07),'paint_ivory','Doors',.001)
    K.box('Bath_track',(x+.38,north+.09,2.12),(1.60,.05,.025),'steel','Doors',.001)
    K.box('Bath_pull',(x-.26,north+.097,1.02),(.025,.004,.1),'steel','Doors',.002)
    tx=x-.52
    K.box('Tub_outer',(tx,y-.04,.29),(.73,1.52,.54),'ceramic','Bathroom',.03)
    K.box('Tub_inner',(tx,y-.04,.567),(.60,1.37,.009),'water','Bathroom',.026)
    K.curve('Shower',[(tx-.28,y+.51,.60),(tx-.28,y+.51,1.83),(tx-.16,y+.51,1.91)],.009,'silver','Bathroom')
    K.sphere('Toilet_bowl',(x+.52,y-.56,.30),(.19,.26,.24),'ceramic','Bathroom')
    K.box('Toilet_cistern',(x+.52,y-.82,.62),(.34,.15,.36),'ceramic','Bathroom',.016)
    K.sphere('Toilet_seat',(x+.52,y-.58,.47),(.19,.25,.025),'paint_ivory','Bathroom')
    K.box('Vanity',(x+.77,y+.53,.40),(.35,.52,.79),'paint_ivory','Bathroom',.003)
    K.box('Basin',(x+.77,y+.53,.83),(.35,.52,.065),'ceramic','Bathroom',.018)
    K.curve('Basin_tap',[(x+.91,y+.53,.86),(x+.91,y+.53,1.02),(x+.79,y+.53,1.02)],.009,'silver','Bathroom')
    K.box('Bath_mirror',(x+.948,y+.53,1.45),(.014,.49,.62),'silver','Bathroom',.002)

def wall_art(name,x,y,z,color='coral',w=.60,h=.75):
    K.box(name+'_frame',(x,y,z),(w,.025,h),'walnut','Details',.001)
    K.box(name+'_print',(x,y-.017,z),(w-.03,.004,h-.03),'paper','Details',0)
    K.cyl(name+'_sun',(x+.06,y-.021,z+.12),w*.19,.003,color,'Details',48,(math.pi/2,0,0))
    pts=[(x-w*.37+i*w*.74/28,y-.025,z-h*.14+.04*math.sin(i*.34)) for i in range(29)]
    K.curve(name+'_line',pts,.003,'navy','Details')

def balcony(w,d):
    x=-1.35;y=d/2+.68
    K.box('Balcony_floor',(x,y,-.04),(3.4,1.30,.10),'tile','Balcony',.001)
    K.rod('Balcony_front_rail',(x-1.7,y+.65,1.10),(x+1.7,y+.65,1.10),.019,'steel','Balcony')
    for i in range(18):K.rod('Balcony_upright',(x-1.7+i*3.4/17,y+.65,.02),(x-1.7+i*3.4/17,y+.65,1.1),.009,'steel','Balcony')
    for xx in [x-1.7,x+1.7]:K.rod('Balcony_side_rail',(xx,y-.65,1.1),(xx,y+.65,1.1),.019,'steel','Balcony')
    # Glazed balcony door in a full opening.
    for xx in [-.60,.24]:K.box('Balcony_door_frame',(xx,d/2,1.1),(.035,.09,2.2),'paint_blue','Windows',.001)
    for z in [.03,2.18]:K.box('Balcony_door_rail',(-.18,d/2,z),(.88,.09,.04),'paint_blue','Windows',.001)
    K.box('Balcony_door_glass',(-.18,d/2,1.25),(.79,.004,1.80),'glass','Windows',0)
    K.box('Balcony_bottom',(-.18,d/2,.16),(.79,.035,.25),'paint_ivory','Windows',.001)
    K.rod('Balcony_pull',(.10,d/2-.06,1.0),(.10,d/2-.06,1.16),.008,'silver','Windows')

def build_home(sid,title,w,d,accent,style):
    sc=K.begin(sid,title,w,d,2.75)
    K.shell(w,d,2.75,True,windows={'north':[(-.60,.24,0,2.20,'open'),(.80,w/2-.45,.92,2.42,'window')],
              'west':[(.65,d/2-.55,1.05,2.40,'window')]},door=(.20,1.10))
    # Bedroom is enclosed and distinct from shared living/kitchen space.
    K.box('Bedroom_west_partition',(.35,(.25+d/2)/2,1.375),(.10,d/2-.25,2.75),'plaster_warm','Partitions',0)
    for a,b in [(.35,.95),(1.82,w/2)]:K.box('Bedroom_south_partition',((a+b)/2,.25,1.375),(b-a,.10,2.75),'plaster_warm','Partitions',0)
    K.box('Bedroom_lintel',(1.385,.25,2.44),(.87,.10,.62),'plaster_warm','Partitions',0)
    # Open leaf, resting against the interior wall; no functional animation yet.
    K.box('Bedroom_open_door',(1.79,.72,1.05),(.035,.86,2.09),'paint_ivory','Doors',.001)
    K.box('Bedroom_jamb',(.955,.25,1.06),(.035,.13,2.12),'oak_edge','Doors',.001)
    bath(w,d);balcony(w,d)
    kitchenette(-w/2+1.73,d/2-.33,2.50)
    K.box('Fridge',(-w/2+.36,d/2-1.40,.83),(.64,.65,1.66),'paint_ivory','Kitchen',.007)
    K.box('Fridge_front',(-w/2+.36,d/2-1.74,.83),(.60,.025,1.59),'paint_ivory','Kitchen',.003)
    K.rod('Fridge_handle',(-w/2+.12,d/2-1.77,.87),(-w/2+.12,d/2-1.77,1.11),.008,'steel','Kitchen')
    K.table('Dining_table',-1.45,.75,1.22,.76)
    for xx in [-1.82,-1.08]:
        K.chair('Dining_chair',xx,.02,math.pi,mat='oak')
        K.chair('Dining_chair',xx,1.48,0,mat='oak')
    cup('Dining_cup',-1.24,.78,.75)
    for xx,yy in [(-1.80,.54),(-1.12,.96)]:
        K.box('Linen_placemat',(xx,yy,.753),(.30,.24,.003),'fabric_cream','Details',.001)
        K.cyl('Dining_plate',(xx,yy,.760),.087,.008,'ceramic','Details',48)
    # A small domestic pendant gives the shared space a softer local focus.
    K.rod('Dining_pendant_cord',(-1.45,.75,2.74),(-1.45,.75,2.20),.003,'steel','Details')
    vs=[];n=40
    for rr,zz in [(.065,2.24),(.22,2.06),(.21,2.055)]:
        vs.extend((-1.45+rr*math.cos(i*math.tau/n),.75+rr*math.sin(i*math.tau/n),zz) for i in range(n))
    fs=[(j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i) for j in range(2) for i in range(n)]
    K.mesh('Dining_pendant_shade',vs,fs,'paint_blue','Details')
    K.cyl('Dining_pendant_bulb',(-1.45,.75,2.08),.045,.018,'emissive','Details',32)
    K.warm_light('Dining_pendant',(-1.45,.75,2.055),(-1.45,.75,.75),24,.31)
    K.box('Living_rug',(1.88,-1.95,.022),(2.35,2.05,.018),'fabric_cream','Living',.002)
    sofa(1.95,-.90,1.85,'fabric_gray' if style=='rina' else accent)
    K.table('Coffee_table',1.95,-2.05,1.03,.57,.40,'walnut')
    K.books('Coffee_table_books',1.69,-2.08,.402,3)
    first=len(C.created);desk_details.notebook();K.transform(C.created[first:],(2.14,-1.85,-.348),.08)
    cup('Tea_cup',2.20,-2.06,.402)
    cabinet(-.58,-d/2+.28,.82,.85)
    K.box('Entrance_mat',(.65,-d/2+.46,.020),(.78,.48,.015),'fabric_gray','Living',.001)
    bx=w/2-.72;by=d/2-1.10
    local_bed(bx,by,color=accent)
    cabinet(w/2-.31,.95,1.12,2.02,-math.pi/2)
    dx=1.20 if style=='rina' else 1.43;dy=d/2-.40
    if style=='rina':K.table('Compact_study_desk',dx,dy,1.50,.65)
    else:K.transform(furniture.build_desk(),(dx,dy,0),0)
    K.chair('Study_chair',dx,dy-.78,math.pi,mat='oak')
    K.books('Desk_books',dx-.62,dy+.14,.75,5)
    before=len(C.created);desk_details.notebook();K.transform(C.created[before:],(dx+(.66 if style=='rina' else .28),dy-.05,0),0)
    cup('Desk_cup',dx-.51,dy-.15,.75)
    K.box('Bedside_table',(bx-.78,by+.64,.25),(.40,.40,.50),'oak','Bedroom',.002)
    K.box('Bedside_drawer',(bx-.78,by+.431,.37),(.36,.018,.18),'oak','Bedroom',.001)
    K.rod('Bedside_handle',(bx-.83,by+.418,.38),(bx-.73,by+.418,.38),.004,'steel','Bedroom')
    K.transform(desk_details.build_planter(),(bx-.78,by+.64,.515),0)
    art_start=len(C.created);wall_art('Bedroom_art',0,0,0,accent,.52,.65)
    K.transform(C.created[art_start:],(w/2-.025,by+.35,1.84),-math.pi/2)
    curtain_mat=C.make_material('home_curtain_'+style,{'chinatsu':'A27E72','rina':'6F8B82','shiori':'596F87'}[style],1)
    K.rod('Bedroom_curtain_rail',(.73,d/2-.25,2.52),(w/2-.36,d/2-.25,2.52),.010,'steel','Curtains')
    apartment.curtain('Bedroom_short_curtain_left',.78,1.12,d/2-.28,2.47,.98,curtain_mat)
    apartment.curtain('Bedroom_short_curtain_right',w/2-.80,w/2-.43,d/2-.28,2.47,.98,curtain_mat)
    if style=='rina':
        # Original neutral film-study graphic; it is not an existing movie poster.
        wall_art('Original_film_poster',2.65,.18,1.82,'book_red',.64,.85)
        K.box('Laptop_base',(dx+.10,dy-.07,.766),(.34,.23,.021),'steel','Details',.003)
        K.box('Laptop_lid',(dx+.10,dy+.035,.885),(.34,.016,.23),'steel','Details',.003,rot=(-.18,0,0))
        K.box('Laptop_screen',(dx+.10,dy+.024,.886),(.312,.002,.202),'screen','Details',.001,rot=(-.18,0,0))
    elif style=='shiori':
        K.bookcase('Reading_books',-w/2+.24,-.30,1.20,2.1,math.pi/2)
        K.bookcase('Bedroom_books',.58,1.96,1.0,1.55,math.pi/2)
        K.box('Music_console',(-.40,-1.65,.42),(.45,1.10,.84),'oak','Living',.002)
        K.box('Record_player',(-.40,-1.60,.88),(.39,.36,.065),'steel','Details',.004)
        K.cyl('Record',(-.40,-1.60,.917),.145,.006,'black','Details',64)
        K.cyl('Record_label',(-.40,-1.60,.922),.044,.003,'book_red','Details',32)
        K.rod('Pickup',(-.25,-1.48,.93),(-.34,-1.66,.93),.005,'silver','Details')
        for yy in [-2.04,-1.24]:
            K.box('Speaker',(-.4,yy,.97),(.26,.18,.25),'navy','Details',.004)
            K.cyl('Speaker_cone',(-.257,yy,.97),.064,.008,'black','Details',32,(0,math.pi/2,0))
    else:
        K.bookcase('Shared_shelf',-w/2+.22,-.25,1.0,1.65,math.pi/2)
        wall_art('Shared_room_print',2.75,.18,1.82,'coral',.72,.65)
        # A tote resting beside the sofa is an ordinary prop, not a new story event.
        K.box('Canvas_tote',(3.15,-1.0,.24),(.28,.16,.40),'linen','Details',.015)
        K.curve('Tote_handle',[(3.04,-1,.43),(3.06,-1,.59),(3.25,-1,.59),(3.27,-1,.43)],.007,'linen','Details')
    K.area('West_window_light',(-w/2+.10,2.0,1.85),(-1,1,.85),65,2.2,(.69,.83,1),'Lighting',1.3)
    K.area('Warm_living_bounce',(-.5,-1,.45),(-1.8,.6,1.2),12,2.4,(1,.81,.62),'Lighting')
    K.warm_light('Desk_reading_light',(dx+.57,dy+.12,1.18),(dx,dy-.1,.75),13,.2)
    K.cyl('Desk_lamp_base',(dx+.58,dy+.16,.763),.075,.024,'steel','Details',32)
    K.rod('Desk_lamp_stem',(dx+.58,dy+.16,.78),(dx+.58,dy+.16,1.16),.008,'steel','Details')
    K.cyl('Desk_lamp_shade',(dx+.53,dy+.12,1.19),.09,.09,'paint_ivory','Details',40,(0,.2,0))
    K.camera('Shared_living',(w/2-.65,-d/2+.53,1.55),(-1.1,.55,1.12),lens=27)
    K.camera('Bedroom_detail',(.76,.65,1.43),(2.12,dy-.08,1.02),lens=32)
    sc['area_definition']='Proposed complete interior including bedroom, shared living/kitchen and bathroom; balcony separate. Canonical area remains undecided.'
    sc['required_facilities']=['bed','desk','kitchen','bath','table','water','balcony','cabinet','living-room']
    sc['balcony_area_m2']=4.42
    if style=='shiori':
        result=K.finish((2.55,-2.85,1.49),(-1.72,-.05,1.04),lens=30)
    else:
        result=K.finish((1.10,1.35,1.48),(2.27,d/2-1.00,1.02),lens=24)
    # The principal north light comes from the actual bedroom window, not from
    # behind the solid kitchen wall. The west kitchen window has its own fill.
    win=next((o for o in sc.objects if o.name==sid+'__Window_light'),None)
    if win:
        centre=(.80+w/2-.45)/2;win.location=(centre,d/2-.18,1.75)
        win.rotation_euler=(Vector((centre,d/2-1.8,.72))-win.location).to_track_quat('-Z','Y').to_euler()
        win.data.energy=145;win.data.size=w/2-1.25;win.data.size_y=1.45
    if style=='chinatsu':sc.camera=sc.objects[sid+'__Shared_living']
    return result

def facade(name,x,y,w=6.6,d=7.0,floors=2,color='paint_ivory',yaw=0,roofmat='navy',balcony=False):
    first=len(C.created);h=floors*2.9
    K.box(name+'_foundation',(0,0,.15),(w+.12,d+.12,.30),'concrete','Buildings',.001)
    K.box(name+'_walls',(0,0,h/2+.30),(w,d,h),color,'Buildings',.002)
    half=w/2+.25;dep=d/2+.24;z=h+.30;ridge=z+1.05
    vs=[(-half,-dep,z),(half,-dep,z),(0,-dep,ridge),(-half,dep,z),(half,dep,z),(0,dep,ridge)]
    K.mesh(name+'_pitched_roof',vs,[(0,2,1),(3,4,5),(0,1,4,3),(1,2,5,4),(2,0,3,5)],roofmat,'Buildings')
    front=-d/2-.025
    K.box(name+'_front_door',(-w*.29,front,1.35),(.92,.04,2.10),'walnut','Buildings',.001)
    K.box(name+'_door_lite',(-w*.29,front-.026,1.63),(.31,.006,.84),'paint_blue','Buildings',.001)
    K.rod(name+'_handle',(-w*.29+.31,front-.052,1.23),(-w*.29+.31,front-.052,1.42),.008,'silver','Buildings')
    K.box(name+'_entry_step',(-w*.29,front-.40,.15),(1.34,.8,.30),'concrete','Buildings',.001)
    K.box(name+'_door_canopy',(-w*.29,front-.42,2.55),(1.40,.90,.07),'paint_blue','Buildings',.002)
    K.box(name+'_mailbox',(-w*.29+1.03,front-.06,1.21),(.27,.12,.34),'steel','Buildings',.002)
    K.box(name+'_mail_slot',(-w*.29+1.03,front-.126,1.29),(.19,.004,.018),'black','Buildings',0)
    for level in range(floors):
        for xx in ([-w*.25,w*.25] if level else [w*.22]):
            zz=.30+level*2.9+1.65
            K.box(name+'_window_frame',(xx,front,zz),(1.45,.07,1.35),'paint_blue','Buildings',.001)
            K.box(name+'_window_glass',(xx,front-.042,zz),(1.36,.008,1.26),'skyline','Buildings',0)
            K.box(name+'_mullion',(xx,front-.055,zz),(.034,.025,1.26),'paint_ivory','Buildings',0)
            K.box(name+'_sill',(xx,front-.10,zz-.70),(1.52,.25,.035),'concrete','Buildings',.001)
            if level and balcony:
                K.box(name+'_balcony',(xx,front-.39,zz-.81),(1.87,.83,.12),'concrete','Buildings',.002)
                K.rod(name+'_balcony_rail',(xx-.92,front-.82,zz+.25),(xx+.92,front-.82,zz+.25),.018,'steel','Buildings')
                for j in range(9):K.rod(name+'_balcony_bar',(xx-.92+j*.23,front-.82,zz-.73),(xx-.92+j*.23,front-.82,zz+.25),.009,'steel','Buildings')
            elif level:
                for side in [-1,1]:
                    K.box(name+'_shutter',(xx+side*.87,front-.02,zz),(.29,.045,1.36),roofmat,'Buildings',.001)
                    for zoff in [-.42,-.28,-.14,0,.14,.28,.42]:K.box(name+'_shutter_louvre',(xx+side*.87,front-.05,zz+zoff),(.25,.015,.027),'paint_blue','Buildings',.001)
    for xx in [-w/2+.09,w/2-.09]:K.rod(name+'_downpipe',(xx,front+.01,.30),(xx,front+.01,h+.2),.026,'paint_blue','Buildings')
    K.box(name+'_eave',(0,front-.12,h+.20),(w+.36,.36,.10),roofmat,'Buildings',.001)
    K.box(name+'_wall_airconditioner',(w*.34,front-.19,.81),(.74,.34,.54),'paint_ivory','Buildings',.003)
    K.cyl(name+'_AC_fan',(w*.34+.13,front-.368,.82),.18,.006,'steel','Buildings',40,(math.pi/2,0,0))
    K.transform(C.created[first:],(x,y,0),yaw)

def bicycle(x,y,yaw=0):
    start=len(C.created)
    for yy in [-.52,.52]:
        pts=[(.0,yy+.33*math.cos(i*math.tau/48),.35+.33*math.sin(i*math.tau/48)) for i in range(48)]
        K.curve('Bicycle_tyre',pts,.018,'rubber','Street_furniture',True)
        K.curve('Bicycle_rim',pts,.007,'silver','Street_furniture',True)
        for i in range(12):
            a=i*math.tau/12;K.rod('Bicycle_spoke',(0,yy,.35),(0,yy+.31*math.cos(a),.35+.31*math.sin(a)),.0015,'silver','Street_furniture')
    for a,b in [((0,-.52,.35),(0,-.17,.74)),((0,-.17,.74),(0,.10,.35)),((0,.10,.35),(0,-.52,.35)),((0,-.17,.74),(0,.36,.78)),((0,.36,.78),(0,.10,.35)),((0,.36,.78),(0,.52,.35))]:
        K.rod('Bicycle_frame',a,b,.014,'book_red','Street_furniture')
    K.box('Bicycle_saddle',(0,-.17,.79),(.15,.22,.05),'black','Street_furniture',.008)
    K.rod('Bicycle_handle_stem',(0,.36,.78),(0,.34,1.02),.013,'silver','Street_furniture')
    K.rod('Bicycle_handlebar',(-.27,.34,1.02),(.27,.34,1.02),.012,'steel','Street_furniture')
    K.transform(C.created[start:],(x,y,0),yaw)

def build_street():
    sc=K.begin('street','居民街道',72,28,7.2,True)
    K.box('Continuous_ground',(0,0,-.16),(180,150,.30),'grass','Landscape',0)
    K.box('Road',(0,0,-.025),(180,5.6,.05),'asphalt','Road',0)
    for yy in [-3.65,3.65]:
        K.box('Pavement',(0,yy,.065),(180,1.70,.13),'concrete','Road',0)
        K.box('Kerb',(0,yy+(.85 if yy<0 else -.85),.09),(180,.12,.18),'paint_ivory','Road',.002)
        for xx in range(-45,46,2):K.box('Paving_joint',(xx,yy,.132),(.004,1.6,.002),'grout','Road',0)
    for xx in range(-80,81,5):K.box('Road_centre_mark',(xx,0,.003),(2.5,.05,.003),'paper','Road',0)
    hues=['C5C1AA','B3BDC0','9CACA3','B7A6A0']
    for i,hue in enumerate(hues):C.M['house'+str(i)]=C.make_material('house'+str(i),hue,.93)
    for i,xx in enumerate([-30,-21,-12,-3,6,15,24,33,42,51,60]):
        wid=6.2+(i%3)*.45
        facade('North_home',xx,8.25,wid,7,2,'house'+str(i%4),0,['navy','paint_blue','walnut'][i%3],i%2==0)
        facade('South_home',xx,-8.25,wid,7,2,'house'+str((i+2)%4),math.pi,['paint_blue','walnut','navy'][i%3],i%3==1)
        K.box('Garden_bed',(xx+2.45,4.90,.18),(1.4,.65,.35),'soil','Landscape',.001)
        K.tree('Garden_tree',xx+2.45,5.1,2.8,seed=i*13)
        # Low garden walls and open entry gaps, sized to the houses.
        K.box('Garden_wall',(xx+1.15,4.65,.51),(3.5,.12,.75),'concrete','Landscape',.001)
        for k in range(11):K.rod('Garden_fence',(xx-.45+k*.29,4.65,.89),(xx-.45+k*.29,4.65,1.35),.009,'steel','Landscape')
        K.rod('Garden_fence_top',(xx-.48,4.65,1.36),(xx+2.5,4.65,1.36),.013,'steel','Landscape')
    for i,xx in enumerate([-27,-9,9,27]):
        K.rod('Lamp_post',(xx,-3.82,.14),(xx,-3.82,4.2),.045,'steel','Street_furniture')
        K.rod('Lamp_arm',(xx,-3.82,4.2),(xx,-3.23,4.38),.025,'steel','Street_furniture')
        K.box('Lamp_head',(xx,-3.18,4.36),(.37,.55,.065),'steel','Street_furniture',.006)
        K.box('Lamp_lens',(xx,-3.18,4.32),(.28,.43,.008),'emissive','Street_furniture',.002)
        K.tree('Street_tree',xx+1.3,-4.5,5.4,seed=i+41)
    # A visible zebra crossing establishes scale against doors and paving.
    for yy in [-2.35,-1.55,-.75,.05,.85,1.65,2.45]:K.box('Crossing',(-11,yy,.004),(2.6,.43,.004),'paper','Road',0)
    K.bench('Street_bench',-4.5,-3.70)
    bicycle(-1.5,-3.75,-.2)
    K.box('Notice_board',(-3.7,4.43,1.62),(1.25,.09,.77),'oak','Street_furniture',.002)
    K.box('Notice_cork',(-3.7,4.375,1.62),(1.17,.014,.69),'sage','Street_furniture',.001)
    for xx in [-4.22,-3.18]:K.rod('Notice_legs',(xx,4.43,.13),(xx,4.43,2.04),.022,'steel','Street_furniture')
    for i in range(3):K.box('Notice_paper',(-4.08+i*.37,4.361,1.64),(.27,.004,.40),'paper','Details',0,rot=(0,0,.02*(i-1)))
    for xx in [-23,16]:
        K.cyl('Manhole',(xx,.8,.006),.28,.008,'steel','Road',48)
        for j in range(7):K.box('Drain_slot',(xx-.18+j*.06,.8,.012),(.018,.32,.002),'ink','Road',0)
    poles=[-18,6,30,54]
    for xx in poles:
        K.rod('Utility_pole',(xx,4.15,.13),(xx,4.15,7.25),.095,'concrete','Street_furniture')
        K.rod('Utility_crossarm',(xx,3.28,6.80),(xx,4.95,6.80),.025,'steel','Street_furniture')
        for yy in [3.48,4.06,4.68]:K.cyl('Insulator',(xx,yy,6.86),.045,.16,'paint_ivory','Street_furniture',24)
    for a,b in zip(poles,poles[1:]):
        for yy in [3.48,4.06,4.68]:
            K.curve('Utility_wire',[(a+(b-a)*i/24,yy,6.95-.56*math.sin(math.pi*i/24)) for i in range(25)],.007,'ink','Street_furniture')
    K.camera('Street_overview',(-32,-18,11.5),(7,1,2.7),lens=35)
    sc['area_definition']='72 × 28 m principal street segment. Road, paving and background ground continue outside it; buildings are set dressing, not canonical new addresses.'
    result=K.finish((-17,-2.0,1.66),(8,3.7,2.15),lens=30,warm=True)
    for ob in sc.objects:
        if ob.type=='LIGHT' and ob.data.type=='SUN':
            ob.rotation_euler=Vector((-.60,.4,-.60)).to_track_quat('-Z','Y').to_euler();ob.data.energy=2.6
    return result

def build_all():
    return [build_home('chinatsu-home','千夏的家',8.6,8.0,'coral','chinatsu'),
            build_home('rina-home','莉奈的家',7.4,7.8,'sage','rina'),
            build_home('shiori-home','诗织的家',8.4,8.6,'fabric_blue','shiori'),build_street()]

BUILDERS={'chinatsu-home':lambda:build_home('chinatsu-home','千夏的家',8.6,8,'coral','chinatsu'),
          'rina-home':lambda:build_home('rina-home','莉奈的家',7.4,7.8,'sage','rina'),
          'shiori-home':lambda:build_home('shiori-home','诗织的家',8.4,8.6,'fabric_blue','shiori'),'street':build_street}
