import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
const template = await readFile(new URL("../src/app/divine.html", import.meta.url), "utf8");
const p4 = existsSync(new URL("../src/interaction/runtime.ts", import.meta.url));
const { outputFiles: [bundle] } = await build({ entryPoints: ["src/app/divine-browser.ts"], bundle: true, write: false,
  plugins: p4 ? [{ name: "installed-p4-session", setup(builder) {
    builder.onResolve({ filter: /^\.\/divine-session\.ts$/ }, () => ({ path: fileURLToPath(new URL("../src/adapters/divine-p4-session.mjs", import.meta.url)) }));
  } }] : [],
  format: "iife", platform: "browser", target: "es2022", minify: true, legalComments: "inline", charset: "utf8" });
const html = template.replace("<!-- INLINE_SCRIPT -->", () => bundle.text.replace(/<\/script/gi, "<\\/script"));
await mkdir("dist/p5", { recursive: true });
await writeFile("dist/p5/index.html", html);
console.log("dist/p5/index.html — " + Buffer.byteLength(html) + " bytes");
