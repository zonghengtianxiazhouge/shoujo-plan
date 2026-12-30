"""庭院补植，青庭 2026-12。原镇位置、碰撞、附着物、种植密度不改。
在工程根目录执行 python -B tools/town-art/commute/nature/garden_patch.py
读取原镇 plan.json、town.glb、已建成的庭院和校区及 ultra-woodland.glb。
仅生成独立的 ultra-shiori-garden.glb 和 ultra-library-garden.glb。
所有贴图直接取自本工程 woodland 原作，逐字节复用，不引入外部资产。
诗织后窗组包含 2 株树、5 处绣球篱（29 朵）、4 丛麦冬和原位 3 盆绣球（12 朵）。
栏杆上两只长花槽及其支架由 interiors/housewares.py 整体维护，避免重复生成。
图书馆窗外组包含 5 株树和 10 处绣球篱（72 朵）。保留天光采样的窗外通透度。
运行同目录的 garden_patch_verify.py 核对贴图复用、三角形、位置、净空和客户端替换表。
"""
import os

if __name__=='__main__':
    for key in ('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','OPENCV_FOR_THREADS_NUM'):
        os.environ[key] = '1'
    if os.name=='nt':
        import ctypes
        ctypes.windll.kernel32.SetPriorityClass(ctypes.c_void_p(-1),0x40)

from copy import deepcopy
from math import pi, sin, cos
from pathlib import Path

import cv2
import numpy as np

from bankside_land import DATA, Assembly, objects, original, plan, rotate
from build import Forest
from mesh import Batch, Frame, Y, box, turn
from nature.gltf import Geometry, ORIGIN, local, transform, unit
from nature.herbage import sickle
from nature.hydrangea import floret
from nature.soil import mix
from fronts import Petals, publish
from herbs import runners, sedge
from lawns import strong_blades, ribbed, plantain
from trees import Limbs, Tree, UP, PHI, direction, grid, frill
from terrain import finish


class Bed:
    """Coordinates u,v in the hedge frame. +v faces the house or the school."""
    def __init__(self, school):
        self.school = school
        if school:
            self.name = 'Library'
            self.centre = np.array([26.725,-117.819])
            self.yaw = 0.
            self.bounds = (-11.62,11.58,-3.03,5.721)
            self.half = 9.244
        else:
            self.name = 'Shiori'
            self.centre = np.array([-234.78513,-175.13864])
            self.yaw = .08609
            self.bounds = (-6.88,6.86,-5.606,1.645)
            self.half = 4.859
        self.rot = rotate(self.yaw)
        self.origin = local(*self.centre)
        self.xaxis = direction(self.yaw)
        self.zaxis = direction(self.yaw-.5*pi)
        self.out = DATA/('ultra-'+self.name.lower()+'-garden.glb')
        self.hedges, self.trees, self.flowers, self.grasses, self.pots = [],[],[],[],[]
        self.potflowers = []
        for n,x,y,z,a in plan()['items']:
            if not (self.centre[0]-11.<x<self.centre[0]+11. and abs(z-self.centre[1])<4.):
                continue
            u,v = (np.array([x,z])-self.centre)@self.rot.T
            row = (n,x,y,z,a,u,v)
            if n in ('tree1','tree3') and y==0. and abs(u)<self.half:
                if abs(v-(1.802 if school else -2.4))<.6:
                    self.trees.append(row)
            if abs(u)>self.half+.01:
                continue
            if n.startswith('hedge') and abs(v)<.001 and y==0.:
                self.hedges.append(row)
            if n.startswith('hydrangea') and abs(v)<.28 and .77<y<1.:
                self.flowers.append(row)
            if not school:
                if n=='meadow2' and abs(v-.523)<.002 and y==0.:
                    self.grasses.append(row)
                if n in ('pot1','pot2','pot3') and abs(v-1.472)<.002 and y==.074:
                    self.pots.append(row)
                if n in ('hydrangea1','hydrangea2','hydrangea3') and .54<y<.70 and 1.02<u<2.29 and 1.31<v<1.63:
                    self.potflowers.append(row)
        self.trees.sort(key=lambda t:t[-2])
        self.hedges.sort(key=lambda t:t[-2])
        self.pots.sort(key=lambda t:t[0])
        actual = tuple(map(len,(self.trees,self.hedges,self.flowers,self.grasses,self.pots)))
        assert actual==((5,10,72,0,0) if school else (2,5,29,4,3)),actual
        assert len(self.potflowers)==4*len(self.pots)
        for n,x,y,z,a,u,v in self.pots:
            heads = [(i,s,t) for i,_,_,_,_,s,t in self.potflowers if i[-1]==n[-1]]
            assert len(heads)==4 and all(np.hypot(s-u,t-v)<.155 for _,s,t in heads)
        self.rng = np.random.default_rng(41427 if school else 78243)

    def point(self,u,v,y=0.):
        return self.origin+self.xaxis*u+self.zaxis*v+UP*y

    def grade(self,u,v):
        l,r,b,t = self.bounds
        margin = np.minimum.reduce([u-l,r-u,v-b,t-v])
        w = np.sin(2.37*u+.87*v)*np.cos(2.67*v-1.017*u)
        q = np.sin(u*6.39-2.198*v)*np.cos(3.81*v+5.26*u)
        waviness = .063*w+.039*q
        distance = np.minimum.reduce([np.hypot(u-x,v-z) for *_,x,z in self.trees])
        root = 1.-mix((distance-.286+waviness)/.661)
        shade = 1.-mix((distance-.51+.22*w)/2.48)
        edge = np.hypot(np.maximum(abs(u)-self.half+.36,0.),v)
        soil = 1.-mix((edge-.225-waviness)/.387)
        ridge = 1.-mix((edge-.096-.5*waviness)/.521)
        breadth = np.maximum(1.-mix((edge-.964-.3*w)/2.8),
                             1.-mix((distance-1.679-.31*q)/2.773))
        alpha = mix((margin-.009)/.574)*mix(breadth)
        # GreenGround is -18 mm. Do not raise a walking strip. Shape only
        # the collars of existing trunk and hedge collision boxes.
        y = -.0133+alpha*(.005+.0028*w+.0022*q+.052*ridge+.021*root)
        tint = [.187,.314,.121]+np.outer(w,[.043,.036,-.014])
        tint *= (1.+.104*q-.223*shade)[:,None]
        dry = np.maximum(.935*root,soil)
        loam = np.array([.234,.149,.084])*(.915+.092*q+.052*w)[:,None]
        tint += (loam-tint)*dry[:,None]
        return y,alpha,tint,w,q,distance,edge,shade

    def surface(self,asset,mat):
        l,r,b,t = self.bounds
        u,v = np.meshgrid(np.linspace(l,r,1+round((r-l)/.091)),
                          np.linspace(b,t,1+round((t-b)/.091)))
        faces = grid(*u.shape)[:,::-1]
        u,v = u.ravel(),v.ravel()
        y,a,c,w,q,d,e,shade = self.grade(u,v)
        keep = a[faces].max(1)>.007
        ids,idx = np.unique(faces[keep],return_inverse=True)
        xy = np.column_stack([u,v])@self.rot+self.centre
        p = np.column_stack([xy[:,0]-ORIGIN[0],ORIGIN[2]-xy[:,1],y])
        uv = np.column_stack([u*.835+v*.552,-v*.835+u*.552])/2.36
        uv += np.column_stack((.025*w,.021*q))
        colour = np.column_stack([c,a*(.891+.048*q)])
        asset.mesh(self.name+'Earth',mat,p[ids],idx.reshape(-1,3),colour[ids],uv[ids])

    def survey(self):
        # Ignore only GreenGround at -18 mm. This is the actual Y-up slab
        # boundary, not a rectangle inferred from a house or campus centre.
        l,r,b,t = self.bounds
        first = self.centre
        base = np.array([first[0],0.,first[1]])
        rot = np.eye(3)
        rot[np.ix_([0,2],[0,2])] = self.rot.T
        sources = (['ultra-campus','ultra-classroom'] if self.school else
                   ['ultra-home','ultra-yards','ultra-dooryard','ultra-lawns',
                    'commute-roads','commute-courts'])
        for source in ['ultra-paving']+sources:
            model = Assembly(DATA/(source+'.glb'))
            for name,copies,p,faces in objects(model,'local'):
                if name=='GreenGround':
                    assert abs(float(p[:,1].max())+.018)<1e-6
                    continue
                if len(copies)>1:
                    radius = np.linalg.norm(p[:,[0,2]],axis=1).max()+.37
                    u,y,v = ((copies[:,:,3]-base)@rot).T
                    copies = copies[(u>l-radius)&(u<r+radius)&(v>b-radius)&(v<t+radius)]
                for m in copies:
                    q = (p@m[:,:3].T+m[:,3]-base)@rot
                    x,y,z = q.T
                    if (x.max()<=l or x.min()>=r or z.max()<=b or z.min()>=t or
                            y.min()>.256 or y.max()<-.052):
                        continue
                    x,y,z = q[faces].transpose(2,0,1)
                    overlap = ((x.min(1)<r)&(x.max(1)>l)&(z.min(1)<t)&(z.max(1)>b)&
                               (y.min(1)<.256)&(y.max(1)>-.052))
                    assert not overlap.any(),(source,name,int(overlap.sum()))
            del model
        if self.school:
            assert b-(-122.42+117.819)>1.5
        else:
            for name,x,y,z,a,u,v in self.pots:
                p = original(name)['p']
                assert abs(float(p[:,1].min()))<1e-6 and y==.074
                bottom = p[p[:,1]<.007][:,[0,2]]@rotate(a-self.yaw)
                assert np.abs(bottom).max()<.207,(name,bottom.min(0),bottom.max(0))
            for n,x,y,z,a in plan()['items']:
                if n.startswith('wire_'):
                    p = original(n)['p']
                    u,v = ((p[:,[0,2]]-self.centre)@self.rot.T).T
                    assert not ((abs(u)<9)&(abs(v+2.)<5.)).any(),n


def materials(asset,school):
    source = Assembly(DATA/'ultra-woodland.glb')
    names = ('WoodlandBark','WoodlandBroadleaf','WoodlandEarthMat','Lawn blades','Hydrangea petals')
    mats = {k:finish(asset,source,k,k) for k in names}
    if not school:
        mats['Ceramic'] = finish(asset,source,'WoodlandCeramic','ShioriCeramic')
        glaze = asset.doc['materials'][mats['Ceramic']]
        glaze['normalTexture']['scale'] = .27
        glaze['pbrMetallicRoughness']['roughnessFactor'] = .629
        soil = deepcopy(asset.doc['materials'][mats['WoodlandBark']])
        soil.update(name='ShioriCompost')
        soil['normalTexture']['scale'] = .89
        mats['Soil'] = asset.add('materials',soil)
        board = deepcopy(asset.doc['materials'][mats['WoodlandBark']])
        board.update(name='GardenRiser')
        board['normalTexture']['scale'] = .34
        mats['Riser'] = asset.add('materials',board)
    return mats

class WindowTree(Tree):
    """Vary lower bough height and upper density explicitly along the row."""
    def pipe(self,line,radii,sides,tone=1.,rough=.068):
        # Buttress roots previously started with an exposed flat rim just
        # below the first fork. Sink the basal ring, continue up the trunk
        # tangentially and soften the bend before it re-enters the ground.
        if len(line)==4 and sides==8 and line[0][2]<.35 and line[3][2]<0.:
            foot,fold,elbow,end = line
            hidden = .372*foot+.628*self.line[2]+UP*.084
            knee = .28*foot+.72*fold
            offset = (fold-foot)*.118
            line = (hidden,foot,knee-offset,fold,.514*fold+.486*elbow+UP*.013,elbow,end)
            r,s,t,u = radii
            radii = [r*.737,r*.933,s*1.07,s,.561*s+.439*t,t,u]
            tone = [.887,.928,.874]
            sides = 12
        super().pipe(line,radii,sides,tone,rough)

    def flush(self,p,angle,n,scale,level,high=False):
        super().flush(p,angle,n,scale,level,high)
        # Small half-open sprays soften the isolated outer forks but leave
        # clear spaces between the candelabra, particularly at desk height.
        if n!=5 or self.r.random()>.43:
            return
        a = angle+self.r.uniform(-.86,.75)
        d = direction(a)
        reach = scale*self.r.uniform(.46,.77)
        tip = p+reach*d+UP*(.166 if high else -.098)
        elbow = .56*p+.44*tip+UP*.044
        self.pipe((p,elbow,tip),(.010,.006,.0026),5,.887)
        for j in range(3):
            k = j-1
            size = scale*self.r.uniform(.383,.679)
            frill(self.shoots,tip,a+k*.973,size,size*.839,self.r.uniform(-.231,.575),
                  self.r.uniform(.39,.77),self.r.uniform(-.83,.82),self.colour(level+.115),
                  self.r.randrange(3),self.r.uniform(-.31,.31))

    def train(self,site,angle,index):
        # Asymmetric leaders rise in sequence in front of the library. Avoid
        # a single solid tree wall and keep the underside over head height.
        if site.school:
            lo = (2.53,3.36,2.82,3.65,2.73)[index]
            top = (8.16,7.48,8.48,7.85,8.31)[index]
            sx = (.807,.623,.727,.587,.774)[index]
            sz = (.89,.903,.843,.915,.829)[index]
            shift = (-.44,-.64,.498,-.368,.613)[index]
        else:
            lo, top, sx, sz, shift = ((2.618,8.42,.936,.865,-.21),
                                      (2.764,7.469,.917,.812,.463))[index]
        delta = angle-site.yaw
        basis = np.array([[cos(delta),-sin(delta)],[-sin(delta),-cos(delta)]])
        h0 = self.shoots.p[0][:,2].min()
        h1 = max(self.shoots.p[0][:,2].max(),self.branches.p[0][:,2].max())
        _,_,_,_,_,cx,cz = site.trees[index]
        for g in (self.branches,self.shoots):
            p = g.p[0]
            u,v = (p[:,:2]@basis).T
            y = p[:,2]
            f = mix((y-.614)/max(h0-.614,.1))
            layer = np.clip((y-h0)/(h1-h0),0.,1.)
            h = y+f*(lo+(y-h0)*(top-lo)/(h1-h0)-y)
            u += f*((sx-1.)*u+shift*(.25+.75*layer)+.176*np.sin(1.074*h+index))
            v += f*((sz-1.)*v+.201*np.sin(.825*h+index*1.581))
            if not site.school:
                # Shape connected limb centres and leaf tips together, away
                # from the deep eave, gutter and laundry rail. No hard clips.
                flex = np.maximum(.0,v+cz-.277)
                v -= flex-.83*np.tanh(flex/.83)
                assert max(v+cz)<1.125
            p[:,:2] = np.column_stack((u,v))@basis.T
            p[:,2] = h
        # Gradual lightening of fresh outer leaves. Keep pigment independent
        # of the solar angle, which is evaluated at runtime.
        c = np.vstack(self.shoots.c)
        h = self.shoots.p[0][:,2]
        grad = mix((h-2.34)/5.79)
        tone = np.array([1.119,1.081,.95]) if index%2==0 else np.array([1.014,1.064,1.047])
        c *= tone*(.99+.117*grad[:,None])
        self.shoots.c = [c]


def trees(asset,mats,site):
    for j,(n,x,y,z,a,u,v) in enumerate(site.trees):
        tree = WindowTree(8+int(n[-1]),j+(7 if site.school else 14))
        tree.train(site,a,j)
        suffix = '' if j==0 else str(j)
        copies = [transform(local(x,z),a)]
        asset.mesh(site.name+'Tree'+suffix,mats['WoodlandBark'],*tree.branches.points(),instances=copies)
        tree.shoots.emit(asset,site.name+'Canopy'+suffix,mats['WoodlandBroadleaf'],copies,tilt=.314)


def pot_bench(asset,site,material):
    """Bridge the 92 mm from original pot sockets down to GreenGround."""
    f = Frame((0.,0.,0.))
    b = Batch('GardenRiser',maps=True)
    # A narrow cedar stand at the height of the old verandah. Three slats
    # let rain clear the wood. Short transverse feet sink into green ground.
    for v in (-.145,0.,.145):
        box(b,f,'d6a379',(0.,.059,v),(1.478,.030,.141),.0038)
    for x in (-.629,.0,.629):
        box(b,f,'b98862',(x,.011,0.),(.069,.066,.405),.0038)
    for x in (-.629,.629):
        for v in (-.145,0.,.145):
            # Peg end, flush with the stand, not underneath a pot foot.
            if abs(x)+abs(v)>.731:
                box(b,f,'82624f',(x,.0732,v),(.013,.0026,.013),.001)
    # Run the grain parallel to the slats.
    b.v = [(*q[:6],q[0]/1.32,1.-(q[2]+.424*q[1])/.518,*q[8:]) for q in b.v]
    place = transform(site.point(1.639,1.472),site.yaw)
    publish(asset,b,'ShioriRiser',material,[place])


def containers(asset,mats,site):
    """Three thrown vessels on separate saucers, sitting on the slats at 74 mm.
    The pot itself turns on the plan axis, independent of the attached heads.
    """
    colours = (('8dada6','557f77','d8d7b6'),('c28261','9a5944','efe3c2'),
               ('dee1d5','98aaa3','668d88'))
    rng = np.random.default_rng(371962)
    for n,x,y,z,a,_,_ in site.pots:
        j = int(n[-1])-1
        b,soil = Batch('ceramic',maps=True),Batch('soil',maps=True)
        glaze,dark,line = colours[j]
        # The rim overhangs the outer lip. A narrow drain space between
        # the foot and saucer catches a different highlight on either side.
        turn(b,(0.,0.,0.),Y,[(0.,.136),(.003,.152),(.011,.162),(.032,.173),
             (.037,.172),(.039,.168),(.039,.161),(.036,.158),(.015,.151),
             (.012,.148)],dark,56,tex=.464)
        belly = [.157,.151,.164][j]
        upper = [.183,.176,.182][j]
        turn(b,(0.,0.,0.),Y,[
            (.012,.112,dark),(.016,.123,dark),(.026,.124,dark),
            (.033,.121),(.037,.126),(.046,.132),(.064,.138),
            (.113,belly),(.142,belly+.006),(.181,upper-.011),(.184,upper-.01,line),
            (.190,upper-.008),(.193,upper-.007),(.197,upper-.007,dark),
            (.2,upper-.006),(.206,upper-.004),(.217,upper-.003),
            (.22,upper-.004),(.224,upper+.003),(.228,upper+.007),
            (.244,upper+.007),(.248,upper+.004),(.25,upper-.001),
            (.25,upper-.010),(.247,upper-.014),(.243,upper-.016,dark),
            (.213,upper-.022,dark)],glaze,56,tex=.447)
        # The bed has a shallow crown. Sink each tuff chip by a few mm.
        turn(soil,(0.,0.,0.),Y,[(.219,upper-.021),(.227,upper-.019),(.231,.102),(.235,.046)],
             '896243',44,tex=.224)
        for k in range(52):
            theta = PHI*k
            r = np.sqrt((k+1)/54)*.144
            h = .233-.006*r/.145
            width = rng.uniform(.0036,.0115)
            tall = rng.uniform(.0026,.0084)
            col = rng.choice(['876a4d','6a4d36','b59a71','97856e','a7754d'])
            turn(soil,(r*cos(theta),h,r*sin(theta)),Y,
                 [(-.004,width*.87),(0.,width),(tall,.49*width)],col,
                 5,start=theta,tex=.17)
        place = transform(local(x,z)+UP*y,a)
        publish(asset,b,'ShioriPot'+str(j),mats['Ceramic'],[place])
        publish(asset,soil,'ShioriPotSoil'+str(j),mats['Soil'],[place])


def pot_growth(asset,mats,site,variants):
    """Grow stems to each of the twelve surveyed attachment points."""
    rng = np.random.default_rng(8271643)
    shoots,leaves = Limbs(),Geometry()
    for n,x,y,z,*_ in site.pots:
        j = int(n[-1])-1
        soil = local(x,z)+UP*(y+.229)
        tone = np.array([[.085,.216,.117],[.129,.239,.086],[.092,.233,.088]])[j]
        for i,(_,px,h,pz,yaw,_,_) in enumerate(q for q in site.potflowers if q[0][-1]==n[-1]):
            root = soil + direction(yaw)*.039-UP*.014
            origin = local(px,pz)+UP*h
            scale = rng.uniform(.734,.832)
            end = origin-UP*(.065*scale)
            variants.setdefault((j+1,i%2),[]).append(transform(origin,yaw,scale))
            t = np.linspace(0.,1.,9)[:,None]
            path = root+t*(end-root)+t*(1.-t)*(direction(yaw+.823)*.114+UP*.064)
            shoots.pipe(path,np.linspace(.0071,.0028,len(path)),7,[.518,.703,.377],i*.211)
            for k in (2,4,6):
                for side in (-1,1):
                    a = yaw+(k-2)*.782+side*1.521
                    d = direction(a)
                    start = path[k]
                    twig = start+d*.016+UP*.012
                    shoots.pipe((start,twig),(.0027,.0018),5,[.55,.712,.331],a)
                    blade(leaves,twig,a,rng.uniform(.078,.134),rng.uniform(-.229,.224),
                          tone*rng.uniform(.8,1.14),rng)
        # Small basal shoots turn over the rim, leaving open soil between.
        for i in range(8):
            angle = PHI*i+.68*j
            d = direction(angle)
            root = soil+d*.063-UP*.009
            knee = soil+d*rng.uniform(.07,.115)+UP*rng.uniform(.071,.103)
            shoots.pipe((root,knee),(.0047,.0029),6,[.566,.713,.336],i*.176)
            for k in (-1,1):
                blade(leaves,knee,angle+k*.587,rng.uniform(.093,.13),
                      rng.uniform(-.487,.142),tone*rng.uniform(.778,1.067),rng)
    # The terrace rail starts at v = 1.870. Train the backswept leaf tips
    # away from its face. Leave both stalks and flower sockets untouched.
    for p in leaves.p:
        d = (p-site.origin)@site.zaxis
        over = np.maximum(0.,d-1.693)
        p -= (over-.051*np.tanh(over/.051))[:,None]*site.zaxis
    asset.mesh('ShioriPotShoots',mats['WoodlandBark'],*shoots.points())
    leaves.emit(asset,'ShioriPotLeaves',mats['Lawn blades'],tilt=.137)


def hydrangea(g,stem,style,variant,rng):
    """One open flower head. Separate pedicels anchor each cupped floret."""
    palette = np.array([[[.993,.539,.178],[.96,.684,.265]],
                        [[.401,.425,.902],[.303,.532,.894]],
                        [[.941,.592,.713],[.894,.414,.566]],
                        [[.871,.907,.787],[.761,.883,.784]]])
    tint = palette[style,variant]
    angle = .186+.169*variant
    up = np.array([0.,sin(angle),cos(angle)])
    lateral = np.array([0.,cos(angle),-sin(angle)])
    start = -UP*.065
    count = int(rng.integers(37,48))
    radius = rng.uniform(.109,.129)
    for j in range(count):
        t = j*PHI+rng.uniform(-.106,.103)
        h = 1.-1.445*(j+.5)/count
        side = (direction(0.)*cos(t)+lateral*sin(t))*np.sqrt(1.-h*h)
        normal = unit(side+up*h*1.23)
        offset = (side+up*h*.879)*radius*rng.uniform(.884,1.089)
        stem.pipe((start,offset),(.00182,.00125),4,[.516,.794,.366],.116*j)
        c = tint*(.901+.132*h)*rng.uniform(.886,1.071)
        floret(g,offset,normal,radius*rng.uniform(.249,.314),c,rng)


def blade(g,root,angle,length,rise,tint,rng):
    """Broad, toothed hydrangea leaf. Model the folded vein, not a flat card."""
    axis = direction(angle)
    side = direction(angle+pi*.5)
    reach = (axis+rise*UP)*length
    half = (side+UP*rng.uniform(-.38,.38))*length*rng.uniform(.316,.441)
    lift = length*rng.uniform(.115,.284)
    # A short petiole and a distinct shoulder lead into the tapered drip tip.
    # Offset the two margins along the blade so each successive tooth rolls.
    t = np.array([0.,.076,.16,.231,.298,.399,.465,.576,.639,.739,.794,.875,.923,1.])[:,None]
    w = np.array([.025,.045,.561,.784,.752,.982,.932,1.,.876,.804,.611,.457,.244,.013])[:,None]
    s = np.array([[-1.,-.256,0.,.256,1.]])
    arc = 4.*t*(1.-t)
    reach = root+t*reach+UP*(arc*lift)+side*(length*.071*arc*sin(angle))
    asym = 1.+.063*np.sin(t*7.3+angle)*s
    p = reach[:,None]+half*(w*s*asym)[:,:,None]
    # Sunken edges, slightly raised midrib, and undulations between veins.
    ripple = (.012*np.cos(t*33.749-2.33*abs(s))-.086*s*s+.012*(s==0.))*w
    p += UP*(length*ripple)[:,:,None]
    p += axis*(length*arc*(.021*s-.005*s*s))[:,:,None]
    tints = (.683+.392*t+.184*(s==0.)+.041*s+.044*np.cos(t*33.749-2.33*abs(s)))
    c = tint*tints[:,:,None]
    uv = np.stack(np.broadcast_arrays(.5+.473*s,.028+.942*t),axis=-1)
    g.add(p,grid(len(t),len(s[0]))[:,::-1],c.reshape(-1,3),uv.reshape(-1,2))


def collar(legs,leaves,root,trunk,colour,k,j):
    """Roots enter soil on a fan; regrowth masks the stem below the canopy."""
    rng = np.random.default_rng(78412+109*k+j)
    neck = root+.624*(trunk-root)
    for i in range(4):
        a = i*1.571+k*1.33+j*.88+rng.uniform(-.296,.296)
        d = direction(a)
        step = rng.uniform(.079,.148)
        toe = root+d*step
        bend = root+d*(step*.34)+UP*rng.uniform(.042,.083)
        legs.pipe((neck,bend,toe),(.0131,.0192,.006),7,[.463,.372,.271],rng.random())
    for i in range(1+(k+j)%2):
        a = .386+k*2.14+j*PHI+i*2.44
        tip = neck+direction(a)*rng.uniform(.083,.182)+UP*rng.uniform(.051,.126)
        knee = neck*.463+tip*.537-UP*.021
        legs.pipe((neck,knee,tip),(.0054,.0034,.0019),5,[.454,.676,.326],rng.random())
        for dx in (-1.33,.176,1.75):
            blade(leaves,tip,a+dx,rng.uniform(.073,.136),rng.uniform(-.396,.413),
                  colour*rng.uniform(.733,1.085),rng)


def shoot(leaves,legs,start,end,rng,colour,slender=False):
    a = rng.uniform(.0,2*pi)
    sway = direction(a)*rng.uniform(.042,.094)
    def path(t):
        return start+(end-start)*t+sway*4.*t*(1.-t)
    centre = np.linspace(0.,1.,6)[:,None]
    tube = path(centre)
    legs.pipe(tube,np.linspace(.0081,.0034,len(tube)),6,[.412,.651,.291],rng.random())
    for j in range(3 if slender else 4):
        t = (.511+.217*j if slender else .234+.226*j)
        tip = path(t)
        for s in (-1,1):
            d = a+j*pi*.5+s*pi*.5+rng.uniform(-.21,.21)
            length = rng.uniform(.147,.215)*(1.04-.24*t)
            if slender:
                length *= .87
            blade(leaves,tip,d,length,rng.uniform(-.412,.212)+t*.196,
                  colour*(.647+t*.523)*rng.uniform(.821,1.21),rng)


def hedge(asset,mats,site):
    rng = site.rng
    stems = Limbs()
    leaves = Geometry()
    roots = []
    # Each stool emerges from below the contoured bed. Stagger new olive
    # shoots against cooler mature leaf undersides; do not form a trimmed box.
    for k,(name,x,y,z,a,u,v) in enumerate(site.hedges):
        style = int(name[-1])
        pigment = np.array([[.112,.229,.069],[.058,.178,.092],
                            [.131,.236,.083],[.079,.216,.071]])[style]
        for j in range(7):
            offset = -.754+j*.251+rng.uniform(-.055,.055)
            depth = (-1)**j*rng.uniform(.055,.166)
            root = site.point(u+offset,depth,-.019)
            trunk = root+direction(a+PHI*j)*.046+UP*rng.uniform(.136,.204)
            heart = trunk+UP*rng.uniform(.095,.205)+direction(a+PHI*k)*.027
            stems.pipe((root,trunk,heart),(.027,.019,.012),7,[.583,.489,.332],rng.random())
            collar(stems,leaves,root,trunk,pigment,k,j)
            roots.append(heart)
            high = rng.uniform(.578,.708)+.074*sin(offset*3.17+1.514*k)
            # Front and rear buds at slightly different elevations.
            for i in range(6):
                mid = (i-2.51)/2.54+rng.uniform(-.118,.118)
                spread = mid*.308+depth*.253
                h = high+rng.uniform(-.063,.079)-.119*mid*mid
                end = site.point(u+offset+rng.uniform(-.151,.151),spread,h)
                start = trunk if abs(mid)>.55 else heart
                shoot(leaves,stems,start,end,rng,pigment*(.801+.339*h))
    variants = {}
    for j,(name,x,y,z,a,u,v) in enumerate(site.flowers):
        style,variant = int(name[-1]),j%2
        r = rng.uniform(.873,1.078)
        origin = local(x,z)+UP*y
        root = min(roots,key=lambda p:np.linalg.norm((p-origin)[:2]))
        shoot(leaves,stems,root,origin-UP*(.065*r),rng,np.array([.091,.238,.083]),True)
        variants.setdefault((style,variant),[]).append(transform(origin,a,r))
    if not site.school:
        pot_growth(asset,mats,site,variants)
    asset.mesh(site.name+'Stems',mats['WoodlandBark'],*stems.points())
    leaves.emit(asset,site.name+'Hedge',mats['Lawn blades'],tilt=.187)
    for (style,k),copies in variants.items():
        g,calyx = Petals(), Limbs()
        hydrangea(g,calyx,style,k,rng)
        key = str(style)+str(k)
        g.emit(asset,site.name+'Blooms'+key,mats['Hydrangea petals'],copies,tilt=.123)
        asset.mesh(site.name+'Pedicels'+key,mats['WoodlandBark'],*calyx.points(),instances=copies)


def shade_tuft(variant):
    rng = np.random.default_rng(62429+variant)
    g = Geometry()
    # A small clump of liriope at the base of the original bushes.
    for j in range(21):
        a = j*PHI+rng.uniform(-.082,.068)
        d = direction(a)
        scale = rng.uniform(.143,.427)
        tint = np.array([.106,.236,.054] if variant else [.071,.181,.075])
        low = j%3==0
        sickle(g,d*rng.uniform(.008,.037)-UP*.014,a,scale*(.684 if low else .447),
               scale*(.283 if low else .6),rng.uniform(.009,.0153),scale*.288,
               rng.uniform(-.235,.258),rng.uniform(-.932,.875),tint*rng.uniform(.81,1.22))
    return g


def duff(variant):
    # A curled, warm leaf caught in the turf. The resting part of the midrib
    # is just above the local loam, with the stalk buried in its edge.
    rng = np.random.default_rng(34842+variant)
    g = Geometry()
    for i in range(4):
        heading = PHI*i+.681*variant
        d,s = direction(heading),direction(heading+.5*pi)
        p = d*rng.uniform(.023,.118)-UP*.004
        tint = np.array([.273,.171,.059] if i%2 else [.224,.199,.067])
        ribbed(g,p,d*rng.uniform(.056,.118)+UP*.005,s*rng.uniform(.017,.032),
               rng.uniform(.008,.017),tint*rng.uniform(.71,1.2))
    return g


def understory(asset,mats,site):
    rng = site.rng
    plants = (strong_blades(),plantain(),runners(),sedge(1),shade_tuft(0),
              shade_tuft(1),duff(0),duff(1))
    groups = [[] for _ in plants]
    radii = [np.linalg.norm(np.vstack(g.p)[:,:2],axis=1).max() for g in plants]
    def plant(which,u,v,wide,high,angle):
        extent = radii[which]*wide
        l,r,b,t = site.bounds
        if min(u-l,r-u,v-b,t-v)<extent+.024:
            return
        if not site.school and .827-extent<u<2.452+extent and v>1.166-extent:
            return
        # Keep all grass and litter away from the trunk and buttresses.
        if any((u-x)**2+(v-z)**2<(.28+extent*.4)**2 for *_,x,z in site.trees):
            return
        y,a,*_ = site.grade(np.array([u]),np.array([v]))
        h = y[0]-.001
        if a[0]<.325:
            h = -.017
        groups[which].append(transform(site.point(u,v,h),angle,[wide,wide,high]))
    l,r,b,t = site.bounds
    n = int((r-l)*(t-b)*16.)
    u,v = rng.uniform(l,r,n),rng.uniform(b,t,n)
    y,a,c,w,q,d,e,shade = site.grade(u,v)
    plant_line = mix((e-.177)/.243)
    thicket = .39+.42*w+.215*q
    pocket = mix((e-.258)/.139)*mix((.938-e)/.339)
    clusters = .87*(thicket+.13*shade+.31*pocket)
    active = (a>.069)&(rng.random(n)<(a*clusters*plant_line))
    for j in np.flatnonzero(active):
        choose = rng.random()
        k = 0
        if choose<.119 and d[j]<1.71:
            k = 6+rng.integers(2)
        elif choose<.226 and (shade[j]>.478 or pocket[j]>.2):
            k = 4+rng.integers(2)
        elif choose<.247 and shade[j]>.185:
            k = 3
        elif choose<.277:
            k = 2
        elif choose<.364:
            k = 1
        scale = rng.uniform(.661,1.047)
        tip = scale*(.673+.218*w[j]+.127*q[j]+.122*shade[j])
        if k in (3,4,5):
            scale *= .813
        if k>=6:
            tip = 1.
        plant(k,u[j],v[j],scale,tip,.268*w[j]+rng.uniform(-pi,pi))
    # Preserve the four small foreground clumps in the rear window view.
    for i,(*_,cx,cz) in enumerate(site.grasses):
        for j in range(5):
            u = cx+(j-2)*.18+rng.uniform(-.041,.057)
            v = cz+rng.uniform(-.038,.151)
            plant(4+(j+i)%2,u,v,rng.uniform(.763,1.041),rng.uniform(.764,1.063),1.134*i+j*PHI)
    for k,(shape,copies) in enumerate(zip(plants,groups)):
        if copies:
            shape.emit(asset,site.name+'Understory'+str(k),mats['Lawn blades'],copies,tilt=.246)


def garden(school):
    site = Bed(school)
    site.survey()
    asset = Forest()
    asset.doc['asset']['generator'] = 'Aoniwa / '+site.name+' garden'
    mats = materials(asset,school)
    site.surface(asset,mats['WoodlandEarthMat'])
    understory(asset,mats,site)
    trees(asset,mats,site)
    hedge(asset,mats,site)
    if not school:
        pot_bench(asset,site,mats['Riser'])
        containers(asset,mats,site)
    asset.save(site.out)


if __name__=='__main__':
    cv2.setNumThreads(1)
    cv2.ocl.setUseOpenCL(False)
    for school in (False,True):
        garden(school)
