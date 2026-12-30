"""Entry sequence: shoe banks, folded umbrellas and vitreous washstands."""
from math import sin, cos, pi
from workshop import top, tube, laminate, rivet, tone


def shoe(p,c):
    # Short canvas gym shoe. A raised heel, tape across the instep and
    # exposed sole distinguish the pairs in the open locker cells.
    laminate(p,0,.009,0,.107,.018,.24,.049,0xeee4cb,'rubber',.004,4)
    laminate(p,0,.019,0,.106,.006,.238,.048,c,'rubber',.001,4)
    sections=[(-.116,.036,.084),(-.092,.051,.096),(-.041,.052,.088),
              (.012,.051,.079),(.059,.052,.061),(.098,.047,.05),(.118,.025,.037)]
    grid=[]
    for z,w,h in sections:
        grid.append([((w*cos(pi*j/9),.02+(h-.02)*sin(pi*j/9)**.63,z),1-.24*abs(cos(pi*j/9)))
                     for j in range(10)])
    p.patch(grid,0xece1c8,'fabric')
    for row in (grid[0],grid[-1]):
        pts=[pt for pt,_ in row]
        p.face(pts[::-1] if row is grid[0] else pts,0xe6dbc4,'fabric')
    for z,clr in ((-.079,0x465152),(.026,c)):
        if z<0:
            laminate(p,0,.088,z,.068,.015,.072,.029,clr,'rubber',.003,4)
        else:
            p.patch([[((.052*cos(pi*j/10),.028+.05*sin(pi*j/10),z0),1)
                      for j in range(11)] for z0 in (z-.016,z+.016)],clr,'fabric')


def lockers(p,v):
    bank=(0x748d88,0x778f88)[v]
    p.box(0,.925,-.193,2.432,1.819,.053,bank,'enamel',bevel=.006)
    p.box(0,.039,.024,2.397,.078,.415,0x52605f,'rubber',bevel=.006)
    for j in range(7):
        x=(j-3)*.391
        p.box(x,.936,.029,.013,1.804,.414,bank,'enamel',bevel=.002)
    for s in (-1,1):
        p.box(1.196*s,.933,0,.044,1.82,.449,bank,'enamel',bevel=.006)
    for k in range(5):
        p.box(0,.055+.432*k,.026,2.371,.022,.438,bank,'enamel',bevel=.003)
    laminate(p,0,1.859,0,2.452,.057,.506,.021,0x83a59d,'enamel',.004)
    p.box(0,1.817,0,2.415,.036,.45,bank,'enamel',bevel=.004)
    from printing import print_card
    for t in (-1,1):
        end=p.yaw((1.219*t,0,0),t*pi/2)
        end.box(0,1.549,.009,.391,.146,.021,0x395f5b,'enamel',bevel=.003)
        print_card(end,0,1.55,.021,.362,.076,(9,5,659,127))
        for j in range(5):
            end.box(0,.24+j*.023,.004,.217,.011,.011,0x536860,'enamel',bevel=.003)
    for j in range(6):
        for k in range(4):
            x=(j-2.5)*.391
            y=.271+.432*k
            cell=p.local((x,y,0))
            if (j+2*k)%7==1:
                for s in (-1,1):
                    f=cell.yaw((.071*s,-.204,.065+s*.013),s*.038)
                    shoe(f,(0x4b777c,0x55759a,0x975557)[(j+k+v)%3])
                cell.box(0,-.196,.239,.368,.019,.027,0x95a7a0,'enamel',bevel=.004)
                continue
            c=(0xb7cdc2,0xc0d2c7,0xc3d3c9,0xc2d7cf)[(j+k+v)%4]
            cell.box(0,0,.245,.376,.413,.038,c,'enamel',bevel=.005)
            for t in range(3):
                h=.09+.023*t
                cell.box(0,h,.265,.181,.008,.003,0x586f6e,'rubber',bevel=.001)
                cell.box(0,h+.007,.265,.187,.009,.007,tone(c,1.071),'enamel',bevel=.002)
            cell.box(.126,.019,.266,.057,.092,.009,0x788e8a,'enamel',bevel=.004)
            cell.box(.126,.019,.271,.038,.071,.004,0x394b4b,'rubber')
            cell.box(.138,.019,.275,.01,.072,.009,0x8da49a,'metal',bevel=.002)
            for t in (-1,1):
                cell.box(-.185,.121*t,.264,.013,.051,.009,0x9caea4,'metal',bevel=.002)
            # A removable cream name card with class colour tab.
            cell.box(-.091,-.099,.266,.123,.052,.004,0x65817e,'enamel',bevel=.001)
            cell.box(-.091,-.099,.27,.113,.042,.004,0xf4e9cf,'paper')
            cell.box(-.139,-.099,.273,.015,.042,.002,
                     (0x396265,0xcb9366,0x526d88)[v%3],'enamel')
            for i in range(3+(j%2)):
                cell.box(-.117+i*.016,-.099,.273,.009,.014-.002*((i+j)%3),.002,0x506569,'print')
            tube(cell,[(.121,-.076,.263),(.121,-.076,.273)],.0125,0xc4b27c,'brass',10)
            cell.box(.121,-.076,.274,.003,.011,.003,0x514430,'print')


def umbrellas(p,v):
    for s in (-1,1):
        for q in (-1,1):
            x,z=.405*s,.151*q
            tube(p,[(x,.012,z),(x,.574,z)],.014,0x314750,'enamel')
            tube(p,[(x,.0,z),(x,.032,z)],.018,0x263d44,'rubber')
        for k in (0,1,2):
            p.box(0,.073+k*.244,.151*s,.83,.025,.021,0x385557,'enamel',bevel=.003)
        p.box(.404*s,.562,0,.028,.026,.308,0x445f5f,'enamel',bevel=.003)
        p.box(.404*s,.293,0,.029,.02,.308,0x445f5f,'enamel',bevel=.003)
    laminate(p,0,.052,0,.821,.036,.308,.023,0x2d4747,'rubber',.004)
    for j in range(6):
        f=p.tilt((-.337+j*.134,.0,.026*sin(3*j)),.043*sin(2*j+v))
        c=(0x4b9188,0x2f455e,0xb26a59,0x759a91,0x506d76,0x37465c)[(j+3*v)%6]
        tube(f,[(0,.055,0),(0,.795,0)],.008,0x657472,'metal',8)
        grid=[]
        for k in range(8):
            row=[]
            for i in range(21):
                a=pi*i/10+k*.141
                r=(.019+.0063*k)*(1-.11*(i%2))
                row.append(((r*cos(a),.092+.078*k+.003*(i%2),-r*sin(a)),1-.255*(i%2)))
            grid.append(row)
        f.patch(grid,c,'fabric')
        tube(f,[(0,.377,0),(0,.402,0)],.043,tone(c,.744),'fabric')
        path=[(.044-.044*cos(pi*k/14),.791+.054*sin(pi*k/14),0) for k in range(15)]
        tube(f,path,.012,0x9a683f,'trim',9)
        if j<5:
            p.box(-.27+.134*j,.553,0,.011,.014,.287,0x728480,'metal')


def bowl(p,x):
    # The lip, depressed bowl and waste are a continuous sanitaryware section.
    # The outside corners land exactly on the adjacent filler strips.
    levels=[(.451,.221,.666,.005,.73),(.451,.221,.836,.005,.94),(.438,.214,.851,.008,1),
            (.391,.19,.851,.043,1.01),(.37,.171,.844,.051,.96),(.362,.164,.827,.052,.93),
            (.321,.132,.738,.069,.81),(.299,.117,.722,.07,.86),(.061,.047,.704,.046,.68)]
    prev=None
    for w,d,y,r,shade in levels:
        row=[]
        for j,(sx,sz) in enumerate(((1,-1),(-1,-1),(-1,1),(1,1))):
            for k in range(6):
                a=-(j+k/5)*pi*.5
                row.append((x+sx*(w-r)+r*cos(a),y,sz*(d-r)+r*sin(a)))
        if prev is None:
            p.face(row[::-1],0xb0bda8,'ceramic')
        else:
            for j in range(len(row)):
                p.face([prev[j-1],prev[j],row[j],row[j-1]],0xe1e8da,'ceramic',
                       shade=[t,t,shade,shade])
        prev=row
        t=shade
    p.face(prev,0xb6c2b8,'ceramic')
    tube(p,[(x,.7,0),(x,.7055,0)],.043,0x9da8a9,'metal',20)
    tube(p,[(x,.705,0),(x,.706,0)],.026,0x4e5d59,'rubber',20)
    for k in range(5):
        p.yaw((x,.707,0),k*pi/5).box(0,0,0,.002,.001,.049,0xb7bcbb,'metal')


def drinking(p,v):
    for j in range(3):
        x=(j-1)*.902
        bowl(p,x)
        for height,r,color in ((.852,.042,0xc8c8c0),(.941,.026,0xb9c6c0)):
            tube(p,[(x,height-.015,-.185),(x,height+.012,-.185)],r,color,'metal',16)
        tube(p,[(x,.829,-.185),(x,1.023,-.185)],.019,0xc5cece,'metal',16)
        curve=[(x,1.019+.124*sin(pi*k/18),-.064-.121*cos(pi*k/18)) for k in range(19)]
        tube(p,curve,.016,0xc3cdcb,'metal',16)
        tube(p,[(x,1.013,.057),(x,1.043,.057)],.019,0x919d9b,'metal')
        tube(p,[(x,1.009,.057),(x,1.013,.057)],.015,0x4c5853,'rubber')
        tube(p,[(x-.074,.968,-.185),(x+.074,.968,-.185)],.013,0xc8c8bd,'metal')
        for s in (-1,1):
            tube(p,[(x+s*.055,.951,-.185),(x+s*.055,.99,-.185)],.017,0xaebcba,'metal')
            tube(p,[(x+s*.055,.99,-.185),(x+s*.055,.993,-.185)],.014,
                 0x6aacc2 if s>0 else 0xb8775c,'enamel')
        tube(p,[(x,.689,0),(x,.289,0),(x,.248,-.016),(x,.219,-.061),
                (x,.212,-.109),(x,.212,-.331)],.028,0x97a09c,'metal',14)
        for h,r in ((.639,.054),(.391,.039),(.315,.044)):
            tube(p,[(x,h,0),(x,h+.042,0)],r,0xadb8b7,'metal')
    for s in (-1,1):
        p.box(1.421*s,.753,0,.138,.179,.433,0xe3e7d6,'ceramic',bevel=.009)
        p.box(s*.969,.591,-.165,.055,.181,.059,0x889a93,'enamel',bevel=.004)
        tube(p,[(s*.969,.468,-.203),(s*.969,.652,.133)],.017,0x859d99,'metal',10)
    p.box(0,.886,-.208,2.982,.097,.026,0xdbe3d3,'ceramic',bevel=.005)
    p.box(0,.79,.222,2.935,.015,.004,0x82a5a0,'ceramic')
