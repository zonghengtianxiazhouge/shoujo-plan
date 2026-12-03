"""Create a self-contained visual catalogue, checked manifest and distributable ZIP."""
from pathlib import Path
import argparse,base64,html,io,json,math,shutil,struct,zipfile
from PIL import Image
HERE=Path(__file__).resolve().parent
IDS=['room','chinatsu-home','rina-home','shiori-home','street','classroom','canteen','library','field','rooftop',
     'convenience','supermarket','bookstore','cafe','park','river','cinema']
GROUPS=[('居住','residential',['room','chinatsu-home','rina-home','shiori-home','street']),
        ('校园','school',['classroom','canteen','library','field','rooftop']),
        ('商业','commercial',['convenience','supermarket','bookstore','cafe']),
        ('休闲','leisure',['park','river','cinema'])]
DESCRIPTIONS={
'room':'30㎡完整公寓，书桌近景与白天、夜晚两套配光。',
'chinatsu-home':'独立卧室与公共客厅、餐厨；主镜以暖色沙发和餐桌为中心。',
'rina-home':'紧凑书桌、笔电和卧室；完整客厅、厨卫另有机位。',
'shiori-home':'唱片与书架构成公共空间的主景，卧室单独保留。',
'street':'正常门窗高度的两层住宅、庭院、道路、电线与街边家具。',
'classroom':'30套正常尺寸课桌椅，黑板、公告栏和连续窗洞。',
'canteen':'48个座位，取餐台与就餐区按实际通路分开。',
'library':'阅读桌与成排书架，保留阅览与通行空间。',
'field':'8道跑道方案，第一道测量路径约400米；另有看台与学校正门。',
'rooftop':'楼梯间、网栏、设备与长椅，城市远景延伸到围栏以外。',
'convenience':'饮料冷柜、双侧货架、收银台和入口街景。',
'supermarket':'较大的卖场，生鲜岛台、连续货架与收银区域。',
'bookstore':'书墙、陈列中岛和窗边阅读位；书封图形为原创。',
'cafe':'暖吊灯、双头咖啡机、点心柜及窗边座位。',
'park':'步道、正常尺寸长椅、喷水池与延伸树林。',
'river':'80米主要取景河段，约18.67米宽水面、堤坡、跨桥与下游弯道。',
'cinema':'5排×8席的40席影厅、前厅与售票柜台；银幕为原创抽象图案。'}

def check_glb(path):
    raw=path.read_bytes();magic,version,length=struct.unpack_from('<4sII',raw)
    assert magic==b'glTF' and version==2 and length==len(raw),path
    size,kind=struct.unpack_from('<II',raw,12);assert kind==0x4E4F534A,path
    data=json.loads(raw[20:20+size]);assert not data.get('skins') and not data.get('animations'),path
    assert all('uri' not in b for b in data.get('buffers',[])),path
    for a in data.get('accessors',[]):
        for key in ('min','max'):
            assert all(math.isfinite(float(v)) for v in a.get(key,[])),(path,key)
    tris=0
    for me in data.get('meshes',[]):
        for p in me.get('primitives',[]):
            if p.get('mode',4)==4:
                acc=p.get('indices',p.get('attributes',{}).get('POSITION'))
                if acc is not None:tris+=data['accessors'][acc]['count']//3
    return {'file':path.name,'bytes':len(raw),'nodes':len(data.get('nodes',[])),
            'meshes':len(data.get('meshes',[])),'materials':len(data.get('materials',[])),
            'cameras':len(data.get('cameras',[])),'triangles':tris,'has_animations':False,'has_skins':False,
            'container_and_accessors':'passed'}

def png_size(path):
    b=path.read_bytes();assert b[:8]==b'\x89PNG\r\n\x1a\n',path
    return struct.unpack_from('>II',b,16)

def make_manifest(out):
    records={}
    for p in [out/(g+'_manifest.json') for g in ['residential','school','commercial','leisure']]:
        for r in json.loads(p.read_text()):records[r['location_id']]=r
    mio_path=out/'room_manifest.json'
    if not mio_path.is_file():mio_path=HERE.parent/'room_v2'/'asset_manifest.json'
    mio=json.loads(mio_path.read_text())
    records['room']={'location_id':'room','title_zh':'澪的公寓','scene':'Mio_Day',
       'dimensions_m':[5,6,2.75],'area_m2':30,'area_definition':'30㎡室内含卫浴；阳台另计3.294㎡。',
       'hero_camera':'Mio__Desk_Hero','cameras':mio['cameras'],'native_objects':mio['native_objects'],
       'has_characters':False,'has_interaction_logic':False,'canonical_area':True}
    assert set(records)==set(IDS),(set(records),set(IDS))
    for sid,r in records.items():
        r['native']='scenes/'+sid+'.blend';r['gltf']='scenes/'+sid+'.glb'
        r['primary_preview']='renders/room_day.png' if sid=='room' else 'renders/'+sid+'.png'
        r['description_zh']=DESCRIPTIONS[sid]
        r['canonical_area']=sid=='room'
        r['area_basis_zh']='已确认室内面积' if sid=='room' else '本轮可修改的美术方案尺寸'
        r['previews']=[r['primary_preview']]+[str(p.relative_to(out)) for p in sorted((out/'renders').glob(('room_*.png' if sid=='room' else sid+'__*.png'))) if str(p.relative_to(out))!=r['primary_preview']]
        assert abs(r['dimensions_m'][0]*r['dimensions_m'][1]-r['area_m2'])<.01,sid
    data={'project':'少女计划','version':'环境场景 V2','locations':[records[s] for s in IDS],
          'location_count':17,'native_scene_count':18,'units':'metres','master':'shoujo_town_v2_master.blend',
          'scope_aliases':{'residential':'父区域节点，无独立实体模型','school':'学校正门包含在field中',
                           'commerce':'商业街口包含在convenience入口街景中','leisure':'休闲区入口包含在park中'},
          'art_direction':'生活比例、正常门窗与薄家具、固定透视机位、冷暖灯光和克制的分段漫反射。',
          'export_note':'GLB为基础PBR交换模型。Blender的Eevee着色、程序纹理、阴影与配光不保证由游戏引擎自动复现。',
          'characters_and_interactions':'本次交付为静态环境，没有角色、骨骼、角色动画、碰撞或互动逻辑。',
          'provenance':'本包模型、图案与程序纹理均由本项目源脚本生成；没有打包第三方游戏模型、贴图、音乐或截图。'}
    (out/'asset_manifest.json').write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    return data

def make_catalog(out,data):
    esc=html.escape;records={r['location_id']:r for r in data['locations']}
    def img(rel,alt):
        path=out/rel
        # Encode a lighter preview inside this document; the original 1600×900
        # Blender PNG is kept byte-for-byte in renders/.
        stream=io.BytesIO()
        with Image.open(path) as im:im.convert('RGB').save(stream,format='JPEG',quality=88,optimize=True)
        src=base64.b64encode(stream.getvalue()).decode()
        return '<img loading="lazy" src="data:image/jpeg;base64,'+src+'" alt="'+esc(alt)+'">'
    scale=(out/'scale_comparison.svg').read_text();scale=scale[scale.index('<svg'):]
    sections=[]
    for title,gid,ids in GROUPS:
        cards=[]
        for sid in ids:
            r=records[sid];w,d,h=r['dimensions_m'];extra=[]
            for rel in r['previews'][1:]:
                label=Path(rel).stem.replace(sid+'__','').replace('room_','').replace('_',' ')
                extra.append('<figure>'+img(rel,r['title_zh']+' '+label)+'<figcaption>'+esc(label)+'</figcaption></figure>')
            cards.append('<article id="'+sid+'"><div class="card-title"><h3>'+esc(r['title_zh'])+'</h3><span>'+f'{w:g} × {d:g} m · {r["area_m2"]:g} ㎡'+'</span></div>'
              +img(r['primary_preview'],r['title_zh'])+'<p>'+esc(r['description_zh'])+'</p>'
              +'<p class="meta">'+('已确认：30㎡室内。阳台另计。' if sid=='room' else '面积为本轮美术方案，可继续修改。')+'</p>'
              +('<details><summary>查看其他机位</summary><div class="other-views">'+''.join(extra)+'</div></details>' if extra else '')+'</article>')
        sections.append('<section id="'+gid+'"><h2>'+title+'</h2><div class="cards">'+''.join(cards)+'</div></section>')
    doc='''<!DOCTYPE html><html lang="zh-CN"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>少女计划 · 场景 V2</title>
<style>
:root{font-family:"Noto Sans CJK SC","Microsoft YaHei",system-ui,sans-serif;color:#243945;background:#edf1ef;line-height:1.7}*{box-sizing:border-box}body{margin:0}main{max-width:1440px;margin:auto;padding:48px 32px 80px}header{max-width:1000px;margin-bottom:32px}h1{font-size:40px;line-height:1.25;margin:6px 0 20px;letter-spacing:-.02em}h2{font-size:27px;margin:52px 0 20px;border-top:1px solid #bac9c7;padding-top:24px}h3{margin:0;font-size:21px}.eyebrow{font-size:13px;color:#4e777c;letter-spacing:.15em}p{margin:12px 0}.lead{font-size:18px;color:#4b6169}.chips{display:flex;gap:10px;flex-wrap:wrap;margin:20px 0}.chips span,nav a{background:#dbe7e3;border:1px solid #bcd0c9;border-radius:5px;padding:6px 12px}.cards{display:grid;grid-template-columns:1fr 1fr;gap:24px}article{background:#fff;border:1px solid #d4dfdc;border-radius:8px;padding:18px;overflow:hidden;box-shadow:0 4px 15px #24394508}.card-title{display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin-bottom:14px}.card-title span{font-size:13px;white-space:nowrap;color:#506c73}img{display:block;width:100%;height:auto;border-radius:4px}.meta{font-size:12px;color:#637980}details{border-top:1px solid #dbe4e0;padding-top:12px;margin-top:12px}summary{cursor:pointer;color:#2a666a}.other-views{display:grid;gap:16px;margin-top:16px}figure{margin:0}figcaption{font-size:12px;color:#587078;margin-top:5px}.scale{background:#fff;padding:12px;border:1px solid #d4dfdc;border-radius:8px;overflow:auto}.scale svg{display:block;width:100%;height:auto;min-width:880px}nav{display:flex;gap:12px;flex-wrap:wrap}nav a{color:#275d62;text-decoration:none}footer{margin-top:48px;padding-top:20px;border-top:1px solid #bac9c7;font-size:13px;color:#587078}code{font-family:ui-monospace,monospace;background:#e8efec;padding:2px 5px;border-radius:3px}@media(max-width:850px){main{padding:28px 16px 50px}.cards{grid-template-columns:1fr}h1{font-size:30px}.card-title{display:block}.card-title span{display:block;margin-top:4px}}
</style><main><header><div class="eyebrow">SHOUJO PLAN · ENVIRONMENT STUDY / V2</div><h1>生活中的空间，<br>各自有合适的尺度。</h1><p class="lead">17处场景的真实Blender渲染。以正常门窗、家具和通路建立空间，使用透视机位、日光与局部暖灯组织画面。</p><div class="chips"><span>17处独立模型</span><span>统一米制</span><span>Blender + GLB</span><span>静态环境</span></div><p>每张图来自交付模型；同一场景的其他机位可展开查看。澪的30㎡为已确认面积，其余尺寸为本轮美术方案。模型文件与源脚本在完整包中，这份预览可单独离线打开。</p><nav><a href="#dimensions">尺寸对比</a><a href="#residential">居住</a><a href="#school">校园</a><a href="#commercial">商业</a><a href="#leisure">休闲</a></nav></header><section id="dimensions"><h2>尺寸对比</h2><div class="scale">'''+scale+'''</div></section>'''+''.join(sections)+'''<footer><p>总工程：<code>shoujo_town_v2_master.blend</code>。单场景文件在<code>scenes/</code>中，预览在<code>renders/</code>中。</p><p>Blender原生文件保留Eevee着色与配光。GLB使用基础PBR材质，进入游戏引擎后需配置该引擎的着色与灯光。角色和交互接入留在后续阶段。</p><p>风格研究参考：<a href="https://www.nestopi.co.jp/chillwithyou/">Chill with You 官方网站</a>。本包没有附带参考游戏的模型、贴图、音乐或截图。</p></footer></main></html>'''
    (out/'scene_catalog.html').write_text(doc,encoding='utf-8')

def make_readme(out,data,validation):
    rows=['名称 / location_id / 宽×深（米） / 主要占地（㎡）']
    for r in data['locations']:
        w,d,h=r['dimensions_m'];rows.append(f'{r["title_zh"]} / {r["location_id"]} / {w:g}×{d:g} / {r["area_m2"]:g}')
    txt='''少女计划｜完整场景 V2
====================

交付范围
17处独立静态场景，合并为一个Blender总工程；澪的公寓同时保留白天与夜晚场景，因此总工程有18个Blender Scene。每处场景另有独立.blend和.glb，附实际渲染、完整生成源码、尺寸图与清单。

打开方式
1. 先打开 scene_catalog.html 浏览所有场景与机位；这个HTML不依赖网络。
2. 用Blender 4.3.2打开 shoujo_town_v2_master.blend。右上方Scene下拉选择地点；澪对应Mio_Day/Mio_Night，其余使用location_id。
3. 小键盘0进入活动相机；F12使用保存好的Eevee设置渲染。室内保留完整墙和天花，查看室内请使用附带机位。检查平面时可在大纲中临时隐藏Ceiling或相应墙体集合。
4. scenes/内是逐场独立文件。模型以米计量，各个场景有自己的空间原点；总工程用独立Scene组织地点，并未把所有地点拼成一张无缝大地图。

尺寸与设定
仅澪的30㎡为已确认室内面积，含卫浴；阳台另计3.294㎡。其余面积、布局、座位数量与陈设是本轮可修改的美术方案，不新增人物家庭收入、产权或住址设定。
室内面积按主要室内矩形计算；户外数字是主要场地区域/取景段，远景和道路会继续延伸到它以外。尺寸图是面积与宽深对比，不是建筑施工图或小镇地理地图。

'''+ '\n'.join(rows)+'''

地图节点对应
residential是居住区父节点。学校正门school包含在field的校门机位；商业街口commerce包含在convenience入口街景；休闲区入口leisure包含在park入口。这轮没有增设新的地点。

模型与渲染
正常门窗和家具比例，薄桌板/金属构件、完整室内分隔、各场独立透视机位。操场方案为8道，第一道测量路径约400.001m；影院为40席。3处住宅卫浴通往后方设施的窄处按修改后的几何复核为0.75m。
所有截图均为交付Blender几何的直接渲染。完整源脚本位于sources/，Blender中的对象、门、窗和家具保持可编辑。

GLB的边界
GLB包括场景几何、基础PBR材质和相机，排除演示用灯光、天空/部分远景以及位置提示。Blender的程序木纹、布纹、Eevee分段漫反射、部分投影纹理和昼夜配光需要在目标引擎内按其渲染流程重建。GLB不是已经接好交互的游戏关卡。
本版是静态环境资产：没有角色、骨骼、角色动画、碰撞和交互逻辑；门等对象分开保存，但尚未实现开关或坐下行为。

素材来源
模型、书封图案、屏幕笔记、银幕画面和程序纹理均由本包脚本生成。没有附带第三方游戏模型、贴图、音乐或截图，也没有外部素材包依赖。
风格仅研究官方画面中的生活比例、室内机位与冷暖关系：https://www.nestopi.co.jp/chillwithyou/

重建
使用Blender 4.3.2内置Python、bpy、mathutils、NumPy与标准库，不需要额外pip安装。以下命令从解压目录执行：
blender -b -t 4 --python-exit-code 1 --python sources/room_v2_work/build_room_v2.py -- --out rebuilt_room --render final --export
blender -b -t 4 --python-exit-code 1 --python sources/town_v2_work/build_town_v2.py -- --group residential --out rebuilt_town --render final --extra --export
其余分组将residential替换为school、commercial或leisure。桌面/床品等共享源位于sources/room_v2_work。
可选的预览打包脚本另用Pillow；尺寸图脚本使用Matplotlib、fontTools与系统中文字体，已经生成好的预览和尺寸图无需这些依赖。

校验
原生总工程已核对17个location_id、18个Scene、米制单位、有效透视主镜、有限坐标以及打包图片依赖。17个GLB均检查容器长度、内部缓冲区与坐标范围；所有正式PNG为1600×900。关键空间和主机位已作人工目视检查。
详细记录见asset_manifest.json、native_validation.json与validation.json。
'''
    (out/'README.txt').write_text(txt,encoding='utf-8')

def main(out):
    data=make_manifest(out);glbs=[];pngs=[]
    for sid in IDS:glbs.append(check_glb(out/'scenes'/(sid+'.glb')))
    for p in sorted((out/'renders').glob('*.png')):
        dim=png_size(p);assert dim==(1600,900),(p,dim);pngs.append(p.name)
    for r in data['locations']:assert (out/r['primary_preview']).is_file(),r['location_id']
    native=json.loads((out/'native_validation.json').read_text());assert native['location_count']==17 and native['native_scene_count']==18
    validation={'native':native,'gltf':glbs,'renders':{'resolution':[1600,900],'count':len(pngs),'files':pngs},
                'reviewed_scope':'All 17 primary views; room day/night, circulation and selected additional views reviewed in Blender renders.'}
    (out/'validation.json').write_text(json.dumps(validation,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    make_readme(out,data,validation);make_catalog(out,data)
    src=out/'sources'
    for dirname in ['room_v2_work','town_v2_work']:
        dest=src/dirname;dest.mkdir(exist_ok=True,parents=True)
        for p in (HERE.parent/dirname).glob('*.py'):
            if not p.name.startswith('try_'):shutil.copy2(p,dest/p.name)
    archive=out.parent/'shoujo_town_v2_bundle.zip'
    include=['shoujo_town_v2_master.blend','README.txt','asset_manifest.json','native_validation.json','validation.json','scene_catalog.html','scale_comparison.svg','scale_comparison.png',
             'room_manifest.json','residential_manifest.json','school_manifest.json','commercial_manifest.json','leisure_manifest.json']
    with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED,compresslevel=6) as z:
        for rel in include:z.write(out/rel,'shoujo_town_v2/'+rel)
        for folder in ['scenes','renders','sources']:
            for p in sorted((out/folder).rglob('*')):
                if p.is_file() and p.suffix in ['.blend','.glb','.png','.py','.json','.txt']:
                    z.write(p,'shoujo_town_v2/'+str(p.relative_to(out)))
    with zipfile.ZipFile(archive) as z:
        assert z.testzip() is None
        assert len([n for n in z.namelist() if n.endswith('.glb')])==17
    print(json.dumps({'archive':str(archive),'archive_bytes':archive.stat().st_size,'locations':17,'native_scenes':18,'gltf_files':len(glbs),'render_images':len(pngs),'catalogue_bytes':(out/'scene_catalog.html').stat().st_size},ensure_ascii=False))

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--out',type=Path,default=HERE.parent/'town_scenes_v2');a=p.parse_args();main(a.out.resolve())
