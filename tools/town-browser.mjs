import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { officialTown } from "../src/app/town-session.ts";
import { townStats } from "../src/content/town/simulation.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { interactionMock } from "../src/model/interaction-mock.ts";
import { readManualSave, readRuntimeCache, writeManualSave, writeRuntimeCache } from "../src/storage/schemas.ts";
import { TOWN_RUNTIME_KEY } from "../src/player/runtime.ts";
import { brokenTownSaves, townAfterGoodEnd } from "../tests/fixtures/town-save-cases.ts";

const out="dist/p6-evidence";
await mkdir(out,{recursive:true});
const browser=await chromium.launch(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{});
const fixtureClock=new Date("2026-12-20T06:00:00Z");
const url=new URL("../dist/index.html",import.meta.url).href;
const create=async(context)=>{
  const page=await context.newPage();
  await page.clock.install({time:fixtureClock});
  await page.clock.pauseAt(new Date(+fixtureClock+1000));
  await page.goto(url);
  return page;
};
const id=(page,k)=>page.locator("#"+k);
const wait=(page,k,t)=>id(page,k).filter({hasText:t}).waitFor();
const panel=(page,name)=>page.locator('[data-panel="'+name+'"]').click();
const close=page=>id(page,"dismiss").click();
const checkpoint=(page,replacement)=>page.evaluate(async({key,replacement})=>{
  const db=await new Promise((resolve,reject)=>{
    const request=indexedDB.open("shoujo-town",1);request.onerror=()=>reject(request.error);request.onsuccess=()=>resolve(request.result);
  });
  try { return await new Promise((resolve,reject)=>{
    if(replacement!==undefined){
      const tx=db.transaction("checkpoints","readwrite");
      tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error);
      tx.objectStore("checkpoints").put(replacement,key);
      return;
    }
    const get=db.transaction("checkpoints").objectStore("checkpoints").get(key);
    get.onsuccess=()=>resolve(get.result);get.onerror=()=>reject(get.error);
  }); } finally { db.close(); }
},{key:TOWN_RUNTIME_KEY,replacement});
const save=async p=>{const file=p.waitForEvent("download");await id(p,"save-file").click();return readFile(await(await file).path(),"utf8");};
const selectSave=(p,text)=>id(p,"load-file").setInputFiles({name:"town.json",mimeType:"application/json",buffer:Buffer.from(text)});
const load=async(p,text)=>{
  await selectSave(p,text);
  await wait(p,"panel-note","已回到存档");
};
try {
  const errors=[], requests=[];
  const offline=await browser.newContext({offline:true,acceptDownloads:true,viewport:{width:1280,height:800},timezoneId:"Asia/Hong_Kong"});
  offline.setDefaultTimeout(12_000);
  offline.on("page",page=>page.on("pageerror",e=>errors.push(e.message)));
  await offline.route(/^https?:/,route=>{requests.push(route.request().url());return route.abort();});
  const page=await create(offline);
  await wait(page,"text-place","澪的公寓");await wait(page,"text-action","准备明天的课程");
  assert.match(await id(page,"date").innerText(),/12月6日.*周日/);
  assert.equal(await id(page,"time").innerText(),"18:00");
  assert.equal(await page.locator("[data-mode],#scene-view").count(),0);
  assert.doesNotMatch(await page.locator("body").innerText(),/campus-crisis|事件链|经济困境/);
  await page.screenshot({path:out+"/opening.png"});
  await panel(page,"town");await wait(page,"panel-body","电影院");await wait(page,"panel-body","普通小说 35 元");
  await page.setViewportSize({width:390,height:780});
  await page.screenshot({path:out+"/town-mobile.png"});
  await close(page);
  await page.setViewportSize({width:1280,height:800});
  await id(page,"power").click();
  assert.ok(await id(page,"call-rain").isDisabled());
  assert.equal(await id(page,"grant").count(),0);
  await close(page);
  await panel(page,"settings");await id(page,"pause-world").click();const original=await save(page);await close(page);
  await id(page,"words").fill("你好，我想和你说件小事。");await id(page,"words").press("Enter");
  await panel(page,"settings");
  await id(page,"advance-hour").click();await wait(page,"panel-note","已推进一小时");
  for(let n=0;n<6;n++){await id(page,"advance-day").click();await wait(page,"panel-note","已推进一天");}
  const before=readManualSave(await save(page));
  const cny=before.world.attributes["life.person.lead"].resources.cny;
  await close(page);
  await id(page,"power").click();
  await id(page,"give-coins").click();await wait(page,"holdings",(cny+60)+" 元");
  await id(page,"wish-text").fill("给澪 25 元");
  await id(page,"wish-form").locator("button").click();await wait(page,"panel-note","愿望已执行");
  await wait(page,"holdings",(cny+85)+" 元");
  await page.locator("#town-support summary").click();
  await page.locator('[data-support="teacher"]').click();await wait(page,"panel-note","机会已登记");
  await page.locator("#town-support summary").click();
  await page.screenshot({path:out+"/powers.png"});await close(page);
  await panel(page,"memory");await wait(page,"thread","你好，我想和你说件小事");
  await wait(page,"thread","离线示例");
  await wait(page,"diary","离线示例");
  assert.equal(await id(page,"diary-date").locator("option").count(),6);
  await id(page,"diary-date").selectOption("2026-12-06");await wait(page,"diary","离线示例");
  await page.screenshot({path:out+"/diary.png"});await close(page);
  await panel(page,"settings");
  const active=readManualSave(await save(page));
  assert.equal(active.world.attributes["life.person.lead"].resources.cny,cny+85);
  await close(page);
  // A real file:// IndexedDB checkpoint survives refresh and can hold a multi-megabyte journal.
  await page.reload();
  await panel(page,"settings");const reloaded=readManualSave(await save(page));
  assert.deepEqual(reloaded.world,active.world);
  assert.ok(await checkpoint(page));
  const town=officialTown(), badSaves=brokenTownSaves(town.start(19).snapshot());
  for(const {snapshot,message} of badSaves){
    await selectSave(page,writeManualSave(snapshot));
    await wait(page,"panel-note","未能读取："+message+"。当前世界没有改变。");
    if(snapshot===badSaves[0].snapshot)await page.screenshot({path:out+"/save-rejected.png"});
    assert.deepEqual(readManualSave(await save(page)),reloaded);
  }
  const end=town.start(19);
  end.advanceVirtual(30*DAY_MS);
  await load(page,writeManualSave(end.snapshot()));
  await close(page);await wait(page,"life-ending","BAD END");assert.ok(await id(page,"words").isDisabled());
  await panel(page,"history");const archive=page.locator("#panel-body details").first();
  await archive.locator("summary").click();
  assert.ok(await archive.getByRole("button",{name:"下载只读档案"}).isVisible());
  await close(page);
  await panel(page,"settings");await load(page,original);await close(page);
  assert.ok(!(await id(page,"life-ending").isVisible()));
  await panel(page,"history");await wait(page,"panel-body","人生档案");await close(page);

  const good=townAfterGoodEnd(town), reviewed=townStats(good).reviewed;
  good.setPaused(true);
  await panel(page,"settings");await load(page,writeManualSave(good.snapshot()));
  await wait(page,"life-ending","GOOD END");
  await id(page,"advance-day").click();await wait(page,"panel-note","已推进一天");
  assert.equal(readManualSave(await save(page)).world.attributes["town.life"].reviewed,reviewed+1);
  await close(page);

  // Replace this test browser's checkpoint, then confirm neither refresh nor a
  // subsequent successful manual import authorizes an automatic overwrite.
  const corrupted=badSaves[0].snapshot;
  corrupted.clock.offlineRateUnits=1000;
  const originalCache=writeRuntimeCache({checkpointWallMs:+fixtureClock-DAY_MS,snapshot:corrupted});
  await checkpoint(page,originalCache);
  await page.reload();await panel(page,"settings");
  await wait(page,"cache-status","缺少下次每日危机结算");
  await wait(page,"cache-status","原缓存已保留");
  await id(page,"pause-world").click();
  assert.equal(await checkpoint(page),originalCache);
  await load(page,original);
  await wait(page,"cache-status","自动保存尚未恢复");
  assert.equal(await checkpoint(page),originalCache);
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  await offline.close();

  // Transport contract only: these explicit test replies are not DeepSeek output.
  const connected=await browser.newContext({acceptDownloads:true});
  connected.setDefaultTimeout(12_000);
  const calls=[], fake={ordinary:"contract-test-talk",wish:"contract-test-wish"};
  await connected.route("https://api.deepseek.com/chat/completions",async route=>{
    const req=route.request();
    const cors={"access-control-allow-origin":"null","access-control-allow-methods":"POST","access-control-allow-headers":"authorization,content-type"};
    if(req.method()==="OPTIONS")return route.fulfill({status:204,headers:cors});
    const body=req.postDataJSON(), [system,user]=body.messages;
    const channel=body.model==="deepseek-v4-pro"?"wish":"ordinary";
    assert.equal((await req.allHeaders()).authorization,"Bearer "+fake[channel]);
    assert.ok(Object.values(fake).every(value=>!req.postData().includes(value)));
    let answer;
    if(user.content.startsWith("返回 {")){answer={ok:true};calls.push("probe-"+channel);}
    else if(channel==="wish"){
      const frame=JSON.parse(user.content);
      assert.ok(!user.content.includes("我想分享一件日常小事"));
      calls.push("wish");
      answer=frame.evidence.length?{kind:"plan",plan:{operations:[{op:"resource",actor:"lead",key:"cny",delta:32}]}}:
        {kind:"query",query:{topic:"powers"}};
    }else{
      const data=JSON.parse(user.content);
      assert.doesNotMatch(user.content,/chi-distance-private|同伴议论让我犹豫|campus-crisis/);
      const task=Object.hasOwn(data,"original")?"understand":system.content.includes('"diary"')?"daily":"express";
      calls.push(task);
      answer=JSON.parse((await interactionMock.respond({task,data})).text);
    }
    return route.fulfill({status:200,headers:cors,contentType:"application/json",
      body:JSON.stringify({choices:[{finish_reason:"stop",message:{content:JSON.stringify(answer)}}]})});
  });
  const api=await create(connected);
  await panel(api,"settings");await load(api,original);
  for(const ch of ["ordinary","wish"]){
    if(ch==="wish")await id(api,"wish-model").fill("deepseek-v4-pro");
    await id(api,ch+"-key").fill(fake[ch]);await id(api,ch+"-connect").click();
    await wait(api,ch+"-status","真实模型已连接");
  }
  await close(api);
  await id(api,"words").fill("我想分享一件日常小事。");await id(api,"words").press("Enter");
  await panel(api,"settings");
  await id(api,"advance-hour").click();await wait(api,"panel-note","已推进一小时");
  for(let i=0;i<3;i++){await id(api,"advance-day").click();await wait(api,"panel-note","已推进一天");}
  const settled=readManualSave(await save(api));await close(api);
  await id(api,"power").click();await id(api,"wish-text").fill("给澪 32 元");
  await id(api,"wish-form").locator("button").click();await wait(api,"panel-note","愿望已执行");
  await wait(api,"holdings",(settled.world.attributes["life.person.lead"].resources.cny+32)+" 元");
  await close(api);await panel(api,"settings");
  const exact=await save(api), cached=await checkpoint(api);
  assert.ok(cached && readRuntimeCache(cached).snapshot.world.ruleset==="asakura-town.v1");
  assert.ok(Object.values(fake).every(k=>!exact.includes(k)&&!cached.includes(k)));
  assert.ok(["understand","express","daily","wish","probe-ordinary","probe-wish"].every(x=>calls.includes(x)));
  assert.deepEqual(errors,[]);
  await connected.close();
  console.log("P6 Chromium: offline opening and powers, dialogue and model protocol stubs, rejected both damaged saves without state changes, preserved invalid IndexedDB cache, continued a good ending and reopened a bad ending archive.");
} finally {await browser.close();}
