// Shared by the local inspector, the packaged Electron game and UI tests.
import { readFile } from "node:fs/promises";
export async function playerCSS(with3D=false,embedFont=!with3D) {
  const sheets=["tokens","base","text-shell","settings","opening","discovery","powers","scene-hud","diary","scrapbook"].map(n=>new URL("../src/player/"+n+".css",import.meta.url));
  sheets.push(new URL("../src/presentation/album.css",import.meta.url));
  sheets.push(...["preview","scene-experience"].map(n=>new URL("../src/presentation/"+n+".css",import.meta.url)));
  if(with3D)sheets.push(new URL("../src/life3d/view.css",import.meta.url));
  sheets.push(new URL("../src/player/page-edge.css",import.meta.url));
  const base=await Promise.all(sheets.map(p=>readFile(p,"utf8")));
  const windows=await Promise.all(["wind-hud","wind-pages","wind-options","wind-leaves","wind-popovers","wind-narrator","wind-entry"].map(n=>
    readFile(new URL("../src/player/"+n+".css",import.meta.url),"utf8")));
  let css="@layer base {\n"+base.join("\n")+"\n}\n"+windows.join("\n");
  for(const [name,type] of Object.entries({"opening-room.jpg":"jpeg","title-ink.svg":"svg+xml",
    "reading-town.svg":"svg+xml",
    "bookmark-sketch.svg":"svg+xml","paperclip.svg":"svg+xml"})){
    if(!css.includes("url("+name+")"))continue;
    const asset=await readFile(new URL("../src/player/"+name,import.meta.url));
    css=css.replaceAll("url("+name+")","url(data:image/"+type+";base64,"+asset.toString("base64")+")");
  }
  // The local inspector embeds the font. The desktop host serves the same
  // unmodified font on first use; no network or system installation.
  if(embedFont){
    const font=await readFile(new URL("../src/player/JasonHandwriting1.woff2",import.meta.url));
    const notice=await readFile(new URL("../src/player/JasonHandwriting1-OFL.txt",import.meta.url),"utf8");
    css="/*! "+notice+" */\n"+css.replace("url(JasonHandwriting1.woff2)","url(data:font/woff2;base64,"+font.toString("base64")+")");
  }
  return css;
}
