import {fileURLToPath} from "node:url";
import { build } from "esbuild";
import { mkdir, writeFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
const base=fileURLToPath(new URL("./",import.meta.url));
await mkdir(new URL("./out/",import.meta.url),{recursive:true});
for(const [name,entry] of [["viv","browser.ts"],["lean","lean-browser.ts"],["sift","sift-browser.ts"]]){
  const result=await build({absWorkingDir:base,entryPoints:[entry],bundle:true,platform:"browser",format:"esm",minify:true,write:false,legalComments:"inline"});
  const code=result.outputFiles[0].text;
  const html='<meta charset="utf-8"><title>P3 · '+name+' 实验</title><pre data-status="running"></pre><script type="module">'+code.replaceAll("</script","<\\/script")+'</script>';
  await writeFile(new URL("./out/"+name+".html",import.meta.url),html);
  console.log(JSON.stringify({name,jsBytes:Buffer.byteLength(code),htmlBytes:Buffer.byteLength(html),gzipBytes:gzipSync(html).length}));
}
