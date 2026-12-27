import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { build } from "esbuild";
import builder from "./builder.cjs";
import {largeJob,stageReserve} from "./storage.mjs";
import {clearStage,recordStage} from "./windows-slots.mjs";
import { buildTrace } from "./trace/build.mjs";
import { mkdir,readFile,writeFile,copyFile,readdir } from "node:fs/promises";
import { join,resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { stageResources } from "./resource-build.mjs";
import { gameIcon } from "./icon.mjs";
import { playerCSS } from "../tools/player-theme.mjs";

const desktop=fileURLToPath(new URL("./",import.meta.url)),root=resolve(desktop,"..");
const app=resolve(desktop,builder.directories.app),stage=resolve(app,".."),renderer=join(app,"renderer"),resources=join(stage,"game-assets");
// package:win owns the lock and creates a fresh, private stage. Explicit
// prepare:client keeps its traditional single .stage for dev and trace.
await using lock=process.env.SHOUJO_WIN_JOB?null:await largeJob(stageReserve);
if(!process.env.SHOUJO_WIN_JOB)await clearStage(desktop);
await mkdir(stage);
await mkdir(renderer,{recursive:true});await mkdir(resources,{recursive:true});
const tracked=existsSync(join(root,".git"));
const revision=tracked?execFileSync("git",["rev-parse","--short=9","HEAD"],{cwd:root,encoding:"utf8",windowsHide:true}).trim():"源码导出";
const dirty=tracked&&execFileSync("git",["status","--porcelain","--untracked-files=no"],{cwd:root,encoding:"utf8",windowsHide:true}).trim();
const buildLabel=revision+(dirty?" · 本地修改":"");
const game=await build({
  absWorkingDir:root,entryPoints:["src/life3d/desktop.ts"],outfile:join(renderer,"game.js"),
  bundle:true,format:"iife",platform:"browser",target:"es2022",loader:{".html":"text"},
  define:{__SHOUJO_BUILD__:JSON.stringify(buildLabel),__SHOUJO_DESKTOP__:"true",__SHOUJO_MODEL_DEBUG__:String(process.env.SHOUJO_HIDE_MODEL_DIAGNOSTICS!=="1")},
  // Trial factories register nothing on import. Drop their data initializers along with the unused factory.
  plugins:[{name:"trial-factories",setup(build){
    build.onResolve({filter:/^\.\/town-trials\.ts$/},args=>({path:resolve(args.resolveDir,args.path),sideEffects:false}));
  }}],
  minify:true,legalComments:"inline",charset:"utf8",metafile:true,
});
const worker=await build({absWorkingDir:root,entryPoints:["src/life3d/walk/town-worker.ts"],outfile:join(renderer,"town-worker.js"),bundle:true,format:"iife",platform:"browser",target:"es2022",minify:true,legalComments:"inline",metafile:true});
// Shared save readers and offline town dialogue stay. Scenario factories and trial transports do not.
const excluded=new Set([
  "src/app/town-trials.ts","src/observation/world.ts","src/content/observation-campus.ts",
  "src/content/life-lab.ts","src/content/story-lab.ts","src/content/interaction-lab.ts","src/content/divine-lab.ts",
  "src/model/story-mock.ts","src/model/wish-mock.ts","src/content/town/practice-methods.ts",
  "src/content/town/actor-dossiers.ts","src/content/town/mio-language.ts","src/content/town/persona-growth.ts",
  "src/content/town/experience-appraisals.ts","src/content/town/recall-domains.ts",
  "src/interaction/evolution.ts","src/interaction/mio-narrative-review.ts",
  "src/interaction/practice-choice.ts","src/interaction/practice-isolation.ts",
  "src/interaction/practice-measure.ts","src/interaction/practice-shadow.ts",
  "src/player/browser.ts","src/player/text-renderer.ts","src/player/panels.ts","src/player/mio-panels.ts",
  "src/observation/town-prose.ts","src/observation/player-prose.ts","src/observation/scene-prose.ts",
  "src/observation/detail-prose.ts","src/observation/prose-transition.ts"]);
for(const output of [...Object.values(game.metafile.outputs),...Object.values(worker.metafile.outputs)]){
  for(const [file,info] of Object.entries(output.inputs)){
    if(info.bytesInOutput&&(excluded.has(file)||file.startsWith("src/adapters/r-series-")))throw Error("Non-player code in the Windows renderer: "+file);
  }
}
await writeFile(join(renderer,"game.css"),await playerCSS(true));
await copyFile(join(root,"src/player/JasonHandwriting1.woff2"),join(renderer,"JasonHandwriting1.woff2"));
await copyFile(join(root,"src/player/diary-mio.png"),join(renderer,"diary-mio.png"));
await copyFile(join(root,"src/player/JasonHandwriting1-OFL.txt"),join(resources,"JasonHandwriting1-OFL.txt"));
const csp="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' blob:; media-src 'self' blob:; font-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'; frame-src 'none'";
const html=`<!doctype html>
<html lang="zh-CN"><head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="${csp}">
  <meta name="theme-color" content="#f6efe6"><title>少女计划 · 观察</title>
  <link id="player-style" rel="stylesheet" href="./game.css">
</head><body>
  <main id="player" hidden></main>
  <script src="./game.js"></script>
</body></html>`;
await writeFile(join(renderer,"index.html"),html);
const manifest=await stageResources(root,resources);
await buildTrace(stage);
await writeFile(join(resources,"manifest.json"),JSON.stringify(manifest,null,2)+"\n");
await copyFile(join(root,"node_modules/three/LICENSE"),join(resources,"Three-LICENSE.txt"));
const helpers=(await readdir(desktop)).filter(n=>/^host(?:-[a-z0-9-]+)?\.cjs$/.test(n));
for(const n of ["main.cjs","preload.cjs","voice-hearing.json",...helpers])await copyFile(join(desktop,n),join(app,n));
const v=JSON.parse(await readFile(join(root,"package.json"),"utf8")).version;
await writeFile(join(app,"package.json"),JSON.stringify({name:"shoujo-plan",productName:"少女计划",version:v,buildLabel,private:true,description:"少女计划 · 一座小镇，四段独立的生活。",author:"Project Shoujo",main:"main.cjs"}));
await writeFile(join(stage,"icon.png"),gameIcon());
if(!process.env.SHOUJO_WIN_JOB)await recordStage(desktop);
console.log("Desktop renderer + "+Object.keys(manifest.files).length+" lazy assets ("+Object.values(manifest.files).reduce((s,x)=>s+x.size,0)+" bytes).");
