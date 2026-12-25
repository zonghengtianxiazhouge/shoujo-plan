import { randomUUID } from "node:crypto";
import { unlinkSync } from "node:fs";
import { readFile,writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chartLayers } from "../src/player/atlas-files.ts";

// Browser-only component fixture. Keep file: storage, offline and download
// semantics in the tests without building or shipping a second game.
let pending;
export function playerFixture(){return pending??=create();}
async function create(){
  const {browserPage}=await import("./browser-page.mjs");
  const atlas=(await Promise.all(chartLayers.map(async file=>{
    const data=await readFile("assets/life3d/"+file);
    if(data.toString("ascii",8,12)!=="WEBP")throw Error("缺少地图图层："+file);
    return '<script type="application/octet-stream" id="life3d:'+file+'">'+data.toString("base64")+'</script>';
  }))).join("");
  const stdin={contents:'import {startPlayer} from "./src/player/browser.ts";void startPlayer();',resolveDir:process.cwd()};
  const html=await browserPage({stdin},"../src/player/index.html",{atlas});
  const file=join(tmpdir(),"shoujo-ui-"+randomUUID()+".html");
  await writeFile(file,html,{flag:"wx"});
  process.once("exit",()=>unlinkSync(file));
  return pathToFileURL(file).href;
}
