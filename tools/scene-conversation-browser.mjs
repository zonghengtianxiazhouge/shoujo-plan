import { webProbeURL } from "./model-entry-fixture.mjs";
import { chooseQuality, toggleFullscreen } from "./life3d/camera-controls.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createFixture,go,history,loadFile,manualSave,openComposer,settings,startTown } from "./frontend-browser.mjs";
const browser=await chromium.launch(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{});
const pack=process.argv.includes("--pack");
try{
 const c=await browser.newContext({offline:true,acceptDownloads:true,viewport:{width:390,height:844},reducedMotion:"reduce"});
 const errors=[],external=[];
 c.on("page",p=>p.on("pageerror",e=>errors.push(e.message)));
 c.on("request",r=>{if(/^https?:/.test(r.url())&&r.url()!==webProbeURL)external.push(r.url());});
 const p=pack?await c.newPage():await createFixture(c),q=s=>p.locator(s);
 if(pack){
   await p.clock.install();await p.clock.pauseAt(new Date(Date.now()+1000));
   await p.goto(new URL("../dist/少女计划/打开3D.html?meter",import.meta.url).href);
   await startTown(p);
   const start=p.getByRole("button",{name:"开始",exact:true});if(await start.isVisible())await start.click();
   await chooseQuality(p,"low");
   for(let i=0;i<80&&!await q("canvas[data-inventory][data-life-ready]").isVisible();i++){await p.clock.fastForward(17);await p.waitForTimeout(50);}
   await q("canvas[data-inventory]").waitFor({timeout:120000});
   assert.equal(await q(".scene-notice").isVisible(),false);
 }
 assert.equal(new URL(p.url()).protocol,"file:");
 await q("#clock-pause").click();
 const original=await manualSave(p);
 await go(p,"observe");
 assert.equal(await q('button[data-page="conversation"],#page-conversation').count(),0);
 const draft="先把这句话留在这里。";
 await openComposer(p);await q("#words").fill(draft);
 await q("#words").evaluate(el=>el.setSelectionRange(2,2));
 await q("#conversation-history").press("Enter");
 assert.ok(await q("#talk-empty").isVisible());
 assert.equal(await q("#player").getAttribute("data-page"),"observe");
 await p.keyboard.press("Escape");
 assert.deepEqual(await p.evaluate(()=>[document.activeElement.id,document.activeElement.selectionStart]),["words",2]);
 await p.keyboard.insertText("好");
 assert.equal(await q("#words").inputValue(),draft.slice(0,2)+"好"+draft.slice(2));
 await p.keyboard.press("Backspace");
 await q("#conversation-history").click();await q("#conversation-close").click();
 assert.deepEqual(await p.evaluate(()=>[document.activeElement.id,document.activeElement.selectionStart]),["words",2]);
 assert.equal(await q("#words").inputValue(),draft);
 if(pack){
   // The wind layout puts the composer over camera and speed controls.
   await q("#fold-chat").click();
   await q('[data-mode="text"]').click();await history(p);await q("#conversation-close").click();
   await q("#fold-chat").click();
   await q('[data-mode="3d"]').click();assert.equal(await q("#words").inputValue(),draft);
   if(await p.evaluate(()=>document.fullscreenEnabled)){
     await toggleFullscreen(p);
     await p.waitForFunction(()=>document.fullscreenElement?.contains(document.querySelector("#words")),undefined,{polling:100});
     await history(p);await q("#conversation-close").click();
     await q("#fold-chat").click();await toggleFullscreen(p);await p.waitForFunction(()=>!document.fullscreenElement,undefined,{polling:100});
   }
   await openComposer(p);
 }
 await q("#dialogue").evaluate(f=>{f.requestSubmit();f.requestSubmit();});
 await q("#composer-status").filter({hasText:"等待澪有空"}).waitFor();
 assert.equal(await q("#reply-preview strong").textContent(),"你");assert.equal(await q("#reply-preview p").textContent(),draft);
 await history(p);assert.deepEqual(await q("#thread .message-text").allTextContents(),[draft]);await q("#conversation-close").click();
 await q("#words").fill("我还没写完。");
 if(pack)await q("#fold-chat").click();
 await q("#speed").selectOption("custom");await q("#speed-value").fill("120");await q("#speed-value").press("Enter");
 await settings(p,"general");await q("#advance-hour").click();
 await q("#settings-note").filter({hasText:"已推进一小时"}).waitFor();await go(p,"observe");
 // A real reply generated while a folio is open stays in the transcript; do not replay it on return.
 assert.ok(await q("#reply-preview").isHidden());await openComposer(p);
 assert.equal(await q("#words").inputValue(),"我还没写完。");
 await history(p);const received=await q("#thread .message-text").allTextContents();
 assert.equal(received.length,2);assert.equal(received[0],draft);const words=received[1];assert.ok(words.length);
 await q("#conversation-close").click();
 assert.ok(await q("#reply-preview").isHidden());assert.equal(await q("#composer-status").innerText(),"");
 const replied=await manualSave(p);
 await loadFile(p,replied);await go(p,"observe");
 assert.equal(await q("#words").inputValue(),"我还没写完。");assert.ok(await q("#reply-preview").isHidden());
 await history(p);assert.deepEqual(await q("#thread .message-text").allTextContents(),[draft,words]);
 await q("#conversation-close").click();assert.ok(await q("#reply-preview").isHidden());
 await p.reload();await startTown(p);await q("#scene-talk-toggle").waitFor();
 assert.ok(await q("#reply-preview").isHidden());await history(p);assert.deepEqual(await q("#thread .message-text").allTextContents(),[draft,words]);
 await q("#conversation-close").click();
 await loadFile(p,original);await go(p,"observe");await history(p);
 assert.ok(await q("#talk-empty").isVisible());assert.equal(await q("#retry-send").isVisible(),false);
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 console.log("PASS",pack?"file:// 打开3D.html, actual GLB + text/3D/fullscreen":"file:// temporary player fixture","390px, in-scene history, focus, draft, double submit once, paused, 120×, busy receipt, authentic eventual reply, save/load/reload no repeated bubble, local validation only, zero external requests.");
}finally{await browser.close();}
