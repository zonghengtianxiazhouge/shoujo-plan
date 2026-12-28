// Separate the rehearsal from the actual two-line, witnessed work-table result.
// This port accounts for ownership; presentation-clock covers elapsed world time.
import {createServer} from "node:http";
import assert from "node:assert/strict";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import {join,resolve} from "node:path";
import {build} from "esbuild";
import {chromium} from "playwright-core";
import catalog from "../../src/presentation/samples/after-school.catalog.json" with {type:"json"};
import original from "../../tests/fixtures/presentation/agreed.json" with {type:"json"};
const [assets,executablePath,out]=process.argv.slice(2);
if(!out)throw Error("Use: node tools/presentation/verify-observation-stage.mjs <staged game-assets (or life3d parent)> <Chromium> <evidence dir>");
await mkdir(out,{recursive:true});
const js=await build({bundle:true,write:false,minify:true,format:"iife",platform:"browser",target:"es2022",stdin:{resolveDir:resolve("."),contents:`
import {mountSceneExperience} from './src/presentation/scene-experience.ts';
import {installObservationCast} from './src/presentation/observation-cast.ts';
import {createNativePreviewCast} from './src/presentation/actors/preview-cast.ts';
import {afterSchoolSample} from './src/presentation/samples/after-school.ts';
import catalog from './src/presentation/samples/after-school.catalog.json';
installObservationCast((host,scene,media,note)=>createNativePreviewCast(host,{portrait:media,gltf:true,resolvedLiveScene:scene,diagnostic:info=>{window.proof.issues.push(info);note()}}));
let holds=0,releases=0;const markers=[];window.proof={issues:[],markers,read:()=>({holds,releases})};
localStorage.setItem("game-sentinel","original");
const scene=document.querySelector("#observe"), host=mountSceneExperience(scene,()=>{if(window.forbidHold)throw Error("runtime finished");holds++;let closed=false;return ()=>{if(closed)throw Error("double release");closed=true;holds--;releases++;};});
// Feed the inspection-only lines through the live host, using a distinct test outcome per showing.
let run=0;
document.querySelector("#start").onclick=()=>{window.started=afterSchoolSample().then(record=>host.present({...record,timelineId:"inspection",sceneInstanceId:"stage-"+(++run),mode:"live",sourceFactIds:["test-stage"]},catalog,()=>true))};
document.querySelector("#important").onclick=()=>{window.focused=host.important()};
document.querySelector("#life-scene").addEventListener("shoujo-scene-story-focus",e=>markers.push(e.detail));
Object.assign(window.proof,{
 dismiss:host.dismiss, dispose:host.dispose,
 live(current){
   const sheet=document.createElement("aside");
   sheet.id="confirmed-sheet";sheet.textContent="核对后的工作表";
   return host.playWorkTable("observed","true-outcome",(timeline,ids)=>
     current&&timeline==="observed"&&ids.length===1&&ids[0]==="true-outcome",sheet);
 },
});
`}}); const css=(await Promise.all(["preview","scene-experience"].map(k=>readFile("src/presentation/"+k+".css","utf8")))).join("\n");
const body='<!doctype html><html lang=zh-CN><meta charset=utf-8><link rel="stylesheet" href="/style.css"><button id=start>开始试演</button><button id=important>近景</button><main id=player data-page=observe><section id=observe><figure id=life-scene></figure></section></main><script src="/game.js"></script></html>';
const local=new Map([["/",{contentType:"text/html",body}],["/game.js",{contentType:"text/javascript",body:Buffer.from(js.outputFiles[0].contents)}],["/style.css",{contentType:"text/css",body:css}]]);
const pins=catalog.assets;
for(const p of pins){const file=p.key.startsWith("life3d/")?join(assets,p.key):join("assets/game-content",p.key.slice(8));
 const bytes=await readFile(file);assert.equal(bytes.length,p.sizeBytes,"hydrate actual bytes first: "+p.key);
 local.set("/"+p.key,{contentType:p.key.endsWith(".glb")?"model/gltf-binary":p.key.endsWith(".webp")?"image/webp":"audio/ogg",body:bytes});}
const browser=await chromium.launch({executablePath,headless:true,args:["--autoplay-policy=no-user-gesture-required",...(process.platform==="win32"?["--use-angle=d3d11"]:["--use-angle=swiftshader","--enable-unsafe-swiftshader"])]});
const ctx=await browser.newContext({viewport:{width:1024,height:576},deviceScaleFactor:1,reducedMotion:"reduce"});const tracked=[], errors=[],checks=[];
let damage=false,gate=null;const csp="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:;connect-src 'self' blob:; base-uri 'none'; frame-src 'none';";
// Send large GLBs over loopback, not as base64 through the debugging pipe.
// Only pinned assets and this in-memory page exist on the test origin.
const server=createServer(async(req,res)=>{
 const key=req.url,r=local.get(key);
 if(req.method!=="GET"||!r){res.writeHead(404).end();return;}
 if(gate && key.endsWith("after-school-paper.ogg")){const {arrived,resume}=gate;arrived();await resume;}
 res.writeHead(200,{"Content-Type":r.contentType,"Content-Security-Policy":csp,"Cache-Control":"no-store"});
 res.end(damage&&key.endsWith("after-school.webp")?Buffer.from("wrong media"):r.body);
});
await new Promise((ok,no)=>server.once("error",no).listen(0,"127.0.0.1",ok));
const origin="http://127.0.0.1:"+server.address().port;
await ctx.route("**/*",route=>{
 const url=new URL(route.request().url());
 if(url.protocol==="blob:")return route.continue();
 tracked.push(url.origin===origin?url.pathname:url.href);
 return url.origin===origin&&local.has(url.pathname)?route.continue():route.abort();
});
await ctx.addInitScript(()=>{window.sounds=[];window.leases=new Set();const create=URL.createObjectURL.bind(URL), revoke=URL.revokeObjectURL.bind(URL);URL.createObjectURL=b=>{const u=create(b);if(b.type==="audio/ogg"||b.type==="image/webp")window.leases.add(u);return u;};URL.revokeObjectURL=u=>{window.leases.delete(u);revoke(u);};
 const Native=window.Audio;window.Audio=class extends Native{constructor(src){super(src);this.addEventListener("playing",()=>window.sounds.push({loop:this.loop,readyState:this.readyState,volume:this.volume}));}};
 const draw=WebGL2RenderingContext.prototype.drawElements;window.draws=0;WebGL2RenderingContext.prototype.drawElements=function(...a){window.draws++;return draw.apply(this,a);};});
const page=await ctx.newPage();page.setDefaultTimeout(18000);page.on("pageerror",e=>{errors.push(String(e));console.error(String(e));});if(process.env.TRACE_G1)page.on("console",m=>console.log("browser",m.type(),m.text().slice(0,300)));
function pass(s){checks.push(s);console.log(s);}
const stat=()=>page.evaluate(()=>window.proof.read()), screenshots=[];
const screen=async name=>{await page.screenshot({path:join(out,name+".png"),timeout:90000});screenshots.push(name+".png");};
const next=page.locator("[data-act=next]");
const show=()=>page.locator(".scene-performance[open]");
try{
 await page.goto(origin);
 assert.equal(tracked.some(x=>x.startsWith("/content/")||x.startsWith("/life3d/")),false);
 await page.locator("#important").click();assert.deepEqual(await page.evaluate(()=>window.proof.markers),[true]);await page.evaluate(()=>window.proof.dismiss());assert.deepEqual(await page.evaluate(()=>window.proof.markers),[true,false]);
 for(const attribute of ["data-private","data-awaiting-private","hidden"]){
   const figure=page.locator("#life-scene");
   await figure.evaluate((node,key)=>node.setAttribute(key,""),attribute);
   await page.locator("#important").click();
   assert.equal(await page.evaluate(()=>window.focused),false);
   await page.locator("#start").click();
   assert.equal(await page.evaluate(()=>window.started),false);
   assert.deepEqual(await stat(),{holds:0,releases:0});
   await figure.evaluate((node,key)=>node.removeAttribute(key),attribute);
 }
 assert.equal(tracked.some(x=>x.startsWith("/content/")||x.startsWith("/life3d/")),false);
 pass("No media, focus or hold while a private scene is pending, visible or hidden");
 await page.evaluate(()=>window.forbidHold=true);await page.locator("#start").click();
 assert.equal(await page.evaluate(()=>window.started),false);assert.equal(await show().count(),0);
 assert.match(await page.locator(".scene-failure").innerText(),/此刻不能开始演出/);
 await page.evaluate(()=>{window.forbidHold=false;document.querySelector(".scene-failure")?.remove();});
 pass("Runtime can refuse a presentation without creating a dialog or leaving an unhandled rejection");
 await page.locator("#start").click();await show().waitFor();assert.equal(await page.evaluate(()=>window.started),true);assert.deepEqual(await stat(),{holds:1,releases:0});console.log("Mounted stage");
 await page.waitForFunction(()=>document.querySelectorAll(".story-actor-mark[hidden]").length===2 && window.draws>20);
 assert.equal(await page.locator(".story-author-controls").isVisible(),false);assert.equal(await page.locator(".story-back").evaluate(el=>getComputedStyle(el).backgroundImage.includes("blob:")),true);
 await page.waitForFunction(()=>window.sounds.some(s=>s.loop&&s.readyState>=2));await screen("01-two-original-actors");
 const lines=original.contentSnapshot.commands.filter(c=>c.kind==="line");
 assert.equal(lines.length,11);
 for(const [index,c] of lines.entries()){
   await page.waitForFunction(({text})=>document.querySelector('[data-part="line"]')?.textContent===text,c);
   if(c.id==="take-one"){assert.equal(await page.locator(".story-preview").getAttribute("data-frame"),"close-left");await screen("02-mio-close");}
   if(c.id==="rina-mark"){await page.locator("img.story-cg").waitFor();await screen("03-worksheet");}
   if(index===3){await page.locator('[data-act=history]').click();const log=page.locator('[data-part=historyDialog]');await log.waitFor();assert.ok((await log.innerText()).includes(lines[1].text));await log.locator('[data-act=close]').click();}
   await next.click();
 }
 await show().waitFor({state:"detached"});assert.deepEqual(await stat(),{holds:0,releases:1});
 assert.ok(await page.evaluate(()=>window.sounds.some(s=>!s.loop&&s.readyState>=2)),"actual paper SFX playing");
 pass("All 11 exact authorized lines, both decoded original GLBs, live draw calls, ranked framing, BG/CG, decoded ambient music and paper effect, history and ordinary ending");
 await page.locator("#start").click();await next.waitFor();await page.locator('[data-act=skip]').click();await page.locator('[data-part=skipDialog] [data-act=close]').click();assert.equal((await stat()).holds,1);
 await page.locator('[data-act=skip]').click();await page.locator('[data-act=confirm]').click();await show().waitFor({state:"detached"});
 await page.locator("#start").click();await next.waitFor();await page.locator(".scene-return-observe").click();assert.deepEqual(await stat(),{holds:0,releases:3});assert.equal(await page.evaluate(()=>document.activeElement?.id),"start");pass("Skip-cancel, confirmed skip, exit, focus restore and unique pause-token releases");
 const live=current=>page.evaluate(value=>window.proof.live(value),current);
 assert.equal(await live(false),false);
 assert.deepEqual(await stat(),{holds:0,releases:3});
 assert.equal(await live(true),true);
 await next.waitFor();
 const line=page.locator("[data-part=line]"),sheet=page.locator("#confirmed-sheet");
 await line.filter({hasText:"放学后，澪和莉奈留在教室核对分工。"}).waitFor();
 assert.equal(await sheet.isVisible(),false);
 assert.deepEqual(await stat(),{holds:1,releases:3});
 await next.click();
 await line.filter({hasText:"两人各自把负责的部分写在同一页上。"}).waitFor();
 assert.equal(await sheet.isVisible(),true);
 assert.equal(await sheet.innerText(),"核对后的工作表");
 await page.keyboard.press("Escape");await show().waitFor({state:"detached"});
 assert.equal(await live(true),false);
 assert.deepEqual(await stat(),{holds:0,releases:4});
 assert.equal(await page.evaluate(()=>window.leases.size),0);
 pass("Only a current witnessed fact plays the two formal lines; sheet appears on the result and replay is refused");
 let arrived,unblock;const atGate=new Promise(r=>arrived=r),resume=new Promise(r=>unblock=r);gate={arrived,resume,unblock};
 await page.locator("#start").click();
 let timer;
 try{
   await Promise.race([atGate,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("Paper read not requested")),18000);})]);
 }finally{clearTimeout(timer);}
 assert.ok(await page.evaluate(()=>window.leases.size)>0);
 await page.locator(".scene-return-observe").click();gate=null;unblock();assert.equal(await page.evaluate(()=>window.started),false);
 assert.equal(await page.evaluate(()=>window.leases.size),0);assert.equal((await stat()).holds,0);pass("Exit during an in-flight read releases partial Blob URLs and never remounts");
 damage=true;await page.locator("#start").click();assert.equal(await page.evaluate(()=>window.started),false);assert.equal((await stat()).holds,0);assert.equal(await page.locator(".scene-failure").count(),1);assert.equal(await page.evaluate(()=>localStorage.getItem("game-sentinel")),"original");pass("Corrupt resource does not render or freeze, sample never writes a game record");
 const result={browser:browser.version(),checks,draws:await page.evaluate(()=>window.draws),sounds:await page.evaluate(()=>window.sounds),issues:await page.evaluate(()=>window.proof.issues),external:tracked.filter(x=>!local.has(x)),screenshots,errors,resources:pins.map(({key,sizeBytes})=>({key,sizeBytes})),limit:"Focused host test; not Windows, not Cubism, not an authored canonical event or QA of the virtual clock."};
 assert.deepEqual(result.errors,[]);assert.deepEqual(result.issues,[]);assert.deepEqual(result.external,[]);await writeFile(join(out,"stage-proof.json"),JSON.stringify(result,null,2));
}catch(e){console.log("failed stage",await page.evaluate(()=>({state:window.proof?.read(),issues:window.proof?.issues,body:document.body.innerText.slice(0,450),sounds:window.sounds,draws:window.draws})).catch(()=>null));await page.screenshot({path:join(out,"failure.png"),timeout:3500}).catch(()=>{});console.log("requests",tracked);throw e;}finally{gate?.unblock();server.close();await browser.close();}
