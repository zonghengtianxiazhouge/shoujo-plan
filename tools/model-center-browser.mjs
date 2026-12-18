// One loopback server, synthetic lives and a disposable client profile.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {mkdtemp,mkdir} from "node:fs/promises";
import {resolve,join} from "node:path";
import {tmpdir} from "node:os";
import {pathToFileURL} from "node:url";
import {chromium} from "playwright-core";
import {launch} from "../desktop/verify/process.mjs";
import {settings,startTown,loadFile,manualSave,downloadText} from "./frontend-browser.mjs";
import {officialTown} from "../src/app/town-session.ts";
import {writeManualSave} from "../src/storage/schemas.ts";
import {townInteractionMock} from "../src/model/town-mock.ts";

const out=resolve("dist/model-center"),exe=process.argv[2],platform=exe?"Windows":"Web";
const calls=[];
const server=createServer(async(req,res)=>{
  res.setHeader("Access-Control-Allow-Origin","null");
  res.setHeader("Access-Control-Allow-Headers","authorization,content-type");
  res.setHeader("Access-Control-Allow-Methods","POST,OPTIONS");
  if(req.method==="OPTIONS"){res.writeHead(204).end();return;}
  let raw="";
  for await(const piece of req)raw+=piece;
  const b=JSON.parse(raw),system=b.messages[0].content,prompt=b.messages.at(-1).content;
  const probe=prompt.startsWith("返回 {"),data=probe?{}:JSON.parse(prompt);
  const kind=probe?"probe":system.startsWith("只复核")||system.includes("只复核本人")?"growth":
    data.peers?"pair":data.day!==undefined?"daily":"express";
  calls.push({kind,model:b.model,output:b.max_tokens,effort:b.reasoning_effort,rev:!!data.revisions,
    chinatsu:system.includes("你是藤原千夏"),style:system.includes("短句偏好标记"),relay:system.includes("relay:"),key:req.headers.authorization});
  if(b.model==="missing-chinatsu"){res.writeHead(404).end();return;}
  const content=probe?'{"ok":true}':kind==="growth"?"{}":kind==="pair"?JSON.stringify(
    data.peers.some(p=>p.id==="rina")&&system.includes("你是藤原千夏")?
      {mind:"我去问问。",choice:"talk",peer:"rina",say:"要去散步吗？",floor:"ask"}:{mind:"先歇一会儿。",choice:"pass"}):
    (await townInteractionMock.respond({task:kind,data})).text;
  res.setHeader("Content-Type","application/json");
  res.end(JSON.stringify({choices:[{finish_reason:"stop",message:{content}}],
    usage:{prompt_tokens:100,completion_tokens:10,input_tokens_details:{cached_tokens:30,cache_write_tokens:20}}}));
});
await new Promise(ok=>server.listen(0,"127.0.0.1",ok));
const url="http://127.0.0.1:"+server.address().port+"/v1";
await mkdir(out,{recursive:true});
let app,browser,page;
try{
  if(exe){
    app=await launch("desktop",{exe:resolve(exe),width:1360,height:860},await mkdtemp(join(tmpdir(),"model-center-")));
    page=app.page;
  }else{
    browser=await chromium.launch();
    page=await browser.newPage({viewport:{width:1280,height:840},reducedMotion:"reduce"});
    await page.goto(pathToFileURL(resolve("dist/index.html")).href);
  }
  page.setDefaultTimeout(12500);
  page.on("pageerror",e=>console.error(e.message));
  const id=x=>page.locator("#"+x);
  await startTown(page);
  await settings(page,"general");
  if((await id("pause-world").innerText()).includes("暂停"))await id("pause-world").click();
  const e=officialTown().start(undefined,"school");e.setPaused(true);
  if(!exe){
    await loadFile(page,writeManualSave(e.snapshot()));
  }
  await settings(page,"models");
  const tab=x=>id("mc-"+x).click();
  const field=k=>id("mc-f-"+k);
  const edit=async(kind,actor,rule)=>{
    await id("mc-kind").selectOption(kind);
    if(actor)await id("mc-actor").selectOption(actor);
    for(const [k,v] of Object.entries(rule)){
      const c=field(k);
      if(!await c.isVisible())await c.evaluate(el=>el.closest("details").open=true);
      if(await c.evaluate(el=>el.tagName==="SELECT"))await c.selectOption(String(v));else await c.fill(String(v));
    }
    await tab("apply");
    assert.match(await id("mc-status").innerText(),/已应用/);
  };
  const connect=async(school=true)=>{
    await tab("connect");
    await id("ordinary-provider").selectOption("custom");
    await id("ordinary-base").fill(url);await id("ordinary-key").fill("fixture-ephemeral");
    await id("ordinary-model").fill("local-default");
    await id("pair-online").setChecked(school);
    await id("ordinary-connect").click();
  };
  const advance=async unit=>{
    await settings(page,"general");await id("advance-"+unit).click();
    await id("settings-note").filter({hasText:unit==="hour"?"已推进一小时":"已推进一天"}).waitFor();
    await settings(page,"models");
  };
  const shot=async name=>{
    await id("mc-policy").evaluate(el=>{for(let p=el.parentElement;p;p=p.parentElement)if(p.scrollHeight>p.clientHeight)p.scrollTop=0;});
    await page.screenshot({path:join(out,platform+"-"+name+".png")});
  };
  await tab("policy");
  await edit("all",null,{prices:"8 0.4 10 40",cap:0,effort:"low"});
  await connect();
  await id("ordinary-status").filter({hasText:"预算不足"}).waitFor();
  assert.equal(calls.length,0);
  await tab("policy");
  await edit("all",null,{cap:10});
  await edit("social","all",{model:"group",output:600,observe:false,relay:false});
  await edit("social","chinatsu",{model:"special",prompt:"短句偏好标记",observe:true});
  await edit("social","rina",{model:"cancel"});
  await field("model").locator("..").locator("button").click();await tab("apply");
  assert.match(await id("mc-current").innerText(),/group/);
  await edit("autonomy","shiori",{enabled:false});
  await edit("growth","all",{merge:false});
  await edit("daily","shiori",{enabled:false});
  await id("mc-kind").selectOption("social");await id("mc-actor").selectOption("chinatsu");
  await shot("设置");
  if(!exe){
    await id("mc-export").evaluate(el=>el.closest("details").open=true);
    const text=await downloadText(page,id("mc-export"));
    assert.ok(!text.includes("fixture-ephemeral"));
    const {rules}=JSON.parse(text);
    assert.equal(rules.social.observe,false);
    assert.equal(rules["social:chinatsu"].observe,true);
    await id("mc-import").setInputFiles({name:"policy.json",mimeType:"application/json",buffer:Buffer.from(text)});
    await id("mc-accept").waitFor();await tab("accept");
    assert.equal(calls.length,0);
  }
  if(exe){
    // Native model consent belongs to the player. Never operate it in QA.
    await tab("usage");await shot("账本");
    await advance("hour");
    await tab("policy");
    assert.equal(await field("model").inputValue(),"special");
    assert.equal(calls.length,0);
    console.log("Windows offline: ordinary entry, inheritance, blocked budget, program hour, no network.");
  }else{
  await connect();await id("ordinary-status").filter({hasText:"真实模型已连接"}).waitFor();
  await advance("hour");
  const first=calls.find(x=>x.kind==="pair");
  assert.equal(first?.model,"special");
  assert.ok(first.style&&first.chinatsu&&!first.rev&&!first.relay&&first.output===600&&first.effort==="low");
  assert.ok(calls.some(x=>x.kind==="pair"&&!x.chinatsu&&!x.style&&x.model==="group"));
  assert.ok(calls.some(x=>x.kind==="growth"));
  await advance("day");
  assert.equal(calls.filter(x=>x.kind==="daily").length,3);
  await tab("usage");
  const rows=await page.evaluate(()=>JSON.parse(localStorage.getItem("shoujo.model.ledger.v1")).rows);
  assert.equal(rows.length,calls.length);
  assert.ok(rows.every(x=>x.actor!=="shiori"&&Math.abs(x.cost-.001012)<1e-10));
  assert.ok(calls.every(x=>x.key==="Bearer fixture-ephemeral"));
  assert.doesNotMatch(JSON.stringify(rows),/fixture|偏好|散步/);
  await shot("账本");
  if(!exe){
    const save=await manualSave(page);
    assert.doesNotMatch(save,/fixture-ephemeral|短句偏好标记/);
    await loadFile(page,save);
    await page.reload();await startTown(page);await settings(page,"models");
    await tab("policy");await id("mc-kind").selectOption("social");await id("mc-actor").selectOption("chinatsu");
    assert.equal(await field("model").inputValue(),"special");
    assert.equal(await field("observe").inputValue(),"true");
    await field("observe").evaluate(el=>el.closest("details").open=true);
    await field("observe").locator("..").locator("button").click();
    await tab("apply");
    assert.match(await id("mc-status").innerText(),/已应用/);
    assert.equal(await field("observe").inputValue(),"");
    assert.equal(await field("observe").locator("..").locator("small").innerText(),"模块 · 关闭");
    assert.equal(await field("model").inputValue(),"special");
    await id("mc-actor").selectOption("all");
    assert.equal(await field("observe").inputValue(),"false");
    await id("mc-actor").selectOption("chinatsu");
    assert.equal(rows.length,calls.length);
    await page.setViewportSize({width:390,height:844});await shot("窄屏");
    await page.setViewportSize({width:1280,height:840});
    async function dayBranch(growth,autonomy){
      await loadFile(page,writeManualSave(e.snapshot()));await settings(page,"models");await tab("policy");
      await edit("growth","all",{enabled:growth,merge:true});
      await edit("autonomy","all",{enabled:autonomy});
      const cursor=calls.length;
      await connect();await id("ordinary-status").filter({hasText:"真实模型已连接"}).waitFor();
      await advance("hour");
      return calls.slice(cursor);
    }
    const merged=await dayBranch(true,true);
    assert.equal(merged.filter(x=>x.kind==="growth").length,0);
    assert.ok(merged.some(x=>x.rev&&x.kind==="pair"));
    const off=await dayBranch(false,true);
    assert.ok(off.some(x=>x.kind==="pair"));
    assert.ok(off.every(x=>x.kind!=="growth"&&!x.rev));
    const stopped=await dayBranch(false,false);
    assert.ok(stopped.every(x=>x.kind!=="pair"&&x.kind!=="growth"));
    console.log("同起点一小时，合并/关闭成长/关闭自主（不含连接验证）",...[merged,off,stopped].map(a=>a.filter(x=>x.kind!=="probe").length));
    // A fresh school save has not opted in. Only Chinatsu's private route fails.
    const cursor=calls.length;
    page=await browser.newPage({viewport:{width:1280,height:840},reducedMotion:"reduce"});
    page.setDefaultTimeout(12500);
    await page.goto(pathToFileURL(resolve("dist/index.html")).href);
    await startTown(page);await settings(page,"models");await tab("policy");
    await edit("daily","chinatsu",{model:"missing-chinatsu"});
    await connect(false);
    await id("ordinary-status").filter({hasText:"真实模型已连接"}).waitFor();
    assert.deepEqual(calls.slice(cursor).map(c=>c.model),["local-default"]);
    await id("ordinary-off").click();
    await id("ordinary-connect").waitFor();
    await connect(true);
    await id("ordinary-status").filter({hasText:"HTTP 404"}).waitFor();
    assert.deepEqual(calls.slice(cursor).map(c=>c.model),["local-default","local-default","missing-chinatsu"]);
    console.log("千夏个人日记 404：普通新档仅验证默认线路；勾选同学生活后才验证并报错。");
  }
  console.log(platform,rows.length,JSON.stringify(rows.map(r=>r.kind+":"+r.actor)));
  }
}catch(e){
  console.log("fixture counts",calls.map(x=>x.kind+":"+x.model),await page?.locator("#ordinary-status,#settings-note,#mc-status").allTextContents().catch(()=>[]));
  await page?.screenshot({path:join(out,platform+"-issue.png")}).catch(()=>{});
  throw e;
}finally{await app?.close();await browser?.close();server.close();}
