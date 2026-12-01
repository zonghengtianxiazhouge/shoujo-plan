import { mkdir, readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";

const template = await readFile(new URL("../src/app/index.html", import.meta.url), "utf8");
const { outputFiles: [bundle] } = await build({
  entryPoints: ["src/app/browser.ts"],
  bundle: true,
  write: false,
  format: "iife",
  platform: "browser",
  target: "es2022",
  minify: true,
  legalComments: "inline",
  charset: "utf8",
});
const html = template.replace("<!-- INLINE_SCRIPT -->", () => bundle.text.replace(/<\/script/gi, "<\\/script"));
await mkdir("dist", { recursive: true });
await writeFile("dist/index.html", html, "utf8");
console.log(`dist/index.html — ${Buffer.byteLength(html)} bytes`);
