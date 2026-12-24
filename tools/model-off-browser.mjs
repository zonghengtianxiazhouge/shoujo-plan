// Supplemental settings test. No live connection or service authorization.
import {strict as assert} from "node:assert";
import {mkdtemp} from "node:fs/promises";
import {resolve,join} from "node:path";
import {tmpdir} from "node:os";
import {pathToFileURL} from "node:url";
import {chromium} from "playwright-core";
import {launch} from "../desktop/verify/process.mjs";
import {settings,startTown,downloadText} from "./frontend-browser.mjs";
const out=resolve("dist/model-center-plus"),native=process.argv.includes("--windows");
let app,browser,p;
try{
  if(native){
    app=await launch("desktop",{exe:join(out,"win-unpacked","少女计划.exe"),width:1280,height:820},
      await mkdtemp(join(tmpdir(),"model-off-")));
    p=app.page;
  }else{
    browser=await chromium.launch();
    p=await browser.newPage({viewport:{width:1280,height:820}});
    await p.goto(pathToFileURL(join(out,"index.html")).href);
  }
  p.setDefaultTimeout(10000);
  await startTown(p);await settings(p,"models");
  const el=id=>p.locator("#mc-"+id),apply=async()=>{
    await el("apply").click();assert.match(await el("status").innerText(),/已应用/);
  };
  const shot=async (id,name)=>{
    await el(id).evaluate(e=>e.scrollIntoView({block:"center",behavior:"instant"}));
    await p.screenshot({path:join(out,(native?"Windows":"Web")+"-"+name+".png")});
  };
  await el("policy").click();
  await el("f-fallback").selectOption("skip");await apply();
  await el("kind").selectOption("initiative");
  await el("f-enabled").selectOption("false");await el("f-fallback").selectOption("local");await apply();
  await el("actor").selectOption("lead");
  assert.match(await el("f-fallback").locator("..").innerText(),/模块 · 沿用本地规则/);
  await el("f-fallback").selectOption("skip");await apply();
  await shot("f-enabled","关闭后");
  await el("kind").selectOption("verify");
  assert.equal(await el("f-fallback").count(),0);
  assert.match(await el("basic").innerText(),/不能免除核对/);
  await el("kind").selectOption("growth");
  const prompt="只在不同日期有独立依据时才提议长期修订。";
  await el("more").locator("..").locator("summary").click();
  await el("f-prompt").fill(prompt);await apply();
  await shot("f-prompt","工作要求");
  if(!native){
    await el("export").locator("../..").locator("summary").click();
    const text=await downloadText(p,el("export"));
    assert.equal(JSON.parse(text).rules["initiative:lead"].fallback,"skip");
    await el("builtin").click();await apply();
    assert.equal(await el("f-prompt").inputValue(),"");
    await el("import").setInputFiles({name:"settings.json",mimeType:"application/json",buffer:Buffer.from(text)});
    await el("accept").waitFor();assert.equal(await el("f-prompt").inputValue(),"");
    await el("accept").click();
    await p.reload();await startTown(p);await settings(p,"models");await el("policy").click();
    await el("kind").selectOption("growth");assert.equal(await el("f-prompt").inputValue(),prompt);
    await el("kind").selectOption("initiative");await el("actor").selectOption("lead");
    assert.equal(await el("f-fallback").inputValue(),"skip");
  }
  console.log(native?"Windows":"Web","关闭策略、固定核对、工作要求已核对");
}finally{await app?.close();await browser?.close();}
