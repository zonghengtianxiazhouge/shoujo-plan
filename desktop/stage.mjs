import { build } from "esbuild";
import { mkdir,readFile,writeFile,copyFile,readdir,rm } from "node:fs/promises";
import { join,resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { stageResources } from "./resource-build.mjs";
import {parseArgs} from "node:util";
import { gameIcon } from "./icon.mjs";
import { playerCSS } from "../tools/player-theme.mjs";

const {values}=parseArgs({options:{"g1-input":{type:"string"},"g1-fixtures":{type:"boolean"},"g1-sdk":{type:"string"},"g1-archive":{type:"string"}}});
if(values["g1-input"]&&values["g1-fixtures"]||!values["g1-input"]&&(values["g1-sdk"]||values["g1-archive"]))throw Error("Choose a single independent author input; use SDK only with a private author file.");
const desktop=fileURLToPath(new URL("./",import.meta.url)),root=resolve(desktop,"..");
const stage=join(desktop,".stage"),app=join(stage,"app"),renderer=join(app,"renderer"),resources=join(stage,"game-assets");
// Only delete our own generated work area. Never delete source assets or userData.
await rm(stage,{force:true,recursive:true});
await mkdir(renderer,{recursive:true});await mkdir(resources,{recursive:true});
await build({absWorkingDir:root,entryPoints:["src/life3d/entry.ts"],outfile:join(renderer,"game.js"),bundle:true,format:"iife",platform:"browser",target:"es2022",loader:{".html":"text"},define:{__SHOUJO_MODEL_DEBUG__:String(process.env.SHOUJO_HIDE_MODEL_DIAGNOSTICS!=="1")},minify:true,legalComments:"inline",charset:"utf8"});
await writeFile(join(renderer,"game.css"),await playerCSS(true));
await copyFile(join(root,"src/player/JasonHandwriting1.woff2"),join(renderer,"JasonHandwriting1.woff2"));
await copyFile(join(root,"src/player/JasonHandwriting1-OFL.txt"),join(resources,"JasonHandwriting1-OFL.txt"));
const csp="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' blob:; media-src 'self' blob:; font-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'; frame-src 'none'";
let html=await readFile(join(root,"src/player/index.html"),"utf8");
function replaceOnce(match,to){if(html.split(match).length!==2)throw Error("Web entry contract changed: "+match);html=html.replace(match,to);}
replaceOnce(html.match(/<meta http-equiv="Content-Security-Policy"[^>]+>/)?.[0]??"CSP NOT FOUND",'<meta http-equiv="Content-Security-Policy" content="'+csp+'">');
replaceOnce('<style id="player-style">/* INLINE_STYLE */</style>','<link id="player-style" rel="stylesheet" href="./game.css">');
replaceOnce('<script><!-- INLINE_SCRIPT --></script>','<script src="./game.js"></script>');
await writeFile(join(renderer,"index.html"),html);
const manifest=await stageResources(root,resources);
await writeFile(join(resources,"manifest.json"),JSON.stringify(manifest,null,2)+"\n");
await copyFile(join(root,"node_modules/three/LICENSE"),join(resources,"Three-LICENSE.txt"));
const helpers=(await readdir(desktop)).filter(n=>/^host(?:-[a-z0-9-]+)?\.cjs$/.test(n));
for(const n of ["entry.cjs","main.cjs","preload.cjs",...helpers])await copyFile(join(desktop,n),join(app,n));
if(values["g1-input"]||values["g1-fixtures"]){
  const {attachElectronAuthor}=await import("../tools/presentation/attach-electron-author.mjs");
  await attachElectronAuthor({root,app,stage,input:values["g1-input"],fixtures:values["g1-fixtures"],sdk:values["g1-sdk"],archive:values["g1-archive"]});
}
const v=JSON.parse(await readFile(join(root,"package.json"),"utf8")).version;
await writeFile(join(app,"package.json"),JSON.stringify({name:"shoujo-plan",productName:"少女计划",version:v,private:true,description:"少女计划 · 一座小镇，四段独立的生活。",author:"Project Shoujo",main:"entry.cjs"}));
await writeFile(join(stage,"icon.png"),gameIcon());
console.log("Desktop renderer + "+Object.keys(manifest.files).length+" lazy assets ("+Object.values(manifest.files).reduce((s,x)=>s+x.size,0)+" bytes).");
