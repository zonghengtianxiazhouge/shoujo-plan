import sceneCatalog from "../src/presentation/samples/after-school.catalog.json" with {type:"json"};
import { dirname } from "node:path";
import { chartLayers } from "../src/player/atlas-files.ts";
import { playerCSS } from "./player-theme.mjs";
import { albumMedia } from "../src/presentation/album-media.ts";
import { createHash } from "node:crypto";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";

const read = path => readFile(new URL(path, import.meta.url), "utf8");
const css = await playerCSS();
// Store large illustrations outside the stylesheet. The diary can start an
// asynchronous image load before the player opens the first handwritten page.
const images=Object.values(albumMedia).map(key=>[key,"assets/game-content/"+key.slice(8)]);
images.push(["diary-mio.png","src/player/diary-mio.png"]);
const prints=(await Promise.all(images.map(async ([key,path])=>{
  const data=await readFile(path);
  if(data.toString("ascii",1,4)!=="PNG")throw Error(path+' 缺少完整的 PNG，请检查源文件及 Git LFS 内容。');
  return '<script type="application/octet-stream" id="content:'+key+'">'+data.toString("base64")+'</script>';
}))).join("");
// Standalone text play has neither a server nor the life3d folder.
const chartPrints=(await Promise.all(chartLayers.map(async file=>{
  const data=await readFile("assets/life3d/"+file);
  if(data.toString("ascii",8,12)!=="WEBP")throw Error("缺少地图图层："+file);
  return '<script type="application/octet-stream" id="life3d:'+file+'">'+data.toString("base64")+'</script>';
}))).join("");
const options = {
  define:{__SHOUJO_MODEL_DEBUG__:String(process.env.SHOUJO_HIDE_MODEL_DIAGNOSTICS!=="1")},
  loader: { ".html": "text" },
  bundle: true,
  write: false,
  format: "iife",
  platform: "browser",
  target: "es2022",
  minify: true,
  legalComments: "inline",
  charset: "utf8",
};
await mkdir("dist/debug", { recursive: true });
const life = process.argv.includes("--3d");
for (const [entry, page, target] of [
  ["src/app/entry.ts", "../src/player/index.html", "dist/index.html"],
  ["src/app/browser.ts", "../src/app/index.html", "dist/debug/index.html"],
  ...(life ? [
    ["src/life3d/entry.ts", "../src/player/index.html", "dist/life.html"],
    ["src/life3d/studio.ts", "../src/life3d/studio.html", "dist/studio.html"],
  ] : []),
]) {
  const {outputFiles:[bundle]}=await build({...options, entryPoints:[entry]});
  let shell=await read(page), style=css;
  if(page==="../src/player/index.html")shell=shell.replace("</head>",()=>prints+(target==="dist/index.html"?chartPrints:"")+"</head>");
  if (target==="dist/life.html") {
    // Only the WebGL edition decodes embedded GLB textures via Blob URLs.
    shell=shell.replace("img-src data:", "img-src 'self' blob: data:; media-src blob:").replace("connect-src 'self'", "connect-src blob: 'self'");
    style=await playerCSS(true,true);
  }
  const html=shell.replace("/* INLINE_STYLE */", () => style)
    .replace("<!-- INLINE_SCRIPT -->", () => bundle.text.replace(/<\/script/gi, "<\\/script"));
  await writeFile(target, html, "utf8");
  console.log(`${target} — ${Buffer.byteLength(html)} bytes — ${createHash("sha256").update(html).digest("hex")}`);
}
if (life) {
  const inspector=await build({...options,entryPoints:["src/life3d/inspector.ts"],format:"esm"});
  await writeFile("dist/inspector.js",inspector.outputFiles[0].text);
  await cp("src/life3d/cast-inspector.html","dist/cast.html");
  await cp("src/life3d/cast-inspector.css","dist/stage.css");
  await cp("assets/life3d","dist/life3d",{recursive:true});
  for(const {key} of sceneCatalog.assets)if(key.startsWith("content/")){
    await mkdir(dirname("dist/"+key),{recursive:true});
    await cp("assets/game-content/"+key.slice(8),"dist/"+key);
  }
  await cp("node_modules/three/LICENSE","dist/life3d/Three-LICENSE.txt");
}
