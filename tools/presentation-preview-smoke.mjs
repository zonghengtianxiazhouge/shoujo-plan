/** Chromium proof for an actual standalone G1 preview (not for Electron/Live2D). */
import {strict as assert} from "node:assert";
import {mkdir, readFile, writeFile} from "node:fs/promises";
import {join, resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {parseArgs} from "node:util";
import {chromium} from "playwright-core";

const {values} = parseArgs({options:{html:{type:"string"},out:{type:"string"}, "with-assets":{type:"boolean"}}});
if (!values.html || !values.out) throw Error("Use --html preview.html --out evidence [--with-assets].");
const out = resolve(values.out);
await mkdir(out,{recursive:true});
const html = resolve(values.html), uri = pathToFileURL(html).href;
const browser = await chromium.launch({
  ...(process.env.BROWSER_EXECUTABLE ? {executablePath:process.env.BROWSER_EXECUTABLE} : {}),
  headless:true,args:["--disable-dev-shm-usage","--mute-audio"],
});
const report = {version:1, browser:browser.version(), args:["headless","muted CI output"], result:"incomplete",
  source:html.split(/[\\/]/u).at(-1), pages:[], externalRequests:[], pageErrors:[], consoleErrors:[]};
const timeout = {timeout:8000};
const open = name => `button[data-act="${name}"]`;
const part = name => `[data-part="${name}"]`;
const finish = (page, text) => page.waitForFunction(({selector,text})=>document.querySelector(selector)?.textContent===text,
  {selector:part("line"),text},timeout);
const done = (page, text) => page.waitForFunction(({selector,text})=>{
  const node=document.querySelector(selector); return node?.textContent===text && !node.hidden;
},{selector:part("end"),text},timeout);
function viewportProof(page) {
  return page.evaluate(() => {
    const deck=document.querySelector(".story-deck").getBoundingClientRect().toJSON();
    const dialogue=document.querySelector(".story-subtitle").getBoundingClientRect().toJSON();
    const header=document.querySelector(".story-header").getBoundingClientRect().toJSON();
    const count=document.querySelector(".story-count").getBoundingClientRect().toJSON();
    const controls=[...document.querySelectorAll(".story-controls button")].map(e=>{
      const box=e.getBoundingClientRect(), style=getComputedStyle(e);
      return {box:box.toJSON(),text:e.textContent,font:parseFloat(style.fontSize)};
    });
    const stagePortraits=[...document.querySelectorAll(".story-portrait")].map(img=>({visible:!img.hidden,width:img.naturalWidth,
      emphasis:img.parentElement.dataset.emphasis,mirrored:getComputedStyle(img).scale.startsWith("-")}));
    return {deck,dialogue,header,count,controls,stagePortraits,viewport:innerWidth,height:innerHeight,
      noOverflow:document.documentElement.scrollWidth<=innerWidth};
  });
}
const checks=report.pages;
try {
  const ctx=await browser.newContext({viewport:{width:1280,height:720},reducedMotion:"reduce"});
  await ctx.route(/^https?:/u,route=>{report.externalRequests.push(route.request().url());return route.abort();});
  // Continue to exercise the actual media elements; count events to show that old sessions cancelled them.
  await ctx.addInitScript(()=>{
    const observation={play:0,pause:0,active:new Set()};
    const play=HTMLMediaElement.prototype.play,pause=HTMLMediaElement.prototype.pause;
    HTMLMediaElement.prototype.play=function() {
      const el=this; observation.play++; observation.active.add(el);
      const p=play.call(el);
      void p.catch(()=>observation.active.delete(el));
      return p;
    };
    HTMLMediaElement.prototype.pause=function() { observation.pause++; observation.active.delete(this); return pause.call(this); };
    globalThis.mediaQA=observation;
  });
  const page=await ctx.newPage();
  page.on("pageerror",e=>report.pageErrors.push(e.message));
  page.on("console",m=>{if(m.type()==="error")report.consoleErrors.push(m.text());});
  await page.goto(uri);
  const dataset = await page.locator("#payload").evaluate(e=>JSON.parse(e.textContent));
  assert.equal(dataset.scenes.length,2);
  await page.locator(open("next")).waitFor(timeout);
  const [A,B]=dataset.scenes;
  const lines = scene => scene.contentSnapshot.commands.filter(x=>x.kind==="line");
  const la=lines(A), lb=lines(B);
  assert.notEqual(la.at(-1).text,lb.at(-1).text);
  assert.ok((await page.locator(part("line")).innerText()).length<la[0].text.length,"full first sentence must not be visible before advance");
  assert.equal(await page.locator(part("seek")).inputValue(),la[0].id);
  await page.keyboard.press("Space"); await finish(page,la[0].text);
  assert.equal(await page.locator(part("seek")).inputValue(),la[0].id,"first key completes rather than advancing");
  await page.keyboard.press("Enter");
  await page.waitForFunction(({id,part})=>document.querySelector(part)?.value===id,{id:la[1].id,part:part("seek")},timeout);
  await page.locator(open("next")).click();
  await finish(page,la[1].text);
  checks.push("keyboard first completes, next advances");

  await page.locator(open("history")).click();
  await page.locator(part("historyDialog")).waitFor(timeout);
  assert.match(await page.locator(part("history")).innerText(), new RegExp(la[0].text.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")));
  assert.ok((await page.locator(part("history")).innerText()).includes(la[1].text));
  assert.ok(!(await page.locator(part("history")).innerText()).includes(la.at(-1).text));
  await page.keyboard.press("Escape");
  await page.waitForFunction(()=>document.activeElement?.dataset.act==="history",undefined,timeout);
  assert.equal(await page.locator(part("seek")).inputValue(),la[1].id);
  checks.push("history unchanged cursor; modal focus returns");

  await page.locator(open("hide")).click();
  assert.equal(await page.locator(part("subtitle")).isVisible(),false);
  await page.locator(open("reveal")).click();
  assert.equal(await page.locator(part("subtitle")).isVisible(),true);
  assert.equal(await page.evaluate(()=>document.activeElement?.dataset.act),"hide");
  checks.push("hide and restore without advancing");

  await page.locator(open("settings")).click();
  const preferences=page.locator(part("settingsDialog"));
  await preferences.locator(part("larger")).check();
  await preferences.locator(part("reduced")).check();
  if (values["with-assets"]) await preferences.locator(part("volume")).fill("0.35");
  await preferences.locator(open("close")).click();
  assert.equal(await page.locator(".story-larger.story-reduced").count(),1);
  if (values["with-assets"]) {
    await page.waitForFunction(()=>[...globalThis.mediaQA.active].some(x=>x.readyState>=2 && x.currentTime>0),undefined,timeout);
    assert.ok(await page.evaluate(()=>globalThis.mediaQA.play>0));
  }
  checks.push(values["with-assets"] ? "font/motion settings and actual local media time advances" : "font/motion settings");

  await page.locator(open("restart")).click();
  await page.locator(open("next")).click(); await finish(page,la[0].text);
  await page.locator(open("auto")).click();
  await page.locator(open("history")).click();
  await page.waitForTimeout(2200);
  assert.equal(await page.locator(part("seek")).inputValue(),la[0].id,"the modal has paused automatic progression");
  await page.keyboard.press("Escape");
  await page.waitForFunction(({id,part})=>document.querySelector(part)?.value===id,{id:la[1].id,part:part("seek")},timeout);
  await page.locator(open("auto")).click();
  checks.push("automatic reading advances only after modal closes and text hold elapses");

  const stage = scene => scene.contentSnapshot.commands.find(x=>x.kind==="stage");
  const cgLine = scene => {
    const idx=scene.contentSnapshot.commands.findIndex(x=>x.kind==="cg"&&x.action==="show");
    return idx>=0 ? scene.contentSnapshot.commands.slice(idx).find(x=>x.kind==="line") : undefined;
  };
  const fromCG=cgLine(A);
  if (fromCG && values["with-assets"]) {
    await page.locator(part("seek")).selectOption(fromCG.id);
    await page.locator(open("next")).click();
    await finish(page,fromCG.text);
    await page.waitForFunction(()=>document.querySelector(".story-cg-layer img")?.naturalWidth>0,undefined,timeout);
    await page.screenshot({path:join(out,"cg.png"),animations:"disabled"});
    // Queue fresh cues and switch twice within a single JS turn.
    await page.evaluate(id=>{
      const branch=document.querySelector("[data-part=branches]");
      const seek=document.querySelector("[data-part=seek]");
      seek.value=id; seek.dispatchEvent(new Event("change",{bubbles:true}));
      branch.value="1"; branch.dispatchEvent(new Event("change",{bubbles:true}));
      branch.value="0"; branch.dispatchEvent(new Event("change",{bubbles:true}));
      branch.value="1"; branch.dispatchEvent(new Event("change",{bubbles:true}));
    },fromCG.id);
    assert.equal(await page.locator(part("seek")).inputValue(),lb[0].id);
    await page.locator(open("next")).click();
    await finish(page,lb[0].text);
    assert.equal(await page.locator(".story-cg-layer img").count(),0);
    assert.ok(await page.evaluate(()=>globalThis.mediaQA.active.size<=1));
    checks.push("actual CG and branch switch: old images/audio do not cross");
  }

  for (const [i, scene] of dataset.scenes.entries()) {
    const branch=String(i), all=lines(scene);
    if (await page.locator(part("branches")).inputValue()!==branch) await page.locator(part("branches")).selectOption(branch);
    else await page.locator(open("restart")).click();
    assert.equal(await page.locator(part("seek")).inputValue(),all[0].id);
    for (const line of all) {
      await page.waitForFunction(({selector,id})=>document.querySelector(selector)?.value===id,
        {selector:part("seek"),id:line.id},timeout);
      if (await page.locator(part("line")).innerText()!==line.text) await page.locator(open("next")).click();
      await finish(page,line.text);
      await page.locator(open("next")).click();
    }
    await done(page,"这一幕结束了。");
    await page.locator(open("history")).click();
    assert.equal(await page.locator(`${part("history")} p`).count(),all.length);
    assert.ok((await page.locator(part("history")).innerText()).includes(all.at(-1).text));
    await page.keyboard.press("Escape");
    checks.push(`${scene.resolvedBranchId}: ${all.length} authored lines and final cue`);
  }

  await page.locator(open("restart")).click();
  // An already-selected seek position must be replaced when the author requests restart.
  assert.equal(await page.locator(part("seek")).inputValue(),lb[0].id);
  await page.locator(open("skip")).click(); await page.locator(open("confirm")).click();
  await done(page,"已跳过这一幕。");
  assert.equal(await page.evaluate(()=>globalThis.mediaQA.active.size),0);
  await page.locator(open("history")).click();
  assert.equal(await page.locator(`${part("history")} p`).count(),0);
  await page.keyboard.press("Escape");
  checks.push("skip aborts and never marks unread lines");

  await page.locator(part("branches")).selectOption("0");
  let dialogue = la[1];
  // Seeking to a two-shot authored dialogue carries its speaking/listening emphasis.
  assert.ok(stage(A).actors.length===2);
  await page.locator(part("seek")).selectOption(dialogue.id);
  await page.locator(open("next")).click(); await finish(page,dialogue.text);
  if(values["with-assets"]) {
    await page.waitForFunction(()=>[...document.querySelectorAll(".story-portrait")].every(x=>!x.hidden&&x.naturalWidth>0),undefined,timeout);
    assert.equal(await page.locator(".story-cast-slot[data-emphasis=speaking]").count(),1);
    assert.equal(await page.locator(".story-cast-slot[data-emphasis=listening]").count(),1);
  }
  for (const [w,h] of [[1280,720],[1366,768],[1920,1080],[390,844]]) {
    await page.setViewportSize({width:w,height:h});
    const p=await viewportProof(page);
    assert.equal(p.noOverflow,true,`page width must fit at ${w}`);
    assert.ok(p.header.bottom<p.dialogue.top,`header must not collide with scene dialogue at ${w}`);
    assert.ok(p.controls.every(c=>c.box.bottom<=p.deck.bottom&&c.box.top>=p.dialogue.bottom&&c.box.height>=32&&c.font>=12),`controls must fit at ${w}`);
    assert.ok(p.controls.every(c=>c.box.bottom<=p.height+2),`controls must be visible within the starting viewport at ${w}`);
    if(values["with-assets"]) assert.ok(p.stagePortraits.length===2&&p.stagePortraits.every(x=>x.visible&&x.width>0&&!x.mirrored));
    await page.screenshot({path:join(out,`stage-${w}.png`),animations:"disabled"});
    checks.push(`${w}x${h} visible readable layout`);
  }

  const picker=page.locator("#author-file"), status=page.locator("#author-status");
  const upload=(name,bundle)=>picker.setInputFiles({name,mimeType:"application/json",buffer:Buffer.from(JSON.stringify(bundle))});
  const bad={...A, scriptHash:"1".repeat(64)};
  await upload("bad-hash.json",bad);
  await page.waitForFunction(()=>document.querySelector("#author-status")?.textContent?.startsWith("未加载"),undefined,timeout);
  assert.match(await status.innerText(),/scriptHash/u);
  assert.equal(await page.locator(part("seek")).inputValue(),dialogue.id);
  await upload("valid-scene.json",B);
  await page.waitForFunction(()=>document.querySelector("#author-status")?.textContent?.startsWith("已加载"),undefined,timeout);
  assert.equal(await page.locator(part("branches")).locator("option").count(),1);
  assert.equal(await page.locator(part("seek")).inputValue(),lb[0].id);
  const plainText=("长句不会缩成很小的字。<img src=https://example.invalid/escape>\n").repeat(45);
  const {scriptHash:_discard,...draft}=structuredClone(B);
  draft.contentSnapshot.title="长句输入检查";
  lines(draft)[0].text=plainText;
  await upload("long-draft.json",draft);
  await page.waitForFunction(()=>document.querySelector("#author-status")?.textContent?.includes("已加载：长句输入检查"),undefined,timeout);
  await page.locator(open("next")).click(); await finish(page,plainText);
  assert.ok(await page.locator(part("line")).evaluate(e=>{e.scrollTop=e.scrollHeight;return e.scrollTop>0;}));
  assert.equal(await page.locator(`${part("line")} img`).count(),0);
  assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);
  checks.push("author loads fixed snapshot and long draft, reports bad hash, no executable HTML or storage writes");

  assert.deepEqual(report.externalRequests,[]);
  assert.deepEqual(report.pageErrors,[]);
  assert.deepEqual(report.consoleErrors,[]);
  report.result="pass";
  report.size=(await readFile(html)).length;
} catch(e) {report.result="failed";report.failure=e instanceof Error?e.message:String(e);throw e;}
finally { await writeFile(join(out,"report.json"),JSON.stringify(report,null,2)+"\n");await browser.close(); }
