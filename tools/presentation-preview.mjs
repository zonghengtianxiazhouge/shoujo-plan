/** Standalone author preview. Does not import normal player, save data, or network. */
import { createHash } from "node:crypto";
import { readFile, realpath, mkdir, stat, writeFile } from "node:fs/promises";
import { dirname, extname, isAbsolute, join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { parseSceneCatalog } from "../src/presentation/catalog.ts";
import { compileScene } from "../src/presentation/schema.ts";

const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const mime = new Map([[".png","image/png"],[".jpg","image/jpeg"],[".jpeg","image/jpeg"],[".webp","image/webp"],[".avif","image/avif"],
 [".mp3","audio/mpeg"],[".ogg","audio/ogg"],[".wav","audio/wav"],[".m4a","audio/mp4"]]);
const {values} = parseArgs({ options:{input:{type:"string"},fixtures:{type:"boolean"},out:{type:"string"}} });
if ((!values.input === !values.fixtures) || !values.out) throw Error("Use: node tools/presentation-preview.mjs (--fixtures | --input <author-bundle.json>) --out <preview.html>.");
const app = fileURLToPath(new URL("..",import.meta.url));
async function smallJSON(path) {
  const info=await stat(path);
  if (!info.isFile() || info.size>2*1024*1024) throw Error("Expected a regular JSON file no larger than 2 MiB: "+path);
  return JSON.parse(await readFile(path,"utf8"));
}
const input = values.input ? await realpath(values.input) : undefined;
const origin = input ? dirname(input) : join(app,"tests/fixtures/presentation");
const bundle = input ? await smallJSON(input) : {catalog:await smallJSON(join(origin,"catalog.json")),
  scenes: await Promise.all(["agreed","deferred"].map(k=>smallJSON(join(origin,k+".json"))))};
const catalog = parseSceneCatalog(bundle.catalog);
if (!Array.isArray(bundle.scenes) || !bundle.scenes.length || bundle.scenes.length>24 ||
  bundle.scenes.some(x=>x.mode!=="preview")) throw Error("Author bundle must contain 1–24 preview drafts only");
const scenes = await Promise.all(bundle.scenes.map(s=>compileScene(s,catalog,sha)));
const assets = Object.create(null);
const resourceFiles = bundle.resourceFiles ?? {};
if (typeof resourceFiles!=="object" || !resourceFiles || Array.isArray(resourceFiles) ||
    Object.keys(resourceFiles).some(k=>!catalog.assets.some(a=>a.key===k))) throw Error("resourceFiles must map registered resource keys to files");
let total=0;
for (const asset of catalog.assets) {
  const file = resourceFiles[asset.key];
  if (file == null) continue;
  if (typeof file!=="string" || isAbsolute(file)) throw Error("Expected a relative asset file for "+asset.key);
  const path=await realpath(join(origin,file)), rel=relative(origin,path);
  if (/^\.\.(?:[\\/]|$)/.test(rel)||isAbsolute(rel)) throw Error("Preview asset must stay in the author bundle: "+asset.key);
  const type=mime.get(extname(path).toLowerCase());
  if (!type) throw Error("Static preview cannot inline this asset: "+asset.key);
  if (asset.sizeBytes>16*1024*1024 || total+asset.sizeBytes>48*1024*1024) throw Error("Preview asset budget exceeded");
  const info=await stat(path);
  if (!info.isFile() || info.size!==asset.sizeBytes) throw Error("Preview asset size or file type mismatch: "+asset.key);
  const bytes=await readFile(path);
  if (bytes.length!==asset.sizeBytes || sha(bytes)!==asset.sha256) throw Error("Preview asset size or SHA-256 mismatch: "+asset.key);
  total+=bytes.length; assets[asset.key]=`data:${type};base64,${bytes.toString("base64")}`;
}
const result=await build({
  absWorkingDir:app, write:false, bundle:true, platform:"browser", format:"iife",target:"es2022",
  stdin:{sourcefile:"presentation-preview-app.ts",resolveDir:app,loader:"ts",contents:`
    import {mountStoryPreview} from "./src/presentation/preview.ts";
    import {portraitCast} from "./src/presentation/portrait-cast.ts";
    import {parseSceneCatalog} from "./src/presentation/catalog.ts";
    import {compileScene, resolveScene} from "./src/presentation/schema.ts";
    const data=JSON.parse(document.querySelector("#payload")!.textContent!);
    const root=document.querySelector<HTMLElement>("#preview")!;
    const picker=document.querySelector<HTMLInputElement>("#author-file")!;
    const status=document.querySelector("#author-status")!;
    const catalog=parseSceneCatalog(data.catalog);
    const resources = new Map(catalog.assets.map(a=>[a.key,a]));
    const resolveAsset = (key: string) => data.assets[key] as string|undefined;
    let mounted: {dispose():void}|undefined, generation=0;
    function play(scenes: Parameters<typeof mountStoryPreview>[1]) {
      mounted?.dispose();
      mounted=mountStoryPreview(root,scenes,resolveAsset, host=>portraitCast(host,
        key=>resolveAsset(key)??resolveAsset(resources.get(key)?.fallbackKey??"")));
      const missing=[...new Set(scenes.flatMap(s=>s.resources.flatMap(a=>resolveAsset(a.key) ? [] : [a.key])))];
      status.textContent=missing.length ? "缺少或未打入预览的素材："+missing.join("、") : "此工具不使用正式进度。演员为静态预览，不是 Live2D。";
    }
    picker.addEventListener("change",async()=>{
      const f=picker.files?.[0]; if(!f)return;
      const current=++generation;
      try {
        if(f.size>2*1024*1024)throw Error("剧本超过 2 MiB");
        const value=JSON.parse(await f.text());
        if(value?.mode!=="preview")throw Error("这里只能加载独立预览剧本");
        const compile = Object.hasOwn(value,"scriptHash") ? resolveScene : compileScene;
        const scene=await compile(value,catalog,async text=>Array.from(
          new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text))),
          b=>b.toString(16).padStart(2,"0")).join(""));
        if(current!==generation)return;
        play([scene]);status.textContent="已加载："+scene.contentSnapshot.title+" · "+status.textContent;
      } catch (e) { if(current===generation)status.textContent="未加载："+(e instanceof Error?e.message:"剧本无效"); }
      finally{if(current===generation)picker.value="";}
    });
    play(data.scenes);
    addEventListener("pagehide",()=>{generation++;mounted?.dispose();},{once:true});
  `},
});
const css=await readFile(join(app,"src/presentation/preview.css"),"utf8");
const json=JSON.stringify({catalog,scenes,assets}).replaceAll("<","\\u003c");
const js=result.outputFiles[0].text.replace(/<\/script/gi,"<\\/script");
const allowedCode=createHash("sha256").update(js).digest("base64");
const html=`<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${allowedCode}'; style-src 'unsafe-inline'; img-src data:; media-src data:; base-uri 'none'; form-action 'none'">
<title>少女计划 · 剧情作者预览</title><style>body{margin:0;height:100dvh;display:grid;grid-template-rows:auto minmax(0,1fr);background:#10151f;color:#d6cced}.authorbar{box-sizing:border-box;min-height:39px;padding:6px 13px;font:12px system-ui;display:flex;align-items:center;gap:6px 14px;flex-wrap:wrap}.authorbar input{max-width:220px}.authorbar p{margin:0;max-height:50px;overflow:auto;overflow-wrap:anywhere}${css}</style>
<body><aside class="authorbar"><label>打开独立预览剧本 <input id="author-file" type="file" accept=".json,application/json"></label><p id="author-status" role="status">此工具不使用正式进度。演员为静态预览，不是 Live2D。</p></aside>
<main id="preview"></main><script id="payload" type="application/json">${json}</script><script>${js}</script></body></html>`;
const out=resolve(values.out);
await mkdir(dirname(out),{recursive:true});await writeFile(out,html);
console.log(`Built ${scenes.length} independent preview branch(es): ${out}`);
