"""Blender 5.3, on the pre-08 packed Mio source (187 joints):
blender -b assets/source/mio.blend -P tools/mio-motion/recess.py -- --base <original life3d> --out <fresh directory>
The original portrait, 304 motions (including the adjusted timing and voice
gestures) and mesh data are reused verbatim. Export only the added tracks
and the hand-held props. Never save over the source .blend.
"""
from pathlib import Path
import argparse
import json
import struct
import sys
from math import sin, cos, tau, pi
import bpy

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0,str(HERE))
import build
from poses import V, rot, SIDES, smooth, bump, book_hand
from build import poses, props

CLIPS = [
    ('scroll','翻翻手机',9,'sit','living-room'),
    ('scroll__read','停下来看几行',12,'sit','living-room'),
    ('scroll__lower','把屏幕放低，歇一歇眼睛',10,'sit','living-room'),
    ('scroll__cradle','换两只手拿稳手机',11,'sit','living-room'),
    ('scroll__closer','凑近看一眼',11.5,'sit','living-room'),
    ('scroll__shade','用手轻轻遮住反光',10.5,'sit','living-room'),
    ('scroll__tilt','侧过头，换个角度',12.5,'sit','living-room'),
    ('toast','吃一片面包',8.5,'sit','table bench'),
    ('toast__light','抬头望一眼',12,'sit','table bench'),
    ('toast__small','慢慢咬一口',9.75,'sit','table bench'),
    ('toast__look','低头看一眼包装',10,'sit','table bench'),
    ('toast__crust','从另一边咬一口',9.5,'sit','table bench'),
    ('toast__pause','放低手歇一会儿',13,'sit','table bench'),
    ('bread_walk','托着面包走向长椅',1,'stand','walkway'),
    ('bread_down','双手捧着面包坐下',2.25,'transition','bench'),
    ('tray_walk','端着午饭找座位',1,'stand','walkway'),
    ('tray_down','放下托盘坐好',2.25,'transition','table'),
    ('cup_walk','拿着饮品找座位',1,'stand','walkway'),
    ('cup_down','拿稳杯子坐下',2.25,'transition','table'),
]

def surf(r, name, t):
    a = tau*t
    pause = bump(t,.2,.39,.74,.93) if name.endswith('lower') else 0
    read = name.endswith('read')
    cue = bump(t,.045,.29,.716,.954)
    close = cue if name.endswith('closer') else 0
    roll = cue if name.endswith('tilt') else 0
    shade = cue if name.endswith('shade') else 0
    steady = cue if name.endswith('cradle') else 0
    def head(n,u,lean,twist,pitch,tilt,yaw):
        return (6+sin(a)-3*pause+6*close-5*steady, -1.7*sin(a)-4*roll, 16.4+1.8*cos(a)-21*pause-13*close+6*steady,
                2*sin(2*a)+1.5*pause+11*roll-4*shade, -5+2.5*sin(a)+16*pause+4*steady-7*roll)
    def hands(r,n,u,seated):
        q = rot(-60+12*pause+1.7*sin(a)-10*close+9*steady, -3+.9*sin(2*a)+13*roll, -5-4*pause+5*steady-10*roll)
        at = V((-.039+.005*sin(a)+.042*steady-.043*roll,-.325+.039*pause+.041*close-.022*shade,
                .941+.009*cos(a)-.118*pause+.047*close-.052*steady))
        wrist,hand = book_hand(r,'R',at+q@V((-.033,.019,0)),q)
        r.arm('R',wrist,hand,fingers='book')
        at += r.pos['hand.R']-wrist
        r.hold('phone',at,q@rot(z=180))
        if read or name.endswith(('closer','tilt')):
            return
        if name.endswith('cradle'):
            wrist,hand=book_hand(r,'L',at+q@V((.033,.015,0)),q)
            g=r.pos['hand.L'].lerp(wrist,steady)+V((.036,-.023,.019))*sin(pi*steady)
            r.arm('L',g,r.rot['hand.L'].slerp(hand,steady),fingers={'book':steady,'relaxed':1-steady})
            return
        if name.endswith('shade'):
            goal=at+q@V((.079,-.071,.041))
            hand=r.hand_rot('L',q@V((-.98,-.12,-.08)),q@V((.13,-.24,.73)))
            wrist=r.pos['hand.L'].lerp(goal,shade)+V((.038,-.023,.019))*sin(pi*shade)
            r.arm('L',wrist,r.rot['hand.L'].slerp(hand,shade),fingers={'relaxed':1-.51*shade})
            return
        # The left index follows a short stroke over the screen and then
        # backs off. The elbow leads the hand, not the phone.
        phase = t if pause or name.endswith('lower') else (t*2)%1
        lift = bump(phase,.052,.32,.598,.891)
        slide = smooth(.367,.526,phase)
        p = V((.006,.02-.042*slide,.012+.024*(1-bump(phase,.29,.361,.54,.632))))
        pointer = r.hand_rot('L',q@V((-.861,-.38,-.27)),q@V((.38,-.90,0)))
        tip = (pointer@r.hand_rest['L'])@V((.017,.121,.014))
        target = at+q@p-tip
        arc = V((.034,-.032,.038))*sin(pi*lift)
        r.arm('L',r.pos['hand.L'].lerp(target,lift)+arc,r.rot['hand.L'].slerp(pointer,lift),
              fingers={'relaxed':1-lift,'point':lift})
    poses.pose(r,'sit','sit',t,head=head,hands=hands)

def serve(r,name,t):
    walk=name.endswith('_walk')
    def head(n,u,lean,twist,pitch,tilt,yaw):
        if walk:
            return 3+.62*sin(2*tau*t),twist*.52,6+.53*sin(tau*t),tilt*.72,yaw*.58
        return lean,twist,12+2*cos(t*tau)-lean*.45,tilt,yaw
    def hands(r,n,u,seated):
        if name.startswith('bread_'):
            d=0 if walk else smooth(.06,.80,t)
            sway=.005*sin(t*tau) if walk else 0
            q=rot(-48.6-9.2*d+sway*245,1.4,-.96)
            at=V((-.007+sway,-.270-.022*d-(0 if walk else .24*(1-d)),1.061-.158*d+.007*sin(2*tau*t)))
            r.hold('bento',at,q)
            for side,s in SIDES:
                wrist,hand=book_hand(r,side,at+q@V((s*.057,.024+.0035*s,0)),q)
                r.arm(side,wrist,hand,fingers='book')
            return
        if name.startswith('cup_'):
            if walk:
                at=V((-.085+.007*sin(t*tau),-.230,.997+.006*sin(2*t*tau)))
            else:
                d=smooth(.06,.80,t)
                at=V((-.085+.01*d,-.230-.24*(1-d)-.053*sin(pi*d),.997-.173*d+.038*sin(pi*d)))
            center=r.grip('R',at,(.29,-1,0),poses.Z,{'grip':.44},poses.CUP)
            r.hold('coffee',center)
            if not walk:
                # Tuck the free hand in on the way past the cafe tabletop.
                gather=smooth(.02,.38,t)
                wrist=r.pos['hand.L']+V((.038,.105,0))*gather
                r.arm('L',wrist,r.rot['hand.L'],fingers='relaxed')
            return
        if walk:
            at=V((.01*sin(t*tau),-.306+.004*cos(t*tau),.948+.005*sin(2*tau*t)))
            release=0
        else:
            down=smooth(.01,.65,t)
            at=V((0,-.546+.102*down,.948-.228*down+.013*sin(pi*down)))
            release=smooth(.635,.985,t)
        r.hold('bento',at)
        # Thumbs over the rim, four fingers under it. As the tray comes
        # down, slide both hands off the sides before clearing the table.
        slide=0 if walk else smooth(.335,.546,t)
        # Follow the rim from the palm to the last two fingertips.
        lift=poses.keyed(slide,(0,0),(.18,.0048),(.407,.0082),(.635,.0083),
                         (.758,.0118),(.81,.0154),(.93,.0164),(1,.0192))
        if not walk:lift+=.0104*smooth(.547,.618,t)
        for side,s in SIDES:
            wrist=at+V((s*(.2371+.05865*slide),.0548+.007*slide,.0172+lift))
            hand=r.hand_rot(side,(-.86463*s,-.37645,-.35462),(.03765*s,-1.02958,.10467))
            home=r.pos['hand.'+side]
            r.arm(side,wrist.lerp(home,release)+V((s*.033,.067,.086))*sin(pi*release),
                  hand.slerp(r.rot['hand.'+side],release),fingers={'book':1-release,'relaxed':release})
    poses.pose(r,'walk' if walk else 'sit_down','stand' if walk else 'transition',t,head=head,hands=hands)

# The slice and the lower paper sleeve travel on the existing bento
# mount. A rest and a chew are not a second inventory transaction.
def breakfast(r,name,t):
    a=t*tau
    crumb=name.endswith('crust')
    small=name.endswith('small')
    rest=name.endswith('pause')
    turn=name.endswith('light')
    look=name.endswith('look')
    up=0 if rest or look or turn else bump(t,.141,.361,.441,.68)
    pause=bump(t,.113,.285,.657,.868)
    dw=pause if rest else 0
    see=pause if look else 0
    lit=pause if turn else 0
    def head(n,u,lean,twist,pitch,tilt,yaw):
        return (5.3+1.7*sin(a)+3.7*up+3*see-2.1*lit, -2.4*sin(a)+4.31*lit,
                9.44-11*up-12*dw-14*lit+2.3*cos(a)+5*see,1.7-3*up+sin(2*a)+9*see-3*lit,
                1.4+3.2*sin(a)-3.2*see+21*lit-8*dw)
    def hands(r,n,u,seated):
        shift=(.032 if crumb else -.027 if small else -.004)*up
        q=rot(-57.8-63.5*up+8*dw-11*see+1.8*sin(a),1.4*cos(a)+11*see+shift*186,-.96+2.8*sin(a)+5*lit)
        at=V((-.007+.006*sin(a)-.021*lit,-.292+.019*dw+.023*see,.894-.084*dw+.042*see+.009*cos(a)))
        mouth=r.point("head",poses.MOUTH)+V((0,-.009,-.006))
        at=at.lerp(mouth-q@V((shift,-.075,.003)),up)
        at.y-=.039*sin(pi*up)
        r.hold('bento',at,q)
        for side,s in SIDES:
            wrist,hand=book_hand(r,side,at+q@V((s*.057,.024+.0035*s,0)),q)
            r.arm(side,wrist,hand,fingers='book')
    poses.pose(r,'sit','sit',t,head=head,hands=hands)

def breakfast_prop():
    m=props.Mesh()
    # Slightly rounded Hokkaido-style shokupan, the high edge toward
    # local -Y. Two colours on the crust and a folded waxed paper jacket.
    m.box((0,-.001,0),(.123,.145,.023),'b96329',.017)
    m.box((0,-.003,0),(.119,.142,.024),'dc9041',.015)
    for q in [-1,1]:
        m.box((0,-.004,q*.012),(.109,.132,.002),'ffe3ac',.013)
        m.box((0,-.004,q*.0126),(.105,.128,.0015),'fff1c9',.011)
        for i in range(28):
            x=.045*sin(i*3.4+1)*cos(i*.7)
            y=-.032+.029*cos(i*1.966)
            m.sphere((x,y,q*.0135),(.0009+.0007*sin(i*3.4),.00121,.00027),'f3d6a6',n=6)
        m.box((0,.038,q*.014),(.126,.084,.0014),'fdf6dd',.003)
        m.box((0,.004,q*.015),(.126,.008,.001),'eed8a6')
        m.box((0,.012,q*.015),(.126,.003,.001),'dd9853')
        m.box((0,.065,q*.015),(.126,.0024,.001),'d89255')
        m.sphere((0,.038,q*.015),(.018,.017,.0011),'397775',n=21)
        for s in [-1,1]:
            m.rod((-.007*s,.049,q*.0162),(.006*s,.026,q*.0162),.00066,'efcb85',n=6)
            for k in range(4):
                x=s*(-.001+.002*k)
                m.rod((x,.038-.0037*k,q*.0164),(x-.0027*s,.034-.0037*k,q*.0164),.0013,'f9e2a2',n=6)
        m.box((q*.062,.038,0),(.001,.084,.029),'f4e7c2',.001)
    m.box((0,.079,0),(.125,.002,.029),'fedc99',.0004)
    return at_bento(m,'slice')

def pose(r,name,posture,t):
    if name.startswith('toast'):
        return breakfast(r,name,t)
    (serve if name.startswith(('tray_','cup_','bread_')) else surf)(r,name,t)

def tray():
    # A lacquered cedar tray, a cup of green tea, miso, scallions,
    # a paper-wrapped spoon. Local origin is the existing bento base.
    m=props.Mesh()
    # The lunch box sits 12.5 mm above the top of the canteen table.
    m.box((0,0,-.008),(.378,.244,.009),'74432f',.024)
    m.box((0,0,-.005),(.363,.229,.009),'bd8154',.018)
    for s in [-1,1]:
        m.box((0,s*.115,.001),(.335,.009,.011),'925334',.004)
        m.box((s*.183,0,.001),(.01,.205,.011),'955335',.004)
    for j in range(13):
        m.box((0,-.103+.016*j,-.00035),(.317,.00068,.00023),'b4784e',.0002)
    tea=(-.142,-.025,0)
    m.profile(tea,[(0,.024),(.007,.025),(.01,.032),(.071,.034),(.073,.032),(.068,.030),(.018,.026)],'e2e9de')
    m.profile(tea,[(.009,.028),(.01,.0325),(.015,.0325)],'497180')
    m.profile(tea,[(.024,.028),(.057,.030)],'9eaf53')
    bowl=(.141,-.044,0)
    m.profile(bowl,[(0,.023),(.007,.024),(.011,.029),(.036,.039),(.047,.039)],'572725')
    m.profile(bowl,[(.044,.04),(.048,.04),(.0485,.037)],'bd4f39')
    m.profile(bowl,[(.0487,.036),(.049,.036)],'c68646')
    for j in range(5):
        m.sphere((.141+.017*sin(j*1.45),-.044+.016*cos(j*1.45),.05),(.005,.004,.002),'72984a',n=8)
    m.box((.01,.091,.003),(.17,.027,.006),'fbf5e0',.004)
    m.box((.063,.091,.006),(.029,.028,.002),'5a887e',.002)
    return at_bento(m,'tray')

def at_bento(m,key):
    original=bpy.data.objects['prop_bento']
    ob=m.object(key,original.data.materials[0],original.users_collection[0])
    ob.parent=original.parent
    ob.parent_type='BONE'
    ob.parent_bone=original.parent_bone
    ob.matrix_parent_inverse=original.matrix_parent_inverse.copy()
    return ob

def glb(path):
    b=path.read_bytes()
    size=struct.unpack_from('<I',b,12)[0]
    return json.loads(b[20:20+size]),b[28+size:]

def extend(base,extra,out,info):
    doc,payload=glb(base/'mio.glb')
    addon,data=glb(extra)
    manifest=json.loads((base/'motions.json').read_bytes())
    if info.keys() & manifest['clips'].keys():
        raise ValueError('Use the original, pre-recess asset pair as --base.')
    body=bytearray(payload)
    views,access={},{}
    def use(i):
        if i not in access:
            a=addon['accessors'][i]
            k=a['bufferView']
            if k not in views:
                v=addon['bufferViews'][k]
                views[k]=len(doc['bufferViews'])
                doc['bufferViews'].append(dict(v,byteOffset=len(body)))
                at=v.get('byteOffset',0)
                body.extend(data[at:at+v['byteLength']])
                body.extend(bytes(-len(body)%4))
            access[i]=len(doc['accessors'])
            doc['accessors'].append(dict(a,bufferView=views[k]))
        return access[i]
    nodes={n.get('name'):i for i,n in enumerate(doc['nodes'])}
    emitted=set()
    for action in addon['animations']:
        if action['name'] not in info:
            continue
        emitted.add(action['name'])
        for channel in action['channels']:
            goal=channel['target']
            goal['node']=nodes[addon['nodes'][goal['node']]['name']]
        for sampler in action['samplers']:
            sampler['input']=use(sampler['input'])
            sampler['output']=use(sampler['output'])
        doc['animations'].append(action)
    if emitted!=set(info):
        raise ValueError('Missing Blender actions: '+str(set(info)-emitted))
    for key in ['prop_tray','prop_slice']:
        prop=next(n for n in addon['nodes'] if n.get('name')==key)
        mesh=addon['meshes'][prop['mesh']]
        ref=doc['nodes'][nodes['prop_bento']]
        mat=doc['meshes'][ref['mesh']]['primitives'][0]['material']
        for p in mesh['primitives']:
            p['material']=mat
            p['attributes']={k:use(i) for k,i in p['attributes'].items()}
            p['indices']=use(p['indices'])
        doc['nodes'][nodes['mount_bento']]['children'].append(len(doc['nodes']))
        doc['nodes'].append(dict(ref,mesh=len(doc['meshes']),name=key))
        doc['meshes'].append(mesh)
    doc['buffers'][0]['byteLength']=len(body)
    meta=json.dumps(doc,separators=(',',':')).encode()
    meta+=b' '*(-len(meta)%4)
    (out/'mio.glb').write_bytes(struct.pack('<4sIII4s',b'glTF',2,28+len(meta)+len(body),len(meta),b'JSON')+
                                meta+struct.pack('<I4s',len(body),b'BIN\0')+body)
    # Keep the compact, hand-tuned annotations of every previous clip.
    prefix=(base/'motions.json').read_text(encoding='utf8').rsplit('}',2)[0].rstrip()
    suffix=json.dumps(dict(clips=info),ensure_ascii=False,indent=2).split('\n',2)[2]
    text=prefix+',\n'+suffix+'\n'
    manifest['clips'].update(info)
    assert json.loads(text)==manifest
    (out/'motions.json').write_text(text,encoding='utf8',newline='\n')

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--base',required=True,type=Path)
    parser.add_argument('--out',required=True,type=Path)
    args=parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    dest=args.out.resolve()
    if dest==args.base.resolve() or (dest/'mio.glb').exists():
        raise ValueError('Choose a fresh destination')
    dest.mkdir(exist_ok=True,parents=True)
    rig=bpy.data.objects['Mio_Rig']
    if 'pivot.skirt.08' in rig.data.bones:
        raise ValueError('This is the 08 master: use recess08.py with the contact-baked takes.')
    rig.animation_data_clear()
    r=poses.Skeleton(rig,bpy.data.objects['Mio_Mesh'])
    r.mounts=[b.name[6:] for b in r.bones if b.name.startswith('mount_')]
    clips,info={},{}
    for spec in CLIPS:
        name=spec[0]
        clips[name],meta=build.capture(r,spec,pose)
        if name.startswith(('tray_','cup_','bread_')):
            if name.startswith('tray_'):
                meta['props'].append('prop_tray')
            meta['stride']=poses.STRIDE['walk'] if name.endswith('_walk') else 0
            meta['loop']=name.endswith('_walk')
        elif name.startswith('toast'):
            meta['lockHead']=True
            if name in ('toast','toast__small','toast__crust'):
                meta['mouthContact']=[[.293,0],[.349,1],[.419,1],[.465,0]]
                meta['lookDown']=[[0,.61],[.27,.85],[.384,.55],[.716,.25],[1,.61]]
            else:
                meta['lookDown']=[[0,.61],[.38,.93 if name.endswith('look') else .08],[.65,.87 if name.endswith('look') else .11],[1,.61]]
        else:
            meta['lookDown']=[[0,.85],[.42,.93],[.68,.78],[1,.85]]
            if name.endswith('lower'):
                meta['lookDown']=[[0,.85],[.18,.87],[.39,.07],[.72,.08],[.91,.84],[1,.85]]
            meta['lockHead']=True
        info[name]=meta
        print('CAPTURE',name,len(clips[name]),flush=True)
    r.reset()
    channels=sorted({('mount_'+n,'scale') for n in r.mounts}.union(*(c.keys() for c in clips.values())))
    actions={n:build.make_action(rig,n,c,info[n],channels) for n,c in clips.items()}
    # make_action strips unused mount tracks. Only swap the named mesh
    # AFTER it has keyed the translation and rotation of mount_bento.
    for name,meta in info.items():
        if name.startswith(('toast','bread_')):meta['props']=['prop_slice']
    serveware=tray()
    wrapped=breakfast_prop()
    rig.animation_data_create()
    rig.animation_data.action=actions['scroll']
    bpy.context.scene.render.fps=build.FPS
    bpy.context.scene.frame_set(0)
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(dest/'澪的课余.blend'),compress=True,relative_remap=False)
    rig.animation_data.action=None
    r.reset()
    # Work only in the throwaway background session, after saving the
    # editable file. The base file and the original motions stay intact.
    for action in list(bpy.data.actions):
        if action.name not in info:
            bpy.data.actions.remove(action)
    bpy.ops.object.select_all(action='DESELECT')
    for obj in (rig,serveware,wrapped,bpy.data.objects['Mio_Mesh']):
        obj.select_set(True)
    bpy.context.view_layer.update()
    extra=dest/'recess.glb'
    bpy.ops.export_scene.gltf(filepath=str(extra),export_format='GLB',use_selection=True,export_animations=True,
        export_force_sampling=False,export_animation_mode='ACTIONS',export_anim_single_armature=True,
        export_optimize_animation_size=False,export_morph_animation=False,export_frame_range=False,
        export_rest_position_armature=True,export_attributes=True,export_materials='NONE')
    build.pack_animation(extra,'scroll')
    extend(args.base,extra,dest,info)

if __name__=='__main__':
    main()
