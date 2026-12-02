import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";

const template = await readFile("src/app/mio-connected.html","utf8");
const { outputFiles: [bundle] } = await build({
  entryPoints: ["src/app/mio-connected.ts"], bundle: true, write: false,
  format: "iife", platform: "browser", target: "es2022", minify: true, charset: "utf8", legalComments: "inline",
});
const html = template.replace("<!-- INLINE_SCRIPT -->", () => bundle.text.replace(/<\/script/gi,"<\\/script"));
await writeFile("dist/少女计划-朝仓澪.html",html);
console.log("dist/少女计划-朝仓澪.html",Buffer.byteLength(html),"bytes",createHash("sha256").update(html).digest("hex"));
