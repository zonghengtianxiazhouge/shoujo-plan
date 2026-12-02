import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { mioWorldConfig } from "../src/content/asakura-mio.ts";
import { createInteractionRegistry, startInteractionWorld } from "../src/interaction/runtime.ts";
import { writeManualSave } from "../src/storage/schemas.ts";

const browser = await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE});
try {
  const context = await browser.newContext({acceptDownloads:true});
  const page = await context.newPage(), errors = [], visits = [];
  page.on("pageerror", e => errors.push(e.message));
  const tokens = {ordinary:randomUUID(), wish:randomUUID()};
  const personal = "今天想吃布丁吗？", desire = "给少女3枚硬币";
  let wishFailure = "", badAuth = true, verifications = 0;
  await context.route(/^https?:/, async route => {
    const req = route.request();
    assert.equal(req.url(),"https://api.deepseek.com/chat/completions");
    const headers = await req.allHeaders();
    if (req.method() === "OPTIONS") return route.fulfill({status:204,headers:{
      "access-control-allow-origin":"null","access-control-allow-methods":"POST","access-control-allow-headers":"authorization,content-type"}});
    const auth = headers.authorization;
    const channel = auth === "Bearer " + tokens.ordinary ? "ordinary" : auth === "Bearer " + tokens.wish ? "wish" : "";
    assert.ok(channel,"unexpected credential");
    const body = req.postDataJSON(), [system,user] = body.messages;
    assert.equal(req.method(),"POST");
    assert.equal(body.model,channel === "wish" ? "deepseek-v4-pro" : "deepseek-flash");
    assert.ok(!Object.values(tokens).some(secret => JSON.stringify(body).includes(secret)));
    const fulfill = (status,obj) => route.fulfill({status,contentType:"application/json",headers:{"access-control-allow-origin":"null"},body:JSON.stringify(obj)});
    let answer;
    if (user.content.startsWith("返回 {")) {
      visits.push(channel + ":probe");
      if (badAuth) return fulfill(401,{error:"unauthorized"});
      answer = {ok:true};
    } else if (channel === "ordinary") {
      assert.ok(!user.content.includes(desire));
      const data = JSON.parse(user.content);
      if (Object.hasOwn(data,"original")) { visits.push("understand"); answer = {items:[],scope:"personal"}; }
      else if (system.content.includes('"diary"')) { visits.push("daily"); answer = {diary:"我想把今天记下来。",refs:[],summaries:[]}; }
      else { visits.push("express"); answer = data.profile?.includes("人物投影 v1") ? {say:"布丁吧。",refs:[]} : {text:"嗯。",refs:[]}; }
    } else {
      assert.ok(!user.content.includes(personal));
      const frame = JSON.parse(user.content);
      const verifying = Object.hasOwn(frame,"candidate");
      if (verifying) {
        assert.deepEqual(Object.keys(frame).sort(),["candidate","wish"]);
        assert.ok(!system.content.includes("plan 阶段"));
        visits.push("verify");
      } else { assert.equal(frame.task,"divine.wish"); assert.equal(frame.phase,"plan"); visits.push("plan"); }
      if (wishFailure === "network") return fulfill(503,{error:"unavailable"});
      if (wishFailure === "refuse") answer = {kind:"impossible"};
      else if (verifying) {
        verifications++;
        assert.ok(system.content.includes('"lead":"朝仓澪"'));
        answer = {kind:wishFailure === "mismatch" ? "mismatch" : "match"};
      }
      else if (!frame.evidence.length) answer = {kind:"query",query:{topic:"memories"}};
      else answer = {kind:"plan",plan:{operations:[{op:"resource",actor:wishFailure === "wrongActor" ? "friend" : "lead",key:"coins",delta:3}]}};
    }
    await fulfill(200,{choices:[{finish_reason:"stop",message:{content:JSON.stringify(answer)}}]});
  });
  const loc = id => page.locator("#"+id);
  const has = (id,text) => loc(id).filter({hasText:text}).waitFor();
  const click = id => loc(id).click();
  await page.goto(new URL("../dist/少女计划-朝仓澪.html",import.meta.url).href);
  assert.equal(page.url().slice(0,5),"file:");
  assert.deepEqual(visits,[]);
  await loc("ordinary-key").fill(tokens.ordinary); await click("ordinary-connect"); await has("ordinary-status","HTTP 401");
  badAuth = false;
  for (const channel of ["ordinary","wish"]) {
    if (channel === "wish") await loc("wish-model").fill("deepseek-v4-pro");
    await loc(channel+"-key").fill(tokens[channel]); await click(channel+"-connect"); await has(channel+"-status","真实模型已连接");
    assert.equal(await loc(channel+"-key").inputValue(),"");
  }
  await loc("speech").fill(personal); await page.locator("#talk button").click();
  await has("thread","布丁吧。");
  await loc("wish-text").fill(desire); await page.locator("#wish-form button").click(); await has("wish-result","未通过校验");
  assert.ok(!(await loc("activity").innerText()).includes("17 枚"));
  await loc("grants").locator("summary").click(); await loc("stage").selectOption("resources"); await click("grant");
  wishFailure = "wrongActor";
  await page.locator("#wish-form button").click(); await has("wish-result","未通过校验"); await has("activity","14 枚");
  wishFailure = "mismatch";
  await page.locator("#wish-form button").click(); await has("wish-result","愿望已执行"); await has("activity","17 枚");
  assert.equal(verifications,0);
  const natural = "我想送给澪三枚硬币，不动别人的钱。";
  await loc("wish-text").fill(natural); await page.locator("#wish-form button").click(); await has("wish-result","未通过校验");
  assert.ok(verifications > 0); await has("activity","17 枚");
  wishFailure = "";
  await page.locator("#wish-form button").click(); await has("wish-result","愿望已执行"); await has("activity","20 枚");
  await click("coins"); await has("activity","22 枚");
  wishFailure = "refuse"; await loc("wish-text").fill("无法达成的愿望"); await page.locator("#wish-form button").click(); await has("wish-result","当前无法满足");
  wishFailure = "network"; await page.locator("#wish-form button").click(); await has("wish-status","HTTP 503"); await has("wish-result","未能完成");
  await click("day"); await has("diary","我想把今天记下来");
  assert.ok(["understand","express","daily","plan","verify"].every(v => visits.includes(v)));
  const download = page.waitForEvent("download"); await click("export");
  const save = await readFile(await (await download).path(),"utf8");
  const storage = await page.evaluate(()=>[JSON.stringify(localStorage),JSON.stringify(sessionStorage),document.documentElement.outerHTML,location.href].join("\n"));
  assert.ok(!Object.values(tokens).some(v => (save+storage).includes(v)));
  const count = visits.length;
  await page.reload(); await has("ordinary-status","离线示例"); await has("wish-status","离线示例");
  const read = async (contents) => {
    await loc("import").setInputFiles({name:"mio.json",mimeType:"application/json",buffer:Buffer.from(contents)});
    await has("status","已导入手动存档");
  };
  await read(save); await has("thread","布丁吧。"); await has("diary","我想把今天记下来");
  const {life,stories,options} = mioWorldConfig();
  const old = startInteractionWorld(createInteractionRegistry(life,stories,options),{seed:19,startMs:Date.UTC(2026,11,7,12)});
  await read(writeManualSave(old.snapshot())); await has("activity","14 枚");
  assert.equal(visits.length,count); assert.deepEqual(errors,[]);
  console.log("file:// 朝仓澪同世界集成通过：默认离线、两通道认证与隔离、理解／表达／日记、许愿查询与校验、权限、直接神权、失败、密钥排除、刷新与旧档");
} finally { await browser.close(); }
