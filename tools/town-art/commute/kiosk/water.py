"""Court drinking station, preserving both taps and eight cups from schoolLife.py."""
from math import pi, sin, cos, tau

import numpy as np
from PIL import Image, ImageDraw

from model import Frame
from craft import column, disk, edge, lathe, leaf, path, slab
from printwork import heading, wave, circle

WATER = ('KioskWater',50.652,0.,-116.338)
MILK, SHALE, SEA, ICE = 0xE2E6DA,0x35474B,0x287E88,0xA4D8CF
STEEL, POLISH, RIM, BLACK = 0xBBC7C5,0xECF4F2,0x7E9095,0x192A31
COLD, HOT = 0x328AC3,0xDC614A
# 12 px of the underlying ink extend beyond each decal on all four sides.
AREAS = {
    'hot': (0,0,512,172), 'cold': (512,0,512,172),
    'crest': (0,172,1024,238), 'safety': (0,410,704,190),
    'lamp': (704,410,320,190), 'service': (0,600,632,424),
    'lock': (632,600,392,145), 'drip': (632,745,392,279)
}


def water_ink():
    """School water department plates, composed separately from the vending atlas."""
    ink,teal,red,blue,white='#1B3B45','#1E7E85','#BD4132','#21679B','#F5F5EA'
    sheet=Image.new('RGB',(1024,1024))
    def tile(part,color):
        x,y,w,h=AREAS[part]
        im=Image.new('RGB',(w,h),color)
        return im,ImageDraw.Draw(im),(x,y)
    for hot in (False,True):
        im,d,at=tile('hot' if hot else 'cold',red if hot else blue)
        if hot:
            for i in range(3):
                d.line([(62+i*30+8*sin(t*.060),39+t) for t in range(82)],white,9)
            d.line((50,131,135,131),white,8)
        else:
            d.polygon([(91,30),(54,88),(128,88)],white)
            circle(d,91,98,38,white)
            d.arc((65,72,117,122),40,173,blue,6)
        heading(d,238,85,'温水' if hot else '冷水',72,white)
        heading(d,395,89,'HOT' if hot else 'COLD',45,white,True)
        sheet.paste(im,at)
    im,d,at=tile('crest',teal)
    wave(d,1024,238,192,13,2.1,.9,'#78C8C2')
    wave(d,1024,238,207,14,2.1,1.3,'#14515F')
    circle(d,115,107,66,white,6)
    d.polygon([(115,56),(145,108),(85,108)],white)
    circle(d,115,115,31,white)
    d.arc((94,96,135,136),55,174,teal,6)
    heading(d,387,104,'青庭給水所',70,white)
    d.rectangle((594,62,598,147),'#A8D6CF')
    heading(d,793,82,'AONIWA',49,white,True)
    heading(d,793,137,'WATER STATION',31,white,True)
    sheet.paste(im,at)
    im,d,at=tile('safety','#FFF4D5')
    d.polygon([(83,29),(25,141),(141,141)],red)
    d.line((83,72,83,107),white,13)
    circle(d,83,123,7,white)
    heading(d,401,60,'高温注意',64,red)
    heading(d,410,132,'温水はロックを押しながら',39,ink)
    sheet.paste(im,at)
    im,d,at=tile('lamp',ink)
    heading(d,160,58,'運転中',58,white)
    heading(d,160,131,'READY',38,'#8DDED2',True)
    sheet.paste(im,at)
    im,d,at=tile('lock','#F4AF54')
    heading(d,196,71,'ロック解除',57,ink)
    sheet.paste(im,at)
    im,d,at=tile('drip',white)
    d.rectangle((4,6,390,86),teal)
    heading(d,196,49,'清掃点検',49,white)
    heading(d,196,128,'給水口・受け皿',42,ink)
    for i in range(6):
        x=45+i*60
        d.rectangle((x-24,175,x+24,235),outline=ink,width=3)
        if i<4:
            d.line((x-16,205,x-3,219,x+16,187),teal,5)
    sheet.paste(im,at)
    im,d,at=tile('service',white)
    d.rectangle((0,0,632,92),ink)
    heading(d,316,55,'青庭学園　給水設備',49,white)
    for j,(k,v) in enumerate((('管理番号','AONIWA / W-05'),('設置場所','体育館前'),('点検担当','施設管理室'))):
        y=137+j*71
        heading(d,145,y,k,38,ink)
        heading(d,415,y,v,36,ink,j==0)
        d.line((32,y+32,600,y+32),ink,2)
    for k in range(79):
        x=44+k*7
        d.rectangle((x,338,x+1+(k*13%4),385),ink)
    sheet.paste(im,at)
    return np.asarray(sheet)


def mark(q,key,x,y,z,w,h):
    left,top,width,height=AREAS[key]
    uv=[((left+12+u*(width-24))/1024,(top+12+v*(height-24))/1024)
        for u,v in ((0,1),(1,1),(1,0),(0,0))]
    q.plane(x,y,z,w,h,0xFFFFFF,'mark',uv=uv)


def housing(q,pin,louvers):
    # Four independent standoff brackets seat on the real 12 mm paving.
    for s in (-1,1):
        for t in (-1,1):
            p=q.local((s*.342,.011,t*.173))
            slab(p,0.,.0044,0.,.134,.0088,.100,BLACK,'seal',r=.008,bevel=.001)
            slab(p,0.,.0115,0.,.129,.006,.096,RIM,'metal',r=.008,bevel=.001)
            for d in (-1,1):
                column(p,d*.049,.0145,0.,.008,.007,STEEL,'metal',6)
            column(p,0.,.014,0.,.031,.019,SHALE,'metal',20)
            column(p,0.,.032,0.,.022,.038,STEEL,'metal',18)
            column(p,0.,.039,0.,.032,.014,STEEL,'metal',6)
            p.box(0.,.065,0.,.087,.022,.074,SHALE,'metal',bevel=.003)
    slab(q,0.,.080,.001,.821,.024,.436,SHALE,'metal',r=.022,bevel=.003)
    slab(q,0.,.099,.002,.846,.018,.46,SEA,'case',r=.026,bevel=.003)
    slab(q,0.,.639,.006,.850,1.064,.476,MILK,'case',r=.031,bevel=.005,sides=8)
    slab(q,0.,1.173,.004,.855,.009,.482,SHALE,'seal',r=.033,bevel=.0015)
    slab(q,0.,1.188,.002,.871,.022,.499,MILK,'case',r=.035,bevel=.004,sides=8)
    slab(q,0.,1.2075,.002,.878,.020,.505,STEEL,'metal',r=.036,bevel=.005,sides=8)
    # Front service door, retainers and the separate compressor intake.
    leaf(q,0.,.360,.245,.782,.459,.007,SHALE,'seal',r=.023,bevel=.0015,sides=6)
    leaf(q,0.,.360,.249,.774,.450,.008,MILK,'case',r=.021,bevel=.0015,sides=6)
    leaf(q,0.,.347,.254,.688,.306,.005,RIM,'metal',r=.016,bevel=.001)
    louvers(q,0.,.347,.2562,.654,.277,10)
    for s in (-1,1):
        for y in (.161,.556):
            pin(q,.354*s,y,.2531,.006)
        side=q.yaw((0.,0.,0.),s*pi/2)
        louvers(side,.016,.326,.4251,.308,.193,8,True)
        for y in (.149,1.128):
            for x in (-.175,.175):
                pin(side,x,y,.42505,.0055)
        # Recessed lifting handles with a rolled lip on either side.
        leaf(side,0.,.906,.4256,.214,.063,.0042,RIM,'metal',r=.023,bevel=.001)
        leaf(side,0.,.905,.428,.196,.049,.004,BLACK,'seal',r=.018,bevel=.001)
        leaf(side,0.,.920,.431,.188,.018,.008,STEEL,'metal',r=.008,bevel=.002)
        side.plane(0.,.704,.4256,.227,.0028,SEA,'case')
        mark(side,'crest',0.,.748,.4257,.218,.047)
    # An actual service panel and a pair of lines return to the underside.
    r=q.yaw((0.,0.,0.),pi)
    leaf(r,0.,.643,.233,.774,.993,.005,SHALE,'seal',r=.016,bevel=.001)
    leaf(r,0.,.642,.236,.763,.982,.005,STEEL,'metal',r=.014,bevel=.001)
    for s in (-1,1):
        for y in (.173,.411,.634,.887,1.111):
            pin(r,.356*s,y,.2386)
    louvers(r,0.,.968,.2387,.638,.189,8,True)
    louvers(r,-.084,.319,.2387,.468,.171,7,True)
    mark(r,'service',.233,.762,.23915,.186,.122)
    for x in (.218,.301):
        disk(r,x,.294,.238,.029,.005,SHALE,'seal',24)
        disk(r,x,.294,.242,.022,.009,STEEL,'metal',6)
        disk(r,x,.294,.250,.016,.004,RIM,'metal',20)
        path(r,[(x,.294,.252),(x,.277,.252),(x,.143,.251),
                (x,.109,.245),(x,.085,.232),(x,.072,.203),
                (x,.065,.156),(x,.075,.125)],.0058,BLACK,'seal',12)
        leaf(r,x,.175,.247,.045,.014,.019,STEEL,'metal',r=.005,bevel=.001)


def cups(q):
    """Nested tapered cups on the original left-hand cup pad."""
    p=q.local((-.264,1.2175,0.))
    column(p,0.,-.0004,0.,.082,.0039,SHALE,'seal',40)
    lathe(p,[(.0029,.081),(.004,.081),(.009,.078),(.010,.074),
             (.008,.070),(.003,.068)],STEEL,'metal',40)
    for a in (-.93,.93,pi):
        t=p.yaw((0.,0.,0.),a)
        column(t,0.,.0065,.074,.0041,.062,STEEL,'metal',12)
        column(t,0.,.067,.074,.0049,.009,SEA,'trim',12)
    # A full 24 mm nest step clears the next cone's 1.2 mm wall.
    for i in range(8):
        r=p.local((0.,.0035+.024*i,0.))
        lathe(r,[(0.,.043),(.002,.045),(.083,.0585)],0xF6F4E4,'trim',36)
        lathe(r,[(.083,.0585),(.087,.05917)],SEA if i%2==0 else ICE,'trim',36)
        lathe(r,[(.087,.05917),(.093,.06017),(.095,.0625),
                 (.097,.0633),(.099,.0627),(.100,.0607),(.099,.0593),
                 (.097,.05898),(.093,.05897),(.003,.04388)],0xFCF9EB,'trim',36)
        r.face([(.04388*cos(a*tau/36),.003,-.04388*sin(a*tau/36))
                for a in range(36)],0xD5D3C6,'trim')
        r.face([(.043*cos(a*tau/36),0.,-.043*sin(a*tau/36))
                for a in reversed(range(36))],MILK,'trim')


def bowl(q):
    """Rolled one-piece drip tray. The bottom slopes into an open centre drain."""
    p=q.local((0.,0.,.336))
    rings=[]
    for w,d,r,y in ((.681,.155,.023,.6555),(.707,.186,.033,.659),
                      (.720,.205,.038,.671),(.727,.210,.039,.701),
                      (.725,.209,.039,.705),(.721,.205,.037,.7065),
                      (.691,.175,.027,.7065),(.685,.169,.024,.704),
                      (.683,.168,.024,.700),(.668,.156,.022,.698),
                      (.666,.153,.021,.685),(.657,.147,.019,.679)):
        ring=list(edge(w,d,r,7))
        rings.append([((x,y,z),.97 if y>.69 else .84) for x,z in ring+[ring[0]]])
    # Round throat below the removable grate. The underside meets the
    # same collar at a different height, with no false floor over the drain.
    def collar(y,r,k):
        return [((r*cos(j*tau/32),y,-r*sin(j*tau/32)),k) for j in range(33)]
    rings.extend((collar(.665,.031,.714),collar(.665,.020,.735),
                  collar(.663,.018,.633),collar(.649,.018,.559)))
    # Keep the normals independent on both sides of the rolled lip.
    for start,end in ((0,6),(5,10),(9,13),(12,16)):
        p.patch(rings[start:end],STEEL if start!=5 else POLISH,
                'metal' if start!=5 else 'chrome')
    p.patch([collar(.649,.018,.6),collar(.648,.022,.654),rings[0]],RIM,'metal')
    column(p,0.,.638,0.,.01795,.012,BLACK,'seal',32)
    lathe(p,[(.630,.016),(.637,.021),(.647,.021),(.650,.023),
             (.653,.023)],RIM,'metal',28)
    path(p,[(0.,.636,0.),(0.,.620,0.),(0.,.606,-.004),
            (0.,.596,-.014),(0.,.592,-.028),(0.,.592,-.103)],
         .0143,STEEL,'metal',18)
    disk(p,0.,.592,-.097,.026,.012,RIM,'metal',24)
    # Two triangular folded brackets sit below the shelf. Clearance for a
    # cup placed centrally under either outlet is kept free of obstructions.
    for s in (-1,1):
        r=p.local((s*.277,0.,0.))
        r.box(0.,.597,-.084,.045,.133,.019,RIM,'metal',bevel=.002)
        r.box(0.,.651,-.017,.042,.011,.148,RIM,'metal',bevel=.002)
        path(r,[(0.,.544,-.084),(0.,.552,-.068),
                (0.,.630,.033),(0.,.650,.044)],.008,STEEL,'metal',10)
        r.box(0.,.697,-.001,.010,.0045,.137,RIM,'metal',bevel=.001)
        # Rack edge pieces rest on the press-formed ledge.
        slab(p,0.,.700,s*.071,.661,.005,.012,RIM,'metal',r=.004,bevel=.001)
    for j in range(30):
        x=(j-14.5)*.0218
        slab(p,x,.7035,0.,.008,.005,.145 if 0<j<29 else .137,
             STEEL if j%2 else 0xC5D1D1,'metal',r=.003,bevel=.00085,sides=2)
    for x in (-.13,.13):
        # Concentric wire rests catch the light under each nozzle.
        path(p,[(x+.053*cos(a*tau/36),.707,.014+.053*sin(a*tau/36))
                for a in range(36)],.0021,POLISH,'chrome',8,True)


def faucet(q,hot,pilot):
    """Gland, shoulder, curved spout, removable aerator and sprung push lever."""
    c=HOT if hot else COLD
    disk(q,0.,.995,.268,.053,.008,BLACK,'seal',32)
    # Turn the fitting from the back wall out towards the user.
    m=q.tilt((0.,.995,.275),pi/2)
    lathe(m,[(.0,.052),(.005,.052),(.007,.050),(.010,.041),
             (.012,.038),(.016,.037),(.017,.028),(.023,.027)],
          POLISH,'chrome',36)
    disk(q,0.,.995,.297,.029,.009,STEEL,'metal',8)
    disk(q,0.,.995,.305,.025,.022,POLISH,'chrome',32)
    m=q.local((0.,.995,.313))
    neck=[(0.,0.,0.),(0.,0.,.011)]
    neck.extend((0.,.026*(cos(t)-1.),.011+.026*sin(t))
                for t in (j*pi/16 for j in range(1,9)))
    # The threaded end is concentric with the cup rest, at Z = .350 m.
    neck.extend(((0.,-.043,.037),(0.,-.057,.037)))
    path(m,neck,.0156,POLISH,'chrome',20)
    spout=q.local((0.,.919,.350))
    lathe(spout,[(.010,.0105),(.001,.0105),(.000,.0128),(.000,.0178),
                 (.002,.0197),(.016,.0197),(.018,.0172),(.021,.0172),
                 (.022,.0187),(.026,.0187),(.028,.0151)],POLISH,'chrome',32)
    column(spout,0.,.005,0.,.011,.009,BLACK,'seal',24)
    for j in range(-2,3):
        u=j*.0038
        v=(.01065**2-u**2)**.5
        q.pipe((u,.923,.350-v),(u,.923,.350+v),.00069,RIM,'metal',n=6)
    for j in range(12):
        t=spout.yaw((0.,0.,0.),j*tau/12)
        t.box(0.,.009,.0197,.0022,.010,.00098,STEEL,'metal',bevel=.00035)
    # A real wide paddle seats on the stem. Only the hot tap has a
    # sliding yellow lock with a distinct ribbed surface.
    column(q,0.,1.012,.313,.017,.024,STEEL,'metal',24)
    column(q,0.,1.025,.313,.023,.008,SHALE,'seal',24)
    slab(q,0.,1.040,.316,.049,.019,.047,c,'trim',r=.012,bevel=.003)
    q.pipe((-.027,1.042,.314),(.027,1.042,.314),.005,STEEL,'chrome',n=14)
    t=q.tilt((0.,1.050,.308),.104)
    slab(t,0.,0.,.036,.080,.021,.097,c,'trim',r=.016,bevel=.004,sides=6)
    leaf(t,0.,-.003,.085,.079,.029,.014,c,'trim',r=.009,bevel=.002)
    for j in range(-1,2):
        leaf(t,0.,-.003+j*.005,.092,.047,.0017,.0018,
             0x9C362D if hot else 0x205D89,'trim',r=.0007,bevel=.0003)
    if hot:
        slab(t,0.,.012,.024,.045,.006,.051,SHALE,'seal',r=.006,bevel=.001)
        slab(t,0.,.019,.031,.037,.011,.031,0xF4AF54,'trim',r=.005,bevel=.002)
        for j in (-1,0,1):
            t.box(0.,.025,.031+j*.007,.032,.0027,.0023,0xDE8841,'trim',bevel=.0004)
    leaf(q,0.,1.107,.272,.153,.047,.006,STEEL,'metal',r=.008,bevel=.001)
    mark(q,'hot' if hot else 'cold',0.,1.107,.27563,.132,.040)
    x=-.091 if hot else .091
    disk(q,x,1.107,.2698,.010,.004,SHALE,'seal',20)
    pilot(q,x,1.107,.2744,.013,.013,2 if hot else 1)


def fountain(pin,pilot,louvers):
    q=Frame()
    housing(q,pin,louvers)
    cups(q)
    # Recessed splash back inside a projecting enamel surround. Centre it
    # between the original 260 mm tap pitch and the 728 mm tray.
    leaf(q,0.,.907,.248,.746,.488,.015,SHALE,'seal',r=.042,bevel=.003,sides=7)
    leaf(q,0.,.907,.256,.735,.476,.016,SEA,'case',r=.037,bevel=.003,sides=7)
    leaf(q,0.,.911,.263,.691,.439,.010,STEEL,'metal',r=.029,bevel=.002,sides=6)
    leaf(q,0.,1.045,.267,.665,.178,.007,SHALE,'trim',r=.025,bevel=.0015,sides=7)
    # Water flow flutes are gently stamped into the steel below the taps.
    for j in range(-6,7):
        leaf(q,j*.043,.836,.268,.013,.179,.0035,0xA3B4B2,'metal',r=.006,bevel=.0014)
    for s in (-1,1):
        faucet(q.local((s*.130,0.,0.)),s<0,pilot)
        for y in (.764,1.087):
            pin(q,s*.350,y,.2641)
    mark(q,'safety',-.246,.991,.27113,.143,.0351)
    mark(q,'lock',-.246,1.025,.27114,.088,.0289)
    mark(q,'lamp',.254,.997,.2711,.083,.046)
    pilot(q,.306,.997,.2714,.011,.011,3)
    mark(q,'drip',.277,.555,.25364,.061,.042)
    mark(q,'crest',0.,.546,.25364,.245,.0524)
    bowl(q)
    return q
