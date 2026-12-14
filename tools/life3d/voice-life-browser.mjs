import assert from "node:assert/strict";
import {voiceTown} from "../../tests/fixtures/voice-line.ts";
import {lifeSamples} from "../../tests/fixtures/voice-life.ts";
import {writeManualSave} from "../../src/storage/schemas.ts";
import {startTown,loadFile,openComposer,history,settings,openPower} from "../frontend-browser.mjs";
import {browserRun,out} from "./harness.mjs";

const samples=await lifeSamples();
await browserRun(async(page,base)=>{
  page.setDefaultTimeout(14000);
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now()+1000));
  await page.goto(base+"life.html?meter");
  await startTown(page);
  const get=s=>page.locator(s),capture=name=>page.screenshot({path:out+"/voice-"+name+".png"});
  const frame=async(n=1)=>{
    for(let i=0;i<n;i++)await page.clock.fastForward(100);
    return page.evaluate(()=>window.current);
  };
  const bubble=get("#reply-preview"), choices=bubble.locator(".voice-answers");
  const send=async words=>{
    await get("#words").fill(words);
    await get("#words").press("Enter");
    await page.waitForFunction(()=>!document.querySelector("#words").value,null,{polling:80,timeout:6000});
    await frame();
    console.log(words,await bubble.innerText());
  };
  const restore=async id=>{
    const e=voiceTown.restore(samples[id]);e.setPaused(true);
    await loadFile(page,writeManualSave(e.snapshot()));
    await openComposer(page);
    await frame(5);
  };
  const waitUntil=async(selector,limit=100)=>{
    for(let n=0;n<limit&&!await selector.isVisible();n++)await frame();
    assert(await selector.isVisible(),await bubble.innerText());
  };
  const playOut=async(id,target)=>{
    await restore(id);
    assert(!await target.isVisible(),id);
    await get("#clock-pause").click();
    await waitUntil(target);
    await get("#clock-pause").click();
    console.log(id,await bubble.innerText());
    await frame(5);
  };
  const click=async(game,label)=>{
    assert.equal(await choices.getAttribute("data-game"),game);
    await choices.getByText(label,{exact:true}).click();
    await frame(2);
  };
  for(let i=0;i<120&&!await get("#life-canvas[data-life-ready]").count();i++){
    await frame();await page.waitForTimeout(60);
  }
  assert(await get("#life-canvas[data-life-ready]").count());
  await restore("sign");
  await click("signal","挥挥手");
  assert.match(await bubble.innerText(),/挥挥手/);
  await send("猜拳吗？");
  await capture("offer");
  assert(!await bubble.locator(".voice-pose").isVisible(),"提前透露了出拳");
  await click("duel","剪刀");
  assert.match(await bubble.innerText(),/澪出了剪刀，你出了剪刀。平手/);
  const shot=await frame(14);
  await capture("duel");
  assert.equal(shot?.gesture?.gesture,"scissors");
  await send("明晚再聊吧。");
  await click("visit","八点半后");
  assert.match(await bubble.innerText(),/20:30/);
  await page.setViewportSize({width:390,height:844});
  await playOut("drawing",choices);
  await capture("drawing");
  const inside=await choices.locator("button").evaluateAll(buttons=>buttons.every(b=>{
    const r=b.getBoundingClientRect();
    return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight&&r.height>=36;
  }));
  assert(inside);
  await click("sketch","打盹的小猫");
  assert(!await bubble.locator(".voice-sketch").isVisible());
  await playOut("paper",bubble.locator(".voice-sketch"));
  await capture("paper");
  await history(page);
  assert(!await get(".debug-voice").isVisible());
  await get(".shared-voice").click();
  const first=get(".voice-pages .voice-keepsake").first();
  assert(await first.locator(".voice-sketch").isVisible());
  await capture("keepsakes");
  await first.locator(".text-button").click();
  assert(await get("#thread").isVisible());
  assert(!await get(".voice-pages").isVisible());
  await page.setViewportSize({width:1152,height:720});
  await playOut("tomorrow",bubble.filter({hasText:"晚风"}));
  await capture("visit");
  await send("澪，我来了。");
  await send("上次猜拳谁赢了？");
  assert.match(await bubble.innerText(),/平手|平局/);
  await restore("promise");
  await openPower(page);
  await get("#call-rain").click();
  await get("#panel-note").filter({hasText:"阵雨"}).waitFor();
  await page.keyboard.press("Escape");
  await send("你听。");
  assert.equal((await frame(8)).rain,true);
  assert.match(await bubble.innerText(),/你刚才怎么知道的/);
  await capture("rain");
  await send("那你信我是神明了吗？");
  await settings(page,"models");
  await get("#model-diagnostics-enabled").check();
  await history(page);
  await get(".debug-voice").click();
  await capture("debug");
  const rows=await get(".voice-pages").innerText();
  assert.match(rows,/本轮条目/);
  assert.match(rows,/身份/);
  assert.match(rows,/能力/);
}, {width:1152,height:720});
