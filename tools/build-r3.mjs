import { mkdir, readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";

const {outputFiles:[bundle]}=await build({entryPoints:["src/r3/observe.ts"],platform:"browser",target:"es2022",
  bundle:true,format:"iife",minify:true,charset:"utf8",write:false});
const shell=await readFile("src/r3/observe.html","utf8");
await mkdir("dist/r3",{recursive:true});
await writeFile("dist/r3/index.html",shell.replace("<!-- INLINE_SCRIPT -->",()=>`<script>${bundle.text.replace(/<\/script/gi,"<\\/script")}</script>`));
console.log("dist/r3/index.html");
