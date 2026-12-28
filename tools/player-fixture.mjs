import { randomUUID } from "node:crypto";
import { unlinkSync } from "node:fs";
import { readFile,writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { illustratedLayers } from "../src/player/atlas-files.ts";

// Only the scene driver is absent. The real title, model checks, atlas, sound,
// navigation and page styles stay mounted. No frame is credited as witnessed.
let pending;
export function playerFixture(){return pending??=create();}
async function create(){
  const {browserPage}=await import("./browser-page.mjs");
  const atlas=(await Promise.all(illustratedLayers.map(async file=>{
    const data=await readFile("assets/life3d/"+file);
    if(data.toString("ascii",8,12)!=="WEBP")throw Error("缺少地图图层："+file);
    return '<script type="application/octet-stream" id="life3d:'+file+'">'+data.toString("base64")+'</script>';
  }))).join("");
  const stdin={resolveDir:process.cwd(),contents:`
    import {startTown} from "./src/player/town-entry.ts";
    import {prologue} from "./src/content/town/prologue.ts";
    const mount=()=>({shows:()=>false,async explore(){},update(){},reset(){},destroy(){}});
    void startTown(mount,undefined,undefined,prologue);
  `};
  const html=await browserPage({stdin},"../src/player/index.html",{atlas});
  const file=join(tmpdir(),"shoujo-ui-"+randomUUID()+".html");
  await writeFile(file,html,{flag:"wx"});
  process.once("exit",()=>unlinkSync(file));
  return pathToFileURL(file).href;
}
