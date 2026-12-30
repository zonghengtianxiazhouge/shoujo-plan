"""Shiori. Walnut library bridge, bookbinding, stereo rack and vinyl deck."""
from random import Random

from craft import *
from ink import preserve


JACKETS = (0x355451,0xA0573F,0xC19B54,0xB6A898,0x3F5872,0x754959,0xC57D53,
           0x485962,0x547C76,0xD9B279,0xD6C6AB,0x4B433F,0x33415A)


def volume(q,w,h,d,col,index):
    """Cloth spine, rounded hinge, endpaper, foil rule and publisher's colophon."""
    q.box(0,h/2,-d/2,w,h,d,col,'fabric')
    q.box(0,h,-d/2-.006,w-.008,.002,d-.018,PAPER,'fabric')
    # The bound spine has a slight crown and narrow shoulders.
    points = [(-w/2,0),(-w*.421,.0027),(0,.004),(w*.421,.0027),(w/2,0)]
    q.patch([[((x,y,z),k) for x,z in points] for y,k in ((0,.79),(h,1))],col,'fabric')
    accent = BRASS if index%4 else PAPER
    if index%3:
        q.plane(0,h*.158,.0048,w*.91,.007,accent,'satin')
        q.plane(0,h*.202,.0048,w*.91,.004,accent,'satin')
        q.plane(0,h*.816,.0048,w*.91,.005,accent,'satin')
    if index%4 in (0,1):
        q.plane(0,h*.675,.005,w*.719,h*.148,PAPER,'fabric')
        for i,s in enumerate((.41,.58,.32)):
            q.plane(0,h*(.704-i*.031),.0058,w*s,.0032,INK,'fabric')
    else:
        q.roll((0,h*.636,.005),pi/4).plane(0,0,0,.012,.012,BRASS,'satin')
        q.plane(0,h*.518,.005,w*.36,.004,BRASS,'satin')


def stack(q,k):
    y = 0
    for j in range(3):
        p = q.yaw((.003*j,y,-.035),.076*sin(j*2.13+k))
        c = JACKETS[(k+j*3)%len(JACKETS)]
        h = (.033,.041,.03)[j]
        w = .193-.016*j
        p.box(0,h/2,0,w-.006,h-.006,.142,PAPER,'fabric')
        for a in (.002,h-.002):
            p.box(0,a,0,w,.004,.147,c,'fabric')
        p.box(0,h/2,.071,w,h,.008,c,'fabric')
        p.plane(-w*.293,h/2,.076,.013,h*.85,BRASS,'satin')
        p.plane(w*.101,h/2,.076,w*.381,.006,PAPER,'fabric')
        y += h


def panorama(p,k):
    """Little mounted print with foreshortened mountains, evening disc and stand."""
    a = p.tilt((0,.117,0),-.104)
    a.box(0,0,-.009,.188,.231,.019,0xE7D3A6,'fabric')
    a.rim(0,0,.005,.196,.232,.014,.023,WALNUT,'wood',.003)
    a.plane(0,.006,.002,.138,.154,0x92B6B4 if (k//8)%2 else 0x4F7180,'fabric')
    if (k//8)%2:
        disk(a,.028,.045,.002,.026,.002,0xF2BC77,'enamel',19)
    else:
        a.plane(-.023,.021,.004,.041,.075,PAPER,'fabric')
        a.plane(-.023,.057,.005,.048,.014,0x9D493B,'fabric')
        for z in (-.007,.018):
            a.plane(-.023,z,.006,.041,.011,0x9D493B,'fabric')
        a.plane(-.023,.042,.006,.009,.012,0x494649,'fabric')
    for i in range(3):
        z = .006+i*.002
        t,l,r = ((-.018,-.069,.022),(.029,-.02,.069),(-.037,-.069,.059))[i]
        a.face([(l,-.05,z),(r,-.05,z),(t,.02-i*.019,z)],(0x799691,0x47696A,0x314E57)[i],'fabric')
    a.plane(0,-.059,.013,.138,.025,0x2E4E53,'fabric')
    a.plane(0,-.082,.004,.053,.003,WALNUT,'fabric')
    p.pipe((0,.151,-.018),(0,.006,-.091),.01,WALNUT,'wood',n=7)


def bind(q,w,k,plant=False,tall=False):
    """A mix of series, single editions, leaning books, flat piles and prints."""
    rng = Random(7511*k+97)
    stack_here = not plant and k%7 in (1,5)
    print_here = not plant and tall and k%8==6 and not stack_here
    gap = .169 if plant else .227 if stack_here or print_here else 0
    span = w-gap
    left = -w/2+.009
    lean = not plant and k%5 in (0,4)
    if lean:
        span -= .059
    heights = (.193,.212,.229,.252,.267) if not tall else (.202,.237,.259,.298,.322)
    h = rng.choice(heights)
    col = rng.choice(JACKETS)
    family = rng.randrange(23)
    j=0
    while span>.061:
        if rng.random()>.659:
            h = rng.choice(heights)
            col = rng.choice(JACKETS)
            family = rng.randrange(23)
        width = min(span-.009,rng.uniform(.031,.057))
        depth = min(h*.741,.193)
        z = .093+rng.uniform(-.013,.012)
        p = q.local((left+width/2,0,z))
        if lean and span<.112:
            # The upper edge touches its left neighbour. The base is flush.
            angle = .18
            p = q.roll((left+width/2+h*sin(angle),width*.5*sin(angle),z),angle)
            span = 0
        volume(p,width,h,depth,tone(col,rng.uniform(.90,1.083)),family)
        left += width+.0021
        span -= width+.0021
        j += 1
    if stack_here:
        stack(q.local((w/2-.115,0,.047)),k)
    if print_here:
        panorama(q.local((w/2-.117,0,.069)),k)


def case(p,f,w,h,n,k):
    """The west reading chair tucks into a recessed end under the upper shelves."""
    trim = f.walnut
    p.box(0,h/2,-.176,w-.04,h-.051,.044,tone(trim,.721),'wood',grain='y')
    p.box(0,.041,0,w-.086,.082,.364,tone(trim,.63),'wood',bevel=.005)
    recess = k==41
    shelf = [(.084+(h-.122)*j/5) for j in range(6)]
    def post(x,y0,y1):
        centre = (y0+y1)/2
        span = y1-y0
        p.box(x,centre,0,.044,span,.393,trim,'wood',bevel=.004)
        p.box(x,centre,.189,.052,span-.005,.023,tone(trim,1.282),'wood',bevel=.004)
        for y in (y0+.109,y1-.093):
            disk(p,x,y,.2,.008,.004,BRASS,'satin',8)
    for j in range(n+1):
        x = (j-n/2)*(w-.049)/n
        if j==n and recess:
            post(.392,0,shelf[3])
            post(x,shelf[3],h-.014)
            p.box(x,shelf[3]/2,-.154,.04,shelf[3],.04,trim,'wood',bevel=.005)
            p.pipe((x,1.027,-.143),(x,shelf[3]-.013,.141),.012,BRASS,'satin',n=8)
        else:
            post(x,0,h-.014)
    for j,y in enumerate(shelf):
        shortened = j in (1,2) and recess
        loss = .286 if shortened else 0
        p.box(-loss/2,y,0,w-loss,.036,.38,tone(trim,1.093),'wood',bevel=.003)
        p.box(-loss/2,y,.193,w-loss,.024,.019,trim,'wood',bevel=.002)
        if j == 5:
            continue
        for i in range(n):
            x = (i-(n-1)*.5)*(w-.049)/n
            inset = .286 if recess and i==n-1 and j<3 else 0
            bind(p.local((x-inset/2,y+.018,.067)),(w-.049)/n-.066-inset,k+j*n+i,tall=True)
    p.box(0,h-.01,0,w,.022,.404,tone(trim,1.173),'wood',bevel=.005)
    p.box(0,h-.037,.201,w,.005,.006,BRASS,'satin')


def bridge(f):
    p, oak = f.root, f.walnut
    for s in (-1,1):
        x = s*4.145
        p.box(x,.558,0,.044,1.089,8.794,f.paint,'wood',grain='y')
        for y,h in ((.085,.091),(.982,.052),(1.112,.061)):
            p.box(x-s*.046,y,0,.062,h,8.814,oak,'wood',bevel=.005,grain='z')
        p.box(x-s*.058,1.065,0,.047,.01,8.802,BRASS,'satin')
        for j in range(18):
            p.box(x-s*.023,.534,(j-8.5)*.484,.031,.853,.033,0x34564F,'wood',bevel=.003)
        for z in (-2.691,.522,3.601):
            p.box(x-s*.044,1.37,z,.144,2.737,.146,oak,'wood',bevel=.008)
        p.box(s*2.543,2.628,0,.116,.173,8.8,oak,'wood',bevel=.006,grain='z')
        p.box(s*2.543,2.716,0,.077,.068,8.8,tone(oak,.76),'wood',grain='z')
    for z in (-2.691,.522,3.601):
        p.box(0,2.717,z,8.31,.061,.137,tone(oak,.76),'wood')
        p.box(0,2.634,z,8.31,.137,.191,oak,'wood',bevel=.007)
    for x in (-3.621,2.71,4.052):
        p.box(x,.992,.521,.081,1.991,.34,oak,'wood',bevel=.005)
        for y in (.111,1.863):
            p.box(x,y,.523,.108,.149,.364,tone(oak,1.216),'wood',bevel=.005)
            p.box(x,y+.051,.523,.113,.012,.373,BRASS,'satin',bevel=.002)
    for y in (1.994,2.323):
        p.box(0,y,.707,8.139,.042,.058,oak,'wood',bevel=.005)
        p.box(0,y,.738,8.133,.008,.009,BRASS,'satin')
    p.box(0,1.987,.532,8.139,.028,.339,oak,'wood',bevel=.004)
    p.box(0,2.337,.532,8.139,.037,.347,oak,'wood',bevel=.004)
    for j in range(13):
        x = (j-6)*.682
        p.box(x,2.16,.541,.032,.323,.302,oak,'wood',bevel=.003)
    p.box(0,2.159,.43,8.18,.32,.048,tone(oak,.73),'wood')
    p.box(0,2.015,.541,8.18,.036,.298,oak,'wood',bevel=.003)
    # Vertical lower bays are closed to the desk side. Slim flutes articulate the back.
    p.box(3.379,.992,.427,1.325,1.978,.045,oak,'wood',grain='y')
    for x in (2.811,3.379,3.947):
        p.box(x,.986,.4,.023,1.897,.025,tone(oak,1.2),'wood',bevel=.003)
    p.box(3.379,.998,.544,.041,1.973,.299,oak,'wood',bevel=.004)
    for j in range(6):
        y = .035+j*.33
        p.box(3.379,y,.541,1.343,.036,.301,oak,'wood',bevel=.003)
        p.box(3.379,y,.694,1.333,.018,.012,tone(oak,1.248),'wood',bevel=.002)
    p.box(3.379,.012,.523,1.33,.024,.277,oak,'wood')
    count = 0
    for b in range(3):
        for x,y,z,_ in f.items['bookBay'+str(b)]:
            q = p.local((x,y+.036,z))
            if b==1:
                assert any(abs(x+.266-a)<.002 and abs(y+.036-c)<.002 and
                           abs(z+.039-d)<.002 for a,c,d,_ in f.items['potBlue'])
            bind(q,.594,count,b==1)
            count += 1
    assert count==24


def speaker(q,f):
    slab(q,0,.238,0,.317,.471,.282,f.walnut,r=.017,bevel=.009)
    leaf(q,0,.238,.137,.298,.443,.022,0x352C2B,'wood',r=.016)
    for y,r in ((.159,.121),(.372,.063)):
        m = q.tilt((0,y,.149),pi/2)
        def cone(profile,col,mat):
            lathe(m,[(a*r,b*r) for a,b in profile],col,mat,n=28)
        cone([(-.041,1),(.014,1.011),(.065,.986),(.072,.838),(.041,.808)],INK,'enamel')
        cone([(.061,.941),(.084,.924),(.084,.901),(.06,.898)],BRASS,'satin')
        cone([(.061,.852),(.139,.814),(.177,.747),(.108,.666),(.047,.491),
              (.004,.321),(.106,.31)],0x262B31,'fabric')
        oval(m,0,.087*r,0,r*.318,r*.237,r*.318,0xA18258,'metal',20,8)
        for j in range(4):
            t = (j+.5)*pi/2
            column(m,.958*r*cos(t),.052*r,.958*r*sin(t),.004,.041*r,NICKEL,'metal',8)
    for s in (-1,1):
        for t in (-1,1):
            column(q,s*.118,-.007,t*.098,.021,.014,INK,'enamel',8)


def deck(q,f):
    """Plinth and decoupling feet, stepped platter, counterweight, headshell and stylus."""
    for s in (-1,1):
        for t in (-1,1):
            column(q,s*.179,.749,t*.106,.023,.031,INK,'enamel',12)
    slab(q,0,.807,0,.506,.078,.382,f.oak,r=.027)
    slab(q,0,.851,0,.493,.018,.374,0x3D4845,'metal',r=.019,bevel=.004)
    p = q.local((-.036,.86,.011))
    lathe(p,[(0,.151),(.006,.163),(.019,.163),(.022,.156)],NICKEL,'metal',56,True)
    column(p,0,.022,0,.153,.006,0x232D34,'enamel',56)
    for j in range(6):
        r = .069+.0146*j
        lathe(p,[(.0281,r+.002),(.0287,r+.002),(.0287,r)],0x354046,'metal',48)
    column(p,0,.027,0,.051,.003,0xBD5643,'fabric',32)
    column(p,0,.03,0,.016,.0014,PAPER,'fabric',24)
    column(p,0,.031,0,.004,.013,BRASS,'satin',12)
    for x,z in ((-.184,.133),(.208,.146)):
        column(q,x,.86,z,.017,.013,INK,'enamel')
        column(q,x,.87,z,.013,.008,NICKEL,'metal')
    column(q,.172,.859,-.108,.03,.014,NICKEL,'metal',16)
    column(q,.172,.87,-.108,.023,.056,INK,'enamel',16)
    oval(q,.172,.927,-.108,.021,.012,.021,NICKEL,'satin',14)
    q.pipe((.176,.929,-.13),(.182,.931,-.162),.018,INK,'metal',n=16)
    path(q,[(.182,.931,-.162),(.172,.927,-.108),(.119,.919,.043),
            (.112,.917,.058),(.095,.913,.075)],.005,NICKEL,'satin',10)
    j = q.yaw((.094,.908,.076),-.702)
    j.box(0,0,0,.021,.014,.034,BRASS,'metal',bevel=.003)
    j.box(0,-.008,.005,.016,.008,.026,0xBD5330,'enamel')
    column(j,0,-.02,.009,.0017,.011,NICKEL,'metal',6)


def stereo(f):
    p = f.mount('listeningShelf')
    c = f.walnut
    f.assert_footprint('listeningShelf',1.732,.479,.749)
    for s in (-1,1):
        for t in (-1,1):
            column(p,s*.759,-.023,t*.168,.029,.268,c,'wood',12)
            column(p,s*.759,-.023,t*.168,.031,.042,BRASS,'satin',14)
        p.box(s*.78,.47,0,.049,.468,.439,c,'wood',bevel=.004)
        speaker(p.local((s*.584,.756,.011)),f)
    p.box(-.016,.469,0,.038,.454,.433,c,'wood',bevel=.004)
    p.box(0,.476,-.207,1.539,.457,.023,tone(c,.643),'wood')
    for y in (.222,.715):
        slab(p,0,y,0,1.742,.068,.483,c,r=.018,bevel=.005)
    for j in range(22):
        x = .029+j*.0321
        h = .32+.007*sin(j*.923)
        z = .024+.015*sin(5.34*j)
        p.box(x,.256+h/2,z,.029,h,.333,JACKETS[(j*5+1)%13],'fabric')
        p.plane(x,.497,z+.167,.017,.044,IVORY,'fabric')
        p.plane(x,.299,z+.167,.029,.009,BRASS,'satin')
    m = p.local((-.383,.452,0))
    for s in (-1,1):
        for t in (-1,1):
            column(m,s*.221,-.196,t*.138,.029,.061,INK,'enamel')
    slab(m,0,-.012,0,.55,.286,.382,INK,'metal',r=.019)
    leaf(m,0,-.011,.192,.549,.283,.031,0x434D4F,'metal',r=.014)
    leaf(m,0,.036,.209,.209,.097,.009,0x152C32,'enamel',r=.009)
    for s in (-1,1):
        disk(m,s*.183,.021,.206,.055,.009,INK,'enamel',25)
        disk(m,s*.183,.021,.214,.045,.038,BRASS,'satin',25)
        disk(m,s*.183,.021,.252,.041,.003,0xAD8D62,'metal',25)
        m.box(s*.183+.007,.043,.255,.004,.017,.002,INK,'enamel')
        m.box(s*.047,.034,.214,.082,.062,.003,0xD4C397,'enamel')
        for j in range(9):
            m.box(s*.047+(j-4)*.007,.047,.216,.002,.009,.001,0x774947,'enamel')
        m.roll((s*.047,.012,.217),s*.29).box(0,.019,0,.003,.04,.002,INK,'metal')
    for j in range(7):
        m.box((j-3)*.045,-.072,.211,.032,.017,.016,NICKEL,'metal',bevel=.002)
    disk(m,-.216,-.078,.205,.009,.008,0xE39A61,'light')
    deck(p,f)
    preserve(p,'jackets')
    # The original jackets sit 7 mm above the picture rail.
    p.box(0,1.419,-.245,.978,.008,.066,f.walnut,'wood',bevel=.001)
    p.box(0,1.39,-.353,1.019,.05,.154,f.walnut,'wood',bevel=.005)
    for s in (-1,1):
        p.box(s*.364,1.299,-.321,.029,.177,.086,c,'wood',bevel=.003)
        p.pipe((s*.364,1.224,-.286),(s*.364,1.391,-.193),.008,BRASS,'satin',n=9)
    p.box(0,1.414,-.191,1.031,.021,.014,c,'wood',bevel=.003)


def library(f):
    if f.index!=3:
        return
    bridge(f)
    for i in range(2):
        case(f.mount('homeShelf'+str(i)),f,1.4,2.191,2,41+i*19)
    case(f.root.yaw((2.434,0,f.depth/2-.361),pi),f,2.964,2.247,4,91)
    stereo(f)
