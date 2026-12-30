"""River houses and the old bathhouse. True cut hip tiles, cappings and gutters."""
from math import sin, cos, pi, atan2, hypot
from model import Frame, tone, add, sub, mul, cross, dot
from rainworks import trough


def clip(poly, side, a, k):
    # In roof-plane coordinates width shrinks from a to the half ridge at -run.
    result=[]
    prev=poly[-1]
    s0=a+k*prev[2]-side*prev[0]
    for at in poly:
        s1=a+k*at[2]-side*at[0]
        if (s0<0)!=(s1<0):
            result.append(add(prev,mul(sub(at,prev),s0/(s0-s1))))
        if s1>=0:
            result.append(at)
        prev,s0=at,s1
    return result


def roof_cell(q, pts, half, k, col, shades):
    # Clip the actual profile rather than crossing the hip or capping every
    # small fragment in the same plane. The ridge hides sub-millimetre tips.
    for s in (-1,1):
        if not pts:
            return
        pts=clip(pts,s,half,k)
    if len(pts)<3:
        return
    for j in range(1,len(pts)-1):
        n=cross(sub(pts[j],pts[0]),sub(pts[j+1],pts[0]))
        if dot(n,n)>2.e-14:
            q.face([pts[0],pts[j],pts[j+1]],col,'clay',
                   shade=[shades[0],shades[min(3,j)],shades[min(3,j+1)]])


def kawara(q,a,top,run,roof,rich,field):
    """Pan, raised roll, drip lip and half-round nose over every free edge."""
    width=.272 if rich else .316
    cols, rows=round(a*2/width),round(run/(.254 if rich else .296))
    dx,dy=a*2/cols,run/rows
    k=(a-top)/run
    profile=((0,.038),(.087,.061),(.176,.053),(.296,.022),(.512,.011),(.771,.014),(1,.038))
    for j in range(rows):
        near=-j*dy+.011
        far=-(j+1)*dy-.003
        if j==rows-1:
            far=-run+.011
        for i in range(cols):
            x0=i*dx-a
            if x0>a+k*near or x0+dx<-a-k*near:
                continue
            c=tone(roof,.986+.071*sin(j*5.261+i*.772)+.044*cos(i*7.3+j*.184))
            for (u,h),(v,g) in zip(profile,profile[1:]):
                x,y=x0+u*dx,x0+v*dx
                roof_cell(field,[(x,h+.025,near),(y,g+.025,near),(y,g,far),(x,h,far)],
                          a,k,c,(1,1,.76,.76))
                roof_cell(q,[(x,h-.002,near),(y,g-.002,near),(y,g+.025,near),(x,h+.025,near)],
                          a,k,tone(c,.821),(.773,.773,1,1))
            if j==0:
                x=x0+dx*.098
                q.pipe((x,.025,-.046),(x,.025,.019),.057,c,'clay',n=10)
                q.pipe((x,.025,.018),(x,.025,.031),.043,tone(c,1.33),'clay',n=10)
                if rich:
                    q.pipe((x,.025,.03),(x,.025,.035),.026,tone(c,.756),'clay',n=9)
                    q.pipe((x,.025,.034),(x,.025,.042),.013,tone(c,1.394),'clay',n=8)


def coated(q,a,top,run,c,field):
    """Matte standing-seam steel. The continuous broad pans are enamelled."""
    span=[(-a,.012,0),(a,.012,0),(top,.012,-run)]
    if top:
        span.append((-top,.012,-run))
    field.face(span,c,'enamel')
    n=round(2*a/.403)
    for j in range(1,n):
        x=a*(j*2/n-1)
        reach=run*min(1,(a-abs(x))/(a-top))
        q.box(x,.032,-reach/2,.026,.044,reach+.028,tone(c,1.11),'enamel',bevel=.004)
        q.box(x,.053,-reach/2,.037,.013,reach+.021,tone(c,1.24),'enamel')
    q.box(0,.011,.003,a*2,.036,.027,tone(c,.91),'enamel',bevel=.004)


def yosemune(p,st,kind):
    """Keep the plan's four slopes, 1.56 m rise, hip and ridge endpoints."""
    w,d,h=st['width'],st['depth'],st['height']
    rich=kind=='Sento'
    tiled=kind!=8
    a,b=w/2+.521,d/2+.491
    ridge,rise=a*.366,1.56
    c,trim,wood,roof=st['frame'],st['trim'],st['wood'],st['roof']
    mat='clay' if tiled else 'enamel'
    m=p.local((0,h,-d/2))
    field={}
    m.box(0,-.079,0,2*a-.076,.149,2*b-.062,tone(wood,.876),'wood')
    for s in (-1,1):
        for side in (False,True):
            if side:
                q=m.yaw((s*a,0,0),s*pi/2)
                half,top,inset=b,0,a-ridge
            else:
                q=m.yaw((0,0,s*b),0 if s>0 else pi)
                half,top,inset=a,ridge,b
            run=hypot(inset,rise)
            pitch=q.tilt((0,0,0),atan2(rise,inset))
            if tiled:
                # The dark bedding closes the valleys below the ridge rolls.
                bed=[(-half,0,0),(half,0,0),(top,0,-run)]
                if top:
                    bed.append((-top,0,-run))
                pitch.face(bed,tone(roof,.46),'slate')
                # Only the broad clay pans carry the satin glaze. Keep the
                # rolled noses, edge lips and ridge cappings polished.
                glaze=pitch if rich else Frame(field,pitch.at,pitch.x,pitch.y,pitch.z)
                kawara(pitch,half,top,run,roof,rich,glaze)
            else:
                steel=Frame(field,pitch.at,pitch.x,pitch.y,pitch.z)
                coated(pitch,half,top,run,roof,steel)
            # The thin eave tips end in two recessed timber returns. Keep the
            # gutter aligned to the sleeve on the 501 mm offset rain head.
            length=2*half+(-.174 if side else .014)
            q.box(0,-.078,-.031,length,.147,.104,c,'wood',bevel=.007)
            q.box(0,-.148,-.056,length-.008,.067,.137,tone(c,.83),'wood',bevel=.005)
            q.box(0,-.017,.018,length+.024,.043,.031,tone(roof,1.51),mat,bevel=.004)
            for j in range(3):
                q.box(0,-.161,-.177-j*.128,length-.797,.017,.121,
                      tone(wood,.916+.037*j),'wood',grain='x')
            count=round((2*half-1.312)/(.314 if rich else .431))
            for j in range(count+1):
                x=(j/count-.5)*(2*half-1.312)
                q.box(x,-.201,-.332,.065,.073,.522,tone(wood,.854+.103*cos(j)),
                      'wood',grain='z',bevel=.006)
                q.box(x,-.2,-.064,.071,.081,.026,tone(c,1.253),'wood',bevel=.004)
            if side:
                trough(q.local((0,-.105,-.089)),2*half-.062,st)
            else:
                q.box(0,-.135,.007,length-.003,.034,.041,trim,bevel=.004)
        for t in (-1,1):
            start=(s*a,.054 if tiled else .025,t*b)
            end=(s*ridge,rise+.056 if tiled else rise+.031,0)
            along=sub(end,start)
            r=.094 if tiled else .061
            q=m.local((0,0,0))
            q.pipe(start,end,r,roof,mat,n=12)
            for j in range(17 if tiled else 7):
                u=(j+.144)/(17 if tiled else 7)
                q.pipe(add(start,mul(along,u)),add(start,mul(along,u+.007)),r+.008,
                       tone(roof,1.19),mat,n=12)
            q.pipe(start,add(start,mul(along,-.007)),r*.731,tone(roof,1.295),mat,n=12)
    if field:
        key='clay' if tiled else 'enamel'
        assert len(field)==1
        p.batches['roof_tile' if tiled else 'roof_steel']=field[key]
    y=rise+(.181 if rich else .103 if tiled else .041)
    if tiled:
        m.box(0,rise-.003,0,2*ridge+.15,.078,.194,tone(roof,.69),'slate',bevel=.005)
        for k in range(3 if rich else 1):
            m.box(0,rise+.056+k*.051,0,2*ridge+.18,.044,.238-.014*k,
                  tone(roof,.84+.138*k),'clay',bevel=.007)
    m.pipe((-ridge-.182,y,0),(ridge+.182,y,0),.113 if rich else .092,roof,mat,n=16)
    n=round(2*ridge/(.269 if tiled else .547))
    for j in range(n+1):
        x=(j/n-.5)*(2*ridge+.287)
        m.pipe((x-.019,y,0),(x+.019,y,0),.124 if rich else .099,tone(roof,1.21),mat,n=12)
    for s in (-1,1):
        end=m.yaw((s*(ridge+.184),y,0),s*pi/2)
        end.pipe((0,0,-.082),(0,0,.023),.164 if rich else .108,roof,mat,n=16)
        end.pipe((0,0,.022),(0,0,.042),.123 if rich else .083,tone(roof,1.34),mat,n=16)
        if rich:
            end.pipe((0,0,.038),(0,0,.056),.083,tone(roof,.811),mat,n=12)
            end.pipe((0,0,.052),(0,0,.067),.046,0xA58451,'satin',n=10)
