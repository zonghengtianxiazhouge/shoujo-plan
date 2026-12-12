// Shared by the single-file Web and packaged Electron game; no extra renderer.
import { readFile } from "node:fs/promises";
export async function playerCSS(with3D=false) {
  const sheets=["tokens","style","text-shell","town-map","settings","opening","discovery","powers","scene-hud","diary"].map(n=>new URL("../src/player/"+n+".css",import.meta.url));
  sheets.push(...["preview","scene-experience"].map(n=>new URL("../src/presentation/"+n+".css",import.meta.url)));
  if(with3D)sheets.push(new URL("../src/life3d/view.css",import.meta.url));
  // A still of the actual first scene. The title stays offline; opening it
  // neither instantiates a renderer nor advances the clock.
  let css=(await Promise.all(sheets.map(p=>readFile(p,"utf8")))).join("\n");
  for(const [name,type] of Object.entries({"opening-room.jpg":"jpeg","title-ink.svg":"svg+xml",
    "reading-town.svg":"svg+xml","diary-mio.png":"png"})){
    const asset=await readFile(new URL("../src/player/"+name,import.meta.url));
    css=css.replace("url("+name+")","url(data:image/"+type+";base64,"+asset.toString("base64")+")");
  }
  return css;
}
