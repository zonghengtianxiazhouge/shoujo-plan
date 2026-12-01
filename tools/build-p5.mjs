import { mkdir, readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";
const template = await readFile(new URL("../src/app/divine.html", import.meta.url), "utf8");
const { outputFiles: [bundle] } = await build({ entryPoints: ["src/app/divine-browser.ts"], bundle: true, write: false,
  format: "iife", platform: "browser", target: "es2022", minify: true, legalComments: "inline", charset: "utf8" });
const html = template.replace("<!-- INLINE_SCRIPT -->", () => bundle.text.replace(/<\/script/gi, "<\\/script"));
// Both offline distributions keep the P4 page one directory above its linked P5 page.
for (const root of ["dist", "dist/debug"]) {
  const directory = root + "/p5";
  await mkdir(directory, { recursive: true });
  await writeFile(directory + "/index.html", html);
  console.log(directory + "/index.html — " + Buffer.byteLength(html) + " bytes");
}
