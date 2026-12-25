import { playerFixture } from "./player-fixture.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { interactionMock } from "../src/model/interaction-mock.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { mioWorldConfig } from "../src/content/asakura-mio.ts";
import { createInteractionRegistry,startInteractionWorld } from "../src/interaction/runtime.ts";
import { CAMPUS_RUNTIME_KEY,RUNTIME_KEY } from "../src/player/runtime.ts";

const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE});
try {
  const ctx=await browser.newContext({acceptDownloads:true,timezoneId:"UTC"});
  ctx.setDefaultTimeout(8000);
  const page=await ctx.newPage(),errors=[],calls=[];
  page.on("pageerror",e=>errors.push(e.message));
  const keys={ordinary:randomUUID(),wish:randomUUID()};
  const privateTalk="我想分享一点今天的事";
  let release,waiting,invalid=false,delayWish=false,wishReady,wishRelease;
  const pendingWish=new Promise(r=>wishReady=r),wishGate=new Promise(r=>wishRelease=r); const attempts=[];
  const delayed=new Promise(r=>waiting=r),gate=new Promise(r=>release=r);
  await ctx.route(/^https?:/,async route=>{
    const req=route.request();assert.equal(req.url(),"https://api.deepseek.com/chat/completions");
    if(req.method()==="OPTIONS")return route.fulfill({status:204,headers:{"access-control-allow-origin":"null","access-control-allow-methods":"POST","access-control-allow-headers":"authorization,content-type"}});
    const body=req.postDataJSON(),[sys,user]=body.messages,headers=await req.allHeaders();
    const wish=body.model==="deepseek-v4-pro";
    assert.ok(headers.authorization==="Bearer "+keys[wish?"wish":"ordinary"]);
    assert.ok(Object.values(keys).every(k=>!req.postData().includes(k)));
    let answer;
    if(user.content.startsWith("返回 {")){calls.push("probe");answer={ok:true};}
    else if(wish){
      assert.ok(!user.content.includes(privateTalk));
      const frame=JSON.parse(user.content);
      if(frame.candidate){assert.deepEqual(Object.keys(frame).sort(),["candidate","wish"]);calls.push("verify");answer={kind:invalid?"mismatch":"match"};}
      else {
        calls.push("plan"); attempts.push(frame.attempt);
        if(delayWish){delayWish=false;wishReady();await wishGate;}
        if(!frame.evidence.length)answer={kind:"query",query:{topic:"powers"}};
        else answer={kind:"plan",plan:{operations:[frame.wish.includes("硬币")?
          {op:"resource",actor:"lead",key:"coins",delta:3}:{op:"weather",place:"room",weather:frame.wish.includes("放晴")?"clear":"rain"}]}};
      }
    } else {
      const data=JSON.parse(user.content);
      const task=Object.hasOwn(data,"original")?"understand":sys.content.includes('"diary"')?"daily":"express";calls.push(task);
      if(task==="understand"&&calls.filter(x=>x==="understand").length===1){waiting();await gate;}
      if(task==="daily")answer={diary:"今天想把这一刻记下来。",refs:[],summaries:[]};
      else answer=JSON.parse((await interactionMock.respond({task,data})).text);
    }
    await route.fulfill({status:200,contentType:"application/json",headers:{"access-control-allow-origin":"null"},
      body:JSON.stringify({choices:[{finish_reason:"stop",message:{content:JSON.stringify(answer)}}]})});
  });
  await page.clock.install({time:new Date("2026-12-07T11:59:00Z")});await page.clock.pauseAt(new Date("2026-12-07T12:00:00Z"));
  const build=new URL(await playerFixture()), url=build.href+"?mode=mio-campus";
  assert.doesNotMatch(await readFile(build,"utf8"),/id="diorama"|data-mode="scene"|id="scene-view"|rain-glass/);
  await page.goto(url);
  const id=s=>page.locator("#"+s), click=s=>id(s).click(), has=(s,t)=>id(s).filter({hasText:t}).waitFor();
  const panel=p=>page.locator('[data-panel="'+p+'"]').click(), close=()=>click("dismiss");
  assert.equal(page.url(),url);assert.ok(await id("text-view").isVisible());assert.equal(await page.locator("#diorama,#scene-view,[data-mode]").count(),0);assert.deepEqual(calls,[]);
  await panel("people");await has("panel-body","朝仓澪");await close();
  await panel("settings");assert.equal(await id("panel-body").locator("a").count(),0);
  for(const ch of ["ordinary","wish"]){if(ch==="wish")await id("wish-model").fill("deepseek-v4-pro");
    await id(ch+"-key").fill(keys[ch]);await click(ch+"-connect");await has(ch+"-status","真实模型已连接");}
  await id("online-rate").fill("30");await id("online-rate").press("Tab");
  await close();await id("words").fill(privateTalk);await id("words").press("Enter");await delayed;
  const posted=await id("time").innerText();
  await page.clock.runFor(2500);assert.equal(await id("time").innerText(),posted,
    "an active provider call holds the clock");assert.ok(await id("words").isDisabled());
  release();await has("feedback","真实模型");
  await page.clock.runFor(2000);
  assert.equal(posted,"12:00");
  assert.equal(await id("time").innerText(),"12:01","30× resumes without backfilling the model wait");
  assert.equal(calls.filter(x=>x==="understand").length,1);
  await panel("settings");await click("pause-world");await has("speed","已暂停");await close();
  await panel("memory");await has("thread",privateTalk);await close();
  await click("power");assert.ok(await id("give-coins").isDisabled());
  await id("extensions").locator("summary").click();
  assert.equal(await id("extensions-enabled").isChecked(),false);assert.ok(await id("study").isDisabled());
  await id("extensions-enabled").check();assert.ok(await id("study").isDisabled());
  await id("extensions-enabled").uncheck();await click("grant-study");assert.ok(await id("study").isDisabled());
  await id("extensions-enabled").check();
  const knowledge=Number(await id("study-value").innerText());await click("study");await has("panel-note","试验项已执行");
  assert.equal(Number(await id("study-value").innerText()),knowledge+1);
  await id("extensions").locator("summary").click();
  const grant=async stage=>{await id("grant-stage").selectOption(stage);await click("grant");await has("panel-note","已授予");};
  await grant("environment");await click("call-rain");await has("panel-note","阵雨");await close();
  async function weather(rain){
    assert.equal((await id("weather").innerText()).includes("阵雨"),rain);
    assert.equal((await id("prose").innerText()).includes("阵雨"),rain);
  }
  await weather(true);
  async function wish(text,expected){await id("wish-text").fill(text);await id("wish-form").locator("button").click();await has("panel-note",expected);}
  await click("power");await wish("请让起居室放晴。","愿望已执行");await close();await weather(false);
  await click("power");await wish("请让起居室下阵雨。","愿望已执行");await close();await weather(true);
  await click("power");await grant("resources");await click("give-coins");await has("holdings","16 枚");
  invalid=true;await wish("我想给澪三枚硬币。","方案未通过校验");await has("holdings","16 枚");
  invalid=false;await close();await panel("settings");await click("pause-world");await close();await click("power");
  attempts.length=0;delayWish=true;const planned=wish("我想给澪三枚硬币。","愿望已执行");await pendingWish;
  const at=await id("time").innerText();await page.clock.runFor(12000);
  assert.equal(await id("time").innerText(),at,"real wish planning holds the same clock");
  wishRelease();await planned;
  assert.ok(attempts.length>0&&attempts.every(attempt=>attempt===0),
    "wall time spent waiting must not manufacture a stale world");
  await has("holdings","19 枚");await close();
  await panel("settings");await click("pause-world");await close();
  await panel("settings");await click("advance-day");await has("panel-note","已推进一天");await has("speed","已暂停");await close();
  await panel("memory");await has("diary","今天想把这一刻记下来");await has("thread",privateTalk);await close();
  async function download(){const dl=page.waitForEvent("download");await click("save-file");return readFile(await(await dl).path(),"utf8");}
  await panel("settings");const save=await download(),snapshot=readManualSave(save);
  assert.equal(snapshot.world.ruleset,"asakura-divine.v1");assert.ok(JSON.stringify(snapshot.world.attributes["story.world"].observations).includes("divine-weather"));
  const stores=await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]));
  assert.ok(Object.values(keys).every(k=>!save.includes(k)&&!stores.includes(k)));assert.ok(stores.includes(RUNTIME_KEY));
  const before=calls.length;await page.reload();await panel("settings");await has("ordinary-status","离线示例");await has("wish-status","离线示例");
  const restore=async text=>{await id("load-file").setInputFiles({name:"mio.json",mimeType:"application/json",buffer:Buffer.from(text)});await has("panel-note","已回到存档");};
  await restore(save);assert.deepEqual(readManualSave(await download()),snapshot);await close();
  await click("power");await id("extensions").locator("summary").click();
  assert.ok(await id("extensions-enabled").isChecked());assert.ok(await id("study").isEnabled());
  await id("extensions-enabled").uncheck();assert.ok(await id("study").isDisabled());await close();
  await panel("memory");await has("diary","今天想把这一刻记下来");await has("thread",privateTalk);await close();
  const {life,stories,options}=mioWorldConfig();
  const prior=startInteractionWorld(createInteractionRegistry(life,stories,options),{seed:19,startMs:Date.UTC(2026,11,7,12)});
  await panel("settings");await restore(writeManualSave(prior.snapshot()));await close();
  await id("words").fill("你好");await id("words").press("Enter");await has("feedback","离线示例");
  assert.equal(calls.length,before);assert.ok(await page.evaluate(k=>localStorage.getItem(k)===null,CAMPUS_RUNTIME_KEY));
  assert.equal(page.url(),url);assert.deepEqual(errors,[]);
  assert.ok(["understand","express","daily","plan","verify"].every(t=>calls.includes(t)));
  console.log("默认 file:// 首页：同一澪世界，两路认证、模型等待冻结、完成后续走、交流/日记、手记对实际天气的响应、权限和事务、精确恢复、旧澪档及离线交流通过。");
} finally {await browser.close();}
