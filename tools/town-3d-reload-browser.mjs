import { chooseQuality } from "./life3d/camera-controls.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";

let roomRequests=0;
const server=createServer(async(req,res)=>{
  const path=(req.url??"").slice(1);
  if(path!=="life.html"&&!/^life3d\/(?:[\w-]+\.json|(?:places\/)?[\w-]+\.glb)$/.test(path)){
    res.writeHead(404).end();return;
  }
  if(path==="life3d/places/room.glb"&&++roomRequests===1){
    res.writeHead(503,{"Cache-Control":"no-store"}).end();return;
  }
  const mime=path.endsWith(".glb")?"model/gltf-binary":path.endsWith(".json")?"application/json":"text/html; charset=utf-8";
  try{res.writeHead(200,{"Content-Type":mime,"Cache-Control":"no-store"}).end(await readFile("dist/"+path));}
  catch{res.end();}
}).listen(0,"127.0.0.1");
await once(server,"listening");
const address=server.address();
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE,
  args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try{
  const page=await browser.newPage({viewport:{width:800,height:600}});
  const uncaught=[];
  page.on("pageerror",e=>uncaught.push(e.message));
  await page.goto("http://127.0.0.1:"+address.port+"/life.html");
  if(await page.locator("#town-start").isVisible())await page.locator("#town-start").click();
  await page.locator(".scene-notice").filter({hasText:"场景暂时无法显示"}).waitFor({timeout:60_000});
  assert.equal(roomRequests,1);
  await page.locator(".scene-notice button").click();
  await page.locator("#text-view").waitFor();
  await page.locator('[data-mode="3d"]').click();
  await chooseQuality(page,"low");
  await page.locator(".scene-notice").waitFor({state:"hidden",timeout:60_000});
  assert.equal(roomRequests,2);
  assert.equal(await page.locator("#life-canvas").evaluate(canvas=>!!canvas.getContext("webgl2")),true);
  assert.deepEqual(uncaught,[]);
  console.log("3D actual local player: first room response 503, text fallback and scene retry recover without refresh.");
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
