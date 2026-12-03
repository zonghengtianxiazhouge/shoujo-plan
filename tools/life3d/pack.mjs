import { build } from "esbuild";
import { mkdir,copyFile,open,readFile,writeFile } from "node:fs/promises";
const dir="dist/少女计划";
const {places}=JSON.parse(await readFile("dist/life3d/places.json"));
const files=new Set(["mio.glb",...Object.values(places).map(p=>p.file)]);
await mkdir(dir+"/dist/life3d/places",{recursive:true});
for(const file of files){
  const path="dist/life3d/"+file, h=await open(path);
  try{
    const {buffer:b}=await h.read(Buffer.alloc(12));
    if(b.toString("ascii",0,4)!=="glTF"||b.readUInt32LE(8)!==(await h.stat()).size)
      throw Error(path+" 缺少完整 GLB，请执行 git lfs pull 后重新打包。");
  }finally{await h.close();}
  await copyFile(path,dir+"/"+path);
}
for(const name of ["index.html","life.html","studio.html","life3d/motions.json","life3d/places.json","life3d/Three-LICENSE.txt"])
  await copyFile("dist/"+name,dir+"/dist/"+name);
await build({entryPoints:["tools/serve-town-model.mjs"],outfile:dir+"/tools/serve-town-model.mjs",
  format:"esm",platform:"node",bundle:true,target:"node24",charset:"utf8"});
await writeFile(dir+"/启动3D.cmd",(await readFile("启动3D.cmd","utf8")).replace(/\r?\n/g,"\r\n"));
await writeFile(dir+"/试玩说明.txt",[
  "少女计划 · 澪的日常生活","",
  "完整解压到一个文件夹，双击「启动3D.cmd」。需 Node.js 24、支持 WebGL 2 的浏览器。默认不联网。",
  "游戏：http://127.0.0.1:4176/life.html　观察页可切换「文字」、选择近景或手部，右上角可切换画质和全屏。",
  "检片室：http://127.0.0.1:4176/studio.html　两分钟片段可「换一组」；也能选单个动作，拖动进度看细节。不读写游戏存档。",
  "请保留启动窗口。一局只开一个游戏页。离开前可在「设置 → 存档」下载手动档。退出时关闭网页和启动窗口。",
  "无需 Node.js 的文字版：双击 dist/index.html。和本机网址的缓存分开，手动档可互通。",
  "其他系统：在解压目录运行 node tools/serve-town-model.mjs --3d，再打开游戏网址。",
  "项目内非商业试玩。Three.js 许可见 dist/life3d/Three-LICENSE.txt。"
].join("\r\n"));
console.log(dir+"："+files.size+" 个完整模型。");
