import { createHash } from "node:crypto";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";
import { loadMaterials } from "../research/r24/materials.mjs";

const read = path => readFile(new URL(path, import.meta.url), "utf8");
const css = (await Promise.all(["tokens", "style", "text-shell", "town-map", "settings", "opening", "discovery", "powers"].map(name => read(`../src/player/${name}.css`)))).join("\n");
const options = {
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
await mkdir("dist/r23", { recursive: true });
await mkdir("dist/r24", { recursive: true });
const life = process.argv.includes("--3d");
for (const [entry, page, target] of [
  ["src/app/entry.ts", "../src/player/index.html", "dist/index.html"],
  ["src/app/browser.ts", "../src/app/index.html", "dist/debug/index.html"],
  ["src/app/persona-v2-entry.ts", "../src/player/index.html", "dist/r23/index.html"],
  ["src/app/r24-entry.ts", "../src/player/index.html", "dist/r24/index.html"],
  ...(life ? [
    ["src/life3d/entry.ts", "../src/player/index.html", "dist/life.html"],
    ["src/life3d/studio.ts", "../src/life3d/studio.html", "dist/studio.html"],
  ] : []),
]) {
  const define=target==="dist/r24/index.html"?{R24_AUTHOR_MATERIALS:JSON.stringify(await loadMaterials())}:undefined;
  const {outputFiles:[bundle]}=await build({...options, entryPoints:[entry], define});
  let shell=await read(page), style=css;
  if (target==="dist/life.html") {
    // Only the WebGL edition decodes embedded GLB textures via Blob URLs.
    shell=shell.replace("img-src data:", "img-src blob: data:").replace("connect-src 'self'", "connect-src blob: 'self'");
    style+="\n"+await read("../src/life3d/view.css");
  }
  const html=shell.replace("/* INLINE_STYLE */", () => style)
    .replace("<!-- INLINE_SCRIPT -->", () => bundle.text.replace(/<\/script/gi, "<\\/script"));
  await writeFile(target, html, "utf8");
  console.log(`${target} — ${Buffer.byteLength(html)} bytes — ${createHash("sha256").update(html).digest("hex")}`);
}
if (life) {
  await cp("assets/life3d","dist/life3d",{recursive:true});
  await cp("node_modules/three/LICENSE","dist/life3d/Three-LICENSE.txt");
}
