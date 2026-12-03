"""Shared views onto a school courtyard; dressing for three rooms. +Y up, m."""
import math
import random
from detail import pot


def adjust(place, name, group, p):
    if name.startswith(("Distant_", "CourtyardCanopy", "MenuSet", "MenuDish",
                        "Clock_hands", "Blackboard_", "ClassNoticeboard_paper")):
        return False
    if name.startswith("ReadingLamp"):
        # Keep the table centre free for a book and a person opposite.
        near_window = p[:, 2].mean() < -1
        p[:, 0] -= 1.04 if near_window else .58
        if near_window:
            p[:, 2] -= .06
    if name.startswith("south_door_leaf") and place == "classroom":
        p[:, 0] += .70 if p[:, 0].mean() < 0 else -.10
        p[:, 2] += .13
    if name.startswith(("StudentChair_17", "StudentChair_07", "StudentChair_15")):
        p[:, 0] -= .093
        p[:, 2] += .052


def courtyard(d, place):
    rng = random.Random(112)
    ground = -3.68 if place == 'canteen' else -7.25
    d.box((0, ground-.12, 0),(116,.2,88),"87a497","Outside")
    # An L-shaped campus, with a distant wing, water tank, balconies, blinds,
    # sliding sashes, a recessed stair bay and a handrail above the flat roof.
    def wing(x,z,west,levels,rooms):
        def b(u,y,v,w,h,t,col,mat="Outside"):
            pt,size = ((x+v,y+ground,z+u),(t,h,w)) if west else ((x+u,y+ground,z+v),(w,h,t))
            d.box(pt,size,col,mat)
        width=rooms*3.4
        h=levels*3.48
        b(0,h*.5,-3,width,h,6,"decbb8")
        for level in range(levels):
            y=level*3.48
            b(0,y+3.42,.23,width+.18,.21,.58,"ffead0")
            b(0,y+.73,.08,width,.11,.17,"87869a")
            for i in range(rooms):
                u=(i-(rooms-1)*.5)*3.4
                b(u,y+1.98,.015,2.93,2.13,.035,"4e5772")
                for j in (-1,0,1):
                    col=rng.choice(["7b99af","a7baca","5b768c","617996"])
                    b(u+j*.96,y+1.99,.054,.895,2.0,.041,col)
                    b(u+j*.96,y+2.5,.083,.90,.05,.028,"c7cfcd")
                b(u,y+.86,.12,3.02,.088,.24,"e2ded7")
        for i in range(0,rooms,2):
            u=i*3.4-width*.5
            b(u,h*.5,.12,.29,h,.24,"ede0cf")
            b(u,h+.54,0,.045,1.16,.044,"536578")
        b(0,h+.99,0,width,.038,.036,"536578")
        b(0,h+.53,0,width,.028,.036,"536578")
        b(width*.25,h+1.46,-1.8,4,3,3.7,"c9c5ba")
        b(width*.25,h+2.96,-1.8,4.4,.14,4.03,"65728b")
        for i in [-1,1]:
            b(-2+i*.83,h+.83,-1,.14,1.63,.15,"535974")
        b(-2,h+2.03,-1,2.21,1.4,1.7,"99afbe")
    wing(-22,-17,False,3,9)
    wing(19,-24,False,3,11)
    wing(-28,2,True,3,10)
    wing(-4,-41,False,3,5)
    for x,z,h in [(-10,-9,9),(-6,-12,7),(-2,-11,8),(4,-10,8.8),(10,-12,7.1),(-15,-4,6),(-15,4,5),(-13,10,7)]:
        # Foliage tufts have irregular serrated silhouettes instead of spheres.
        warm=x in (-6,10,-15)
        colors=["c29651","e8b254","f5cb79","d58c54"] if warm else ["3f796e","587f62","829c66","aab777","6e9368"]
        d.line([(x,ground,z),(x+.19,ground+h*.54,z-.13),(x,ground+h,z)],.18,"655565","Outside")
        for i in range(14):
            angle=i*2.4
            rad=1.61*math.sin(.43+2.4*i/14)
            cx=x+rad*math.cos(angle)
            cz=z+rad*math.sin(angle)
            cy=h+ground-2.3+i*.18
            d.line([(x+.13,cy-1.65,z-.10),((cx+x)*.5,cy-.48,(cz+z)*.5),(cx,cy,cz)],.058,"62576a","Outside")
            for j in range(185):
                u=cx+rng.gauss(0,.43)
                v=cy+rng.gauss(0,.31)
                w=cz+rng.gauss(0,.37)
                r=rng.uniform(.044,.148)
                a=rng.uniform(0,math.tau)
                tilt=rng.uniform(-.51,.51)
                def leaf(f,s,t):
                    return (u+r*(math.sin(a)*f-math.cos(a)*s),v+r*(tilt*f+t),w+r*(math.cos(a)*f+math.sin(a)*s))
                d.quad([leaf(-1,0,-.12),leaf(.13,.69,.57),leaf(1,0,0),leaf(-.25,-.59,-.27)],rng.choice(colors),"Leaf")


def curtain(d,x,z,width,bottom):
    d.line([(x-width,2.81,z),(x+width,2.81,z)],.02,"b0ada0","Metal")
    def pt(i,t):
        u=i/44
        k=1-.32*math.exp(-((t-.57)/.15)**2)
        return (x+width*(u-.5)*k+.04*t,
                2.81-(2.81-bottom)*t+.015*t*math.cos(u*7),
                z+.043*math.cos(u*29+t*.52)+.045*t)
    for i in range(44):
        for j in range(12):
            a,b=j/12,(j+1)/12
            d.quad([pt(i,a),pt(i+1,a),pt(i+1,b),pt(i,b)],"efe8d3","Curtain")
    d.soft((x+.02,2.81-(2.81-bottom)*.57,z+.024),(width*.73,.049,.115),"889ca5","Fabric")


def books(d,x,y,z,colors):
    for i,c in enumerate(colors.split()):
        t=.018+.006*(i%2)
        d.box((x,y+t*.5,z),(.17,t,.235),c)
        d.box((x,y+t*.5,z+.006),(.172,t-.006,.226),"fff1d0")
        d.box((x,y+t+.0007,z),(.13,.001,.037),"ecd9ab")
        y+=t+.002
        x+=.015*(-1)**i
        z+=.011


def case(d,x,z):
    d.soft((x,.759,z),(.192,.056,.065),"374661","Fabric")
    d.soft((x,.786,z),(.18,.003,.005),"e9bb7a","Metal")
    d.box((x-.081,.788,z+.01),(.005,.002,.021),"f3c38a","Metal")


def classroom(d):
    for x in (-3.60,-.38,.10,3.79):
        curtain(d,x,-4.032,.31,.85)
    for x in (-2.12,1.94):
        d.box((x,1.81,-4.25),(.113,1.95,.156),"e9dcc1","WindowFrame")
        d.box((x-.083,1.46,-4.19),(.016,.083,.035),"4d5360","Metal")
    # Class storage, tool locker, pinboard. The board is printed in school-print.ts.
    for j in range(10):
        d.box((-4.43,.489,-1.21+j*.4),(.32,.944,.022),"c79969","WoodY")
    for y in [.044,.349,.654,.97]:
        d.box((-4.415,y,.59),(.334,.023,3.63),"c79969","WoodZ")
    d.box((-4.40,1.01,2.93),(.37,2.,.77),"c3c4ba","Metal")
    for z in [2.73,3.11]:
        d.box((-4.193,1.006,z),(.024,1.91,.37),"c7cfc7","Metal")
        for j in range(6):
            d.box((-4.178,1.87-.038*j,z),(.004,.009,.19),"86908e")
        d.box((-4.16,.92,z+.123),(.027,.14,.019),"515568","Metal")
    d.box((-4.572,1.65,-1.5),(.054,1.10,4.47),"926e4f","WoodZ")
    d.box((-4.54,1.65,-1.5),(.016,1.027,4.41),"527977","Fabric")
    for x,z in [(-1.92,-3.31),(-3.2,-2.9),(.65,-1.72),(-.67,3.18),(1.92,.8)]:
        case(d,x,z)
    for x,z in [(-3.23,-3.19),(-1.92,1.89),(.60,.75),(-3.23,.72)]:
        books(d,x,.731,z,"467288 d98465 bb985e")
    for x,z in [(-1.76,-3.31),(-3.09,-1.66),(.81,.56)]:
        d.soft((x,.825,z),(.054,.189,.054),"9bbdbc","Metal",.49)
        d.soft((x,.921,z),(.056,.023,.056),"436477","Metal")
    for name,h in [("ClockMinute",.174),("ClockHour",.126)]:
        d.box((4.451,2.87+h*.5,0),(.004,h,.012),"283854",name)
    d.box((4.426,1.19,.72),(.089,.042,.17),"d6834d")
    d.box((4.426,1.17,.72),(.087,.018,.167),"354266","Fabric")
    # 22 m usable connecting corridor beyond the sliding doors.
    d.box((0,-.04,5.61),(22,.10,2.63),"bb9c76","WoodX")
    d.box((0,3.16,5.61),(22,.11,2.63),"e1dfdc","Ceiling")
    d.box((0,1.55,6.95),(22,3.1,.14),"f0e5cc","Stucco")
    for side in (-1,1):
        d.box((side*7.86,1.55,4.25),(6.28,3.1,.12),"e1ddc5","Stucco")
        d.box((side*11,1.58,5.62),(.12,3.13,2.64),"e1ddc5","Stucco")
    for x in range(-10,11,4):
        d.box((x,3.04,5.5),(1.34,.04,.28),"fcf8d4","Lamp")
        d.box((x,1.095,6.841),(1.64,2.17,.066),"ae8963","WoodY")
        for s in (-.405,.405):
            d.box((x+s,1.57,6.8),(.68,.95,.022),"72919e","Metal")
    for z in [-2.38,2.38]:
        d.box((0,3.07,z),(.65,.13,.57),"e9e8dc")
        for j in range(12):
            d.box((-.24+.043*j,2.998,z),(.015,.011,.42),"858c93","Metal")


def library(d):
    for x in [-7.02,-2.72,1.7,6.67]:
        curtain(d,x,-5.81,.48,.79)
    for x,z in [(-2.16,-3.8),(-1.85,.22),(-5.21,-3.66)]:
        books(d,x,.731,z,"506986 e8b85d a97669 588084")
    pot(d,.89,.01,-5.51,1.48)
    books(d,-1.38,.731,-3.56,"556e97 b47462")
    case(d,-1.17,-3.6)
    # Half-height divider with journals and a return cart.
    d.box((-3.11,.635,.08),(.115,1.25,2.86),"ba885b","WoodZ")
    d.box((-3.1,1.276,.08),(.26,.037,2.98),"87613e","WoodZ")
    x,z=-3.44,3.25
    for u in (-.41,.41):
        d.line([(x+u,.09,z-.21),(x+u,.92,z-.21),(x+u,1.,z),(x+u,.92,z+.21),(x+u,.09,z+.21)],.03,"586775","Metal")
        for v in [-.20,.20]:
            d.soft((x+u,.069,z+v),(.047,.11,.11),"3e4055",power=.72)
    for y in (.233,.63):
        d.box((x,y,z),(.82,.048,.425),"6a9892","Metal")
        for k in [-.22,.08]:
            books(d,x+k,y+.025,z-.03,"49536d d07651 d1b27c 8c746d 498888")
    # Entrance storage and a stepped new-books display.
    for j in range(6):
        d.box((.06+j*.4,.62,5.72),(.027,1.22,.46),"bd966a","WoodY")
    for y in [.052,.45,.84,1.235]:
        d.box((1.06,y,5.72),(2.03,.027,.47),"d6ab77","WoodX")
    for j in range(2):
        d.box((-1.39,.365+j*.065,3.38-j*.34),(1.49,.71+j*.13,.34),"bf966e","WoodX")
        for i in range(6):
            books(d,-1.98+i*.23,.72+j*.13,3.36-j*.34,["63789d 86906b","d99981 bb727b","4e7667 bd915b"][i%3])


def canteen(d):
    # Window jambs, numbered menu soffit and two independent checkout units.
    for x in [-6.32,-2.092,1.06,4.45]:
        d.box((x,1.75,-2.92),(.072,1.54,.18),"b9beba","Metal")
    d.box((-.94,2.44,-2.82),(10.84,.396,.41),"2f5960","Metal")
    for x in [-2.40, .74, 3.86]:
        d.box((x,1.01,-2.34),(.21,.034,.15),"405864","Metal")
        d.box((x,1.113,-2.345),(.144,.19,.058),"243749")
        d.box((x,1.12,-2.314),(.115,.14,.004),"8bbccf","Display")
    # Wash station, mirrors, recessed basins and tap ledges by the entrance.
    for x in (4.04,4.63,5.22):
        d.box((x,.406,5.69),(.58,.79,.54),"cedad5")
        for side in [-1,1]:
            d.box((x+side*.263,.825,5.69),(.056,.1,.53),"fff8eb")
            d.box((x,.825,5.69+side*.217),(.47,.1,.10),"fff8eb")
        d.line([(x,.87,5.91),(x,1.07,5.91),(x,1.08,5.7),(x,1.04,5.67)],.028,"869d9d","Metal")
        d.box((x,1.47,5.98),(.57,.69,.032),"b9d7d5","Metal")
    for x in (-2.79,-.53):
        d.soft((x,1.12,-5.48),(.44,.4,.39),"bdc5c8","Metal")
        d.soft((x,1.34,-5.48),(.45,.049,.407),"727a8c","Metal")
        d.soft((x,1.38,-5.48),(.12,.047,.048),"414451")
    for z in [-3.41,3.44]:
        pot(d,-8.39,.017,z,1.69)


def dress(place,d):
    courtyard(d,place)
    {"classroom":classroom,"canteen":canteen,"library":library}[place](d)
