// node tools/lived-stories.ts && node tools/build.mjs && node tools/scrapbook-browser.mjs
import { playerFixture } from "./player-fixture.mjs";
import assert from "node:assert/strict";
import { mkdir,readFile,readdir,writeFile } from "node:fs/promises";
import { browserRun } from "./life3d/harness.mjs";
import { checkpoint,go,loadFile,manualSave,openComposer,startTown } from "./frontend-browser.mjs";
import { readManualSave,writeManualSave,writeRuntimeCache } from "../src/storage/schemas.ts";
import { at,latestTurn,moment,town } from "../tests/fixtures/lived-stories.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { scrapbook } from "../src/player/scrapbook.ts";

const dir="dist/lived-stories",out="dist/scrapbook-evidence";
await mkdir(out,{recursive:true});
const files=await readdir(dir);
const file=id=>readFile(dir+"/"+files.find(f=>f.startsWith(String(id).padStart(2,"0")+" ")),"utf8");
const entry=await playerFixture();
await browserRun(async page=>{
  const q=sel=>page.locator(sel),pause=q("#clock-pause");
  const turn=label=>q(".scrap-index header button").filter({hasText:label}).click();
  const choose=label=>q(".scrap-picker select").selectOption(label);
  const stage=q(".album-stage[open]"),still=q("#open-still");
  const current=q(".scrap-page"),sheet=current.locator("table tr:last-child td");
  const see=async name=>{
    await page.evaluate(async()=>{
      await document.fonts.ready;
      await Promise.all([...document.images].filter(i=>i.getClientRects().length&&i.closest(".album-stage,#page-scrapbook"))
        .map(i=>i.decode()));
      await Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations===1).map(a=>a.finished.catch(()=>{})));
    });
    await page.screenshot({path:out+"/"+name+".png"});
  };
  async function open(id){
    await loadFile(page,typeof id==="string"?id:await file(id));
    await go(page,"observe");
    assert.ok(await still.isHidden());
    assert.equal(await pause.getAttribute("aria-pressed"),"true");
  }
  async function book(){
    await go(page,"scrapbook");
    await current.waitFor();
    await choose("那张分工表");
  }
  page.setDefaultTimeout(16000);
  await page.goto(entry+"?mode=campus");
  await checkpoint(page,writeRuntimeCache({snapshot:readManualSave(await file(2)),checkpointWallMs:Date.now(),offline:{mode:"program"}}));
  await page.goto(entry);await startTown(page);
  const original=await manualSave(page);
  await book();await see("02-one");
  assert.equal(await sheet.textContent(),"");
  assert.equal(await q("button.scrap-photo").count(),0);
  // A later sheet on the same page must not hide why she wrote it alone.
  await q(".scrap-timeline button").filter({hasText:"12.08"}).click();
  const laterLink=q(".scrap-links button").filter({hasText:"后来"});
  assert.match(await laterLink.innerText(),/12月16日 16:31 · 莉奈先走了/);
  await laterLink.click();await see("02-departure");
  const pointed=current.locator(".scrap-entry[aria-current]");
  assert.match(await pointed.innerText(),/分工表还没对完，莉奈就先走了/);
  assert.match(await q(".scrap-place").innerText(),/高二教室/);
  assert.ok(await pointed.locator(".scrap-line").evaluate(el=>{
    const page=el.closest(".scrap-writing").getBoundingClientRect(),box=el.getBoundingClientRect();
    return box.top>=page.top&&box.bottom<=page.bottom;
  }));
  await pointed.locator(".scrap-ask").click();
  await q("#talk-subject").filter({hasText:"莉奈就先走了"}).waitFor();
  assert.equal(await q("#words").inputValue(),"");
  await open(6);await pause.click();
  await still.filter({hasText:"放学后"}).click();
  await stage.waitFor();
  await see("06-scene");
  const frozen=await q("#time").textContent();
  await page.waitForTimeout(1300);
  assert.equal(await q("#time").textContent(),frozen);
  await page.keyboard.press("Escape");
  assert.ok(await stage.isHidden());
  assert.equal(await pause.getAttribute("aria-pressed"),"false");
  await page.waitForFunction(stamp=>document.querySelector("#time").textContent!==stamp,frozen);
  await pause.click();
  await book();assert.equal(await sheet.textContent(),"画图表、排版");
  await current.locator(".scrap-echo").filter({hasText:"再约莉奈"}).waitFor();
  await see("06-both");
  const both=await manualSave(page);
  await open(original);await book();assert.equal(await sheet.textContent(),"");assert.equal(await q("button.scrap-photo").count(),0);
  await open(both);await book();assert.equal(await sheet.textContent(),"画图表、排版");
  assert.equal(await current.locator(".scrap-reply").count(),0);
  await open(20);await book();await see("20-monday");
  assert.match(await current.innerText(),/下回照着它来[\s\S]*先看自己那一栏/);
  const marks=q("#scrap-marks:popover-open");
  await turn("说好的事");await see("20-promises");
  assert.equal(await marks.locator(".scrap-mark-words").count(),3);
  await marks.getByText(/再约莉奈/).click();
  assert.equal(await sheet.innerText(),"画图表、排版");
  assert.equal(await current.locator(".second-hand").textContent(),"");
  await turn("说好的事");await marks.getByText(/下回照着它来/).click();
  const date=q(".scrap-dateline .folio-date");
  assert.equal(await date.getAttribute("data-date"),"2026-12-21");
  assert.match(await date.innerText(),/12\s*\/\s*21/);
  assert.match(await current.innerText(),/先看自己那一栏/);
  // Opening and closing must cover the same part of the original print.
  // Closing releases focus immediately, not the image that is still moving.
  await page.emulateMedia({reducedMotion:"no-preference"});
  const trip=await page.evaluate(()=>{
    const source=document.querySelector("button.scrap-photo"),album=document.querySelector(".album-stage");
    const bounds=node=>{
      const {x,y,width,height}=node.getBoundingClientRect();
      return [x+width/2,y+height/2,width,height].map(Math.round);
    };
    function sample(){
      const slide=album.getAnimations().find(a=>a.transitionProperty==="transform");
      if(!slide)throw Error("Missing photograph motion");
      const path=[0,.5].map(t=>{
        slide.currentTime=t*slide.effect.getTiming().duration;
        return bounds(album);
      });
      for(const a of album.getAnimations())a.finish();
      return path;
    }
    const origin=bounds(source.querySelector(".album-print"));
    source.focus({preventScroll:true});source.click();
    const [start,inside]=sample();
    album.querySelector("header button:last-child").click();
    const retained=!!album.querySelector("img"),[,outside]=sample();
    return {origin,start,inside,outside,retained,back:document.activeElement===source};
  });
  assert.deepEqual(trip.start.slice(0,2),trip.origin.slice(0,2));
  assert.ok(trip.start[2]<trip.inside[2]&&trip.retained&&trip.back);
  assert.deepEqual(trip.inside,trip.outside);
  await q("button.scrap-photo").click();await see("20-pause");
  await page.keyboard.press("ArrowRight");await see("20-relieved");
  const spoken=await stage.locator(".album-caption p").textContent();
  assert.match(spoken,/图表不用我画/);
  await page.keyboard.press("h");assert.ok(!await stage.locator(".album-caption").isVisible());
  await page.keyboard.press("h");await stage.locator(".album-next").click();
  assert.equal(await pause.getAttribute("aria-pressed"),"true");
  await current.locator("summary").click();
  assert.ok((await current.locator(".scrap-reply").innerText()).includes(spoken));
  await turn("按日子");assert.equal(await q(".scrap-picker select").inputValue(),"2026-12-21");
  await choose("2026-12-18");await q(".scrap-timeline button").filter({hasText:"那张分工表"}).click();
  assert.equal(await current.locator(".second-hand").textContent(),"");
  await turn("按事情");assert.equal(await q(".scrap-picker select").inputValue(),"那张分工表");
  await q(".scrap-timeline button").filter({hasText:"上课时"}).click();
  await page.setViewportSize({width:390,height:844});await see("20-narrow");
  assert.equal(await q("#scene-sheet").evaluate(n=>n.scrollWidth<=n.clientWidth+1),true);
  await q("button.scrap-photo").click();await see("20-stage-narrow");await page.keyboard.press("Escape");
  await go(page,"diary");await q(".diary-title").waitFor();
  await go(page,"archive");await q("#archive-kind").waitFor();
  await go(page,"scrapbook");await choose("草莓牛奶");
  const bill=current.locator(".scrap-bill");
  assert.equal(await bill.count(),1);
  assert.match(await bill.innerText(),/街角便利店[\s\S]*实付\s*5 元/);
  await see("20-milk");
  await choose("那张分工表");
  await go(page,"observe");
  await openComposer(page);await q("#words").fill("我还有半句话");
  await go(page,"scrapbook");await q("button.scrap-photo").click();await page.keyboard.press("ArrowRight");
  assert.ok(await stage.locator(".album-talk").isHidden());await page.keyboard.press("Escape");
  await current.locator(".scrap-ask").click();
  assert.equal(await q("#words").inputValue(),"我还有半句话");
  assert.ok(await q("#talk-subject").isHidden());
  await q("#words").fill("");await go(page,"scrapbook");
  await current.locator(".scrap-ask").click();
  await q("#talk-subject").filter({hasText:"两种笔迹"}).waitFor();
  assert.equal(await q("#words").inputValue(),"");
  await q("#words").fill("那你呢？");await q("#dialogue .send-button").click();
  await page.waitForFunction(()=>!document.querySelector("#words").value);
  const save=await manualSave(page);
  assert.equal(latestTurn(town.restore(readManualSave(save))).pointedAt,latestTurn(town.restore(readManualSave(await file(20)))).pointedAt);
  await page.setViewportSize({width:1280,height:720});
  // Use only the actual session and manual save interface to play out
  // each fork. Do not inject unlocked pictures or jump the world clock.
  for(const [id,t,art,topic,line] of [
    [10,at(7,18,35),"book-wait","推理小说",/留在了店里/],
    [9,at(8,18,30),"retake","练习本上",/卡住的地方/],
    [5,at(17,13,10),"lunch","澪和千夏",/千夏/],
    [16,at(13,17,1),"library","读书笔记",/笔记/],
  ]){
    const e=town.restore(readManualSave(await file(id))),s=bindMioSession(e,town);
    if(id===10)await s.say("先把一周的饭钱留出来，剩下够了再买书吧。");
    await s.advance(t-e.nowMs);s.close();
    await loadFile(page,writeManualSave(e.snapshot()));
    await go(page,"scrapbook");await choose(topic);
    await q("button.scrap-photo").click();assert.equal(await stage.getAttribute("data-art"),art);
    await page.keyboard.press("ArrowRight");
    assert.match(await stage.locator(".album-caption p").textContent(),line);
    if(art==="book-wait"){
      assert.equal(await bill.count(),0);
      const next=stage.locator(".album-next");await next.hover();
      assert.equal(await next.evaluate(n=>getComputedStyle(n).backgroundColor),"rgba(0, 0, 0, 0)");
    }
    await see(id+"-"+art);
    await page.keyboard.press("Escape");
  }
  const supper=town.restore(readManualSave(await file(19))),later=bindMioSession(supper,town);
  await later.advance(at(8,18,30)-supper.nowMs);later.close();
  await loadFile(page,writeManualSave(supper.snapshot()));
  await go(page,"scrapbook");await choose("一日三餐");
  const voice=q(".scrap-voice .scrap-reply");
  assert.match(await voice.innerText(),/少切一点/);
  assert.equal(await q(".scrap-sticker").getAttribute("data-first"),"mio");
  await see("19-reply");
  assert.ok(await voice.evaluate(el=>{
    const entry=el.closest(".scrap-entry"),page=entry.parentElement.getBoundingClientRect(),box=el.getBoundingClientRect();
    return box.top>=page.top-1&&box.bottom<=page.bottom+1&&
      (!entry.previousElementSibling||entry.getBoundingClientRect().top-page.top<=12);
  }),"打开时能直接读到她的回话，不让同日的其他日常挤出屏幕");
  const revisit=current.locator(".scrap-entry").filter({has:voice});
  await revisit.locator(".scrap-echo").filter({hasText:"澪做了一顿饭。"}).click();
  assert.equal(await date.getAttribute("data-date"),"2026-12-07");
  assert.match(await date.innerText(),/12\s*\/\s*07/);
  assert.match(await current.innerText(),/少切一点/);
  await q("#leaf-foot .folio-pager button").last().click();
  await q(".scrap-ask").filter({hasText:"接着聊"}).click();
  await q("#talk-subject").filter({hasText:/12月7日.*做了一顿饭/}).waitFor();
  assert.equal(await q("#words").inputValue(),"");
  await open(15);await go(page,"scrapbook");await choose("推理小说");
  await q(".scrap-timeline button").filter({hasText:"12.10"}).click();
  assert.equal(await q(".scrap-sticker").getAttribute("data-first"),"player");
  assert.match(await current.locator(".scrap-question").innerText(),/交换.*笔记/);
  await see("15-reply");
  await page.setViewportSize({width:390,height:844});await see("15-reply-narrow");
  await choose("草莓牛奶");
  assert.match(await bill.innerText(),/街角便利店[\s\S]*13:10[\s\S]*草莓牛奶[\s\S]*实付\s*4 元/);
  assert.doesNotMatch(await bill.innerText(),/余额|库存|5 元/);
  assert.match(await current.innerText(),/13:14[\s\S]*还没喝完[\s\S]*16:45[\s\S]*高二教室/);
  await see("15-milk");
  await page.setViewportSize({width:1280,height:720});
  await see("15-milk-wide");
  assert.ok(await current.locator(".scrap-writing").evaluate(n=>{
    const box=n.getBoundingClientRect();
    return n.querySelector(".scrap-bill").getBoundingClientRect().top>=box.top&&
      [...n.querySelectorAll(".scrap-ask")].at(-1).getBoundingClientRect().bottom<=box.bottom;
  }));
  assert.equal(await q("button.scrap-photo").count(),0);
  // 15 is a different life (the invitation to Shiori). Its clock is
  // already 14:06. Don't wait for another timeline's checkout there.
  const first=town.start(20261206,true),visit=bindMioSession(first,town);
  await visit.advance(at(8,18,14)-first.nowMs);visit.close();
  first.setPaused(true);first.setRate("online",120);
  const old=moment(first,"happening-tried-milk");
  await open(writeManualSave(first.snapshot()));await go(page,"scrapbook");await choose("草莓牛奶");
  assert.match(await bill.innerText(),/实付\s*4 元/);
  await current.locator(".scrap-entry").filter({has:q(".scrap-bill")}).locator(".scrap-ask").click();
  await q("#talk-subject").filter({hasText:"买了盒草莓牛奶"}).waitFor();
  await q("#words").fill("下回再买草莓牛奶，记得告诉我花了多少钱。");await q("#dialogue .send-button").click();
  await q("#reply-preview").filter({hasText:/有了下文|小票/}).waitFor();
  await q("#reply-preview button").click();
  const promised=town.restore(readManualSave(await manualSave(page)));
  const answer=latestTurn(promised);
  assert.equal(answer.pointedAt,old.id);
  assert.equal(answer.receipt?.scene?.idea,"follow");
  assert.equal(answer.reply?.takeIdea,true);
  const days=bindMioSession(promised,town);
  await days.advance(at(12,13,49)-promised.nowMs);days.close();
  const before=writeManualSave(promised.snapshot());
  assert.ok(!scrapbook(promised).some(p=>p.items.some(i=>i.art==="checkout"||i.previousPurchase)));
  await writeFile(out+"/checkout-before.json",before);
  await open(before);
  await pause.click();
  await q("#episode-text").filter({hasText:"买了盒草莓牛奶"}).waitFor();
  await still.filter({hasText:"小剧场"}).click();
  assert.equal(await stage.getAttribute("data-art"),"checkout");
  await page.keyboard.press("ArrowRight");
  assert.match(await stage.locator(".album-caption p").textContent(),/4 元.*5 元/);
  await see("checkout");
  await page.setViewportSize({width:390,height:844});await see("checkout-narrow");
  await page.keyboard.press("Escape");await pause.click();
  await go(page,"scrapbook");await choose("草莓牛奶");
  await see("comparison-narrow");
  await page.setViewportSize({width:1280,height:720});await see("comparison");
  assert.match(await bill.innerText(),/实付\s*5 元/);
  assert.match(await current.locator(".scrap-difference").innerText(),/4 元[\s\S]*多了 1 元/);
  await current.locator(".scrap-compare").click();
  assert.match(await bill.innerText(),/实付\s*4 元/);
  assert.equal(await current.locator(".scrap-compare").count(),0);
  const two=await manualSave(page);
  const receipts=scrapbook(town.restore(readManualSave(two))).flatMap(p=>p.items)
    .filter(i=>i.purchase?.item==="草莓牛奶").sort((a,b)=>a.at-b.at);
  assert.deepEqual(receipts.map(i=>[i.at,i.purchase.paid]),[[at(8,13,10),4],[at(12,13,54),5]]);
  assert.equal(receipts[1].previousPurchase.id,old.id);
  assert.equal(receipts[0].art,undefined);
  console.log("Observed checkout:",new Date(receipts[1].at).toISOString(),"4 → 5");
  await open(before);await go(page,"scrapbook");await choose("草莓牛奶");
  assert.match(await bill.innerText(),/实付\s*4 元/);
  assert.equal(await current.locator(".scrap-compare,button.scrap-photo").count(),0);
  await open(two);await go(page,"scrapbook");await choose("草莓牛奶");
  assert.match(await bill.innerText(),/实付\s*5 元/);
  assert.match(await current.locator(".scrap-difference").innerText(),/4 元[\s\S]*多了 1 元/);
  await q("button.scrap-photo").click();
  assert.equal(await stage.getAttribute("data-art"),"checkout");await page.keyboard.press("Escape");
  const mystery=await file(21);
  await loadFile(page,mystery);await go(page,"scrapbook");await choose("推理小说");
  assert.match(await bill.innerText(),/镇上书店[\s\S]*推理小说[\s\S]*35 元/);
  await current.locator(".scrap-other-art").click();
  assert.equal(await stage.getAttribute("data-art"),"book-bought");await see("21-bookshop");
  await page.keyboard.press("Escape");await q("button.scrap-photo").click();
  assert.equal(await stage.getAttribute("data-art"),"mystery");
  assert.ok(await stage.locator(".album-talk").isHidden());await page.keyboard.press("ArrowRight");
  assert.match(await stage.locator(".album-caption p").innerText(),/停电.*门铃/);
  await see("21-mystery");
  await page.setViewportSize({width:390,height:844});await see("21-narrow");
  await stage.locator(".album-talk").filter({hasText:"我来猜"}).click();
  await q("#talk-subject").filter({hasText:"夹了张便签"}).waitFor();
  assert.equal(await q("#words").inputValue(),"");
  await q("#words").fill("也许门铃是用电池的。");await q("#dialogue .send-button").click();
  await q("#reply-preview").filter({hasText:"按门铃"}).waitFor();
  const guessed=town.restore(readManualSave(await manualSave(page)));
  assert.equal(latestTurn(guessed).pointedAt,moment(guessed,"book-marked").id);
  // The classroom print and its sketch belong to the newly read hint,
  // not to the earlier riddle or the eventual answer.
  await open(23);await go(page,"scrapbook");await choose("推理小说");
  const cluePhoto=q("#page-scrapbook .print-classroomClue");
  assert.equal(await cluePhoto.count(),0);
  await open(24);await go(page,"scrapbook");await choose("推理小说");
  await q(".scrap-quick").selectOption("2026-12-09/推理小说");
  await see("24-clue");
  assert.ok(await cluePhoto.evaluate(img=>img.complete&&img.naturalWidth>0));
  assert.match(await current.locator("[data-kind=clue]").innerText(),/小狗/);
  assert.doesNotMatch(await current.innerText(),/八哥/);
  const bookmark=name=>q('[data-bookmark="'+name+'"]').click();
  // Both the outer leaf and the inner writing area must have a real
  // non-zero scroll position. Zero would also pass after an accidental reset.
  await page.setViewportSize({width:320,height:568});
  const scrollEnd=async selector=>q(selector).evaluate(el=>{el.scrollTop=el.scrollHeight;return el.scrollTop;});
  const bookOffset=await scrollEnd(".scrap-writing");
  await bookmark("archive");await q(".archive-print .print-classroomClue").waitFor({state:"attached"});
  assert.equal(await q("#archive-date").inputValue(),"2026-12-09");
  const archiveOffset=await scrollEnd("#page-archive");
  assert.ok(bookOffset>0&&archiveOffset>0);
  await bookmark("scrapbook");
  assert.equal(await q(".scrap-writing").evaluate(el=>el.scrollTop),bookOffset);
  await bookmark("archive");
  assert.equal(await q("#page-archive").evaluate(el=>el.scrollTop),archiveOffset);
  await page.setViewportSize({width:390,height:844});
  await bookmark("scrapbook");
  await q(".scrap-quick").selectOption("2026-12-08/推理小说");
  const readAt=await q(".scrap-writing").evaluate(el=>{el.scrollTop=el.scrollHeight;return el.scrollTop;});
  await bookmark("diary");
  assert.ok(await q(".diary-sketch").evaluate(async img=>{await img.decode();return img.naturalWidth>0;}));
  await bookmark("archive");
  assert.equal(await q("#archive-date").inputValue(),"2026-12-09","普通书签不替玩家改变日期");
  const timelines=q("#archive-branch");
  assert.ok(await timelines.locator("option").count()>1);
  await timelines.selectOption({index:1});
  await bookmark("scrapbook");
  await q(".scrap-open-day:visible").click();
  assert.equal(await timelines.evaluate(el=>el.selectedIndex),0,"手账只查自己的时间线");
  assert.equal(await q("#archive-date").inputValue(),"2026-12-08");
  await bookmark("scrapbook");
  assert.equal(await q(".scrap-quick").inputValue(),"2026-12-08/推理小说");
  assert.equal(await q(".scrap-writing").evaluate(el=>el.scrollTop),readAt);
  await open(32);await go(page,"scrapbook");await choose("推理小说");
  await q(".scrap-quick").selectOption("2026-12-30/推理小说");
  assert.match(await laterLink.innerText(),/1月1日 14:02 · 又读了几页/);
  await laterLink.click();await see("32-resume");
  assert.match(await pointed.innerText(),/澪又读了几页推理小说/);
  assert.equal(await pointed.locator(".scrap-bill").count(),0);
  assert.match(await bill.innerText(),/19:26[\s\S]*35 元/);
  const readId=await pointed.getAttribute("data-entry");
  await pointed.locator(".scrap-ask").click();
  await q("#words").fill("这次呢？");await q("#dialogue .send-button").click();
  await q("#reply-preview").filter({hasText:"读了几页"}).waitFor();
  const read=latestTurn(town.restore(readManualSave(await manualSave(page))));
  assert.equal(read.pointedAt,readId);assert.equal(read.receipt.scene.fact,readId);
  // The same day holds both buying and stopping. Both are real sources,
  // but the link back from the price is not the link to the interruption.
  await open(31);await go(page,"scrapbook");await choose("布丁");
  await current.locator(".scrap-echo").filter({hasText:"买了个布丁"}).click();
  assert.match(await pointed.innerText(),/买了个布丁[\s\S]*5 元/);
  await laterLink.click();
  await q(".scrap-links button").filter({hasText:"中途停下了"}).click();
  assert.match(await pointed.innerText(),/澪吃布丁，中途停了下来/);
  await open(30);await go(page,"scrapbook");
  assert.equal(await q(".scrap-picker option[value='布丁']").count(),0);
  await open(original);await book();await turn("说好的事");
  assert.doesNotMatch(await marks.innerText(),/下回照着它来|书签/);
  console.log("Offline: 9 scenes, separate saves and promises, time hold, actual speech, narrow screen, diary/archive, protected draft, compare receipts, point at a clue and guess.");
},{width:1440,height:900},{fileOnly:true});
