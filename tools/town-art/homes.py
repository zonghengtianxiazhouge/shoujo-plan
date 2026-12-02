"""Personal spaces of the four residents, based on the four V2 floor plans."""
from collections import defaultdict
from math import sin, cos, pi, tau

import numpy as np

from detail import Draw, CREAM, INK, STEEL, TEAL, GOLD, OAK, PINK, pot, poster, rgb
from furniture import apartment, bowl, foldaway, hall, kitchen, kettle, lamp, tissues, lathe, sink, wall_books
from town import tree, house


BEDS={"room":(1.48,-1.48,"e9dfca","8da4b5"),
      "chinatsu-home":(3.58,-2.90,"edb796","db886e"),
      "rina-home":(2.98,-2.80,"983c52","ad7a7a"),
      "shiori-home":(3.48,-3.20,"ece9de","94a9bc")}


def reflect_x(a):
    """Reflect position, normal and front-face winding together."""
    mirrored = a.reshape(-1,3,9)[:,::-1].copy().reshape(-1,9)
    mirrored[:,[0,3]] *= -1
    return mirrored


def entry_layout(name,group,a):
    # Looking north from the entrance, V3 puts the bath on the left and
    # kitchen on the right. Leave the bed, study and north window in place.
    if group in {"Bathroom","Doors","Kitchen","Storage","Partitions","Floor"} or (
            name.startswith(("South_","Folded_clothing","Breakfast","Stool_leg","Entry_mat"))):
        return reflect_x(a)
    return a


def adjust(place, name, group, p):
    if name.startswith(("Bedding_Duvet", "Bedding_Turned")):
        # Loft the graspable fold, keeping the original cloth thickness
        # and relaxed hem. The palms meet this area during make_bed.
        x,z=BEDS[place][:2]
        w=np.clip((.44-np.abs(p[:,2]-z-.08))/.13,0,1)
        w*=np.clip((.36-np.abs(p[:,0]-x+.28))/.18,0,1)
        p[:,1]+=.019*w*w*(3-2*w)
    if place == "room":
        if group == "Exterior" and not name.startswith("Exterior"):
            # V2 apartment blocks form the outer row behind pitched roofs.
            p[:,2] -= 20.0
        if name.startswith("Bedside books"):
            p[:,2] += .106
        if name.startswith("Folded_clothing"):
            p += [.39,1.767,1.295]  # on the storage box
        if name.startswith("Wardrobe"):
            p[:,2] = .615 + .58*(p[:,2]-.36)  # clear the armchair
            if name=="Wardrobe_case":
                p[:,0] = 2.47+.65*(p[:,0]-2.47)  # depth for the open letter shelf
            if name.startswith(("Wardrobe_door","Wardrobe_pull")) and p[:,2].mean()<.61:
                return False
        if name.startswith("Storage_box"):
            p[:,2] += .425
        if name.startswith(("Breakfast","Stool_leg")):
            p[:,2] += .22  # leave space at the foot of the bed
            if name.startswith(("Breakfast_stool","Stool_leg")):
                p[:,2] -= .019  # chair lip behind the knees
        if name.startswith(("Kitchen_worktop","Sink_", "Washbasin", "Kitchen_faucet",
                            "Washstand_tap","Bath_door_glazed_slot","Bath_mirror")):
            return False
        if name == "Kitchen_case":
            p[:,1] = np.minimum(p[:,1], .71)
        if name == "Washstand":
            p[:,1] = np.minimum(p[:,1], .706)
        if name.startswith("Oak_floorboard") and -1.57<p[:,0].mean()<.55:
            if p[:,2].min()>2.01:
                return False
            p[:,2] = np.minimum(p[:,2], 2.01)
        if name=="Entry_mat":
            p[:,1] -= .011
        if name.startswith("Small_wall_print") or name.startswith("Print_"):
            return False
    else:
        if group in ("Backdrop", "Surroundings") or name.startswith("Sink_") or name in {
                "Kitchen_counter","Basin","Basin_tap","Bath_mirror"}:
            return False
        if name=="Vanity":
            p[:,1] = np.minimum(p[:,1], .711)
        if name.startswith("Shared_room_print"):
            p[:,1] -= .39
        if name.startswith("Bedroom_art"):
            p[:,1] -= .55
        if name=="Kitchen_carcass":
            p[:,1] = np.minimum(p[:,1], .72)
        if name.startswith("Window cutting"):
            p += [-.099,-.010,.069]  # clear the lamp base
        if name.startswith("Study_chair"):
            p[:,2] += .015
        if name.startswith("Dining_chair"):
            p[:,2] += .044*np.sign(p[:,2].mean()+.75)
        if name.startswith("Bedroom_books_"):
            # Raise and widen Shiori's existing book case, including the books.
            p[:,1] *= 1.17
            p[:,2] = -1.96+(p[:,2]+1.96)*1.47
        if name.startswith("Linen_placemat"):
            p[:,1] -= .02
        if name.startswith("Closet_door") or name.startswith("Closet_handle"):
            if p[:,0].max()<0:  # The V2 entry cabinet opens into the room, not the wall.
                p[:,2] -= .615
                if name.startswith("Closet_handle"):
                    p[:,1] -= .37


def sleeping(d,x,z,base,accent):
    """A second, lofted state for the V2 cover. The hands remain just above its rolled edge."""
    t, width = np.meshgrid(np.linspace(0,1,59), np.linspace(-1,1,49), indexing="ij")
    u = -.068+t*1.117 + width**2*.024
    span = (.518+.008*np.sin(t*19))*width
    # Envelope around waist, knees, and toes. Relax back onto the bed at the sides.
    peak = np.interp(u,[-.07,0,.128,.21,.47,.57,.65,.70,.77,.89,.94,1.03],
                       [.734,.733,.727,.67,.599,.589,.636,.677,.675,.52,.45,.29])
    radial = np.clip(1-(width*1.1)**2,0,1)
    h = .447 + (peak-.447)*radial**.95 - .236*np.abs(width)**14
    h += .009*np.sin(17*u+17*width)*np.abs(width)
    h += .015*np.exp(-((t-.052)/.031)**2)
    h -= .021*np.exp(-(t/.016)**2)
    v=np.empty((*t.shape,9),dtype="f")
    v[:,:,0]=x+span
    v[:,:,1]=h
    v[:,:,2]=z+u
    n=np.cross(np.gradient(v[:,:,:3],axis=0),np.gradient(v[:,:,:3],axis=1))
    v[:,:,3:6]=n/np.linalg.norm(n,axis=-1,keepdims=True)
    v[:,:,6:9]=rgb(base)
    v[0:5,:,6:9]=rgb("f4e8d3")
    v[[5,48,50],:,6:9]=rgb(accent)
    v[:,:,6:9]*=(.80+.20*radial[:,:,None])
    for tri in [(v[:-1,:-1],v[1:,:-1],v[1:,1:]),(v[:-1,:-1],v[1:,1:],v[:-1,1:])]:
        d.batches["SleepingDuvet"].append(np.stack(tri,axis=-2).reshape(-1,9))


def neighbourhood(d,seed):
    # Homes share the same town, not a flat painted backdrop. The playable
    # space is one floor up. Densify the perspective towards the far hills.
    bx=lambda p,s,c:d.box(p,s,c,"Outside")
    ground = -4.45
    bx((0,ground-.13,-39),(166,.25,150),"698174")
    bx((0,ground,-7.45),(142,.04,4.54),"50546c")
    bx((0,ground+.02,-10.26),(136,.12,1.12),"afb1bf")
    for i in range(13):
        x = (i-6)*7.45-.5
        bx((x,ground+.028,-7.45),(1.9,.012,.06),"fff3dc")
        h = [5.04,5.63,6.31,5.37,6.20,5.74,4.95][(i+seed)%7]
        house(d,x,ground,-14.10-(i%2)*.65,5.66,h,5.48,seed*11+i,near=abs(x)<27)
        if abs(x)<27:
            tree(d,x+3.59,ground,-12.51,4.6+(i%4)*.49,seed+i)
    # Cross lanes and a second, offset row of taller apartments and roofs.
    bx((0,ground,-19.90),(136,.04,3.70),"697280")
    for i in range(11):
        house(d,(i-5)*8.13+2,ground,-26.73,6.71,6.68+((i+seed)%4)*.81,7.28,
              87+seed+i,yaw=(i%2)*pi*.5,near=False)
    # Close the views along the balcony and through side windows.
    for s in [-1,1]:
        for i in range(5):
            house(d,(i*7.83+12.8)*s,ground, .56,6.41,5.0+(i%3)*1.23,6.83,
                  seed*3+i,yaw=-s*pi*.5 if i==0 else pi,near=(i<1))
        tree(d,6.3*s,ground,-3.67,5.02,79+seed+s)
        tree(d,7.09*s,ground,1.37,5.83,59+seed+s)
        for i in (-1,0,1):
            house(d,58.5*s,ground,-7.1+i*7.55,6.45,7.74+i*.87,7,103+i,
                  yaw=-s*pi*.5,near=False)
    poles=[-40.9,-23.3,-5.7,11.9,29.5,47.1]
    for x in poles:
        bx((x,-.17,-10.18),(.146,8.65,.146),"675f75")
        bx((x,3.57,-10.18),(.07,.083,1.06),"454358")
        for j in [0,1]:
            bx((x,2.72,-9.95-j*.48),(.25,.53,.23),"9a97a5")
        for z in [-10.62,-9.74]:
            bx((x,3.68,z),(.056,.155,.056),STEEL)
    for x in poles[:-1]:
        for h,z in [(3.75,-10.62),(3.75,-9.74),(2.49,-10.24),(2.37,-10.29)]:
            pts=[(x+t*17.6,h-1.67*t*(1-t),z) for t in np.linspace(0,1,13)]
            d.line(pts,.020,"464058","Outside")
    for i in range(58):
        angle=i*tau/58
        def ridge(a,height):
            return [sin(a)*71, height, cos(a)*71]
        def top(a):
            return ridge(a,9.43+1.73*sin(a*11)+1.68*cos(a*6)+.87*sin(a*31))
        end=angle+tau/58
        d.quad([ridge(angle,ground),top(angle),top(end),ridge(end,ground)],"7486a2","Outside")


def clock(d,x,y,z,r):
    d.soft((x,y,z),(r*2,r*2,.040),STEEL,power=1)
    d.soft((x,y,z+.014),(r*1.90,r*1.90,.020),CREAM,power=1)
    for i in range(60):
        a=tau*i/60
        def pt(f): return (x+f*r*sin(a),y+f*r*cos(a),z+.024)
        d.line([pt(.84),pt(.72 if i%5==0 else .8)],r*(.024 if i%5==0 else .009),INK)
    for height,width,batch in [(.54,.062,"ClockHour"),(.74,.04,"ClockMinute")]:
        z+=.002
        d.box((x,y+height*r/2,z+.024),(r*width,r*height,.002),INK,batch)
    d.soft((x,y,z+.025),(.012,.012,.012),PINK,power=1)


def armchair(d,x,z,color):
    # A compact reading chair facing the main room (+X).
    for side in [-1,1]:
        for a in [-1,1]:
            d.line([(x+a*.24,.02,z+.282*side),(x+a*.225,.285,z+.25*side)],.047,OAK,"WoodY")
        d.soft((x-.027,.40,z+.297*side),(.573,.29,.087),color,"Fabric")
    d.soft((x-.038,.268,z),(.59,.125,.53),INK,"Fabric")
    d.soft((x,.342,z),(.475,.156,.50),color,"Fabric")
    d.soft((x-.304,.57,z),(.132,.60,.602),color,"Fabric")


def runner(d):
    # School bag, worn running shoes, towel, two rolled-up event programmes.
    d.soft((.695,.17,-1.27),(.38,.32,.51),"667582","Fabric")
    d.soft((.87,.122,-1.27),(.061,.158,.30),"bf7f57","Fabric")
    for x in [.61,.78]:
        d.line([(x,.248,-1.41),(x,.425,-1.37),(x,.432,-1.19),(x,.243,-1.13)],.019,INK)
    for z in [-.68,-.846]:
        d.soft((.694,.027,z),(.254,.053,.107),CREAM)
        d.soft((.680,.066,z),(.227,.087,.10),PINK,"Fabric")
        d.soft((.605,.099,z),(.081,.047,.092),PINK)
        d.soft((.603,.116,z),(.06,.027,.069),INK)
        for j in range(4):
            d.line([(.656+j*.016,.110,z-.026),(.66+j*.016,.110,z+.026)],.004,CREAM)
    wall_books(d,.52,1.20,-1.95,21)
    d.line([(.452,1.54,-1.23),(.58,1.537,-1.23)],.018,STEEL)
    d.soft((.58,1.20,-1.23),(.06,.73,.264),TEAL,"Fabric")
    for y in [.904,.94]:
        d.box((.609,y,-1.23),(.004,.019,.258),CREAM,"Fabric")
    for z in [-1.35,-1.13]:
        lathe(d,.93,0,z,[(.044,0),(.044,.343),(.040,.343),(.039,0)],CREAM)
    # Desktop calendar and pen cup; small grid, no authored event dates.
    d.box((1.21,.80,-3.83),(.18,.16,.069),CREAM)
    for i in range(7):
        for j in range(5):
            d.box((1.143+i*.022,.832-.018*j,-3.794),(.009,.003,.002),PINK if i==6 else STEEL)
    d.box((1.21,.867,-3.794),(.18,.027,.003),PINK)
    for i in range(8):
        d.line([(1.143+i*.019,.86,-3.79),(1.143+i*.019,.89,-3.8)],.003,STEEL)


def vanity(d):
    # Mirror, three-drawer unit and an in-use tray beside Rina's wardrobe.
    bx=d.box
    bx((.625,.352,-1.31),(.422,.71,.865),"82665e","WoodZ")
    bx((.642,.725,-1.31),(.454,.042,.90),"82665e","WoodZ")
    for y in [.141,.343,.544]:
        bx((.844,y,-1.31),(.019,.196,.824),CREAM)
        bx((.871,y+.042,-1.30),(.043,.019,.155),STEEL,"Metal")
    bx((.419,1.32,-1.31),(.033,.96,.711),"664653")
    bx((.439,1.33,-1.31),(.008,.90,.649),"bad0d3","Metal")
    bx((.420,1.02,-.576),(.032,1.93,.375),"805764","WoodY")
    bx((.441,1.02,-.576),(.01,1.85,.316),"9eaabf","Metal")
    d.soft((.63,.772,-1.51),(.20,.049,.239),INK)
    for j,c in enumerate(["8b5163",CREAM,TEAL]):
        z=-1.583+j*.069
        h=.105+.03*j
        lathe(d,.586,.794,z,[(.028,0),(.029,h),(.019,h+.01)],c)
        lathe(d,.586,.798+h,z,[(.02,0),(.02,.028)],STEEL,"Metal")
        bx((.614,.861,z),(.006,.035,.029),CREAM)
    # Comb, oval tabletop mirror and tray.
    bx((.759,.751,-1.18),(.011,.012,.189),PINK)
    for j in range(17):
        bx((.781,.750,-1.269+j*.006),(.041,.008,.002),PINK)
    lathe(d,.562,.748,-1.014,[(.055,0),(.055,.013),(.008,.02),(.008,.165)],GOLD,"Metal")
    d.soft((.562,.953,-1.014),(.024,.161,.143),GOLD,"Metal",.85)
    d.soft((.576,.953,-1.014),(.006,.142,.126),"b4c2c7","Metal",.86)
    bx((.908,.728,-3.59),(.096,.013,.11),STEEL,"Metal")
    bx((.908,.793,-3.615),(.084,.119,.019),STEEL,"Metal")
    d.soft((.908,.825,-3.591),(.069,.150,.014),"a97173")
    bx((.908,.824,-3.583),(.063,.128,.003),INK,"Display")
    for i,c in enumerate([INK,"9c6b72","c38364"]):
        bx((.607,.754+i*.018,-1.94),(.176,.017,.252),c)
        bx((.694,.754+i*.018,-1.94),(.009,.013,.245),CREAM)
    bx((.621,.730,-1.943),(.39,.028,.33),OAK,"WoodZ")
    d.line([(.525,.483,-1.886),(.743,.717,-1.886)],.022,STEEL,"Metal")
    # A film-reel mark on the top magazine.
    d.soft((.591,.80,-1.958),(.11,.001,.11),CREAM,power=1)
    for j in range(5):
        a=j*tau/5
        d.soft((.591+sin(a)*.031,.801,-1.958+cos(a)*.031),(.021,.001,.021),INK,power=1)


def quiet(d):
    # Shiori reads next to the long west window and the existing music console.
    armchair(d,-3.62,-1.60,"547684")
    lathe(d,-3.624,0,-.849,[(.155,.003),(.175,.034),(.021,.045),(.021,.487),
                             (.264,.505),(.264,.529)],OAK,"WoodZ")
    d.box((-3.66,.533,-.86),(.21,.008,.242),"547666")
    for sign in (-1,1):
        d.soft((-3.66,.544,-.864+sign*.059),(.192,.017,.114),CREAM)
    d.box((-3.66,.552,-.865),(.234,.002,.007),PINK)
    for j in range(12):
        for z in [-.923,-.805]:
            d.box((-3.72+j*.011,.552,z),(.001,.0009,.082-.012*(j%3)),STEEL)
    lathe(d,-3.49,.530,-.84,[(.040,0),(.04,.003)],TEAL)
    lamp(d,-3.97,.013,-1.078,1.42,.211)
    pot(d,-3.96,0,-2.16,1.47)
    # Folded wool in a woven basket.
    d.soft((1.033,.165,-1.262),(.392,.32,.332),"ab8167","Fabric")
    d.soft((1.033,.342,-1.273),(.382,.109,.291),"6685ab","Fabric")
    # Grey second pair of curtains, set behind the heavy blue ones.
    for side in [1.20,3.02]:
        for j in range(17):
            def pt(t,h): return (side+.026*t,h,-4.18+sin(t)*.013)
            d.quad([pt(j,.96),pt(j+1,.96),pt(j+1,2.37),pt(j,2.37)],"dfd6c7","Curtain")
    x=1.765
    d.soft((x,.788,-4.127),(.211,.136,.068),"395268")
    for j in [-1,1]:
        d.soft((x+j*.069,.802,-4.088),(.064,.064,.009),INK,power=1)
    d.box((x,.793,-4.088),(.047,.025,.008),TEAL,"Display")
    # Over-ear headphones on a hook at the side of the book case.
    d.line([(.588,1.357,-2.687),(.598,1.349,-2.775)],.008,STEEL,"Metal")
    path=[(.597+.078*cos(a),1.272+.084*sin(a),-2.751)for a in np.linspace(0,pi,17)]
    d.line(path,.016,INK)
    for x in [.532,.662]:
        d.soft((x,1.268,-2.751),(.037,.089,.079),"7790ba")
    for i in range(3):
        d.box((.57,1.83+.023*i,-1.73),(.161,.022,.218),[TEAL,CREAM,INK][i])
    # The second window belongs to the communal reading nook.
    for j in range(18):
        def pt(t,y): return (-4.014+sin(t)*.026,y,-.61-t*.022)
        d.quad([pt(j,1),pt(j+1,1),pt(j+1,2.46),pt(j,2.46)],"798ca0","Curtain")


def washroom(d,w,h,main):
    x,z=1.82-w,h-1.61
    bx=d.box
    # A recessed vanity basin and a compact mirror cabinet facing -X.
    sink(d,(x,.847,z),.35,.52,True)
    for sign in [-1,1]:
        bx((x+sign*.162,.778,z),(.025,.138,.52),CREAM)
        bx((x,.778,z+sign*.245),(.35,.138,.030),CREAM)
    bx((x+.135,1.394,z),(.102,.675,.506),CREAM)
    bx((x+.079,1.399,z),(.010,.612,.478),"91aeb9","Metal")
    bx((x+.073,1.725,z),(.039,.033,.485),CREAM,"Lamp")
    bx((x+.087,1.081,z),(.141,.027,.502),CREAM)
    d.line([(x+.151,.848,z),(x+.151,.980,z),(x+.143,.997,z),
            (x+.012,.998,z),(x,.983,z),(x,.971,z)],.019,STEEL,"Metal")
    bx((x+.13,.96,z+.029),(.025,.022,.05),STEEL,"Metal")
    d.soft((x+.131,.894,z+.218),(.069,.094,.061),main)
    d.line([(x+.131,.938,z+.218),(x+.132,.973,z+.218),(x+.091,.973,z+.218)],.012,INK)
    for i in range(2):
        lathe(d,x+.017,1.095,z-.174+i*.070,[(.024,0),(.027,.076),
               (.024,.076),(.023,.004)],TEAL if i==0 else CREAM)
    d.line([(x+.17,1.45,z+.334),(x+.076,1.45,z+.334),
            (x+.076,1.45,z+.602),(x+.17,1.45,z+.602)],.012,STEEL,"Metal")
    d.soft((x+.076,1.28,z+.47),(.026,.355,.209),main,"Fabric")
    bx((x+.063,1.15,z+.47),(.003,.015,.196),CREAM,"Fabric")


def backsplash(d,w,h,main):
    bx=d.box
    for i in range(10):
        for j in range(3):
            bx((.612-w+i*.25,.954+j*.21,.028-h),(.247,.206,.012),"e1d4be")
    # A rack fixed underneath the cupboards. Keep the counter along the
    # stove clear of knick-knacks; the left hand needs room to hold the pan.
    for i in (0,1):
        x=.822-w+i*.715
        d.line([(x,1.656,.117-h),(x,1.269,.117-h),(x,1.269,.337-h),
                (x,1.656,.337-h)],.013,STEEL,"Metal")
    for j in range(9):
        bx((1.181-w,1.27,.126+j*.026-h),(.719,.008,.008),STEEL,"Metal")
    for i in range(3):
        bowl(d,1.416-w,1.275+.024*i,.219-h,main if i==1 else CREAM)
    for j in range(5):
        d.soft((.94+j*.048-w,1.363,.215-h),(.013,.186,.183),CREAM,power=1)
    for j in range(6):
        x=.917+j*.048-w
        d.line([(x,1.27,.144-h),(x,1.356,.156-h),
                (x,1.356,.305-h),(x,1.27,.312-h)],.005,STEEL,"Metal")
    for j in range(3):
        x=2.817-w
        z=.144+j*.122-h
        lathe(d,x,.852,z,[(.041,0),(.043,.108),(.037,.12)],(main,TEAL,INK)[j])
        lathe(d,x,.967,z,[(.045,0),(.044,.024)],OAK,"WoodZ")
        bx((x+.039,.915,z),(.008,.044,.046),CREAM)
    # Weekend grocery note pinned to the side of the fridge.
    bx((.683-w,1.228,1.553-h),(.003,.215,.138),"f4ead1")
    d.soft((.69-w,1.318,1.553-h),(.011,.027,.027),main,power=1)
    for j in range(7):
        bx((.686-w,1.285-j*.018,1.545-h),(.002,.003,.069-.016*sin(j)),STEEL)
        bx((.686-w,1.285-j*.018,1.599-h),(.002,.006,.007),main)


def study_details(d,place,depth,main):
    # Pinboard between the desk and the resident's own collection.
    bx=d.box
    z=1.004-depth
    bx((.427,1.373,z),(.038,.430,.641),"986755","WoodZ")
    bx((.452,1.373,z),(.014,.408,.616),"c7a078")
    poster(d,(.467,1.386,z-.174),.202)
    for j in range(2):
        u=z+.015+j*.154
        y=1.438-j*.123
        bx((.46,y,u),(.004,.17,.132),CREAM if j else "e5eaea")
        bx((.463,y+.043,u),(.002,.019,.108),main)
        for i in range(5):
            length=.095-.024*sin(i*8+j)
            bx((.463,y+.015-i*.015,u+.049-length/2),(.003,.002,length),INK)
        d.soft((.465,y+.072,u),(.009,.014,.014),main,power=1)
    if place=="rina-home":
        # Rolled exercise mat strapped beside the movie magazines.
        lathe(d,.518,0,-2.304,[(.091,0),(.091,.651),(.049,.65),(.043,.024)],main,"Fabric")
        for y in [.147,.492]:
            lathe(d,.518,y,-2.304,[(.093,0),(.093,.035)],STEEL,"Fabric")
        d.line([(.606,.148,-2.304),(.66,.197,-2.304),(.69,.342,-2.304),
                (.659,.464,-2.304),(.606,.518,-2.304)],.018,STEEL,"Fabric")


def family(d,place,w,h):
    bx=d.box
    rina=place=="rina-home"
    main={"chinatsu-home":"c4836a","shiori-home":"506980","rina-home":"75444d"}[place]
    wood = "734645" if rina else OAK
    washroom(d,w,h,main)
    backsplash(d,w,h,main)
    study_details(d,place,h,main)
    kettle(d,2.485-w,.89,.42-h,main)
    bx((2.31,.272,h-.20),(1.53,.515,.38),wood,"WoodX")
    for x in [1.829,2.315,2.799]:
        bx((x,.271,h-.402),(.461,.399,.029),wood,"WoodX")
        bx((x,.342,h-.427),(.132,.015,.018),STEEL,"Metal")
    bx((2.35,.89,h-.145),(1.10,.635,.04),INK)
    bx((2.35,.898,h-.168),(1.06,.588,.006),"292933","Metal")
    for x in [2.035,2.665]:
        bx((x,.545,h-.15),(.034,.045,.26),INK)
    d.soft((1.60,.412,1.879),(.19,.024,.047),INK)
    for j in range(7):
        bx((1.53+.016*j,.425,1.879),(.007,.005,.029),PINK if j==0 else STEEL)
    tissues(d,2.321,.39,1.895)
    lathe(d,1.923,.391,1.924,[(.064,0),(.064,.004)],OAK,"WoodX")
    lathe(d,1.923,.396,1.924,[(.037,0),(.042,.086),(.038,.088),(.03,.009)],main)
    d.line([(1.962,.460,1.924),(1.99,.461,1.924),(1.998,.431,1.924),
            (1.96,.414,1.924)],.009,main)
    d.soft((2.57,.618,.83),(.379,.381,.176),"d59b79" if not rina else "8f4d57","Fabric")
    d.soft((2.20,.567,.916),(.299,.287,.19),CREAM,"Fabric",.78)
    d.soft((2.63,.482,1.093),(.397,.108,.309),main,"Fabric")
    lamp(d,3.28,0,.504,1.32,.278)
    lamp(d,w-1.403,.49,.365-h)
    # Shoe storage, umbrella stand and entry rail.
    lathe(d,-1.248,0,h-.29,[(.093,0),(.095,.405),(.087,.409),(.083,.01)],main)
    for i,c in enumerate((CREAM,INK)):
        x=-1.297+i*.078
        d.line([(x,.08,h-.29),(x,.879,h-.29),(x+.014,.889,h-.29),
                (x+.036,.886,h-.29),(x+.051,.87,h-.29),(x+.047,.84,h-.29)],.021,wood)
        d.soft((x,.487,h-.29),(.054,.505,.059),c,"Fabric")
    # Microwave and short second run at the end of the existing kitchen.
    bx((.24-w,.43,.532-h),(.45,.846,1.05),wood,"WoodY")
    bx((.23-w,1.00,.685-h),(.431,.28,.40),"ebe9da")
    bx((.21-w,1.01,.886-h),(.314,.224,.015),INK)
    bx((.21-w,1.01,.895-h),(.268,.182,.009),STEEL,"Glass")
    for v in [.925,1.044]:
        d.soft((.401-w,v,.89-h),(.045,.044,.018),STEEL,"Metal",.95)
    sink(d,(1.13-w,.851,.33-h),.53,.438)
    for u,ww in [(.664,.40),(2.20,1.61)]:
        bx((u-w,.829,.33-h),(ww,.044,.64),CREAM)
    for side in [-1,1]:
        bx((1.13-w,.829,.33-h+side*.27),(.54,.044,.10),CREAM)
    for j in range(3):
        bowl(d,.672-w,.853+j*.024,.31-h,main if j==0 else CREAM)
    bx((2.368-w,1.566,.29-h),(.637,.16,.57),STEEL,"Metal")
    bx((2.368-w,1.479,.51-h),(.58,.006,.024),CREAM,"Lamp")
    # Table crockery and a small thermos.
    lathe(d,-.968,.724,-.536,[(.047,0),(.054,.035),(.054,.178),(.039,.201)],main)
    lathe(d,-.968,.926,-.536,[(.043,0),(.043,.022)],CREAM)
    pot(d,-.351,0,-3.1,1.12)
    bx((1.06-w,1.368,h-2.209),(.614,1.10,.005),"bbc9c8","BathDoor")
    for y in [.87,1.87]:
        bx((1.06-w,y,h-2.213),(.606,.023,.004),CREAM,"BathDoor")
    # One small collection, not a generic reskin of the same bedroom.
    if place=="chinatsu-home":
        armchair(d,.51,2.21,"c29579")
        runner(d)
    elif rina:
        vanity(d)
    else:
        quiet(d)


def dress(place, d):
    sleeping(d,*BEDS[place])
    neighbourhood(d,list(BEDS).index(place)+1)
    if place=="room":
        clock(d,1.91,1.76,-2.963,.159)
        apartment(d)
        front = Draw(defaultdict(list))
        hall(front)
        foldaway(front)
        kitchen(front)
        for batch,parts in front.batches.items():
            d.batches[batch].append(reflect_x(np.concatenate(parts)))
    else:
        w,z=BEDS[place][:2]
        family(d,place,w+.72,1.1-z)
