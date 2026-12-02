"""Common metre-scale construction and art direction for the complete V2 town.

Each location keeps its own footprint. Cameras are at human scale; no automatic
orthographic fit or display plinth is used. All content is original geometry.
"""
from pathlib import Path
import sys,math,random
sys.path.insert(0,str(Path(__file__).resolve().parent.parent/'room_v2_work'))
import bpy
from mathutils import Vector,Matrix
import scene_core as C
import art_shading

box=C.box;mesh=C.mesh;cyl=C.cylinder;rod=C.rod;curve=C.curve;sphere=C.sphere
camera=C.camera;area=C.area;text=C.text;transform=C.transform;empty=C.empty

def begin(sid,title,w,d,h=3.2,outdoor=False):
    C.PREFIX=sid;sc=C.start(sid)
    sc['location_id']=sid;sc['title_zh']=title;sc['dimensions_m']=[w,d,h]
    sc['area_m2']=round(w*d,3);sc['outdoor']=outdoor
    sc['has_characters']=False;sc['has_interaction_logic']=False
    sc['layout_status']='Editable art proposal; furniture, floor plan and area are not new story facts.'
    sc['asset_version']='Town V2 — ordinary proportions, interior perspective and directional light'
    C.M['asphalt']=C.make_material('asphalt','#5D6D7C',.96)
    C.M['concrete']=C.make_material('concrete','#A4ADA9',.96)
    C.M['track']=C.make_material('track','#955C55',.95)
    C.M['sand']=C.make_material('sand','#A49877',.96)
    C.M['chalkboard']=C.make_material('chalkboard','#2A5657',.95)
    C.M['dark_green']=C.make_material('dark_green','#315B53',.93)
    C.M['skyline']=C.make_material('skyline','#90BCC9',1,emission=.28)
    random.seed(412+sum(map(ord,sid)))
    return sc

def floor(w,d,wood=False):
    box('Floor_structure',(0,0,-.10),(w+.24,d+.24,.20),'concrete','Architecture',0)
    box('Floor_finish',(0,0,.005),(w,d,.01),'oak' if wood else 'tile','Architecture',0)
    if wood:
        for i in range(1,int(w/.22)):
            box('Board_joint',(-w/2+i*.22,0,.0105),(.0015,d,.001),'oak_edge','Floor',0)
    else:
        for x in range(1,int(w)):
            box('Tile_joint',(-w/2+x,0,.011),(.003,d,.001),'grout','Floor',0)
        for y in range(1,int(d)):
            box('Tile_joint',(0,-d/2+y,.011),(w,.003,.001),'grout','Floor',0)

def wall(side,w,d,h,openings=(),mat='plaster_warm'):
    """Openings: (start,end,bottom,top,kind), in the wall's world X or Y axis.
    kind is window, door or open. Door leaves are separate editable meshes.
    """
    along_x=side in ('north','south');length=w if along_x else d
    fixed=(d/2+.06)*(1 if side=='north' else -1) if along_x else (w/2+.06)*(1 if side=='east' else -1)
    inward=-1 if side in ('north','east') else 1
    def part(name,a,b,z,height,ma=mat,thick=.12,offset=0):
        if b-a<=.0001 or height<=.0001:return
        loc=((a+b)/2,fixed+offset,z) if along_x else (fixed+offset,(a+b)/2,z)
        size=(b-a,thick,height) if along_x else (thick,b-a,height)
        return box(side+'_'+name,loc,size,ma,'Architecture' if name=='wall' else 'Windows',.001 if ma!=mat else 0)
    cursor=-length/2-.12
    for a,b,bot,top,kind in sorted(openings):
        part('wall',cursor,a,h/2,h);part('wall',a,b,bot/2,bot);part('wall',a,b,(top+h)/2,h-top)
        if kind=='window':
            for pos in [a,b]:part('mullion',pos-.02,pos+.02,(bot+top)/2,top-bot+.07,'paint_blue',.10,-inward*.015)
            for z in [bot,top]:part('window_rail',a-.025,b+.025,z,.035,'paint_blue',.10)
            count=max(1,round((b-a)/1.15))
            for j in range(1,count):
                pos=a+(b-a)*j/count;part('mullion',pos-.014,pos+.014,(bot+top)/2,top-bot,'paint_blue',.085)
            part('glass',a+.02,b-.02,(bot+top)/2,top-bot-.04,'glass',.004)
            part('sill',a-.06,b+.06,bot-.025,.035,'oak',.25,inward*.07)
        elif kind=='door':
            for pos in [a,b]:part('door_jamb',pos-.025,pos+.025,top/2,top+.04,'oak_edge',.12)
            part('door_header',a-.025,b+.025,top,.045,'oak_edge',.12)
            ob=part('door_leaf',a+.025,b-.025,top/2,top-.035,'paint_ivory',.035,inward*.02)
            if ob:ob['purpose']='Static door leaf; no interaction or pivot behavior implemented.'
            pos=b-.15
            loc=(pos,fixed+inward*.05,1.04) if along_x else (fixed+inward*.05,pos,1.04)
            size=(.10,.018,.018) if along_x else (.018,.10,.018)
            box(side+'_lever',loc,size,'silver','Doors',.004)
        cursor=b
    part('wall',cursor,length/2+.12,h/2,h)

def shell(w,d,h=3.2,wood=True,windows=None,door=(-.45,.45),ceiling=True):
    floor(w,d,wood)
    if windows is None:windows={'north':[(-w/2+.45,w/2-.45,.90,min(h-.35,2.65),'window')]}
    for side in ('north','south','west','east'):
        openings=list(windows.get(side,[]))
        if side=='south' and door is not None:openings.append((*door,0,2.12,'door'))
        wall(side,w,d,h,openings,'plaster_cool' if side in ('north','east') else 'plaster_warm')
    if ceiling:box('Ceiling',(0,0,h+.06),(w+.24,d+.24,.12),'paint_ivory','Ceiling',0)

def table(name,x,y,w=1.2,d=.7,h=.75,mat='oak',yaw=0):
    start=len(C.created)
    box(name+'_top',(0,0,h-.014),(w,d,.028),mat,'Furniture',.003)
    for dx in [-w/2+.08,w/2-.08]:
        for dy in [-d/2+.07,d/2-.07]:rod(name+'_leg',(dx,dy,.025),(dx,dy,h-.03),.017,'steel')
    rod(name+'_stretcher',(-w/2+.08,0,.29),(w/2-.08,0,.29),.010,'steel')
    transform(C.created[start:],(x,y,0),yaw);return C.created[start:]

def chair(name,x,y,yaw=0,mat='oak',height=.45):
    """Normal chair, facing local -Y. Its back is toward local +Y."""
    start=len(C.created)
    box(name+'_seat',(0,0,height-.012),(.43,.43,.024),mat,'Furniture',.008)
    for dx in [-.17,.17]:
        for dy in [-.16,.16]:rod(name+'_leg',(dx*1.10,dy*1.10,.025),(dx,dy,height-.03),.012,'steel')
        rod(name+'_back_stay',(dx,.17,.39),(dx,.22,.86),.012,'steel')
    box(name+'_back',(0,.22,.75),(.43,.024,.23),mat,'Furniture',.008,rot=(-.10,0,0))
    transform(C.created[start:],(x,y,0),yaw);return C.created[start:]

def books(name,x,y,z,count=8,yaw=0):
    start=len(C.created);cursor=0
    colors=['book_blue','paper','book_olive','book_red','navy','coral']
    for i in range(count):
        wi=.021+.008*(i%3);hi=.19+.017*(i%4);di=.14+.012*(i%3)
        box(name+'_pages',(cursor+wi/2,0,hi/2),(wi-.003,di-.012,hi-.008),'paper_edge','Books',.001)
        for xx in [cursor,cursor+wi]:box(name+'_cover',(xx,0,hi/2),(.0015,di,hi),colors[i%6],'Books',.0003)
        box(name+'_spine',(cursor+wi/2,-di/2,hi/2),(wi,.003,hi),colors[i%6],'Books',.0005)
        box(name+'_title_band',(cursor+wi/2,-di/2-.002,hi*.76),(wi*.62,.001,.009),'paper','Books',0)
        cursor+=wi+.004
    transform(C.created[start:],(x,y,z),yaw);return C.created[start:]

def bookcase(name,x,y,w=1.1,h=2.0,yaw=0,filled=True):
    start=len(C.created)
    box(name+'_back',(0,.155,h/2),(w,.014,h),'oak_edge','Furniture',.001)
    for xx in [-w/2,w/2]:box(name+'_side',(xx,0,h/2),(.021,.34,h),'oak','Furniture',.001)
    for j in range(6):
        z=.10+j*(h-.14)/5
        box(name+'_shelf',(0,0,z),(w,.34,.021),'oak','Furniture',.001)
        if j<5 and filled:books(name+'_books',-w/2+.035,-.015,z+.012,max(2,int(w/.038)-2))
    transform(C.created[start:],(x,y,0),yaw);return C.created[start:]

def bench(name,x,y,yaw=0):
    start=len(C.created)
    for k in range(5):box(name+'_seat_slat',(0,-.21+k*.10,.45),(1.8,.083,.032),'oak','Furniture',.003)
    for k in range(3):box(name+'_back_slat',(0,.235,.64+k*.115),(1.8,.025,.085),'oak','Furniture',.003,rot=(-.10,0,0))
    for xx in [-.65,.65]:
        for yy in [-.16,.17]:rod(name+'_foot',(xx,yy,.02),(xx,yy,.43),.022,'steel')
        rod(name+'_upright',(xx,.17,.2),(xx,.26,.92),.016,'steel')
    transform(C.created[start:],(x,y,0),yaw);return C.created[start:]

def tree(name,x,y,h=5.5,seed=0):
    rng=random.Random(seed+sum(map(ord,name)));start=len(C.created)
    rod(name+'_trunk',(x,y,0),(x+.06,y,h*.52),h*.022,'walnut','Landscape')
    ends=[]
    for i in range(13):
        a=i*2.399;r=h*rng.uniform(.14,.30);z=h*rng.uniform(.55,.87)
        end=Vector((x+math.cos(a)*r,y+math.sin(a)*r,z));ends.append(end)
        rod(name+'_branch',(x+.03,y,h*.40+i*.025),end,h*.005,'walnut','Landscape')
    vs=[];fs=[];indices=[]
    for i in range(630):
        a=rng.uniform(0,math.tau);rr=math.sqrt(rng.random())*h*.31
        z=h*(.64+.20*rng.uniform(-1,1))+.20*h*(1-rr/(h*.31))
        c=Vector((x+math.cos(a)*rr,y+math.sin(a)*rr,z))
        le=rng.uniform(.13,.24)*h/5.5;wi=le*.50
        yaw=rng.uniform(0,math.tau);tilt=rng.uniform(-.8,.8)
        right=Vector((math.cos(yaw),math.sin(yaw),tilt)).normalized()*le
        cross=Vector((-math.sin(yaw),math.cos(yaw),.12)).normalized()*wi
        p=[c-right,c-right*.4+cross,c+right*.55+cross*.7,c+right,c+right*.55-cross*.7,c-right*.4-cross]
        off=len(vs);vs.extend(p);fs.append(tuple(range(off,off+6)));indices.append(i%3)
    ob=mesh(name+'_individual_leaves',vs,fs,'leaf','Landscape')
    ob.data.materials.append(C.material('leaf_light'));ob.data.materials.append(C.material('dark_green'))
    for p,i in zip(ob.data.polygons,indices):p.material_index=i
    return C.created[start:]

def backdrop(w=16,d=12):
    # A distant, softly coloured sky; no cutaway platform under the environment.
    mat=C.make_material('Town_sky','#92CAE1',1,emission=1.0)
    ns=mat.node_tree.nodes;ls=mat.node_tree.links
    if not mat.get('gradient'):
        p=ns.get('Principled BSDF');out=ns.get('Material Output');em=ns.new('ShaderNodeEmission');em.inputs[1].default_value=1
        tc=ns.new('ShaderNodeTexCoord');sep=ns.new('ShaderNodeSeparateXYZ');r=ns.new('ShaderNodeValToRGB')
        r.color_ramp.elements[0].color=(*C.srgb('#C6E9E5'),1);r.color_ramp.elements[1].color=(*C.srgb('#508BCB'),1)
        ls.new(tc.outputs['Generated'],sep.inputs[0]);ls.new(sep.outputs['Z'],r.inputs[0]);ls.new(r.outputs[0],em.inputs[0]);ls.new(em.outputs[0],out.inputs['Surface']);mat['gradient']=True
    for axis,sgn in [('y',1),('y',-1),('x',1),('x',-1)]:
        loc=(0,sgn*260,25) if axis=='y' else (sgn*260,0,25)
        size=(520,.1,200) if axis=='y' else (.1,520,200)
        box('Distant_sky',loc,size,mat,'Backdrop',0)

def window_neighborhood(w,d):
    """Low distant roofs below the window horizon, with ordinary 2.8 m floors."""
    for i in range(7):
        x=-28+i*10;y=d/2+31+(i%2)*7;wid=5.3+(i%3);base=-8;h=5.8+(i%3)*1.2
        box('Distant_roofline',(x,y,base+h/2),(wid,6,h),'skyline','Backdrop',0)
        box('Distant_parapet',(x,y,base+h+.04),(wid+.1,6.1,.12),'paint_blue','Backdrop',0)
        for j in range(2):
            for k in range(3):box('Distant_window',(x-1.7+k*1.7,y-3.01,base+1.5+j*2.8),(.85,.02,1.15),'paint_blue','Backdrop',0)

def daylight(w,d,h=3.2,outdoor=False,warm=False):
    C.set_world(C.scene,'#A4C7E1',.28 if outdoor else .15)
    light=bpy.data.lights.new(C.PREFIX+'_Sun','SUN');light.energy=2.3 if outdoor else 2.2
    light.color=(1,.83,.65) if warm else (1,.91,.79);light.angle=.025
    ob=C.register(bpy.data.objects.new('Sun',light),'Sun',None,'Lighting')
    ob.rotation_euler=Vector((-.55,-1,-.65)).to_track_quat('-Z','Y').to_euler()
    if outdoor:
        area('Sky_fill',(0,-10,max(12,h*2)),(0,0,0),max(400,w*d*.7),max(w,d)*.8,(.52,.70,1),'Lighting')
    else:
        area('Window_light',(0,d/2-.14,min(h-.60,2.3)),(0,0,.75),min(w*d*3.0,1500),max(w-.9,1.6),(.65,.82,1),'Lighting',min(h-1,1.8))
        area('Room_bounce',(0,-d*.12,h-.25),(0,d*.20,.8),w*d*.85,max(w,d)*.7,(.62,.74,1),'Lighting')

def finish(loc,target,lens=32,light=True,sky=True,warm=False):
    sc=C.scene;w,d,h=sc['dimensions_m'];outside=sc.get('outdoor',False)
    if sky:
        backdrop(w,d)
        if not outside:window_neighborhood(w,d)
    if light:daylight(w,d,h,outside,warm)
    sc.camera=camera('Hero',loc,target,lens=lens)
    C.render_settings(sc);sc.view_settings.exposure=-.30;sc.render.filepath='//renders/'+sc['location_id']+'.png'
    bpy.context.view_layer.update();return sc

def warm_light(name,loc,target,power=55,size=.5):
    return area(name,loc,target,power,size,(1,.70,.42),'Lighting')

def add_sign(name,words,loc,w=.7,h=.22,size=.1,yaw=0):
    start=len(C.created)
    box(name+'_plate',(0,0,0),(w,.018,h),'navy','Signs',.002)
    text(name+'_letters',words,(0,-.011,0),size,'paper',collection='Signs')
    transform(C.created[start:],loc,yaw)

