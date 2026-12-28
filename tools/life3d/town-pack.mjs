// Review package runs directly from disk. No server, model endpoint or save access.
import {buildInspection} from "../inspection-build.mjs";
import {writeTownPage} from './town-page.mjs';
import {copyFile,writeFile} from "node:fs/promises";
import {join} from "node:path";
const output=process.argv[2]||'dist/青庭町',models=process.argv[3]||'assets/life3d';
const code=await buildInspection({stdin:{contents:'import {openWalk} from "./src/life3d/walk/entry.ts";void openWalk(true);',resolveDir:process.cwd()},
 loader:{'.html':'text'},target:'es2022',charset:'utf8',bundle:true,write:false,minify:true,legalComments:'inline'});
const file=join(output,'青庭町散步.html');
await writeTownPage(file,models,code.outputFiles[0].text);
await copyFile('node_modules/three/LICENSE',join(output,'Three-LICENSE.txt'));
await writeFile(join(output,'先从这里出发.txt'),[
 '青庭町　｜　扮演澪，自由探索',
 '',
 '双击「青庭町散步.html」，用支持 WebGL 2 的浏览器打开。无需安装、联网或读档。',
 '从公寓前出发。按 WASD 或方向键行走。触屏用左手滑动，推远跑步，右手滑动环视。',
 '按 M，选「青庭校园」→「教学楼」→「高二教室」。点「只指路」自己沿星光走，或「在此出发」直接从教室开始。',
 '也能选「步行前往」或「跑步前往」让澪自己走，方向键或 WASD 随时接手。',
 '',
 '放学后，不急着回家',
 '　到商店街　青庭站月台 → 青庭写真馆 → 街角咖啡厅 → 镇上书店',
 '　去田野　　绣球小径 → 田间小路 → 稻穗神社',
 '　沿着水走　河岸步道 → 小镇公园 → 紫藤长廊 → 水车小屋',
 '晴天到写真馆门前找一只橘猫。在长椅前停下，按空格坐下。再按一次或走动起身。切到雨夜，可以从咖啡馆看街上的灯。',
 '',
 'Shift 跑步　　拖动鼠标或 Q / E 环视　　滚轮推拉　　F 切换正背面',
 'V 第一人称　　T 切换时间和天气　　H 隐藏或恢复界面　　M 地图',
 '在地图上也可以直接点路面。电车和汽车是运行中的街景，不能乘坐。',
 '',
 '拖动地图，滚轮或双指缩放，点右下角「选区」直达街区。右键或 Esc 逐级返回。',
 '本页仅供检查场景、路线和视角。人物生活、上课和写字请在 Windows 客户端中观察。',
 '项目内非商业检片。Three.js 许可见 Three-LICENSE.txt。'
].join('\r\n'));
console.log(file);
