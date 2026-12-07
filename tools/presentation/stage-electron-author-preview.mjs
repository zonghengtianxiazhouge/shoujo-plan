/** Build a local, independent Electron author app. No client build or remote fetch. */
import {createHash} from "node:crypto";
import {copyFile,mkdir,readFile,realpath,rm,stat,writeFile} from "node:fs/promises";
import {basename,dirname,isAbsolute,join,relative,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {parseArgs} from "node:util";
import {build} from "esbuild";
import {parseSceneCatalog} from "../../src/presentation/catalog.ts";
import {prepareCubismR5} from "./cubism-r5-provision.mjs";
import {compileLiveBindings} from "./electron-author/live-bindings.mjs";
import shaderCatalog from "./electron-author/shaders.cjs";
import {compileScene,resolveScene} from "../../src/presentation/schema.ts";

const root=fileURLToPath(new URL("../..",import.meta.url));
const hostSource=join(root,"tools/presentation/electron-author");
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
const packKey="content/story/author-pack.json";
const mib=1024*1024;
const prototypeGlb=new Map([
  ["life3d/mio.glb","4982526c3605001dbf3777b1b138ae5338d1ddd78f8ae6c8168294ffae54cf0a"],
  ["life3d/characters/rina/rigged.glb","598b54653f886bd0aaee9937207ae4025266b5460c3d5fefade20d491ecdddfc"],
]);
const images=new Set([".png",".jpg",".jpeg",".webp",".avif"]);
const audio=new Set([".wav",".ogg",".mp3",".m4a"]);
const inside=(base,path)=>{
  const rel=relative(base,path);
  return !isAbsolute(rel)&&!/^\.\.(?:[\\/]|$)/.test(rel);
};
async function bytes(path,max,expected) {
  const file=await stat(path);
  if(!file.isFile()||file.size<=0||file.size>max||(expected!==undefined&&expected!==file.size))throw Error("文件大小或类型无效："+path);
  const body=await readFile(path);
  if(body.length!==file.size)throw Error("读取期间文件大小改变："+path);
  return body;
}
async function json(path){return JSON.parse((await bytes(path,2*mib)).toString("utf8"));}
function allowed(pin) {
  const ext=pin.key.slice(pin.key.lastIndexOf(".")).toLowerCase();
  if(prototypeGlb.has(pin.key))return pin.purpose==="actor"&&prototypeGlb.get(pin.key)===pin.sha256&&pin.sizeBytes<=32*mib;
  if(pin.key.startsWith("content/live2d/"))return pin.purpose==="actor"&&[".moc3",".png",".webp",".json"].includes(ext)&&pin.sizeBytes<=32*mib;
  if(pin.sizeBytes>16*mib)return false;
  if(["actor","background","cg"].includes(pin.purpose))
    return (pin.purpose!=="actor"||pin.key.startsWith("content/portraits/"))&&images.has(ext);
  return ["bgm","ambience","sfx","voice"].includes(pin.purpose)&&audio.has(ext);
}

const {values}=parseArgs({options:{input:{type:"string"},fixtures:{type:"boolean"},out:{type:"string"},sdk:{type:"string"},archive:{type:"string"}}});
if((!values.input===!values.fixtures)||!values.out)
  throw Error("Use (--input <trusted local author-bundle.json> | --fixtures) --out <a new directory outside the checkout>.");
const target=resolve(values.out);
const parent=await realpath(dirname(target));
const out=join(parent,basename(target));
if(inside(root,target)||inside(await realpath(root),out)||!inside(parent,out)||out===parent)
  throw Error("Staged author files must be kept outside the checkout.");

const input=values.input?await realpath(values.input):undefined;
const originalFolder=input?dirname(input):join(root,"tests/fixtures/presentation");
const bundle=input ? await json(input) : {catalog:await json(join(originalFolder,"catalog.json")),
  scenes:await Promise.all(["agreed","deferred"].map(id=>json(join(originalFolder,id+".json"))))};
const catalog=parseSceneCatalog(bundle.catalog);
if(catalog.actors.some(a=>a.renderer==="gltf"&&!prototypeGlb.has(a.appearanceKey)))throw Error("GLB 仅接受已验证的原型。");
if(!Array.isArray(bundle.scenes)||!bundle.scenes.length||bundle.scenes.length>24||bundle.scenes.some(s=>s?.mode!=="preview"))
  throw Error("独立预览需要 1–24 个 preview 剧本。");
const scenes=await Promise.all(bundle.scenes.map(s=>(Object.hasOwn(s,"scriptHash")?resolveScene:compileScene)(s,catalog,sha)));
const usedAppearances=new Set(scenes.flatMap(s=>s.contentSnapshot.actors.map(a=>a.appearanceKey)));
const hasLive=catalog.actors.some(a=>usedAppearances.has(a.appearanceKey)&&a.renderer==="live2d");
if(hasLive&&(!values.sdk||!values.archive))throw Error("真实 Live2D 需要本机已获许可的固定版 SDK 与原 ZIP。");
if(!hasLive&&(values.sdk||values.archive))throw Error("此包没有 Live2D，不装配 SDK。");
const sdk=hasLive?await prepareCubismR5(values.sdk,values.archive):undefined;
const mappings=bundle.resourceFiles??{};
if(!mappings||typeof mappings!=="object"||Array.isArray(mappings)||
  Object.keys(mappings).some(k=>!catalog.assets.some(a=>a.key===k)))
  throw Error("resourceFiles 有未知资源。");
const pins=new Map(scenes.flatMap(s=>s.resources.map(pin=>[pin.key,pin])));
const files=new Map();
let accumulated=0;
for(const pin of pins.values()){
  if(!allowed(pin))throw Error("此独立舞台不接受该资源类型、大小或摘要："+pin.key);
  if(!input)continue;
  if(accumulated+pin.sizeBytes>256*mib)throw Error("私有资源上限 256 MiB。");
  const local=Object.hasOwn(mappings,pin.key)?mappings[pin.key]:undefined;
  if(typeof local!=="string"||!local||isAbsolute(local))throw Error("缺少作者包内的相对资源文件："+pin.key);
  const path=await realpath(resolve(originalFolder,local));
  if(!inside(originalFolder,path))throw Error("资源不得指向作者包之外："+pin.key);
  const data=await bytes(path,32*mib,pin.sizeBytes);
  if(sha(data)!==pin.sha256)throw Error("实际内容 SHA-256 与剧本清单不符："+pin.key);
  if(prototypeGlb.has(pin.key)&&data.subarray(0,4).toString()!=="glTF")throw Error("需要实际 GLB，不能使用 LFS 指针。");
  accumulated+=data.length;
  if(pin.key.endsWith(".moc3")&&data.subarray(0,4).toString()!=="MOC3")throw Error("不是可运行 MOC3："+pin.key);
  files.set(pin.key,{kind:pin.key.startsWith("life3d/")?"models":pin.key.split("/")[1],data});
}
const appearances=compileLiveBindings(catalog,files,bundle.live2dBindings,usedAppearances);
const playerScenes=bundle.playerScenes??[scenes[0].sceneInstanceId];
if(!Array.isArray(playerScenes)||playerScenes.length<1||playerScenes.length>2||new Set(playerScenes).size!==playerScenes.length||
    playerScenes.some(id=>typeof id!=="string"||scenes.filter(sc=>sc.sceneInstanceId===id).length!==1))
  throw Error("独立试玩须固定 1–2 个已经编译的作者片段；玩家不选择人物的结果。");
const pack=Buffer.from(JSON.stringify({catalog,scenes,playerScenes,fileKeys:[...files.keys()],appearances}));
if(pack.length>2*mib)throw Error("预览清单上限 2 MiB。");
files.set(packKey,{kind:"story",data:pack});
const bundleJs=await build({absWorkingDir:root,entryPoints:[join(hostSource,"renderer.ts")],
  bundle:true,write:false,platform:"browser",format:"iife",target:"es2022",minify:true,legalComments:"inline",
  alias:{"@g1-author-driver":join(hostSource,sdk?"native-on.mjs":"native-off.ts")},plugins:sdk?[sdk.plugin]:[]});
const shellCss=await readFile(join(root,"src/presentation/preview.css"),"utf8");
const runtimeTag=sdk?'<script defer src="./g1-cubism-local/live2dcubismcore.min.js"></script>':"";
const shellHtml='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
  '<title>少女计划 · G1 作者预览</title><link rel="stylesheet" href="./game.css"><body>'+
  '<aside class="authorbar"><label>打开独立预览剧本 <input id="author-file" type="file" accept=".json,application/json" disabled></label>'+
  '<p id="author-status" role="status">正在校验剧本。</p><p id="author-diagnostic" aria-live="polite"></p></aside><main id="preview"></main>'+
  runtimeTag+'<script defer src="./game.js"></script></body></html>';
const playerHtml='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
  '<title>少女计划 · 独立剧情</title><link rel="stylesheet" href="./game.css"><body class="g1-player">'+
  '<main id="preview"><p id="stage-loading" role="status">正在打开这一幕。</p></main>'+runtimeTag+'<script defer src="./game.js"></script></body></html>';
const css='body{margin:0;height:100dvh;display:grid;grid-template-rows:auto minmax(0,1fr);background:#10151f;color:#d6cced}'+
  '.authorbar{box-sizing:border-box;min-height:39px;padding:6px 13px;display:flex;align-items:center;gap:4px 14px;flex-wrap:wrap;font:12px system-ui}'+
  '.authorbar input{max-width:220px}.authorbar p{margin:0;max-height:50px;overflow:auto;overflow-wrap:anywhere}#author-diagnostic{color:#f1baad}'+shellCss+
  '.story-header{top:3%;left:2.5%;right:auto;max-width:25%;pointer-events:none}.story-header small{display:none}'+
  '.story-header h1{font-size:clamp(12px,1.2vw,18px);margin:0;padding:4px 9px;border-radius:8px;background:#101522a8;letter-spacing:.04em}'+
  '.g1-player,.g1-player .story-preview{grid-template-rows:minmax(0,1fr)}.g1-player #stage-loading{padding:16px}.g1-player .story-header small{display:block;font-size:10px;margin-bottom:4px;letter-spacing:.07em;text-shadow:0 1px 3px #15182a}';

// A valid stage is a fresh output, never overwrites the user's existing folder
// and never alters the source bundle or the default game packaging directory.
await mkdir(out);
try{
  const put=async(key,data)=>{
    const path=join(out,key);
    await mkdir(dirname(path),{recursive:true});
    await writeFile(path,data,{flag:"wx"});
  };
  if(sdk){
    // Distributable runtime remains as an exact independent file. Do not bundle the official ZIP, samples or editor.
    const notices={"Core/LICENSE.md":"b81e37048010ef1d336106151201a0323c3309cae44aecdedf57831fe88fa991",
      "Core/RedistributableFiles.txt":"d16c123688299e1e69a7f5ebc01b3bd75a8d408c024002a7d35b2aae94003f8c",
      "Framework/LICENSE.md":"7ed849bff1e6499aa7cd882e47d246ddbbe06817c1e84cb974df949488302614"};
    for(const [key,hash] of Object.entries(notices)){
      const file=await realpath(join(values.sdk,key)),base=await realpath(values.sdk);
      if(!inside(base,file))throw Error("授权文件不属于此 SDK");
      const bytes=await readFile(file);
      if(sha(bytes)!==hash)throw Error("官方授权文件与锁定的 5-r.5 不符："+key);
      await put("assets/licenses/Live2D/"+key,bytes);
    }
    await put("assets/licenses/Live2D/SHA256SUMS.txt",Object.entries(notices).map(([p,h])=>h+"  "+p).join("\n")+"\n");
  }
  const filesIndex=Object.fromEntries([...files].map(([k,{kind,data}])=>[k,{kind,size:data.length,sha256:sha(data)}]));
  await Promise.all([
    put("renderer/index.html",shellHtml),put("renderer/play.html",playerHtml),put("renderer/game.css",css),put("renderer/game.js",bundleJs.outputFiles[0].contents),
    ...(sdk?[put("renderer/locked-runtime/live2dcubismcore.min.js",sdk.core)]:[]),
    put("assets/manifest.json",JSON.stringify({version:1,files:filesIndex})),
    copyFile(join(hostSource,"main.cjs"),join(out,"main.cjs")),copyFile(join(hostSource,"cleanup.cjs"),join(out,"cleanup.cjs")),copyFile(join(hostSource,"shaders.cjs"),join(out,"author-shaders.cjs")),copyFile(join(hostSource,"host.cjs"),join(out,"author-host.cjs")),
    copyFile(join(root,"desktop/host-assets.cjs"),join(out,"host-assets.cjs")),
    ...(sdk?[...sdk.shaders].map(([name,data])=>{if(!shaderCatalog.shaderPaths.has(name))throw Error("未知 SDK 着色器");return put("renderer/locked-shaders/"+name,data);}):[]),
    ...Array.from(files,([k,{data}])=>put("assets/"+k,data)),
  ]);
  // Publish the app entry last, after all required resources exist.
  await put("package.json",JSON.stringify({name:"shoujo-g1-author-preview",version:"0.1.0",private:true,main:"main.cjs"}));
} catch(error) {
  await rm(out,{recursive:true,force:true});
  throw error;
}
console.log("Staged "+scenes.length+" isolated scene(s), "+(files.size-1)+" local resource(s); "+out);
