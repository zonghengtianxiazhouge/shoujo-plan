import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";

const read = path => readFile(new URL(path, import.meta.url), "utf8");
const css = (await Promise.all(["tokens", "style", "text-shell", "town-map", "settings"].map(name => read(`../src/player/${name}.css`)))).join("\n");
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
for (const [entry, page, target] of [
  ["src/app/entry.ts", "../src/player/index.html", "dist/index.html"],
  ["src/app/browser.ts", "../src/app/index.html", "dist/debug/index.html"],
]) {
  const {outputFiles:[bundle]}=await build({...options, entryPoints:[entry]});
  const html=(await read(page)).replace("/* INLINE_STYLE */", () => css)
    .replace("<!-- INLINE_SCRIPT -->", () => bundle.text.replace(/<\/script/gi, "<\\/script"));
  await writeFile(target, html, "utf8");
  console.log(`${target} — ${Buffer.byteLength(html)} bytes — ${createHash("sha256").update(html).digest("hex")}`);
}
