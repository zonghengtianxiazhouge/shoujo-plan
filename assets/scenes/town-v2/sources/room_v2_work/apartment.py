"""Mio's 5 x 6 metre apartment, with full-height rooms and close interior cameras."""
import math, random
import bpy
from mathutils import Vector
import scene_core as C

def framed_panel(name,loc,w,h,mat='paper',frame='walnut'):
    x,y,z=loc
    C.box(name+'_back',loc,(w,.025,h),frame,'Details',.001)
    C.box(name+'_image',(x,y-.016,z),(w-.025,.008,h-.025),mat,'Details',0)

def door(name,x,y,w=.88,h=2.05,yaw=0,sliding=False):
    start=len(C.created)
    if sliding:y+=.065
    C.box(name+'_leaf',(x,y,h/2+.015),(w,.038,h),'paint_ivory','Doors',.001)
    for xx in [x-w/2-.025,x+w/2+.025]:C.box(name+'_jamb',(xx,y,1.05),(.045,.12,2.10),'oak_edge','Doors',.001)
    C.box(name+'_header',(x,y,2.10),(w+.09,.12,.045),'oak_edge','Doors',.001)
    C.box(name+'_threshold',(x,y,.018),(w,.13,.035),'oak_edge','Doors',.001)
    if sliding:
        C.box(name+'_sliding_track',(x-.40,y+.02,2.14),(w+.82,.07,.035),'steel','Doors',.001)
        C.box(name+'_flush_pull',(x+w*.35,y+.022,1.02),(.025,.004,.10),'steel','Doors',.004)
    else:
        C.cylinder(name+'_rosette',(x+w*.35,y-.027,1.02),.027,.014,'silver','Doors',24,(math.pi/2,0,0))
        C.rod(name+'_handle',(x+w*.35,y-.05,1.02),(x+w*.35-.105,y-.05,1.02),.009,'silver','Doors')
        for z in [.20,1.0,1.86]:C.cylinder(name+'_hinge',(x-w/2+.01,y+.015,z),.008,.055,'silver','Doors',16)
    if yaw:
        objs=C.created[start:]
        for o in objs:o.location-=Vector((x,y,0))
        C.transform(objs,(x,y,0),yaw)

def curtain(name,x0,x1,y,top,bottom,mat='fabric_gray'):
    nx=50;nz=40;vs=[];fs=[];width=x1-x0
    for j in range(nz+1):
        t=j/nz;z=top+(bottom-top)*t
        for i in range(nx+1):
            u=i/nx
            gather=1-.12*math.exp(-((t-.45)/.22)**2)
            x=(x0+x1)/2+width*(u-.5)*gather+.014*math.sin(t*3.5+u*4)
            phase=u*math.tau*3.2+.32*math.sin(u*7)+.14*math.sin(t*4+u*5)
            fold=.030*math.sin(phase)+.007*math.sin(phase*2+.8)
            vs.append((x,y+fold*(.65+.35*t)+.016*math.sin(t*3.2),z+.027*math.sin(u*9+.4)*t*t+.012*math.sin(u*21)*t**4))
    for j in range(nz):
        for i in range(nx):a=j*(nx+1)+i;fs.append((a,a+1,a+nx+2,a+nx+1))
    ob=C.mesh(name,vs,fs,mat,'Curtains')
    for p in ob.data.polygons:p.use_smooth=True
    so=ob.modifiers.new('Fabric thickness','SOLIDIFY');so.thickness=.0012
    C.curve(name+'_hem',[vs[nz*(nx+1)+i] for i in range(nx+1)],.002,mat,'Curtains')
    for i in range(7):
        x=x0+width*(i+.5)/7
        C.curve(name+'_tab',[(x-.008,y,top-.03),(x-.008,y,top+.035),(x+.008,y,top+.035),(x+.008,y,top-.03)],.004,mat,'Curtains')

def architecture():
    # Interior bounds remain exactly 5 x 6 m, including the bathroom.
    C.box('Structural_floor',(0,0,-.10),(5.24,6.24,.20),'tile','Architecture',0)
    C.box('Floor_underlay',(0,0,.002),(5,6,.004),'walnut','Architecture',0)
    random.seed(42)
    for i in range(35):
        x=-2.5+(i+.5)*(5/35);length=.99
        offsets=[-3,-2.65+(i%3)*.33]+[ -2.65+(i%3)*.33+j for j in range(1,7)]+[3]
        cuts=sorted(set(max(-3,min(3,v)) for v in offsets))
        for a,b in zip(cuts,cuts[1:]):
            if b-a>.02:C.box('Oak_floorboard',(x,(a+b)/2,.012),(5/35-.0014,b-a-.0015,.020),'oak','Floor',.0003)
    C.box('West_wall',(-2.56,0,1.375),(.12,6.24,2.75),'plaster_warm','Shell',0)
    C.box('East_wall',(2.56,0,1.375),(.12,6.24,2.75),'plaster_cool','Shell',0)
    # Entrance opening in the south wall.
    for a,b in [(-2.62,-.75),(.15,2.62)]:C.box('South_wall_pier',((a+b)/2,-3.06,1.375),(b-a,.12,2.75),'plaster_warm','Shell',0)
    C.box('South_lintel',(-.30,-3.06,2.415),(.90,.12,.67),'plaster_warm','Shell',0)
    door('Entrance',-.30,-3.01,.88,2.06)
    # North wall has a real picture window and a separate balcony doorway.
    for a,b in [(-2.62,-2.38),(-.07,.05),(.88,2.62)]:
        C.box('North_solid_pier',((a+b)/2,3.06,1.375),(b-a,.12,2.75),'plaster_cool','Shell',0)
    C.box('North_window_sill_wall',(-1.225,3.06,.475),(2.31,.12,.95),'plaster_cool','Shell',0)
    C.box('North_top_wall',(0,3.06,2.575),(5.24,.12,.35),'plaster_cool','Shell',0)
    for x in [-2.38,-1.225,-.07]:C.box('Window_vertical',(x,2.995,1.675),(.035,.105,1.49),'paint_blue','Windows',.001)
    for z in [.95,2.40]:C.box('Window_horizontal',(-1.225,2.995,z),(2.35,.105,.035),'paint_blue','Windows',.001)
    C.box('Window_midrail',(-1.225,2.975,1.40),(2.31,.07,.024),'paint_blue','Windows',.001)
    C.box('Window_sill',(-1.225,2.89,.935),(2.43,.28,.033),'oak','Windows',.0015)
    for x in [-1.8025,-.6475]:C.box('Window_glass',(x,3.03,1.675),(1.12,.004,1.41),'glass','Windows',0)
    C.box('Window_latch',(-1.19,2.928,1.45),(.014,.020,.065),'silver','Windows',.002)
    for x in [.05,.88]:C.box('Balcony_door_jamb',(x,3.015,1.215),(.035,.10,2.43),'paint_blue','Windows',.001)
    for z in [.027,2.40]:C.box('Balcony_door_rail',(.465,3.015,z),(.865,.10,.04),'paint_blue','Windows',.001)
    C.box('Balcony_door_sash',(.465,3.003,.53),(.79,.045,.99),'paint_ivory','Windows',.001)
    C.box('Balcony_door_glass',(.465,3.025,1.70),(.78,.005,1.31),'glass','Windows',0)
    C.rod('Balcony_door_pull',(.79,2.95,1.03),(.79,2.95,1.20),.009,'silver','Windows')
    # A ceiling is present in normal interior views, so light must enter via the windows.
    C.box('Ceiling',(0,0,2.81),(5.24,6.24,.12),'paint_ivory','Ceiling',0)
    for x in [-2.48,2.48]:C.box('Skirting',(x,0,.045),(.035,6,.09),'paint_ivory','Millwork',.001)
    for y,segments in [(-2.98,[(-2.5,-.75),(.15,2.5)]),(2.98,[(-2.5,.05),(.88,2.5)])]:
        for a,b in segments:C.box('Skirting',((a+b)/2,y,.045),(b-a,.035,.09),'paint_ivory','Millwork',.001)
    C.rod('Curtain_rail',(-2.46,2.63,2.53),(.01,2.63,2.53),.013,'steel','Curtains')
    C.M['curtain']=C.make_material('curtain','#344C6D',1)
    C.M['curtain'].node_tree.nodes.get('Principled BSDF').inputs['Specular IOR Level'].default_value=.015
    curtain('Curtain_left',-2.41,-1.93,2.65,2.48,.18,'curtain')
    curtain('Curtain_right',-.46,-.08,2.65,2.48,.18,'curtain')
    # Usable exterior balcony, excluded from the 30 m² interior area.
    C.box('Balcony_floor',(.10,3.61,-.055),(3.05,1.08,.11),'tile','Balcony',.002)
    for a,b in [((-1.425,3.12,1.10),(-1.425,4.15,1.10)),((-1.425,4.15,1.10),(1.625,4.15,1.10)),((1.625,4.15,1.10),(1.625,3.12,1.10))]:C.rod('Balcony_top_rail',a,b,.022,'steel','Balcony')
    for i in range(18):
        x=-1.425+i*3.05/17
        C.rod('Balcony_vertical',(x,4.15,.03),(x,4.15,1.10),.010,'steel','Balcony')
    for x in [-1.425,1.625]:
        for y in [3.12,3.64,4.15]:C.rod('Balcony_end_bar',(x,y,.03),(x,y,1.10),.012,'steel','Balcony')

def soft_pillow(name,loc,size,mat):
    ob=C.sphere(name,loc,tuple(v/2 for v in size),mat,'Bedroom')
    for v in ob.data.vertices:
        for axis in [0,1]:
            half=size[axis]/2;t=v.co[axis]/half;v.co[axis]=math.copysign(abs(t)**.50,t)*half
        v.co.z+=.004*math.sin(v.co.x*33)*math.sin(v.co.y*37)
    return ob

def bed():
    x,y=1.48,1.48;w=1.10;d=2.0
    C.box('Bed_frame',(x,y,.255),(w+.05,d+.06,.15),'walnut','Bedroom',.003)
    for dx in [-.45,.45]:
        for dy in [-.80,.80]:C.box('Bed_leg',(x+dx,y+dy,.11),(.045,.055,.22),'walnut','Bedroom',.002)
    C.box('Bed_headboard',(x,y+d/2+.025,.59),(w+.06,.040,.88),'oak','Bedroom',.003)
    C.box('Bed_headboard_inset',(x,y+d/2-.001,.62),(w-.08,.010,.65),'oak_edge','Bedroom',.001)
    import bedding
    bedding.build_bedding()
    C.box('Bedside_top',(2.27,2.19,.43),(.40,.39,.025),'oak','Bedroom',.002)
    C.box('Bedside_body',(2.27,2.19,.24),(.38,.36,.35),'paint_ivory','Bedroom',.002)
    C.box('Bedside_drawer',(2.27,1.999,.33),(.35,.016,.13),'paint_ivory','Bedroom',.001)
    C.rod('Bedside_handle',(2.22,1.982,.33),(2.32,1.982,.33),.005,'steel','Bedroom')
    C.box('Folded_clothing',(1.75,.68,.575),(.31,.28,.07),'fabric_gray','Bedroom',.015)

def wardrobe():
    x,y=2.175,-.36
    C.box('Wardrobe_case',(x,y,1.05),(.59,1.25,2.10),'paint_ivory','Storage',.002)
    for yy in [y-.31,y+.31]:
        C.box('Wardrobe_door',(x-.311,yy,1.07),(.026,.612,2.01),'paint_ivory','Storage',.001)
        C.rod('Wardrobe_pull',(x-.338,yy+.22,.95),(x-.338,yy+.22,1.12),.006,'steel','Storage')
    C.box('Storage_box',(x,y+.17,2.205),(.48,.63,.20),'fabric_cream','Storage',.005)
    C.box('Storage_box_handle',(x-.248,y+.17,2.20),(.005,.13,.035),'ink','Storage',.002)

def kitchen():
    x,y=-2.18,-1.08
    C.box('Kitchen_plinth',(x,y,.06),(.53,1.55,.12),'ink','Kitchen',.001)
    C.box('Kitchen_case',(x,y,.455),(.60,1.55,.72),'paint_ivory','Kitchen',.002)
    C.box('Kitchen_worktop',(x,y,.835),(.64,1.59,.04),'ceramic','Kitchen',.002)
    for yy in [-1.60,-1.08,-.56]:
        C.box('Kitchen_door',(x+.312,yy,.46),(.022,.50,.68),'paint_ivory','Kitchen',.001)
        C.rod('Kitchen_pull',(x+.335,yy-.07,.71),(x+.335,yy+.07,.71),.005,'steel','Kitchen')
    C.box('Kitchen_splash',(-2.48,y,1.12),(.018,1.60,.53),'tile','Kitchen',0)
    for j in range(8):C.box('Tile_joint',(-2.468,-1.86+j*.20,1.12),(.002,.004,.53),'grout','Kitchen',0)
    C.box('Wall_cupboard',(-2.30,y,1.83),(.36,1.55,.61),'paint_ivory','Kitchen',.002)
    for yy in [-1.46,-.70]:
        C.box('Wall_cupboard_door',(-2.105,yy,1.83),(.022,.74,.57),'paint_ivory','Kitchen',.001)
        C.rod('Wall_cupboard_handle',(-2.086,yy-.07,1.62),(-2.086,yy+.07,1.62),.005,'steel','Kitchen')
    C.box('Sink_rim',(-2.17,-1.49,.862),(.46,.46,.015),'silver','Kitchen',.023)
    C.box('Sink_dark_recess',(-2.17,-1.49,.873),(.38,.37,.006),'ink','Kitchen',.020)
    C.box('Sink_bottom',(-2.17,-1.49,.875),(.31,.30,.005),'metal','Kitchen',.014)
    C.curve('Kitchen_faucet',[(-2.38,-1.49,.86),(-2.38,-1.49,1.08),(-2.32,-1.49,1.13),(-2.20,-1.49,1.13),(-2.18,-1.49,1.08)],.009,'silver','Kitchen')
    C.box('Hob',(-2.17,-.61,.867),(.45,.45,.022),'black','Kitchen',.006)
    for yy in [-.73,-.49]:
        C.cylinder('Hob_burner',(-2.18,yy,.884),.073,.007,'steel','Kitchen',32)
        C.cylinder('Hob_ring',(-2.18,yy,.889),.061,.004,'black','Kitchen',32)
    C.cylinder('Utensil_jar',(-2.35,-1.03,.95),.047,.18,'ceramic','Kitchen')
    for i in range(3):C.rod('Wooden_spatula',(-2.365+i*.015,-1.03,.99),(-2.39+i*.045,-1.03,1.20),.004,'oak','Kitchen')
    C.box('Fridge_body',(-2.17,-2.34,.74),(.60,.62,1.48),'paint_ivory','Kitchen',.007)
    for yy,zz,h in [(-2.34,.54,.99),(-2.34,1.27,.39)]:
        C.box('Fridge_door',(-1.853,yy,zz),(.026,.57,h),'paint_ivory','Kitchen',.004)
        C.rod('Fridge_handle',(-1.825,yy+.21,zz+h*.20),(-1.825,yy+.21,zz+h*.20+.12),.007,'steel','Kitchen')

def bathroom():
    C.box('Bath_floor',(1.575,-2.075,.014),(1.85,1.85,.028),'tile','Bathroom',0)
    C.box('Bath_west_partition',(.63,-2.075,1.375),(.075,1.85,2.75),'plaster_warm','Partitions',0)
    for a,b in [(.65,1.15),(1.97,2.5)]:C.box('Bath_north_pier',((a+b)/2,-1.13,1.375),(b-a,.075,2.75),'plaster_warm','Partitions',0)
    C.box('Bath_lintel',(1.56,-1.13,2.43),(.82,.075,.64),'plaster_warm','Partitions',0)
    door('Bathroom',1.56,-1.12,.80,2.05,sliding=True)
    C.box('Bath_door_glazed_slot',(1.56,-1.145,1.55),(.24,.006,.50),'glass','Doors',.001)
    # Sanitary fittings remain inside a real enclosed wet room.
    C.box('Tub_outer',(2.06,-2.26,.29),(.69,1.33,.55),'ceramic','Bathroom',.04)
    C.box('Tub_inset',(2.06,-2.26,.573),(.56,1.20,.009),'water','Bathroom',.035)
    C.curve('Shower_riser',[(2.35,-1.74,.65),(2.35,-1.74,1.82),(2.25,-1.74,1.90)],.009,'silver','Bathroom')
    C.cylinder('Shower_head',(2.21,-1.74,1.90),.055,.018,'silver','Bathroom',32,(0,.6,0))
    C.box('Washstand',(1.03,-1.49,.41),(.51,.41,.79),'paint_ivory','Bathroom',.003)
    C.box('Washbasin',(1.03,-1.49,.835),(.54,.43,.07),'ceramic','Bathroom',.017)
    C.box('Washbasin_recess',(1.03,-1.49,.875),(.35,.28,.009),'silver','Bathroom',.018)
    C.rod('Washstand_tap',(1.03,-1.33,.87),(1.03,-1.33,1.00),.008,'silver','Bathroom')
    C.box('Bath_mirror',(1.03,-1.165,1.37),(.49,.018,.61),'silver','Bathroom',.001)
    C.sphere('WC_bowl',(1.09,-2.55,.30),(.19,.27,.24),'ceramic','Bathroom')
    C.box('WC_cistern',(1.09,-2.82,.59),(.34,.14,.36),'ceramic','Bathroom',.018)
    C.sphere('WC_seat',(1.09,-2.54,.47),(.19,.25,.027),'paint_ivory','Bathroom')

def small_furnishings():
    # Compact breakfast spot leaves the central circulation strip open.
    C.cylinder('Breakfast_top',(-.72,-.72,.738),.33,.028,'oak','Living',64)
    C.cylinder('Breakfast_pedestal',(-.72,-.72,.375),.031,.70,'steel','Living',32)
    C.cylinder('Breakfast_foot',(-.72,-.72,.025),.21,.035,'steel','Living',48)
    C.cylinder('Breakfast_stool',(-.77,-.12,.446),.19,.032,'oak','Living',48)
    for dx,dy in [(-.13,-.10),(.13,-.10),(0,.14)]:C.rod('Stool_leg',(-.77+dx*1.2,-.12+dy*1.2,.03),(-.77+dx,-.12+dy,.43),.013,'steel','Living')
    C.box('Shoe_cabinet',(-1.18,-2.73,.42),(.59,.42,.84),'oak','Storage',.002)
    for z in [.25,.61]:
        C.box('Shoe_cabinet_drawer',(-1.18,-2.504,z),(.55,.024,.32),'oak','Storage',.001)
        C.rod('Shoe_cabinet_handle',(-1.25,-2.485,z+.09),(-1.11,-2.485,z+.09),.004,'steel','Storage')
    C.box('Entry_mat',(-.30,-2.59,.025),(.70,.43,.015),'fabric_gray','Living',.003)
    C.box('Bedroom_rug',(.93,.71,.026),(1.77,2.08,.016),'fabric_cream','Living',.004)
    # The rug stops short of the office-chair casters and central corridor.
    for j in range(17):
        for y in [-.35,1.77]:C.rod('Rug_fringe',(.12+j*.10,y,.032),(.12+j*.10,y+.035,.032),.0015,'linen','Living')
    framed_panel('Small_wall_print',(1.90,2.978,1.92),.43,.56,'paper')
    C.box('Print_abstract_line',(1.90,2.955,1.93),(.23,.002,.006),'ink','Details',0,rot=(0,0,.24))
    C.cylinder('Print_moon',(1.86,2.951,2.01),.074,.004,'book_blue','Details',48,(math.pi/2,0,0))
    C.box('West_wall_pinboard',(-2.477,2.10,1.62),(.022,.52,.38),'oak_edge','Details',.001)
    for j in range(3):
        C.box('Pinned_sketch',(-2.461,1.94+j*.15,1.62),(.005,.125,.26),'paper','Details',0)
        C.sphere('Pinhead',(-2.454,1.94+j*.15,1.73),(.004,.004,.004),'brass','Details')
    C.empty('Seat_guide',(-1.45,1.65,.45))
    C.empty('Bed_guide',(1.48,1.48,.55))
    C.empty('Entry_guide',(-.30,-2.55,0))

def build():
    C.start('Mio_Day');architecture();bed();wardrobe();kitchen();bathroom();small_furnishings()
    import furniture,desk_details
    C.transform(furniture.build_desk(),(-2.08,1.65,0),math.pi/2)
    C.transform(desk_details.build_desktop(),(-2.08,1.65,0),math.pi/2)
    C.transform(furniture.build_chair(),(-1.43,1.65,0),-math.pi/2)
    # Chair models face -Y; turning -90° faces -X, towards the desk.
    if hasattr(desk_details,'build_book_stack'):
        C.transform(desk_details.build_book_stack(),(2.27,2.19,.445),.15)
    if hasattr(desk_details,'build_planter'):
        C.transform(desk_details.build_planter(),(-1.68,2.89,.952),0)
    C.scene['location_id']='room';C.scene['interior_dimensions_m']=[5.,6.,2.75]
    C.scene['interior_area_m2']=30.;C.scene['balcony_area_m2']=3.05*1.08
    C.scene['status']='V2 environment, life-scale apartment, no characters or interaction logic.'
    C.scene['layout_note']='Apartment layout is an art proposal. The 30 m² includes the enclosed bathroom; balcony is separate.'
    C.scene['style_reference']='Chill with You: Lo-Fi Story — proportions, intimate framing and directional light, without copying assets.'
    hero=C.camera('Desk_Hero',(-2.20,.10,1.24),(-1.62,1.68,1.04),lens=36)
    C.camera('Room_Wide',(.35,-1.63,1.55),(-.16,1.25,1.14),lens=25)
    C.camera('Bed_Quiet',(-.40,.18,1.42),(1.38,1.71,.91),lens=43)
    C.camera('Kitchen_View',(.32,-1.15,1.50),(-2.0,-1.35,1.10),lens=36)
    C.scene.camera=hero;C.render_settings(C.scene)
    bpy.context.view_layer.update()
    return C.scene

