import {townModels,townData,publishLocations,removeRetiredModels} from "./life3d/game-assets.mjs";
import {illustratedLayers} from "../src/player/atlas-files.ts";
import sceneCatalog from "../src/presentation/samples/after-school.catalog.json" with {type:"json"};
import { dirname } from "node:path";
import { browserOptions,browserPage } from "./browser-page.mjs";
import { cp, mkdir, writeFile } from "node:fs/promises";
import { build } from "esbuild";

// Local inspection only. Distribution is always desktop/package-win.mjs.
await mkdir("dist",{recursive:true});
for (const [entry,page,target] of [
  ["src/life3d/desktop.ts", "../src/player/index.html", "dist/life.html"],
  ["src/life3d/studio.ts", "../src/life3d/studio.html", "dist/studio.html"],
]) {
  const html=await browserPage({entryPoints:[entry]},page,{webgl:target==="dist/life.html"});
  await writeFile(target, html, "utf8");
  console.log("本机检片："+target);
}
{
  const inspector=await build({...browserOptions,entryPoints:["src/life3d/inspector.ts"],format:"esm"});
  await writeFile("dist/inspector.js",inspector.outputFiles[0].text);
  await cp("src/life3d/cast-inspector.html","dist/cast.html");
  await cp("src/life3d/cast-inspector.css","dist/stage.css");
  await removeRetiredModels("dist/life3d");
  for(const file of [...townModels,...townData,...illustratedLayers]){
    const source="assets/life3d/"+file,target="dist/life3d/"+file;
    await mkdir(dirname(target),{recursive:true});
    if(file==="places.json")await publishLocations(source,target);
    else await cp(source,target);
  }
  for(const {key} of sceneCatalog.assets)if(key.startsWith("content/")){
    await mkdir(dirname("dist/"+key),{recursive:true});
    await cp("assets/game-content/"+key.slice(8),"dist/"+key);
  }
  await cp("node_modules/three/LICENSE","dist/life3d/Three-LICENSE.txt");
}
