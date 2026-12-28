// Run from the repository root after packaging the Windows 3D client.
import {launch,normalExit,requireCleanExit} from "./process.mjs";
import {openGame,closeGame,expectNavigation} from "./game.mjs";
import {walkTitle} from "./title-walk.mjs";
import {checkpoint,go,resumeTestTown} from "../../tools/frontend-browser.mjs";
import {scripts} from "../../tests/fixtures/first-meeting.ts";
import {readRuntimeCache} from "../../src/storage/schemas.ts";
import {narrator,attitudes,eveningPages} from "../../src/player/narrator-copy.ts";
import {firstEvening} from "../../src/content/town/first-contact.ts";
import {officialTown} from "../../src/app/town-session.ts";
import {interactionView} from "../../src/interaction/state.ts";
import {mkdir} from "node:fs/promises";
import {temporary} from "../storage.mjs";
import {resolve,join} from "node:path";
import assert from "node:assert/strict";

await using job=await temporary("prologue-");
const profile=job.path;
const output=resolve(process.argv.find(arg=>arg.startsWith("--out="))?.slice(6)??"dist/life-evidence");
const exe=resolve(process.env.SHOUJO_VERIFY_EXE??"desktop/release/win-unpacked/少女计划.exe");
const app=await launch("electron",{exe,nativeViewport:true},profile);
try{
  const p=app.page,errors=[];
  p.on("pageerror",e=>errors.push(e.message));
  p.setDefaultTimeout(7500);
  const shot=async name=>{
    if(!process.argv.includes("--screenshots"))return;
    await mkdir(output,{recursive:true});
    await p.screenshot({path:join(output,name+".png"),animations:"disabled"});
  };
  const start=p.locator("#town-start"),story=p.locator(".town-story-link"),walk=p.locator(".town-walk-link");
  await start.waitFor();
  await p.keyboard.press("Tab");
  assert.ok(await start.evaluate(el=>el===document.activeElement));
  await p.evaluate(()=>document.fonts.ready);
  assert.ok(await walk.isVisible());
  await shot("title");
  const book=p.getByRole("dialog",{name:"序章"});
  const readPrologue=async (control,escape)=>{
    const saved=await checkpoint(p);
    await control.click();await book.waitFor();
    const pages=book.locator("p");
    assert.equal(await pages.count(),7);
    assert.equal(await book.locator("div").evaluate(el=>el.scrollTop),0);
    const contents=await pages.allTextContents();
    assert.ok(contents.every(text=>text.trim().length>0));
    await pages.last().scrollIntoViewIfNeeded();
    if(escape)await p.keyboard.press("Escape");else await book.getByRole("button",{name:"返回"}).click();
    await book.waitFor({state:"hidden"});
    assert.ok(await control.evaluate(el=>el===document.activeElement));
    const after=await checkpoint(p);
    if(saved===undefined)assert.equal(after,undefined);
    else assert.deepEqual(readRuntimeCache(after).snapshot,readRuntimeCache(saved).snapshot);
    return contents;
  };
  await story.click();await book.waitFor();await shot("prologue");
  await p.keyboard.press("Escape");await book.waitFor({state:"hidden"});
  const original=await readPrologue(story,true);
  assert.deepEqual(await readPrologue(story,false),original);
  assert.equal(await p.locator("#time,canvas").count(),0);
  await walkTitle(p);
  await start.click();
  await p.locator(".entry-sheet").waitFor();
  assert.match(await p.locator("#ordinary-connect").innerText(),/开始/);
  assert.equal(await p.locator("#town-walk").count(),0);
  await p.locator("#ordinary-provider").selectOption("openai");
  await p.locator("#ordinary-provider").selectOption("custom");
  assert.equal(await p.locator("#ordinary-base").inputValue(),"");
  assert.equal(await p.locator("#ordinary-protocol").inputValue(),"chat");
  await p.keyboard.press("Escape");
  assert.equal(await checkpoint(p),undefined);
  await p.reload({waitUntil:"domcontentloaded"});
  const first=await openGame(app,{meeting:true,onScreen:async i=>{
    assert.equal(await p.locator("#time,canvas").count(),0);
    if(i===1||i===3||i===5)await shot("evening-"+i);
  }});
  assert.equal(first.firstScene,"room");
  assert.equal(first.firstAction,"idle");
  const clock=()=>p.locator("#time").evaluate(e=>Date.parse(e.dateTime));
  const cache=async()=>readRuntimeCache(await checkpoint(p)).snapshot;
  const words=p.locator("#words"),send=p.locator(".send-button"),slip=p.locator(".narrator-slip");
  const stage=p.locator("#player[data-first-meeting]");
  const outside=async()=>{
    assert.equal(await p.locator("#wind-time:visible,#wind-nav button:visible,#speed:visible,#place-map:visible,#fold-chat:visible,.scene-tools:visible,.town-discovery:visible").count(),0);
    assert.ok(await p.locator("#place-map").isDisabled());
  };
  await outside();
  assert.equal(await clock(),firstEvening);
  assert.equal(await words.getAttribute("placeholder"),narrator.placeholder);
  assert.equal(await stage.count(),1);
  await shot("apartment");
  await p.locator(".opening-model").click();
  await p.locator("#settings-models").waitFor();
  await outside();
  await p.keyboard.press("Escape");await words.waitFor();
  await words.evaluate(el=>el.blur());
  for(const key of ["b","g","h","Space","Escape"])await p.keyboard.press(key);
  await outside();
  const initial=await cache();
  await words.fill(scripts.H1[0]);await send.click();
  await slip.waitFor();
  assert.deepEqual(await slip.locator(".slip-voice").allTextContents(),[...narrator.before,...narrator.after]);
  assert.equal(await slip.locator("details[open]").count(),0);
  await slip.locator(".slip-readings summary").click();
  await slip.locator(".slip-attitude summary").click();
  const note=await slip.innerText();
  for(const part of [narrator.title,narrator.subtitle,attitudes.unaware,"172 元","29 · 心气 31",...narrator.worries])assert.ok(note.includes(part),part);
  assert.doesNotMatch(note,/[a-z]+_[a-z]+/);
  assert.deepEqual(await cache(),initial);
  await shot("intercept");
  const edited=!process.argv.includes("--send");
  if(edited){
    await slip.locator(".slip-edit").click();await slip.waitFor({state:"hidden"});
    assert.equal(await words.inputValue(),scripts.H1[0]);
    assert.equal(await words.getAttribute("placeholder"),narrator.placeholder);
    assert.deepEqual(await cache(),initial);
    await words.fill(scripts["H2-privacy"][0]);await words.press("Enter");
  }else await slip.locator(".slip-send").click();
  await p.locator("#reply-preview").waitFor();
  assert.equal(await slip.isVisible(),false);
  assert.equal(await words.getAttribute("placeholder"),"和澪说点什么…");
  await outside();
  const actual=[edited?scripts["H2-privacy"][0]:scripts.H1[0],...scripts.H1.slice(1)];
  for(const [round,hint] of [[1,narrator.reminder],[2,narrator.farewell]]){
    await words.fill(actual[round]);await send.click();
    await p.locator(".narrator-hint").filter({hasText:hint}).waitFor();
    if(round===1){
      await outside();
      assert.equal(await clock(),firstEvening);
      assert.equal(await words.getAttribute("placeholder"),"和澪说点什么…");
      await shot("reminder");
    }
  }
  assert.equal(await stage.count(),0);
  await p.locator("#fold-chat").click();
  await p.waitForFunction(at=>Date.parse(document.querySelector("#time")?.dateTime)>at,firstEvening);
  await expectNavigation(p);
  for(const id of ["speed","ask-narrator","clock-pause"])assert.ok(await p.locator("#"+id).isEnabled(),id);
  // Hidden actions must not be route shortcuts, even via a synthetic click.
  for(const id of ["diary","scrapbook","archive","power"]){
    await p.locator("[data-leaf="+id+"]").evaluate(b=>b.click());
    assert.equal(await p.locator("#player").getAttribute("data-page"),"observe");
  }
  const saved=await cache(),restored=officialTown().restore(saved);
  assert.deepEqual(Object.values(interactionView(restored).turns).map(t=>t.input),actual);
  await shot("sandbox");
  await p.locator("#place-map").click();
  await p.locator("#player[data-page=town]").waitFor();
  await p.keyboard.press("e");
  await p.locator("#settings-saves").waitFor();
  await p.keyboard.press("q");
  await p.locator("#player[data-page=town]").waitFor();
  // The street chart owns the full screen; use its return button, not
  // the hidden navigation rail behind the chart.
  await p.locator("#scene-sheet[open] #leaf .map-return").waitFor();
  await go(p,"observe");
  await p.locator("#player[data-page=observe]").waitFor();
  const pause=p.locator("#clock-pause");
  await pause.click();await p.locator("#clock-pause[aria-pressed=true]").waitFor();
  const pausedAt=await clock();
  await p.keyboard.press("g");
  await p.locator("#town-walk main canvas[data-frame]").waitFor({timeout:55_000});
  await p.locator("#town-walk #back").click();
  await p.locator("#town-walk").waitFor({state:"detached"});
  assert.equal(await pause.getAttribute("aria-pressed"),"true");
  assert.equal(await clock(),pausedAt);
  await pause.click();
  await p.waitForFunction(at=>Date.parse(document.querySelector("#time").dateTime)>at,pausedAt);
  await p.locator("#ask-narrator").click();
  assert.equal(await slip.locator("details[open]").count(),0);
  await slip.locator(".slip-attitude summary").click();
  assert.ok((await slip.innerText()).includes(attitudes.first_heard));
  assert.equal(await slip.locator(".slip-voice").count(),0);
  await shot("slip");
  await p.keyboard.press("Escape");
  await p.locator("#wind-time").click();
  await p.locator("#replay-meeting").waitFor();
  const beforeReplay=await cache(),replay=p.locator("#meeting-replay");
  await p.locator("#replay-meeting").click();
  for(const [i,text] of eveningPages.entries()){
    assert.equal(await replay.getAttribute("data-screen"),String(i+1));
    assert.equal(await replay.locator(".meeting-page > p").innerText(),text);
    if(i%2===0)await replay.locator(".meeting-next").click();else await p.keyboard.press("ArrowRight");
  }
  const checkMeeting=async()=>{
    assert.equal(await replay.getAttribute("data-screen"),"narrator");
    assert.equal(await replay.locator(".meeting-then p").innerText(),narrator.worries.join("、"));
    assert.equal(await replay.locator(".meeting-heard").innerText(),actual[0]);
    assert.deepEqual(await replay.locator(".meeting-page > p").allTextContents(),[...narrator.before,...narrator.after,narrator.farewell]);
  };
  await checkMeeting();
  await replay.locator(".meeting-prev").click();
  assert.equal(await replay.locator(".meeting-page > p").innerText(),eveningPages.at(-1));
  await replay.locator(".meeting-skip").click();await checkMeeting();
  await p.keyboard.press("Escape");await replay.waitFor({state:"hidden"});
  assert.deepEqual(await cache(),beforeReplay);
  assert.deepEqual(await readPrologue(p.locator("#settings-general .town-story-link"),true),original);
  await p.keyboard.press("Escape");
  await p.reload({waitUntil:"domcontentloaded"});
  await walkTitle(p);
  await resumeTestTown(p);await p.locator("#ask-narrator").waitFor();
  assert.equal(await p.locator("#town-start,.evening-page,#player[data-first-meeting],.narrator-slip[open]").count(),0);
  await expectNavigation(p,{records:true});
  assert.deepEqual(errors,[]);
  requireCleanExit(await normalExit(app));
  console.log("3D 开场：五屏、公寓空闲、时钟、"+(edited?"改稿":"原稿")+"首发、纸条、解锁与验证后续玩通过。");
}finally{await closeGame(app);}
