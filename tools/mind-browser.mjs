// Full Web entry, temporary user profile, synthetic morning and loopback only.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {chromium} from "playwright-core";
import {settings,startTown,openComposer,history,loadFile} from "./frontend-browser.mjs";
import {officialTown} from "../src/app/town-session.ts";
import {writeManualSave} from "../src/storage/schemas.ts";

const calls=[];
const server=createServer(async(req,res)=>{
  res.setHeader("Access-Control-Allow-Origin","null");
  res.setHeader("Access-Control-Allow-Headers","authorization,content-type");
  res.setHeader("Access-Control-Allow-Methods","POST,OPTIONS");
  if(req.method==="OPTIONS"){res.writeHead(204).end();return;}
  let raw="";
  for await(const part of req)raw+=part;
  const body=JSON.parse(raw),prompt=body.messages.at(-1).content;
  const probe=prompt.startsWith("返回 {");
  if(!probe)calls.push(JSON.parse(prompt));
  const data=probe?{ok:true}:{mind:"私人念头样本",say:"",mood:{feeling:"私密情绪",about:"私密事由",intensity:"light",delta:0},do:null};
  res.setHeader("Content-Type","application/json");
  res.end(JSON.stringify({choices:[{finish_reason:"stop",message:{content:JSON.stringify(data)}}]}));
});
await new Promise(ok=>server.listen(0,"127.0.0.1",ok));
const browser=await chromium.launch();
const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:"reduce"});
const id=x=>page.locator("#"+x);
page.setDefaultTimeout(8000);
page.on("pageerror",err=>console.error(err.message));
try{
  await page.goto(pathToFileURL(resolve("dist/index.html")).href);
  await startTown(page);
  const e=officialTown().start(undefined,"aoniwa");
  e.advanceVirtual(Date.UTC(2026,11,7,13,5)-e.nowMs);e.setPaused(true);
  await loadFile(page,writeManualSave(e.snapshot()));
  await settings(page,"models");
  await id("mc-connect").click();
  await id("ordinary-provider").selectOption("custom");
  await id("ordinary-base").fill("http://127.0.0.1:"+server.address().port+"/v1");
  await id("ordinary-key").fill("local-test-only");
  await id("ordinary-model").fill("local-test");
  await id("pair-online").setChecked(true);
  await id("ordinary-connect").click();
  await id("ordinary-status").filter({hasText:"真实模型已连接"}).waitFor();
  await openComposer(page);
  for(const text of ["澪","你在看书吗","我有个事想问你"]){
    await id("words").fill(text);
    await id("words").press("Enter");
  }
  await page.getByText("她瞥了眼四周，没有出声。",{exact:true}).first().waitFor();
  assert.equal(await page.locator('[data-silent][aria-label="澪的动作"]').count(),1);
  await page.screenshot({path:"dist/mind-silence.png"});
  await history(page);
  assert.equal(calls.length,1);
  await page.locator(".message-delivery").filter({hasText:"她瞥了眼四周，没有出声。"}).first().waitFor();
  assert.deepEqual(calls[0].incoming_messages,["澪","你在看书吗","我有个事想问你"]);
  assert.doesNotMatch(await page.locator("body").innerText(),/私人念头样本|私密情绪|私密事由/);
  console.log("青庭正式页：三条来话、一次请求，交流记录未泄漏私人字段。");
}finally{
  await page.screenshot({path:"dist/mind-web.png"});
  await browser.close();server.close();
}
