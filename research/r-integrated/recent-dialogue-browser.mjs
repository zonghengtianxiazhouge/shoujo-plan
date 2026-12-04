import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { browserRun } from "../../tools/life3d/harness.mjs";
import { go, history, manualSave, settings, startTown } from "../../tools/frontend-browser.mjs";
import { readManualSave } from "../../src/storage/schemas.ts";

const out="dist/r-integrated";
const received="我把𠮷写在书签背面。";
const returned="那张书签我记得。";
const current="后来还在吗？";
const afterSwitch="换个话题前，你还记得那张书签吗？";
const wire=[];
const note=(value)=>JSON.stringify(value);
const asResponse=text=>({
  status:"completed",output:[{type:"message",role:"assistant",content:[{type:"output_text",text}]}],
});
await mkdir(out,{recursive:true});
await browserRun(async(page,base,context)=>{
  await context.route("**/*",async route=>{
    const req=route.request(), url=new URL(req.url());
    const local=url.href.startsWith(base);
    if((local && url.pathname==="/model/provider") || url.origin==="https://api.openai.com"){
      const raw=req.postDataJSON(), data=Array.isArray(raw.input)?raw.input.at(-1).content:raw.input;
      const ask=String(data);
      let result;
      if(ask.includes('返回 {"ok":true}')) result=note({ok:true});
      else if(JSON.parse(ask).original!==undefined) result=note({scope:"personal",items:[]});
      else if(JSON.parse(ask).input!==undefined) {
        wire.push(raw);
        result=note({say:returned,refs:[]});
      } else result=note({diary:"今天照常过。",refs:[],summaries:[]});
      return route.fulfill({json:asResponse(result)});
    }
    return local?route.continue():route.abort();
  });
  page.setDefaultTimeout(12_000);
  await page.goto(base+"town");
  await startTown(page);
  await settings(page,"models");
  assert.equal(await page.locator("#recent-dialogue-turns").count(),0);
  await page.goto(base+"town?r-series=context");
  await startTown(page);
  await settings(page,"models");
  const field=page.locator("#recent-dialogue-turns");
  assert.equal(await field.inputValue(),"30");
  assert.equal(await field.getAttribute("min"),"10");
  assert.equal(await field.getAttribute("max"),"100");
  const set=async(n)=>{
    await field.fill(String(n));await field.press("Tab");
    await page.locator("#settings-note").filter({hasText:`${n} 轮`}).waitFor();
    assert.equal(await field.inputValue(),String(n));
  };
  await set(10);await set(50);await set(100);
  await page.screenshot({path:out+"/recent-dialogue-settings.png"});
  await settings(page,"general");
  await page.locator("#advance-hour").click();
  await page.locator("#settings-note").filter({hasText:"已推进一小时"}).waitFor();
  await settings(page,"models");
  async function connect(model) {
    await settings(page,"models");
    await page.locator("#ordinary-provider").selectOption("openai");
    await page.locator("#ordinary-model").fill(model);
    await page.locator("#ordinary-key").fill("fixture-only");
    await page.locator("#ordinary-connect").click();
    await page.locator("#ordinary-status").filter({hasText:/已连接/u}).waitFor();
  }
  await connect("fixture-long-chat");
  await go(page,"observe");
  const words=page.locator("#words");
  await words.waitFor();
  await words.fill(received);await words.press("Enter");
  await page.waitForFunction(()=>!document.querySelector("#words").value);
  await history(page);
  await page.locator("#thread").getByText(returned).first().waitFor();
  await page.locator("#conversation-close").click();
  await words.fill(current);await words.press("Enter");
  await page.waitForFunction(()=>!document.querySelector("#words").value);
  await history(page);
  await page.locator("#thread").getByText(returned).nth(1).waitFor();
  await page.locator("#conversation-close").click();
  const stream=wire.find(r=>Array.isArray(r.input) && JSON.parse(r.input.at(-1).content).input===current);
  assert.ok(stream,"候选没有通过原生 Responses 历史请求送出本轮");
  assert.deepEqual(stream.input.map(m=>m.role),["user","assistant","user"]);
  assert.equal(JSON.parse(stream.input[0].content).incoming.text,received);
  assert.equal(JSON.parse(stream.input[1].content).text,returned);
  const saved=await manualSave(page);
  assert.match(readManualSave(saved).world.ruleset,/r-series-context\.v1$/u);

  await page.goto(base+"life.html?r-series=context&meter");
  await startTown(page);
  await page.locator("canvas[data-inventory]").waitFor({timeout:30_000});
  await page.waitForFunction(()=>window.current?.drawCalls>0);
  await page.screenshot({path:out+"/recent-dialogue-3d.png"});
  await page.locator('[data-mode="text"]').click();
  await history(page);
  for(const text of [received,returned,current]) await page.locator("#thread").getByText(text).first().waitFor();
  await page.locator("#conversation-close").click();
  await settings(page,"models");
  assert.equal(await field.inputValue(),"100");
  await settings(page,"general");
  await page.locator("#transparent-mode").check();
  await settings(page,"models");
  assert.equal(await field.inputValue(),"100");
  const savedAgain=readManualSave(await manualSave(page));
  const turns=Object.values(savedAgain.world.attributes["interaction.world"].turns);
  assert.ok(turns.some(t=>t.input===received && t.reply?.text===returned));
  await connect("fixture-after-switch");
  await go(page,"observe");
  await words.fill(afterSwitch);await words.press("Enter");
  await history(page);
  await page.locator("#thread").getByText(returned).nth(2).waitFor();
  assert.ok(wire.some(r=>r.model==="fixture-after-switch" && Array.isArray(r.input) &&
    r.input.some(m=>m.role==="user" && JSON.parse(m.content).incoming?.text===received)));
  console.log(JSON.stringify({ defaultTurns:30,verifiedSettings:[10,50,100],plainAnd3d:true,modelSwitch:true,
    actualHistoryRoles:stream.input.map(m=>m.role),networkModelRequests:0 }));
},{width:1120,height:820});
