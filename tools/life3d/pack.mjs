import sceneCatalog from "../../src/presentation/samples/after-school.catalog.json" with {type:"json"};
import { build } from "esbuild";
import { illustratedLayers } from "../../src/player/atlas-files.ts";
import { artFiles } from "../../src/life3d/atelier-list.ts";
import { createHash } from "node:crypto";
import { dirname } from "node:path";
import { mkdir,copyFile,open,readFile,rm,writeFile } from "node:fs/promises";
const dir="dist/少女计划";
await rm(new URL("../../dist/少女计划/dist/index.html",import.meta.url),{force:true});
const {places}=JSON.parse(await readFile("dist/life3d/places.json"));
const files=new Set(["mio.glb","town.glb","training.glb","deck-table.glb",...["chinatsu","new_friend","rina"].map(id=>`characters/${id}/rigged.glb`),...Object.values(places).map(p=>p.file)]);
await mkdir(dir+"/dist/life3d/places",{recursive:true});
for(const file of artFiles.values())files.add(file);
for(const file of files){
  const path="dist/life3d/"+file, h=await open(path);
  try{
    const {buffer:b}=await h.read(Buffer.alloc(12));
    if(b.toString("ascii",0,4)!=="glTF"||b.readUInt32LE(8)!==(await h.stat()).size)
      throw Error(path+" 缺少完整 GLB，请执行 git lfs pull 后重新打包。");
  }finally{await h.close();}
  await mkdir(dirname(dir+"/"+path),{recursive:true});
  await copyFile(path,dir+"/"+path);
}
await mkdir(dir+"/dist/life3d/atlas",{recursive:true});
for(const name of [...illustratedLayers.map(file=>"life3d/"+file),"life.html","studio.html","cast.html","stage.css","inspector.js","life3d/motions.json","life3d/places.json","life3d/plan.json","life3d/Three-LICENSE.txt"])
  await copyFile("dist/"+name,dir+"/dist/"+name);
// file:// cannot fetch sibling GLBs. Keep the normal server edition small;
// the double-click edition embeds the same resources without relaxing CSP.
const html=await readFile("dist/life.html","utf8"), split=html.indexOf("</head>");
const entry=await open(dir+"/打开3D.html","w");
try{
  await entry.writeFile(html.slice(0,split));
  for(const file of ["places.json","motions.json","plan.json",...illustratedLayers,...files]){
    const data=await readFile("dist/life3d/"+file);
    await entry.writeFile('<script type="application/octet-stream" id="life3d:'+file+'">'+data.toString("base64")+'</script>\n');
  }
  for(const {key,sizeBytes,sha256} of sceneCatalog.assets)if(key.startsWith("content/")){
    const data=await readFile("dist/"+key);
    if(data.byteLength!==sizeBytes||createHash("sha256").update(data).digest("hex")!==sha256)throw Error("演出资源未就绪："+key);
    await mkdir(dirname(dir+"/dist/"+key),{recursive:true});await copyFile("dist/"+key,dir+"/dist/"+key);
    await entry.writeFile('<script type="application/octet-stream" id="content:'+key+'">'+data.toString("base64")+'</script>\n');
  }
  await entry.writeFile(html.slice(split));
}finally{await entry.close();}
await build({entryPoints:["tools/serve-town-model.mjs"],outfile:dir+"/tools/serve-town-model.mjs",
  format:"esm",platform:"node",bundle:true,target:"node24",charset:"utf8"});
await writeFile(dir+"/启动3D.cmd",(await readFile("启动3D.cmd","utf8")).replace(/\r?\n/g,"\r\n"));
await writeFile(dir+"/试玩说明.txt",[
  "少女计划 · 澪的日常生活","",
  "完整解压后，双击「打开3D.html」可离线直接玩，无需 Node.js。需支持 WebGL 2 的浏览器。",
  "选「开始」进入生活。左上角时钟可以调速，右上角直接存读档、打开设置。地图、日记和手账会随进度开放。",
  "想扮演澪，开场选「自由探索」，或在 3D 生活中点左下角罗盘、按 G。退出时回到原来的生活进度。",
  "WASD 或方向键走，Shift 跑，拖动环视，V 第一人称，T 切换天气。按 M 打开地图，选「只指路」自己走，或「在此出发」直接换起点。右键或 Esc 逐级返回。",
  "试试站前商店街 → 青庭写真馆 → 在此出发。出门后在长椅前停下，按空格和橘猫一起坐坐。",
  "正常观察时选「青庭町」画质，可在同一座小镇看澪生活。其他画质保留原来场景。",
  "使用原来的本机存档或打开检片室：安装 Node.js 24，双击「启动3D.cmd」。两个入口用手动存档互通。",
  "游戏：http://127.0.0.1:4176/life.html　鼠标移到画面底部中央可切换文字、观察对象；点相机调整镜头和画质。",
  "检片室：http://127.0.0.1:4176/studio.html　两分钟片段可「换一组」；也能选单个动作，拖动进度看细节。不读写游戏存档。",
  "请保留启动窗口。一局只开一个游戏页。离开前可在右上角「存读档」下载手动档。退出时关闭网页和启动窗口。",
  "其他系统：在解压目录运行 node tools/serve-town-model.mjs --3d，再打开游戏网址。",
  "项目内非商业试玩。Three.js 许可见 dist/life3d/Three-LICENSE.txt。"
].join("\r\n"));
console.log(dir+"："+files.size+" 个完整模型。");
