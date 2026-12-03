"""Mio's props. Geometry is in metres; a single vertex-colour material per draw."""
from math import pi, sin, cos
import bpy
from mathutils import Vector as V, Quaternion as Q, Matrix
from poses import X,Y,Z,rot

INK = '333654'
BLUE = '586dab'
SEA = '70bec2'
PINK = 'ec92a4'
ROSE = 'c14c5e'
GOLD = 'e2b976'
CREAM = 'ffefd5'
PAPER = 'fff7ed'
PALE = 'fffafa'
LEAF = '6e9f66'
SILVER = 'b5c4d4'
STEEL = '75869a'


def rgb(color):
    return (*[int(color[i:i+2],16)/255 for i in (0,2,4)],1)


class Mesh:
    def __init__(self):
        self.vertices, self.polygons, self.colors = [], [], []

    def rings(self,rows,color,caps=True):
        b,n = len(self.vertices),len(rows[0])
        for row in rows:
            self.vertices.extend(row)
            self.colors.extend([rgb(color)]*n)
        e = b+n*(len(rows)-1)
        if caps:
            self.polygons.extend([tuple(range(b+n-1,b-1,-1)),tuple(range(e,e+n))])
        for j in range(b,e,n):
            for i in range(n):
                a,c = j+i,j+(i+1)%n
                self.polygons.append((a,c,c+n,a+n))

    def box(self,at,size,color,corner=0,q=Q()):
        x,y,z = [i*.5 for i in size]
        c = min(corner,x*.999,y*.999)
        if c:
            points=[]
            for i,(s,t) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1))):
                for a in range(5):
                    theta=(i+a/4)*pi/2
                    points.append((s*(x-c)+c*cos(theta),t*(y-c)+c*sin(theta)))
        else:
            points=[(x,y),(-x,y),(-x,-y),(x,-y)]
        self.rings([[V(at)+q@V((a,b,h)) for a,b in points] for h in (-z,z)],color)

    def profile(self,at,profile,color,q=Q(),n=32,ratio=1,caps=True):
        self.rings([[V(at)+q@V((r*cos(i*2*pi/n),r*ratio*sin(i*2*pi/n),z))
                     for i in range(n)] for z,r in profile],color,caps)

    def sphere(self,at,radii,color,q=Q(),n=12):
        x,y,z = radii
        self.profile(at,[(z*sin(a*pi/6),x*max(.01,cos(a*pi/6))) for a in range(-3,4)],
                     color,q,n,y/x)

    def rod(self,a,b,r,color,end=None,n=12):
        v = V(b)-V(a)
        self.profile(a, [(0,r),(v.length,end if end else r)],color,
                     Z.rotation_difference(v),n)

    def line(self,points,r,color):
        for a,b in zip(points,points[1:]):
            self.rod(a,b,r,color,n=8)

    def flat(self,points,color):
        b=len(self.vertices)
        self.vertices.extend(points)
        self.colors.extend([rgb(color)]*len(points))
        self.polygons.append(tuple(range(b,len(self.vertices))))

    def object(self,name,material,collection):
        me=bpy.data.meshes.new(name)
        me.from_pydata(self.vertices,[],self.polygons)
        colors=me.color_attributes.new(name="Tint",type='BYTE_COLOR',domain='POINT')
        for c,v in zip(colors.data,self.colors):
            c.color_srgb = v
        ob = bpy.data.objects.new('prop_'+name,me)
        collection.objects.link(ob)
        ob.data.materials.append(material)
        return ob


def flower(m,x,y,z,r=.009,petal=PINK):
    for i in range(5):
        q = rot(z=i*72)
        m.sphere(q@Y*(r*.51)+V((x,y,z)),(r*.31,r*.50,.0005),petal,q,n=8)
    m.sphere((x,y,z+.0004),(r*.27,r*.27,.001),GOLD,n=8)


def print_lines(m,sign,z,rows,book=False,flip=False):
    for i in range(rows):
        y=-.066+i*.011
        if not book:
            m.box((.07*sign,y,z),(.111,.00057,.0001),"bfced1")
        width= .025+(i*13%7)*.002
        for j,w in enumerate((width,.029,.068-width)):
            x= .12-(0 if j==0 else width+.004 if j==1 else width+.037)
            if (i%7==6 and j>0) or (not book and j==2 and i%2):
                continue
            x= (x if sign>0 else x-.14) * (-1 if flip else 1)
            m.box((x-w*(.5 if not flip else -.5),y-.003,z),
                  (w,.00165 if i==0 else .00115,.00014),BLUE if i==0 else "898394")


def cat_drawing(m):
    # A sleeping cat in the sketchbook.
    def sketch(points,color=INK):
        m.line([(-.073-.005*x,-.015-.005*y,.0186) for x,y in points],.00064,color)
    sketch([(-8,1),(-9,3),(-9,5),(-8,10),(-5,7),(-2,7),(1,10),
            (2,5),(2,3),(1,1),(-1,0),(-6,0),(-8,1)])
    sketch([(-7,4),(-6,3),(-5,4)])
    sketch([(-2,4),(-1,3),(0,4)])
    sketch([(-4,3),(-3,3),(-3.5,2),(-4,3)])
    sketch([(2,5),(5,4),(8,2),(9,-1),(9,-3),(8,-5),(4,-6),(-2,-6),(-6,-5),(-7,-3),(-6,0)])
    sketch([(8,-5),(5,-4),(1,-4),(-1,-3),(-1,-2),(1,-2),(5,-2),(6,-3)])
    for j in range(3):
        sketch([(-7.5+j*.5,2),(-7.3+j*.5,2.7)],ROSE)
    sketch([(4,8),(6,8),(4,6),(6,6)])
    sketch([(7,11),(9,11),(7,9),(9,9)])


def book(mode):
    m=Mesh()
    m.box((0,0,.002),(.288,.191,.004),{"novel":INK,"notes":BLUE,"sketch":SEA}[mode],.006)
    for s in (-1,1):
        m.box((.07*s,0,.011),(.138,.18,.014),PAPER,.004)
        for h in (.007,.011,.015):
            m.box((.070*s,-.0901,h),(.127,.0004,.0005),"dccdbc")
        if s<0 and mode=="sketch":
            cat_drawing(m)
        else:
            print_lines(m,s,.01825,13 if mode=="novel" else 10 if s==1 else 7,mode=="novel")
    m.box((.027,.09,.013),(.008,.035,.001),ROSE)
    if mode != "novel":
        m.box((.144,-.046,.011),(.023,.019,.0009),PINK,.003)
        flower(m,.032,.062,.01835)
    return m


def pencil(draw):
    m=Mesh()
    m.rod((0,0,0),(0,0,.005),.00035,INK,.0019)
    m.rod((0,0,.005),(0,0,.017),.0019,GOLD if draw else SILVER,.0043)
    m.rod((0,0,.017),(0,0,.137),.0043,"ce6b4a" if draw else BLUE,n=6 if draw else 16)
    m.rod((0,0,.126),(0,0,.138),.00445,SILVER)
    m.rod((0,0,.138),(0,0,.145),.004,PINK if draw else INK)
    if not draw:
        m.line([(.003,0,.133),(.006,0,.131),(.006,0,.103)],.001,GOLD)
    return m


def drinks():
    bottle,coffee,milk = Mesh(),Mesh(),Mesh()
    bottle.profile((0,0,0),[(-.078,.021),(-.074,.027),(.047,.027),(.065,.015),
                           (.067,.014),(.078,.014),(.078,.0105),(.068,.0105)],SEA)
    bottle.profile((0,0,0),[(-.037,.0275),(.02,.0275)],"d5edef")
    bottle.profile((0,0,0),[(.067,.015),(.072,.015)],PALE)
    bottle.profile((0,0,0),[(.069,.01),(.07,.01)],BLUE)
    for i in (-1,0,1):
        bottle.sphere((.008*i,-.027,.007-abs(i)*.009),(.003,.0008,.003),SEA,n=8)
    coffee.profile((0,0,0),[(-.062,.026),(.06,.036)],PAPER)
    coffee.profile((0,0,0),[(-.032,.0295),(.021,.0336)],"ac7154")
    coffee.profile((0,0,0),[(.049,.037),(.054,.038),(.059,.038),(.062,.034),(.065,.034)],INK)
    coffee.sphere((0,-.031,-.007),(.015,.002,.015),CREAM,n=18)
    coffee.sphere((0,-.033,-.007),(.007,.001,.009),ROSE,n=12)
    coffee.line([(0,0,.065),(0,0,.094),(0,.026,.116)],.0035,ROSE)
    milk.box((0,0,0),(.052,.045,.092),PINK,.003)
    milk.box((0,0,.029),(.0525,.0455,.017),PALE,.003)
    milk.box((0,0,-.042),(.0525,.0455,.004),ROSE,.003)
    milk.profile((0,-.0228,-.009),[(0,.019),(.0007,.019)],PALE,rot(90))
    milk.sphere((0,-.024,-.01),(.010,.001,.013),ROSE)
    for i in (-1,0,1):
        milk.sphere((.005*i,-.025,0),(.004,.001,.0025),LEAF,rot(y=i*29))
        milk.sphere((.005*i,-.025,-.014+abs(i)*.006),(.001,.0007,.0013),CREAM,n=6)
    milk.line([(0,0,.046),(0,0,.081),(0,.028,.107)],.003,PALE)
    for i in range(3):
        milk.rod((0,0,.053+i*.01),(0,0,.057+i*.01),.0032,ROSE)
    return {"bottle":bottle,"coffee":coffee,"milk":milk}


def meal():
    tray,spoon,sweet=Mesh(),Mesh(),Mesh()
    tray.box((0,0,.018),(.201,.135,.036),ROSE,.025)
    tray.box((0,0,.036),(.203,.137,.006),INK,.024)
    tray.box((-.040,0,.040),(.103,.121,.006),PAPER,.016)
    tray.sphere((-.052,-.013,.047),(.014,.014,.010),ROSE)
    for x,y in ((.032,.021),(.051,.029),(.068,.018),(.054,.007)):
        tray.sphere((x,y,.051),(.018,.018,.015),LEAF,n=10)
    for y in (-.039,-.018):
        tray.box((.055,y,.049),(.061,.019,.020),'ffc354',.007)
        tray.box((.055,y,.059),(.033,.004,.001),'e09a40',.002)
    for x,y in ((.081,.039),(.029,.045)):
        tray.sphere((x,y,.053),(.012,.012,.012),'d25343')
    spoon.sphere((0,0,0),(.014,.022,.004),SILVER)
    spoon.sphere((0,0,.002),(.012,.018,.003),'92a3ba')
    spoon.line([(0,.012,0),(0,.029,.006),(0,.08,.006)],.0025,STEEL)
    spoon.rod((0,.071,.006),(0,.145,.006),.004,INK,.005)
    spoon.rod((0,.141,.006),(0,.147,.006),.0052,GOLD)
    sweet.profile((0,0,0),[(-.035,.027),(.022,.036),(.027,.038),(.032,.038)],'f2b662')
    sweet.profile((0,0,0),[(.031,.0385),(.035,.0385)],PAPER)
    sweet.profile((0,0,0),[(.035,.033),(.036,.032)],'a65830')
    sweet.profile((0,0,0),[(-.016,.0305),(.012,.035)],CREAM)
    sweet.sphere((0,-.034,.003),(.012,.001,.009),ROSE)
    bite=Mesh()
    bite.sphere((0,0,.008),(.011,.012,.006),CREAM)
    return {"bento":tray,"spoon":spoon,"custard":sweet,"bite":bite}


def kitchen():
    m=Mesh()
    m.profile((0,0,0),[(0,.071),(.009,.084),(.081,.084),(.087,.088),
                        (.09,.088),(.09,.080),(.021,.077)],'cf6655')
    m.profile((0,0,0),[(.087,.0886),(.0905,.0886),(.0905,.080),(.088,.080)],CREAM,caps=False)
    m.profile((0,0,0),[(.070,.077),(.071,.078)],'df9a52')
    for x,y,c in ((-.05,.008,LEAF),(.06,.012,'f67327'),(-.043,-.031,CREAM),(.012,-.05,LEAF),(.033,-.044,CREAM)):
        m.sphere((x,y,.072),(.009,.012,.004),c)
    m.rod((.072,0,.062),(.18,0,.069),.013,INK,.015)
    ladle=Mesh()
    ladle.sphere((0,0,.023),(.021,.007,.033),'ab633e')
    ladle.rod((0,0,.045),(0,0,.216),.006,'cb8760',.008)
    ladle.rod((0,0,.21),(0,0,.22),.009,INK)
    plate=Mesh()
    plate.profile((0,0,0),[(-.013,.054),(-.006,.07),(.001,.095),(.007,.095),(.007,.085),(0,.052)],PALE)
    plate.profile((0,0,0),[(.007,.089),(.0075,.089),(.0075,.087)],BLUE,caps=False)
    sponge=Mesh()
    sponge.box((0,0,.012),(.07,.047,.024),'ecc065',.010)
    sponge.box((0,0,.003),(.07,.047,.006),LEAF,.010)
    for i in (-1,0,1):
        sponge.sphere((.03+i*.009,.019,.008),(.007,.008,.008),'e4fbff')
    return {"pan":m,"ladle":ladle,"plate":plate,"sponge":sponge}


def tech():
    p,h=Mesh(),Mesh()
    p.box((0,0,0),(.064,.132,.011),PINK,.009)
    p.box((0,0,.0055),(.060,.128,.002),INK,.007)
    p.box((0,0,.0065),(.054,.117,.001),"b2c4e7",.005)
    p.box((0,.01,.0071),(.046,.033,.0005),BLUE,.003)
    p.box((-.011,.014,.0075),(.009,.008,.0005),GOLD,.001)
    for i in range(3):
        p.box((0,-.022-i*.005,.0071),(.040,.002,.0003),PALE)
    p.box((.016,.048,-.006),(.025,.029,.003),ROSE,.006)
    for y in (.042,.055):
        p.rod((.015,y,-.007),(.015,y,-.009),.005,INK)
    flower(p,0,0,-.0056,.015,PALE)
    for sign in (-1,1):
        q=rot(y=90*sign)
        h.profile((0,0,0),[(.117,.039),(.130,.050),(.143,.051)],INK,q)
        h.profile((0,0,0),[(.140,.049),(.153,.049),(.163,.044)],'aec9e7',q)
        h.profile((0,0,0),[(.162,.034),(.164,.033)],BLUE,q)
        h.profile((0,0,0),[(.164,.016),(.165,.015)],GOLD,q)
    # A padded arch around the crown.
    for dy,r,c in ((0,.012,INK),(-.008,.0065,BLUE),(.008,.0065,BLUE)):
        h.line([(.15*cos(pi*i/20),dy,.018+.172*sin(pi*i/20)) for i in range(21)],r,c)
    return {"phone":p,"phones":h}


def chores():
    note,book,towel,cloth,shirt=Mesh(),Mesh(),Mesh(),Mesh(),Mesh()
    note.box((0,0,0),(.104,.077,.0012),'fee7a6',.002)
    for i in range(4):
        note.box((0,-.024+i*.01,.0007),(.079-.007*i,.0014,.0002),INK)
    flower(note,-.033,.021,.001)
    book.box((0,0,0),(.106,.164,.017),PAPER,.002)
    for s in (-1,1):
        book.box((0,0,.009*s),(.112,.167,.003),BLUE,.002)
    book.box((-.055,0,0),(.005,.167,.020),INK,.002)
    book.box((0,.008,.011),(.074,.061,.001),CREAM,.002)
    flower(book,0,.008,.012,.019)
    towel.box((0,0,0),(.18,.111,.016),SEA,.013)
    cloth.box((0,0,.006),(.11,.095,.012),GOLD,.011)
    for s in (-1,1):
        towel.box((.065*s,0,0),(.007,.1113,.0165),PALE,.002)
        cloth.box((0,.034*s,.007),(.109,.005,.011),CREAM,.001)
    # School laundry on a hook, total width .44m, height .54m.
    shirt.line([(0,0,-.09),(0,0,-.045),(0,-.016,-.02),(0,-.018,0),
                (0,-.01,.012),(0,0,.016),(0,.012,.012),(0,.018,0)],.003,STEEL)
    shirt.line([(0,0,-.085),(.146,0,-.147),(-.146,0,-.147),(0,0,-.085)],.006,GOLD)
    shirt.rings([[(.137*s,.018*t,z) for s,t in ((1,1),(-1,1),(-1,-1),(1,-1))]
                  for z in (-.52,-.145)],'92c3de')
    for s in (-1,1):
        shirt.box((s*.149,0,-.199),(.126,.038,.126),'92c3de',.012,rot(y=30*s))
        shirt.box((s*.089,0,-.148),(.085,.036,.045),'92c3de',.011,rot(y=23*s))
    for z in (-.478,-.425,-.372,-.319):
        shirt.box((0,0,z),(.275,.037,.026),PALE,.003)
    return {'note':note,'hardback':book,'towel':towel,'cloth':cloth,'shirt':shirt}


def prep():
    cutter,vegetables,slice_mesh=Mesh(),Mesh(),Mesh()
    cutter.box((0,0,.023),(.003,.109,.046),SILVER)
    cutter.box((0,0,.004),(.0033,.109,.007),'e4ecf6')
    cutter.rod((0,.051,.036),(0,.067,.036),.009,STEEL)
    cutter.rod((0,.062,.036),(0,.157,.036),.010,'734651',.013)
    cutter.rod((0,.061,.036),(0,.069,.036),.011,GOLD)
    def cucumber(m,at,q,depth):
        origin=V(at)
        m.profile(at,[(0,.016),(depth,.016)],'497744',q,n=18)
        for h in [-.00028,depth]:
            m.profile(at,[(h,.014),(h+.00028,.014)],'cce36c',q,n=18)
            for k in range(5):
                p=origin+q@V((.007*sin(k*1.256),.007*cos(k*1.256),h))
                m.profile(p,[(-.0001,.00091),(.00036,.00091)],'f8f4b4',q,n=6)
    cucumber(vegetables,(0,0,.016),rot(y=90),.121)
    vegetables.sphere((.121,0,.016),(.009,.016,.016),'4b703e')
    cucumber(slice_mesh,(-.003,0,0),rot(y=90),.006)
    for i in range(5):
        cucumber(vegetables,(-.090+i*.009,.005,.007),rot(y=24),.006)
    for i in range(8):
        vegetables.box((-.093+(i%3)*.013,-.054+(i//3)*.013,.006),(.010,.010,.012),
                       'fb9548' if i%2 else 'd7683a',.0015,rot(z=8*i))
    return {"chopper":cutter,"vegetables":vegetables,"round":slice_mesh}


def assets():
    return {"notes":book("notes"),"sketch":book("sketch"),
            "sheetnotes":copybook_leaf("notes"),"sheetsketch":copybook_leaf("sketch"),
            "novel":novel(),"page":page(),"ink":ink(),
            "pen":pencil(False),"pencil":pencil(True),
            **drinks(),**meal(),**kitchen(),**tech(),**chores(),**prep()}


# Mounts keep props aligned during interpolation, even after small upper-body edits.
LEFT = {"custard","plate"}
ARTICULATED = {"page","ink","sheetnotes","sheetsketch"}
DESK = {"novel","notes","sketch","bento","pan","shirt","round","vegetables"}|ARTICULATED
def install(rig):
    items=assets()
    bpy.context.view_layer.objects.active=rig
    bpy.ops.object.mode_set(mode="EDIT")
    for n in items:
        p=rig.data.edit_bones["root" if n in DESK else "hand.L" if n in LEFT else
                              "head" if n=="phones" else "hand.R"]
        b=rig.data.edit_bones.new("mount_"+n)
        b.head=p.head.copy()
        b.tail=b.head+Y*.01
        b.parent=p
        b.use_deform=False
        if n in ARTICULATED:
            for part in items[n].parts:
                child=rig.data.edit_bones.new(part)
                child.head=(0,0,0)
                child.tail=Y*.01
                child.parent=b
    bpy.ops.object.mode_set(mode="OBJECT")
    m=bpy.data.materials.new('Mio | prop colours')
    m.use_nodes=True
    node=m.node_tree.nodes.new('ShaderNodeVertexColor')
    node.layer_name="Tint"
    bsdf=m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value=.67
    m.node_tree.links.new(node.outputs["Color"],bsdf.inputs["Base Color"])
    col=bpy.data.collections.new('Props')
    bpy.context.scene.collection.children.link(col)
    for name,item in items.items():
        ob=item.object(name,m,col)
        ob.parent=rig
        if name in ARTICULATED:
            arm=ob.modifiers.new("Animate paper and strokes",'ARMATURE')
            arm.object=rig
            for part,(start,end) in item.parts.items():
                ob.vertex_groups.new(name=part).add(list(range(start,end)),1.,'REPLACE')
        else:
            ob.parent_type='BONE'
            ob.parent_bone='mount_'+name
            ob.matrix_parent_inverse=Matrix.Translation(-Y*.01)
    return items.keys()


def ink():
    m=Mesh()
    m.parts={}
    for i in range(10):
        start=len(m.vertices)
        m.box((0,.005,0),(.00122,.0101,.0003),INK,.0006)
        m.parts[f"stroke.{i:02d}"]=(start,len(m.vertices))
    return m


def copybook_leaf(mode):
    """Five creases. Reuse the print from both underlying pages so the turn
    ends on a clean copy without a swap of covers or a texture jump."""
    printed=Mesh()
    print_lines(printed,1,.01825,10)
    if mode=="sketch":
        cat_drawing(printed)
    else:
        print_lines(printed,-1,.01825,7)
    m=Mesh()
    m.parts={}
    def clip(polygon,x,side):
        result=[]
        for i,p in enumerate(polygon):
            prev=polygon[i-1]
            if (prev.x-x)*(p.x-x)<0:
                result.append(prev.lerp(p,(x-prev.x)/(p.x-prev.x)))
            if side*(p.x-x)>=0:result.append(p)
        return result
    # Cut long printed lines at panel boundaries, so they bend with the page.
    w=.138/5
    for j in range(5):
        start=len(m.vertices)
        m.box((w*.5,0,0),(w,.179,.0006),PAPER)
        for polygon in printed.polygons:
            ink=[]
            for idx in polygon:
                x,y,z=printed.vertices[idx]
                ink.append(V((abs(x)-j*w,y,(.0003+(z-.018))*(1 if x>0 else -1))))
            vertices=clip(clip(ink,0,1),w,-1)
            if len(vertices)<3:continue
            m.polygons.append(tuple(range(len(m.vertices),len(m.vertices)+len(vertices))))
            m.vertices.extend(vertices)
            m.colors.extend([printed.colors[polygon[0]]]*len(vertices))
        m.parts[f"sheet{mode}.{j}"]=(start,len(m.vertices))
    return m


def page_print(m,lo,hi,offset,sides):
    for s in sides:
        z=.0005*s
        for i in range(13):
            first=.013+.003*abs((i%7)-3) if i%6==0 else .013
            gap=.037+((i*11)%17)*.002
            for a,b in ((first,gap),(gap+.004,.072 if i%5==4 else .099)):
                a,b=max(lo,a),min(hi,b)
                if b>a:
                    m.box((offset-(a+b)*.5,i*.009-.056,z),
                          (b-a,.0014 if i==0 else .001,.00006),INK if i==0 else "a39c9a")


def page():
    m=Mesh()
    m.parts={}
    # Independent radial panels fold around the spine in sequence.
    for i in range(5):
        start=len(m.vertices)
        w=.0222
        m.box((-w*.5,0,0),(w,.146,.00065),PAPER)
        page_print(m,w*i,w*(i+1),w*i,(-1,1))
        m.parts[f"leaf.{i}"]=(start,len(m.vertices))
    return m


def novel():
    m=Mesh()
    for s in (-1,1):
        start=len(m.vertices)
        m.box((s*.057,0,-.006),(.116,.154,.002),INK,.0025)
        m.box((s*.057,0,.001),(.112,.148,.012),PAPER,.002)
        # Original gold-on-midnight cover: the moon over mountain ridges.
        z=-.00735
        for e in (-1,1):
            m.box((s*.057,.069*e,z),(.093,.0008,.0002),GOLD)
            m.box((s*.057+.046*e,0,z),(.0008,.138,.0002),GOLD)
        m.profile((s*.063,-.027,z),[(-.00035,.012),(.00016,.012)],GOLD)
        m.profile((s*.069,-.030,z-.00055),[(-.0003,.011),(.0001,.011)],INK)
        for x,y,t in ((.084,-.038,1),(.045,-.016,.72),(.033,-.046,1.2),(.087,-.006,.74)):
            m.box((s*x,y,z),(.0009,.007*t,.0003),GOLD)
            m.box((s*x,y,z),(.004*t,.0009,.0003),GOLD)
        for path,col in (([(.009,.019),(.043,-.007),(.075,.024),(.092,.010),(.101,.019)],GOLD),
                         ([(.094,.028),(.065,.009),(.052,.019),(.042,.016),(.023,.033)],SEA)):
            m.line([(s*x,y,z) for x,y in path],.00072,col)
        for i,w in enumerate((.038,.029,.010)):
            m.box((s*.058,.043+i*.005,z),(w,.0014,.0003),GOLD)
        k=len(m.vertices)
        page_print(m,0,.111,.114 if s>0 else 0,(1,))
        q=rot(y=-12*s)
        for j in range(start,len(m.vertices)):
            p=m.vertices[j]
            if j>=k:
                p.z+=.00667
            m.vertices[j]=q@p
    m.box((0,0,-.001),(.007,.154,.015),INK,.003)
    m.box((.020,.073,.004),(.007,.028,.0012),ROSE)
    return m
