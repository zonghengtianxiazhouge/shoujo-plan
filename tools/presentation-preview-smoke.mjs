/** Chromium proof for an actual standalone G1 preview (not for Electron/Live2D). */
import {strict as assert} from "node:assert";
import {mkdir, readFile, writeFile} from "node:fs/promises";
import {join, resolve} from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {parseArgs} from "node:util";
import {chromium} from "playwright-core";
import {build} from "esbuild";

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
async function verifyTranscript(page,scene,index){
  const branch=page.locator(part("branches")),seek=page.locator(part("seek"));
  if(await branch.inputValue()===String(index))await page.locator(open("restart")).click();
  else await branch.selectOption(String(index));
  const dialogue=scene.contentSnapshot.commands.filter(c=>c.kind==="line");
  const expected=dialogue.map(line=>line.text);
  assert.deepEqual(await seek.locator("option").evaluateAll(nodes=>nodes.map(n=>n.value)),dialogue.map(line=>line.id));
  assert.equal(await seek.inputValue(),dialogue[0].id);
  for(const {id,text} of dialogue){
    await page.waitForFunction(id=>document.querySelector("[data-part=seek]")?.value===id,id,timeout);
    // Complete and inspect the current line in one frame; a short line can
    // finish between a remote text read and a Playwright click.
    await page.evaluate(expected=>{
      if(document.querySelector("[data-part=line]").textContent!==expected)document.querySelector("[data-act=next]").click();
    },text);
    await finish(page,text);
    assert.equal(await seek.inputValue(),id);
    await page.locator(open("next")).click();
  }
  await done(page,"这一幕结束了。");
  await page.locator(open("history")).click();
  const rows=page.locator(part("history")+" p");
  // Speakers are separate markup; compare every text node in order, including author whitespace.
  const heard=await rows.evaluateAll(list=>list.map(row=>row.lastChild?.textContent));
  assert.deepEqual(heard,expected.map(text=>"　"+text));
  await page.keyboard.press("Escape");
  report.pages.push(scene.resolvedBranchId+": "+heard.length+" lines, ordered history, final cue");
}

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
// Synthetic tones keep this regression runnable against the public, art-free preview too.
function testTone(frequency) {
  const rate=8000, samples=2*rate;
  const wav=Buffer.alloc(44+2*samples);
  wav.write("RIFF",0); wav.writeUInt32LE(wav.length-8,4); wav.write("WAVEfmt ",8);
  wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(rate,24); wav.writeUInt32LE(2*rate,28); wav.writeUInt16LE(2,32);
  wav.writeUInt16LE(16,34); wav.write("data",36); wav.writeUInt32LE(2*samples,40);
  for(let i=0;i<samples;i++) wav.writeInt16LE(Math.round(1200*Math.sin(2*Math.PI*frequency*i/rate)),44+2*i);
  return "data:audio/wav;base64,"+wav.toString("base64");
}
async function overlapProof(ctx) {
  const page=await ctx.newPage();
  page.on("pageerror",e=>report.pageErrors.push(e.message));
  page.on("console",m=>{if(m.type()==="error")report.consoleErrors.push(m.text());});
  try {
    await page.setContent('<main id="preview"></main>');
    await page.evaluate(()=>{
      const qa={clips:[],plays:new Map(),volumes:[],frames:new Set(),mutedAt:-1};
      const play=HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play=function() {
        if(!qa.plays.has(this))qa.clips.push(this);
        qa.plays.set(this,(qa.plays.get(this)??0)+1);
        return play.call(this);
      };
      const volume=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,"volume");
      Object.defineProperty(HTMLMediaElement.prototype,"volume",{
        ...volume,set(value){qa.volumes.push(value);volume.set.call(this,value);},
      });
      const raf=requestAnimationFrame, cancel=cancelAnimationFrame;
      window.requestAnimationFrame=fn=>{
        const id=raf(now=>{qa.frames.delete(id);fn(now);}); qa.frames.add(id); return id;
      };
      window.cancelAnimationFrame=id=>{qa.frames.delete(id);cancel(id);};
      window.audioQa=qa;
    });
    const {outputFiles}=await build({bundle:true,write:false,platform:"browser",format:"iife",
      absWorkingDir:fileURLToPath(new URL("..",import.meta.url)),
      stdin:{loader:"ts",resolveDir:fileURLToPath(new URL("..",import.meta.url)),contents:`
        import {mountStoryPreview} from "./src/presentation/preview.ts";
        const tones=${JSON.stringify({first:testTone(330),second:testTone(550)})};
        const commands=[
          {id:"bgm-a",kind:"audio",channel:"bgm",action:"play",assetKey:"first",fadeMs:0},
          {id:"reading-a",kind:"line",style:"narration",text:"第一页"},
          {id:"bgm-b",kind:"audio",channel:"bgm",action:"play",assetKey:"second",fadeMs:1600},
          {id:"reading-b",kind:"line",style:"narration",text:"第二页"},
          {id:"bgm-c",kind:"audio",channel:"bgm",action:"play",assetKey:"first",fadeMs:1600},
          {id:"reading-c",kind:"line",style:"narration",text:"第三页"},
        ] as const;
        globalThis.disposeAudioQa=mountStoryPreview(document.querySelector("#preview")!,
          [{mode:"preview",resolvedBranchId:"audio-test",contentSnapshot:{title:"声音测试",actors:[],commands}}],key=>tones[key]).dispose;
      `},
    });
    await page.addScriptTag({content:outputFiles[0].text});
    const settings=page.locator(part("settingsDialog"));
    await page.locator(open("settings")).click();
    await settings.locator(part("volume")).fill("0.5");
    await settings.locator(open("close")).click();
    await page.waitForFunction(()=>window.audioQa.clips[0]?.currentTime>0,undefined,timeout);
    await page.locator(open("next")).click();
    if(await page.locator(part("seek")).inputValue()==="reading-a") await page.locator(open("next")).click();
    await page.waitForFunction(()=>{
      const [a,b]=window.audioQa.clips;
      return a?.currentTime>0 && b?.currentTime>0 && !a.paused && !b.paused && a.volume>0 && b.volume>0;
    },undefined,timeout);

    await page.locator(open("history")).click();
    assert.deepEqual(await page.evaluate(()=>window.audioQa.clips.map(a=>a.paused)),[true,true],"history pauses both fading clips");
    const historyTimes=await page.evaluate(()=>window.audioQa.clips.map(a=>a.currentTime));
    await page.waitForTimeout(120);
    assert.deepEqual(await page.evaluate(()=>window.audioQa.clips.map(a=>a.currentTime)),historyTimes);
    await page.keyboard.press("Escape");
    await page.waitForFunction(()=>window.audioQa.clips.every(a=>!a.paused),undefined,timeout);

    await page.locator(open("settings")).click();
    assert.deepEqual(await page.evaluate(()=>window.audioQa.clips.map(a=>a.paused)),[true,true],"settings pauses both fading clips");
    await settings.locator(part("volume")).evaluate(input=>{
      input.value="0"; input.dispatchEvent(new Event("input",{bubbles:true}));
      window.audioQa.mutedAt=window.audioQa.volumes.length;
    });
    assert.deepEqual(await page.evaluate(()=>window.audioQa.clips.map(a=>a.volume)),[0,0],"mute applies to both endpoints immediately");
    await settings.locator(open("close")).click();
    await page.waitForFunction(()=>!window.audioQa.clips[0].getAttribute("src"),undefined,timeout);
    assert.deepEqual(await page.evaluate(()=>{
      const {clips,volumes,mutedAt}=window.audioQa;
      return [clips[1].volume,volumes.slice(mutedAt).every(v=>v===0)];
    }),[0,true],"every volume write remains zero through fade completion");
    const retiredPlays=await page.evaluate(()=>window.audioQa.plays.get(window.audioQa.clips[0]));
    await page.locator(open("settings")).click();
    await settings.locator(part("volume")).fill("0.55");
    await settings.locator(open("close")).click();
    await page.waitForFunction(()=>!window.audioQa.clips[1].paused && window.audioQa.clips[1].volume===0.55,undefined,timeout);
    assert.deepEqual(await page.evaluate(()=>{
      const {clips,plays}=window.audioQa;return [clips[0].paused,clips[0].getAttribute("src"),plays.get(clips[0])];
    }),[true,null,retiredPlays],"unpausing cannot play an evicted clip");

    await page.locator(open("next")).click();
    await page.waitForFunction(()=>window.audioQa.clips.length===3 && window.audioQa.clips[2].volume>0,undefined,timeout);
    await page.evaluate(()=>window.disposeAudioQa());
    await page.waitForTimeout(100);
    assert.deepEqual(await page.evaluate(()=>{
      const {clips,frames}=window.audioQa;return [clips.every(a=>a.paused && !a.getAttribute("src")),frames.size];
    }),[true,0],"dispose releases current and retiring media with no queued animation callbacks");
  } finally {await page.close();}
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

  for(const [i,scene] of dataset.scenes.entries())await verifyTranscript(page,scene,i);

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
    assert.ok(p.controls.length>0,"control strip missing");
    assert.ok(p.controls.every(c=>c.box.bottom<=p.deck.bottom&&c.box.top>=p.dialogue.bottom&&c.box.height>=32&&c.font>=12),`controls must fit at ${w}`);
    assert.ok(p.controls.every(c=>c.box.bottom<=p.height+2),`controls must be visible within the starting viewport at ${w}`);
    if(values["with-assets"]) assert.ok(p.stagePortraits.length===2&&p.stagePortraits.every(x=>x.visible&&x.width>0&&!x.mirrored));
    await page.screenshot({path:join(out,`stage-${w}.png`),animations:"disabled"});
    checks.push(`${w}x${h} visible readable layout`);
  }

  const picker=page.locator("#author-file"), status=page.locator("#author-status");
  const upload=(name,bundle)=>picker.setInputFiles({name,mimeType:"application/json",buffer:Buffer.from(JSON.stringify(bundle))});
  for(const [file,patch,message] of [
    ["bad-hash.json",{scriptHash:"1".repeat(64)},/scriptHash/u],
    ["formal.json",{mode:"live"},/独立预览剧本/u],
    ["stale-assets.json",{assetsRevision:"stale"},/assetsRevision/u],
  ]){
    await upload(file,{...A,...patch});
    await page.waitForFunction(()=>!document.querySelector("#author-file").value,undefined,timeout);
    assert.match(await status.innerText(),/^未加载/u);
    assert.match(await status.innerText(),message);
    assert.equal(await page.locator(part("seek")).inputValue(),dialogue.id);
    assert.equal(await page.locator(part("line")).textContent(),dialogue.text);
  }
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

  await overlapProof(ctx);
  checks.push("overlapping decoded audio stays muted, pauses behind both dialogs and releases evicted clips/frames");

  assert.deepEqual(report.externalRequests,[]);
  assert.deepEqual(report.pageErrors,[]);
  assert.deepEqual(report.consoleErrors,[]);
  report.result="pass";
  report.size=(await readFile(html)).length;
} catch(e) {report.result="failed";report.failure=e instanceof Error?e.message:String(e);throw e;}
finally { await writeFile(join(out,"report.json"),JSON.stringify(report,null,2)+"\n");await browser.close(); }
