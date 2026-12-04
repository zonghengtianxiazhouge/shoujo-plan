import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { chromium } from "playwright-core";
import { go,settings,manualSave,loadFile,history } from "../../tools/frontend-browser.mjs";
import { readManualSave,writeManualSave } from "../../src/storage/schemas.ts";
import { officialTown } from "../../src/app/town-session.ts";
import { PERSONA_STATE } from "../../src/content/persona-v2/evolution.ts";
import { holdout } from "./scenes.mjs";

const browser=await chromium.launch(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{});
const dir=new URL("./evidence/holdout/",import.meta.url);
const jsonl=async f=>(await readFile(new URL(f+".jsonl",dir),"utf8")).trim().split("\n").map(JSON.parse);
const requests=new Map((await jsonl("requests")).map(r=>[r.id,r.request]));
const responses=new Map((await jsonl("calls")).map(r=>[r.id,r]));
const scene=holdout.find(x=>x.id==="chalk-high-familiar");
const trial=(await jsonl("trials")).find(t=>t.arm==="V2"&&t.scene===scene.id);
assert.ok(trial?.reply?.text&&trial.ids.length===2);
try {
  const setup=gunzipSync(await readFile(new URL("browser-initial.save.json.gz",dir))).toString("utf8");
  const c=await browser.newContext({viewport:{width:1280,height:760},acceptDownloads:true,reducedMotion:"reduce"});
  const p=await c.newPage(), q=id=>p.locator("#"+id), issues=[], sent=[];
  p.on("pageerror",e=>issues.push(e.message));
  await p.clock.install();
  await p.clock.pauseAt(new Date(Date.now()+1000));
  const cors={"access-control-allow-origin":"null","access-control-allow-methods":"POST,OPTIONS",
    "access-control-allow-headers":"authorization,content-type"};
  await c.route(/^https?:\/\//,async route=>{
    try {
      const req=route.request();
      assert.equal(req.url(),"https://api.openai.com/v1/responses");
      if(req.method()==="OPTIONS")return route.fulfill({status:204,headers:cors});
      const payload=req.postDataJSON();
      assert.equal(payload.model,"gpt-6-luna");
      assert.deepEqual(payload.reasoning,{effort:"xhigh"});
      let json;
      if(payload.input.startsWith("返回 {"))json={status:"completed",output:[{type:"message",role:"assistant",content:[{type:"output_text",text:'{"ok":true}'}]}]};
      else {
        const id=trial.ids[sent.length], response=responses.get(id), request=requests.get(id);
        assert.equal(payload.instructions,request.input[0].content);
        assert.deepEqual(JSON.parse(payload.input),JSON.parse(request.input[1].content));
        assert.equal(response.reasoning.effort,"xhigh");
        assert.equal(payload.max_output_tokens,request.max_output_tokens);
        sent.push(id);
        json={model:response.served,status:response.status,output:response.output,usage:response.usage};
      }
      await route.fulfill({status:200,headers:cors,json});
    }catch(e){issues.push(e.message);await route.abort();}
  });
  const url=new URL("../../dist/r23/index.html",import.meta.url);
  await p.goto(url.href+"?evaluation=matched");
  await q("page-heading").waitFor();
  assert.match(await p.title(),/R2\.3/);
  await loadFile(p,setup);
  if(await q("clock-pause").getAttribute("aria-label")==="暂停时间")await q("clock-pause").click();
  await settings(p,"models");
  await q("ordinary-provider").evaluate(el=>{for(let d=el.closest("details");d;d=d.parentElement?.closest("details"))d.open=true;});
  await q("ordinary-provider").selectOption("openai");
  await q("ordinary-model").fill("gpt-6-luna");
  await q("ordinary-effort").selectOption("xhigh");
  await q("ordinary-key").fill("browser-replay-fake");
  await q("ordinary-connect").click();
  await q("ordinary-status").filter({hasText:"真实模型已连接"}).waitFor();
  await go(p,"observe");await q("words").fill(scene.text);await q("words").press("Enter");
  await p.locator("#reply-preview p").filter({hasText:trial.reply.text}).waitFor();
  await p.screenshot({path:"dist/r23/replay.png"});
  await history(p);
  assert.deepEqual(await p.locator("#thread .message-text").allTextContents(),[scene.text,trial.reply.text]);
  const save=await manualSave(p);
  assert.ok(readManualSave(save).world.attributes[PERSONA_STATE]);
  await loadFile(p,save);await history(p);
  assert.deepEqual(await p.locator("#thread .message-text").allTextContents(),[scene.text,trial.reply.text]);
  assert.deepEqual(sent,trial.ids);
  await p.goto(url.href);
  await q("page-heading").waitFor();
  await loadFile(p,writeManualSave(officialTown().start().snapshot()));
  const legacy=readManualSave(await manualSave(p));
  assert.equal(legacy.world.attributes[PERSONA_STATE].seed.revision,1);
  assert.deepEqual(issues,[]);
  console.log("R2.3 file://: exact real V2 replay, local role request, speech bubble, history, save/reload and V1 import passed.");
} finally {await browser.close();}
