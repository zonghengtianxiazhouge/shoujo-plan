"""水车河湾南岸道口的四座信号机

在工程根目录使用 Python 3.12.10、NumPy 2.5.3、OpenCV 5.0.0 和 Pillow 12.3.0。
仅用本机 CPU。参考本工程 aoniwa/traffic.py、survey.py 和 walk/sliding.ts。
原踏切文字直接读 town.glb 内的字模。无外部图片、字体或模型。

    python -B tools/town-art/commute/homes/signal_works.py
    python -B tools/town-art/commute/homes/signal_works.py --check
    python -B tools/town-art/commute/homes/signal_works.py --publish

第一条只在内存里重建。第二条和已发布的模型及筛选清单逐字节比对。第三条同时
写入 assets/life3d/ultra-signal.glb 和 src/life3d/walk/signal-layout.ts。
signal_casing.py 制作减速箱、门盖、密封条、齿轴和五金。signal_head.py 处理柱、
双头灯罩、交叉金属牌、原字面和线束。signal_finish.py 为钢板烤漆、铸件、镀锌件、
反光板、镜片和混凝土生成真实尺寸 UV 上的色图、法线及粗糙度。

正 Z 面向来车。保持原点、朝向、原碰撞和原铁道。四根静态柱使用同一套网格，
保留全部活动栏杆和闪灯。重新制作轨道或动画后须复核臂轴、灯罩与道口铺面。

定位基准为 plan.railStops 的 (-660.54219, 40.43731)，绕 Y 旋转 0.41284 弧度。
四座原 signal 位于局部 (±5.306, ±3.756)。按原名称及三个坐标精确匹配，
不选择其余 40 座信号机。应在河湾景观整组加载成功后启用 replacesSignal。
可检查 RiverSignal_coat、RiverSignal_plate 和 RiverSignal_lens 三个网格。
用河湾区域光追时，随其他静态景物一同更新该区加速结构。

- 运动杆轴心高 0.935 米，原杆厚 91 毫米。扣除真实转轴接触，按整个
  滑动范围的保守包络核对，机件与杆身运动平面至少留约 3 毫米净空。
- 原直径 228 毫米的闪灯中心横向 ±0.196 米，中心高 2.39 米，沿面前移
  0.265 米，灯体厚 36 毫米。静态透镜与原闪灯背面保留约 4 毫米间距。
- 可沿用 dist/r46/fitting1/report.json 中的 lowCross、railBell、signalLens
  和 lowRain 机位核对检修盖、铭牌、交叉牌、灯罩和安装点。四张图是
  静态画面，动作净空由本文件 check 的全角度几何约束另行覆盖。
"""
import os
for name in ('OMP_NUM_THREADS','MKL_NUM_THREADS','OPENBLAS_NUM_THREADS','OPENCV_FOR_THREADS_NUM'):
    os.environ[name]='1'
if os.name=='nt':
    import ctypes
    ctypes.windll.kernel32.SetPriorityClass(ctypes.c_void_p(-1),0x40)
import argparse
import hashlib
import json
from math import cos,sin,pi
from pathlib import Path
import struct
import numpy as np
from model import Frame
from signal_finish import Cabinet
from signal_casing import machine
from signal_head import lamps,plaque,mast,crossbuck


ROOT=Path(__file__).resolve().parents[4]
DATA=ROOT/'assets/life3d'
PIVOT=(-660.54219,40.43731,.41284)
INSTANCING='EXT_mesh_gpu_instancing'


def original():
    with (DATA/'town.glb').open('rb') as f:
        magic,rev,_,size,kind=struct.unpack('<5I',f.read(20))
        assert magic==0x46546c67 and rev==2 and kind==0x4e4f534a
        doc=json.loads(f.read(size))

        def read(k,n):
            a=doc['accessors'][k]
            v=doc['bufferViews'][a['bufferView']]
            t=np.dtype({5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']])
            assert v.get('byteStride',n*t.itemsize)==n*t.itemsize
            f.seek(28+size+v.get('byteOffset',0)+a.get('byteOffset',0))
            return np.frombuffer(f.read(n*t.itemsize*a['count']),t).reshape(-1,n)

        def mesh(key):
            p=next(m for m in doc['meshes'] if m['name']==key)['primitives'][0]
            return read(p['attributes']['POSITION'],3)[read(p['indices'],1).reshape(-1,3)]
        old=mesh('signal')
        arm=mesh('barrier').reshape(-1,3)
        glow=mesh('blinker').reshape(-1,3)
    sel=((abs(old[:,:,1]-1.673)<.06)&(old[:,:,2]>.1415)).all(1)
    glyph=old[sel].astype('f8')
    assert len(glyph)==1396 and np.allclose(glyph[:,:,2].min(),.142)
    return glyph,arm,glow


def placements():
    plan=json.loads((DATA/'plan.json').read_text('utf8'))
    x,z,a=PIVOT
    assert any(tuple(k[1:])==PIVOT for k in plan['railStops'])
    units=[]
    for s in (-1,1):
        for q in (-1,1):
            u=x+5.306*q*cos(a)+3.756*s*sin(a)
            v=z-5.306*q*sin(a)+3.756*s*cos(a)
            [r]=[r for r in plan['items'] if r[0]=='signal' and abs(r[1]-u)<.00005 and abs(r[3]-v)<.00005]
            _,px,y,pz,angle=r
            assert y==0 and abs(angle-(a if s>0 else a+pi))<.00001
            assert [px,pz,.381,.44,-.002,.982,angle] in plan['walls']
            units.append((px,y,pz,angle))
    return units


def check(p,arm,glow):
    assert np.allclose(arm.min(0),[.017,-.3305,-.0455])
    assert np.allclose(arm.max(0),[5.267,.041,.0455])
    assert np.min(arm[arm[:,1]<-.04101,0])>.512
    assert np.max(np.linalg.norm(glow[:,:2],axis=1))<.1141
    assert abs(glow[:,2].min())<.000001 and abs(glow[:,2].max()-.036)<.000001
    # Continuous sweep: both booms turn in the same 91 mm slab. The beam
    # never dips below pivot -41 mm. The first suspended reflector is always
    # 512 mm or more from the shaft and no lower than pivot -331 mm.
    for k,b in p.batches.items():
        vertices=np.asarray(b.vertices)[:,:3]
        assert np.all(vertices.min(0)>[-.571,-.022,-.222])
        assert np.all(vertices.max(0)<[.571,3.691,.334])
        t=vertices[np.asarray(b.indices).reshape(-1,3)]
        lo,hi=t.min(1),t.max(1)
        channel=(lo[:,2]<.046)&(hi[:,2]>-.046)
        shaft=np.linalg.norm(t[:,:,:2]-(0,.935),axis=2).max(1)<.047
        assert np.all(~channel|shaft|(hi[:,1]<.888)),k
        assert np.all(~channel|(hi[:,1]<.60)|(abs(t[:,:,0]).max(1)<.25)),k
        # Leave the full flash cylinder unobstructed, including rounded
        # plan angles and the two reversed faces of the crossing.
        for s in (-1,1):
            xy=np.maximum(0,np.maximum(lo[:,:2]-(.196*s,2.39),(.196*s,2.39)-hi[:,:2]))
            inside=(hi[:,2]>.264)&(lo[:,2]<.302)&(np.linalg.norm(xy,axis=1)<.116)
            assert not inside.any(),(k,s,t[inside][:1])
        # A duplicated coplanar shell would shimmer even when the tram stops.
        ids=np.ascontiguousarray(np.rint(t*1.e6).astype('<i4')).view('V12').reshape(-1,3)
        labels=np.sort(ids,axis=1).view('V36').reshape(-1)
        assert len(labels)==len(np.unique(labels)),(k,'coincident triangles')


def selector(units):
    lines=[
        '// Generated by tools/town-art/commute/homes/signal_works.py.',
        '// Replace only four stationary signal units. Retain the flashing and moving parts.',
        'export function replacesSignal(name:string,x:number,z:number,y:number):boolean {',
        " if(name!=='signal'||y!==0)return false;",
        ' return '+('||\n  '.join(f'(x==={x}&&z==={z})' for x,y,z,a in units))+';',
        '}','']
    return '\n'.join(lines).encode('utf8')


def build():
    units=placements()
    glyph,arm,glow=original()
    p=Frame()
    machine(p)
    mast(p)
    plaque(p,glyph)
    crossbuck(p)
    lamps(p)
    check(p,arm,glow)
    g=Cabinet()
    g.house('RiverSignal',[0,0,0],0,p)
    g.doc['asset']['generator']='Aoniwa / south bank grade crossing'
    g.doc['extensionsRequired']=g.doc['extensionsUsed']=[INSTANCING]
    attr=dict(TRANSLATION=g.attr([r[:3] for r in units]),
              ROTATION=g.attr([[0,sin(a*.5),0,cos(a*.5)] for x,y,z,a in units]),
              SCALE=g.attr(np.ones((len(units),3))))
    for node in g.doc['nodes']:
        if 'mesh' in node:
            node['extensions']={INSTANCING:dict(attributes=attr)}
    assert {'RiverSignal_coat','RiverSignal_plate','RiverSignal_lens'}<={o['name'] for o in g.doc['nodes']}
    print(len(units),'signals',sum(len(b.indices)//3 for b in p.batches.values()),
          'triangles per head',len(p.batches),'materials')
    return g.binary(),selector(units)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    mode=parser.add_mutually_exclusive_group()
    mode.add_argument('--check',action='store_true')
    mode.add_argument('--publish',action='store_true')
    args=parser.parse_args()
    for target,payload in zip([DATA/'ultra-signal.glb',ROOT/'src/life3d/walk/signal-layout.ts'],build()):
        if args.publish:
            target.write_bytes(payload)
        if args.publish or args.check:
            assert target.read_bytes()==payload
        print(target.name,len(payload),hashlib.sha256(payload).hexdigest())
