import assert from "node:assert/strict";
import { mkdir,readFile,readdir } from "node:fs/promises";
import { browserRun } from "./life3d/harness.mjs";
import { chooseQuality } from "./life3d/camera-controls.mjs";
import { checkpoint,go,loadFile,manualSave,openComposer,settings } from "./frontend-browser.mjs";
import { readManualSave,writeRuntimeCache } from "../src/storage/schemas.ts";
import { latestTurn,moment,suggestion,town } from "../tests/fixtures/lived-stories.ts";

const source="dist/lived-stories",out="dist/lived-evidence";
await mkdir(out,{recursive:true});
const files=(await readdir(source)).filter(n=>n.endsWith(".json")).sort();
const sample=i=>readFile(source+"/"+files[i-1],"utf8");
await browserRun(async(page,base)=>{
  const q=s=>page.locator(s),caption=q("#episode-line"),pause=q("#clock-pause");
  const shot=async name=>{
    await page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations===1).map(a=>a.finished.catch(()=>{}))));
    return page.screenshot({path:out+"/"+name+".png",timeout:60000});
  };
  async function load(index){
    await loadFile(page,await sample(index));
    await go(page,"observe");
    assert.equal(await pause.getAttribute("aria-pressed"),"true");
  }
  async function see(text){
    await pause.click();
    await caption.filter({hasText:text}).waitFor({timeout:26000});
    await pause.click();
    assert.equal(await pause.getAttribute("aria-pressed"),"true");
  }
  async function say(words,line) {
    await openComposer(page);await q("#words").fill(words);await q("#dialogue .send-button").click();
    await q("#reply-preview").filter({hasText:line}).waitFor({timeout:12000});
    assert.equal(await q("#reply-preview strong").textContent(),"澪");
    console.log(words,"→",await q("#reply-preview p").textContent());
  }
  page.setDefaultTimeout(70000);
  try{
    await page.goto(base+"town?mode=campus");
    await checkpoint(page,writeRuntimeCache({snapshot:readManualSave(await sample(1)),checkpointWallMs:Date.now(),offline:{mode:"program"}}));
    await page.goto(base+"life.html?meter");
    await chooseQuality(page,"low");
    await page.waitForFunction(()=>window.current?.triangles>0&&window.current.visible);
    await caption.filter({hasText:"一项一项"}).waitFor();
    await q("#scene-live-cue").filter({hasText:"靠近看"}).waitFor();
    await page.waitForFunction(()=>window.current?.frame==="cast"&&window.current.castAssets.includes("rina"));
    await shot("01-class");
    await q("#scene-hud-toggle").click();
    assert.equal(await caption.isVisible(),false);
    await q("#scene-hud-toggle").click();
    await see("莉奈就先走了");
    await shot("02-leaving");
    assert.ok(await q("#scene-live-cue").isHidden());
    await say("她怎么走了？","不知道");
    await shot("03-conversation");
    await q("#words").fill("先等等。\n话多了点，\n别挡住她的回答。");
    await page.waitForFunction(()=>document.querySelector("#reply-preview").getBoundingClientRect().bottom<
      document.querySelector("#words").getBoundingClientRect().top);
    assert.ok(await q("#reply-preview").isVisible());
    await say(suggestion,"她那一栏");
    const accepted=town.restore(readManualSave(await manualSave(page)));
    assert.ok(latestTurn(accepted).reply.takeIdea&&moment(accepted,"episode-own")&&!moment(accepted,"sheet-own"));
    await settings(page,"general");await q("#advance-day").click();
    await q("#settings-note").filter({hasText:"已推进一天"}).waitFor();
    await go(page,"observe");
    await q("#offline-review").filter({hasText:"给莉奈看了"}).waitFor();
    await shot("04-next");
    await q("#offline-review button").click();
    await go(page,"diary");
    await q("#diary").filter({hasText:"留给她自己写"}).waitFor();
    assert.deepEqual(await q(".diary-sheet .episode-paper td").allTextContents(),["查资料、整理出处",""]);
    await shot("05-diary");
    const paper=q(".diary-sheet .episode-paper"),picker=q("#diary-date");
    await q(".diary-flip").first().click();
    assert.equal(await picker.inputValue(),"2026-12-15");
    assert.ok(await paper.isHidden());
    await q('[data-diary-date="2026-12-16"]').click();
    assert.ok(await paper.isVisible());
    await picker.selectOption("2026-12-15");
    assert.ok(await paper.isHidden());
    await q(".diary-flip").last().click();
    assert.ok(await paper.isVisible());
    assert.ok(await q(".diary-flip").last().isDisabled());
    assert.equal(await q('[data-diary-date="2026-12-16"]').getAttribute("aria-pressed"),"true");
    const next=town.restore(readManualSave(await manualSave(page)));
    assert.ok(moment(next,"sheet-own")&&moment(next,"sheet-shown")&&!moment(next,"work-split-signed"));
    await load(2);
    await see("分工表给莉奈");
    assert.ok(await q("#player > .episode-paper[data-kind=own]").isVisible());
    await shot("06-next-morning");
    await load(3);
    await q('[data-mode="text"]').click();
    await see("买下了一本小说");
    await shot("07-text");
    await say("夹张书签，下次和我讲讲","纸条");
    await settings(page,"general");await q("#advance-day").click();
    await q("#settings-note").filter({hasText:"已推进一天"}).waitFor();
    await go(page,"diary");
    await q(".diary-sheet .episode-paper[data-kind=bookmark]").filter({hasText:"门铃"}).waitFor();
    await shot("07-bookmark");
    await load(4);
    await page.setViewportSize({width:390,height:844});
    await see("千夏没在旁边");
    await shot("08-phone");
    await say("要不要约千夏一起吃午饭？","问问千夏");
    await page.setViewportSize({width:1366,height:768});
    await load(5);await q('[data-mode="3d"]').click();
    await see("千夏坐在澪对面");
    await page.waitForFunction(()=>window.current?.action==="lunch-seat"&&window.current.visible&&window.current.frame==="cast"&&window.current.castAssets.includes("chinatsu"));
    await shot("09-lunch");
    await see("同一张餐桌旁");
    await shot("10-together");
    await load(6);
    await caption.filter({hasText:"一项一项"}).waitFor();
    assert.ok(await q('#player > [data-kind="both"]').isHidden());
    await see("写下了各自负责的部分");
    const filled=["查资料、整理出处","画图表、排版"];
    assert.deepEqual(await q('#player > .episode-paper[data-kind="both"] td').allTextContents(),filled);
    await shot("11-two-hands");
    await say("莉奈那栏写的什么？","画图表、排版");
    await settings(page,"general");await q("#advance-day").click();
    await q("#settings-note").filter({hasText:"已推进一天"}).waitFor();
    await go(page,"diary");
    await picker.selectOption("2026-12-18");
    assert.deepEqual(await paper.locator("td").allTextContents(),filled);
    await shot("12-both");
    await picker.selectOption("2026-12-16");
    assert.equal(await paper.getAttribute("data-kind"),"draft");
    assert.doesNotMatch(await paper.innerText(),/画图表、排版/);
    await shot("13-first-draft");
    console.log("Verified scheduled scenes, words, real outcomes, diary, loading, desktop and narrow text.");
  }catch(e){
    console.error(await q("body").innerText().then(s=>s.slice(0,430)));
    await shot("failure");throw e;
  }
},{width:1366,height:768});
