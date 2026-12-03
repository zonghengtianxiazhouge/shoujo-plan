少女计划｜完整场景 V2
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

名称 / location_id / 宽×深（米） / 主要占地（㎡）
澪的公寓 / room / 5×6 / 30
千夏的家 / chinatsu-home / 8.6×8 / 68.8
莉奈的家 / rina-home / 7.4×7.8 / 57.72
诗织的家 / shiori-home / 8.4×8.6 / 72.24
居民街道 / street / 72×28 / 2016
高二教室 / classroom / 9.2×8.4 / 77.28
学校食堂 / canteen / 18×12 / 216
学校图书馆 / library / 16×12 / 192
学校操场 / field / 128×220 / 28160
教学楼天台 / rooftop / 22×14 / 308
便利店 / convenience / 9×12 / 108
超市 / supermarket / 20×16 / 320
书店 / bookstore / 8×11 / 88
咖啡馆 / cafe / 9×8.5 / 76.5
小镇公园 / park / 64×46 / 2944
河岸步道 / river / 80×36 / 2880
小镇电影院 / cinema / 12×18 / 216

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
