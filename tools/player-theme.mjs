// Shared by the single-file Web and packaged Electron game; no extra renderer.
import { readFile } from "node:fs/promises";
export async function playerCSS(with3D=false) {
  const sheets=["tokens","style","text-shell","town-map","settings","opening","discovery","powers","scene-hud"].map(n=>new URL("../src/player/"+n+".css",import.meta.url));
  sheets.push(...["preview","scene-experience"].map(n=>new URL("../src/presentation/"+n+".css",import.meta.url)));
  if(with3D)sheets.push(new URL("../src/life3d/view.css",import.meta.url));
  return (await Promise.all(sheets.map(p=>readFile(p,"utf8")))).join("\n");
}
