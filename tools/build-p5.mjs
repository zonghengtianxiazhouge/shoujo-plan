import { mkdir, readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";
const template = await readFile(new URL("../src/app/divine.html", import.meta.url), "utf8");
const { outputFiles: [bundle] } = await build({ entryPoints: ["src/app/divine-browser.ts"], bundle: true, write: false,
  format: "iife", platform: "browser", target: "es2022", minify: true, legalComments: "inline", charset: "utf8" });
const html = template.replace("<!-- INLINE_SCRIPT -->", () => bundle.text.replace(/<\/script/gi, "<\\/script"));
// P4 lives only in the debug build. The two P5 links reach that same page.
for (const root of ["dist", "dist/debug"]) {
  const directory = root + "/p5";
  await mkdir(directory, { recursive: true });
  const page=root==="dist"?html.replace("../index.html?mode=p4","../debug/index.html?mode=p4"):html;
  await writeFile(directory + "/index.html", page);
  console.log(directory + "/index.html — " + Buffer.byteLength(page) + " bytes");
}
