// Run from the repository root against a packaged Windows client. No external service or player profile.
import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {createServer} from "node:http";
import {setTimeout as sleep} from "node:timers/promises";
import {temporary} from "../storage.mjs";
import {parseArgs} from "node:util";
import {resolve,join} from "node:path";
import {launch,normalExit,requireCleanExit} from "./process.mjs";
import {openGame,closeGame,exported,restore,expectNavigation} from "./game.mjs";
import {verifyDisabledRoutes} from "./model-persistence.mjs";
import {walkTitle} from "./title-walk.mjs";
import {checkpoint,settings,openComposer} from "../../tools/frontend-browser.mjs";
import {officialTown} from "../../src/app/town-session.ts";
import {eveningPages} from "../../src/player/narrator-copy.ts";
import {meetingPrompt} from "../../src/content/town/first-contact.ts";
import {log as mindLog} from "../../src/interaction/mind/types.ts";
import {interactionView} from "../../src/interaction/state.ts";
import {readRuntimeCache,readManualSave,writeManualSave} from "../../src/storage/schemas.ts";

const exe=resolve(process.env.SHOUJO_VERIFY_EXE??"desktop/release/win-unpacked/少女计划.exe");
const town=officialTown(),original="喂，能听见我说话吗？",draft="那我再说一句。";
const {values}=parseArgs({options:{screenshots:{type:"boolean"},out:{type:"string"},only:{type:"string"}}});
const out=resolve(values.out??"dist/first-week"),screenshots=values.screenshots;
const cases=new Map();
function run(name,exercise){
  assert.ok(!cases.has(name),"Duplicate scenario: "+name);
  cases.set(name,exercise);
}

function loopback(name){
  const counts={probe:0,voice:0,judge:0,diary:0,supplement:0,activity:0},errors=[],requests=[];
  const service={model:"first-week",unavailable:false};
  function respond(system,last){
    if(last.startsWith("返回 {")){
      counts.probe++;return service.unavailable?null:{ok:true};
    }
    const data=JSON.parse(last);
    if(data.incoming_messages){
      counts.voice++;requests.push(data.incoming_messages);
      if(["retry","edit"].includes(name)&&counts.voice===1)return {wrong:true};
      return {mind:"？",say:name==="edit"?"":"你能不能先别说话了？",...(system.endsWith(meetingPrompt)?{next:"end"}:{})};
    }
    if(data.actor&&data.date){
      if(system.includes("日记正文")){
        counts.supplement++;
        assert.deepEqual(Object.keys(data).sort(),["actor","date","persona","today"]);
        assert.deepEqual([data.actor,data.date],["lead","2026-12-06"]);
        return {diary:"今晚先写到这儿。"};
      }
      counts.diary++;
      if(name==="day")return {wrong:true};
      return {diary:"写到这里。",memory_cards:[],friend_updates:[],mood_and_concerns:{drop_moods:[],keep_concerns:[]},growth_clues:[]};
    }
    if(data.new_evidence_ids){counts.judge++;return {changes:[]};}
    assert.ok(data.现场&&data.缘由);counts.activity++;
    return name==="school"&&data.对面?{mind:"嗯。",say:"嗯。",do:{beat:"open"}}:{mind:"嗯。",say:""};
  }
  const server=createServer(async(req,res)=>{
    res.setHeader("Connection","close");
    try{
      assert.ok(!req.headers.authorization);
      assert.equal(req.method,"POST");assert.equal(req.url,"/v1/chat/completions");
      const chunks=[];for await(const chunk of req)chunks.push(chunk);
      const {model,messages}=JSON.parse(Buffer.concat(chunks).toString("utf8"));
      assert.equal(model,service.model);
      const reply=respond(messages[0].content,messages.at(-1).content);
      if(reply===null){res.writeHead(503).end();return;}
      res.setHeader("Content-Type","application/json");
      res.end(JSON.stringify({choices:[{finish_reason:"stop",message:{role:"assistant",content:JSON.stringify(reply)}}],
        usage:{prompt_tokens:12,completion_tokens:3}}));
    }catch(e){errors.push(e.message);res.writeHead(400).end();}
  });
  return {service,counts,errors,server,requests};
}

async function scenario(name,exercise){
  const {service,counts,errors,server,requests}=loopback(name);
  await using job=await temporary("first-week-");
  const profile=job.path;
  await new Promise(r=>server.listen(0,"127.0.0.1",r));
  service.url="http://127.0.0.1:"+server.address().port+"/v1";
  const app=await launch("electron",{exe,nativeViewport:true,out:screenshots?resolve(out):undefined},profile).catch(e=>{server.close();throw e;});
  const p=app.page,loc=s=>p.locator(s),click=s=>loc(s).click(),esc=()=>p.keyboard.press("Escape");
  const shot=async tag=>{
    if(screenshots)await p.screenshot({path:out+"/"+name+"-"+tag+".jpg",quality:87,animations:"disabled"});
  };
  const turns=async()=>{
    const e=town.restore(readRuntimeCache(await checkpoint(p)).snapshot);
    return Object.values(interactionView(e).turns).filter(t=>t.input);
  };
  try{
    p.setDefaultTimeout(8000);
    p.on("pageerror",e=>errors.push(e.message));
    await loc("#town-start:enabled").waitFor();
    await exercise({app,p,loc,click,esc,shot,turns,service,counts,profile});
    if(name==="retry"||name==="edit")assert.deepEqual(requests,[[original],[name==="retry"?original:"你好"]]);
    assert.equal(requests.length,counts.voice);
    assert.deepEqual(errors,[]);
    const exit=requireCleanExit(await normalExit(app));
    return {counts,exit};
  }catch(e){await shot("error").catch(()=>{});throw e;}
  finally{server.close();await closeGame(app);}
}

async function firstLine(loc,text){
  await loc("#life-canvas[data-life-ready]").waitFor({timeout:25_000});
  const words=loc("#words");
  await words.fill(text);await words.press("Enter");
  await loc(".slip-send").click();
}
async function evening(loc){
  for(const [i,words] of eveningPages.entries()){
    const page=loc('.evening-page[data-screen="'+(i+1)+'"]');
    assert.equal(await page.locator(".evening-words").innerText(),words);
    await page.click();
  }
}

async function failFirst({app,p,loc,click,shot,service,turns},writeDraft){
  await openGame(app,{meeting:true,connected:true,service,meter:false});
  await firstLine(loc,original);
  if(writeDraft){
    // Closing the native dialog dispatches close asynchronously. Do not edit
    // the confirmed text before the form has accepted that submission.
    await p.waitForFunction(()=>document.querySelector("#words").value==="");
    await loc("#words").fill(draft);
  }
  await loc("#failed-line").waitFor();
  assert.equal(await loc(".original-line").textContent(),original);
  assert.ok(await loc("#player[data-first-meeting]").count());
  assert.ok(!await loc("#runtime-notice").isVisible());
  const failed=await turns();
  assert.equal(failed.length,1);assert.equal(failed[0].receipt,null);
  await shot("failed");
  return failed[0].id;
}

run("retry",async ctx=>{
  const {loc,click,shot,turns,counts}=ctx;
  const id=await failFirst(ctx,true);
  assert.ok(await loc(".edit-line").isDisabled());
  await click(".retry-line");
  await loc("#wind-time").waitFor();
  assert.equal(await loc("#words").inputValue(),draft);
  assert.ok(!await loc("#failed-line").isVisible());
  assert.ok(!await loc("#runtime-notice").isVisible());
  const heard=await turns();
  assert.equal(heard.length,1);assert.equal(heard[0].id,id);
  assert.ok(heard[0].receipt&&heard[0].reply);
  assert.equal(counts.voice,2);
  await expectNavigation(ctx.p);
  await shot("heard");
  await click("#folio-saves");await loc("#settings-saves").waitFor();
  assert.ok(!await loc("#cache-status").isVisible());
  await shot("saves");
});

run("edit",async ctx=>{
  const {loc,click,turns,counts}=ctx;
  await failFirst(ctx,false);
  await click(".edit-line");assert.equal(await loc("#words").inputValue(),original);
  await loc("#words").fill("你好");await loc("#words").press("Enter");
  await loc("#wind-time").waitFor();
  const before=performance.now();
  const history=await turns();
  assert.equal(history.length,2);assert.equal(history[0].receipt,null);
  assert.equal(history[1].input,"你好");assert.ok(history[1].receipt&&history[1].silence);
  assert.equal(counts.voice,2);
  await expectNavigation(ctx.p); // A delivered silence is a real end to the first meeting.
  await click("#conversation-history");
  assert.match(await loc("#thread").innerText(),/未送达/);
  assert.match(await loc("#thread").innerText(),/没有出声/);
  await click("#conversation-close");
  const hint=loc(".narrator-hint");
  assert.ok(await hint.isVisible());
  await hint.waitFor({state:"hidden",timeout:16000});
  assert.ok(performance.now()-before>11000,"normal farewell expired early");
  await loc(".town-discovery-hint").waitFor();
  await loc(".town-discovery").getByText("跳过引导").click();
  await expectNavigation(ctx.p);
});

run("inactive",({p,profile,loc})=>verifyDisabledRoutes(p,profile,()=>evening(loc)));

run("rules",async({p,loc,click,shot,counts,service,esc})=>{
  const connect=()=>click("#ordinary-connect");
  const switchTask=async(kind,enabled)=>{
    for(const id of ["mc-advanced","task-"+kind+"-group"]){
      if(!await loc("#"+id).evaluate(el=>el.open))await click("#"+id+" > summary");
    }
    await loc("#task-"+kind+"-enabled").setChecked(enabled);
  };
  const pending=async()=>{
    await switchTask("social",false);
    await connect();await loc("#mc-pending").waitFor();
  };
  await click("#town-start");
  await loc("#ordinary-provider").selectOption("custom");
  await loc("#ordinary-base").fill(service.url);await loc("#ordinary-model").fill(service.model);
  assert.equal(await loc("#mc-advanced").evaluate(el=>el.open),false);
  assert.equal(await loc(".task-route").count(),7);
  assert.equal(await loc("#mc-report,#mc-f-cap,#mc-receipts").count(),0);
  await pending();await shot("pending");
  await click("#entry-back");await click("#town-start");
  await loc("#mc-pending").waitFor();assert.equal(counts.probe,0);
  await click("#mc-drop");
  await switchTask("express",false);
  await click("#mc-save");assert.match(await loc("#mc-status").innerText(),/已应用，未联网/);
  await connect();assert.equal(await loc("#task-express-enabled").isChecked(),false);
  assert.match(await loc("#mc-status").innerText(),/初遇/);
  assert.equal(await loc(".evening-page").count(),0);assert.equal(counts.probe,0);
  await shot("express");
  await switchTask("express",true);await click("#mc-save");
  await pending();await click("#mc-drop");assert.equal(counts.probe,0);
  await connect();
  await loc(".evening-page").waitFor();assert.equal(counts.probe,1);
  // Reload before the first screen writes a progress record. A remembered route cannot bypass a draft.
  await p.reload({waitUntil:"domcontentloaded"});
  await loc("#town-start[data-ready]:enabled").waitFor();
  await walkTitle(p,{counts,shot});
  await click("#entry-change");await switchTask("social",false);
  await click("#entry-back");
  await walkTitle(p,{counts});
  await click("#town-start");await loc("#mc-pending").waitFor();
  assert.equal(counts.probe,1);
  await click("#mc-drop");await click("#entry-back");await click("#town-start");
  await evening(loc);
  await loc("#words").waitFor();assert.equal(counts.probe,2);
  await click(".opening-model");await click("#ordinary-off");
  await loc("#ordinary-connect:enabled").waitFor();
  await pending();assert.equal(counts.probe,2);
  await click("#mc-drop");await switchTask("express",false);await click("#mc-save");
  await connect();await loc("#mc-status").filter({hasText:"初遇"}).waitFor();assert.equal(counts.probe,2);
  await esc();await p.reload({waitUntil:"domcontentloaded"});
  await loc("#town-start[data-ready]:enabled").waitFor();
  assert.match(await loc("#town-start").innerText(),/继续/);
  service.unavailable=true;
  await click("#town-start");await loc("#ordinary-status[data-error]").waitFor();
  assert.equal(counts.probe,3);
  await click("#entry-back");
  await walkTitle(p,{counts});
  service.unavailable=false;
  await click("#town-start");await loc("#page-heading").waitFor();
  assert.equal(await loc(".evening-page,#player[data-first-meeting]").count(),0);
  assert.equal(counts.probe,4);assert.equal(counts.voice,0);
  // This checkpoint has no first line at all. Resume without a second lock.
  await expectNavigation(p,{records:true});
  await click("#place-map");await loc("#player[data-page=town]").waitFor();
});

for(const compact of [false,true])run(compact?"compact":"day",async({app,p,loc,click,shot,esc,service,counts})=>{
  if(compact)await p.setViewportSize({width:800,height:500});
  await openGame(app,{meeting:true,connected:true,service,meter:false});
  await firstLine(loc,"你好");
  const hint=loc(".narrator-hint"),review=loc("#offline-review");
  await hint.waitFor();
  const before=performance.now();
  assert.match(await hint.innerText(),/明天是周一/);
  await expectNavigation(p);
  if(!compact)await shot("first");
  await click("#wind-time");
  if(compact){
    await click("#settings-tab-appearance");
    await loc('input[name="text-size"][value="large"]').check();
    await esc();assert.ok(await hint.isVisible());
    await click("#wind-time");
  }
  await click("#advance-morning");
  await loc("#settings-note").filter({hasText:"已到 07:00"}).waitFor();
  await click("#advance-evening");
  await p.waitForFunction(()=>document.querySelector("#settings-note").innerText.includes("已到 18:00"));
  await esc();await review.waitFor();
  assert.ok(performance.now()-before<13000);
  assert.equal(await hint.textContent(),"");
  assert.ok(!await loc(".town-discovery").isVisible());
  if(compact)assert.ok(!await loc("#runtime-notice").isVisible());
  else{
    assert.match(await loc("#runtime-message").innerText(),/今晚整理失败/);
    await click("#folio-saves");await loc("#settings-saves").waitFor();
    assert.ok(!await loc("#cache-status").isVisible());
    await esc();await review.waitFor();
  }
  await expectNavigation(p,{records:true,power:true});
  await shot("review");
  await click("[data-leaf=scrapbook]");
  await loc(".scrap-ask").first().click();
  await loc("#talk-subject").waitFor();
  assert.ok(!await hint.isVisible());
  await shot("back");
  const note=await review.locator("..").boundingBox(),composer=await loc("#scene-composer").boundingBox();
  assert.ok(note.x+note.width<=composer.x||note.y+note.height<=composer.y,"review overlaps composer");
  await review.getByText("继续观察").click();
  await loc(".town-discovery-power").waitFor();
  if(!compact){
    await click("#fold-chat");await shot("next");
    await click("[data-leaf=town]");await p.keyboard.press("e");
    await loc("#player[data-page=diary]").waitFor();
    const supplement=loc("#diary-retry"),confirm=loc("#diary-confirm"),notice=loc(".diary-lines .inline-notice");
    const originalPage=await loc("#diary").innerText();
    assert.equal(counts.diary,4);assert.equal(counts.supplement,0);
    await supplement.click();await confirm.waitFor();
    await sleep(1250); // More than two normal 500 ms shell refreshes.
    assert.ok(await confirm.isVisible());
    assert.match(await notice.innerText(),/可能计费/);
    assert.equal(await supplement.innerText(),"取消");
    await supplement.click();
    assert.ok(!await confirm.isVisible());
    await supplement.click();await confirm.waitFor();
    await click("[data-leaf=archive]");await loc("#player[data-page=archive]").waitFor();
    await click("[data-leaf=diary]");await loc("#player[data-page=diary]").waitFor();
    assert.ok(!await confirm.isVisible());
    assert.equal(await loc("#diary").innerText(),originalPage);
    assert.equal(counts.supplement,0,"Opening, waiting, cancelling and leaving must not send a request");
    await supplement.click();await confirm.waitFor();await sleep(1250);
    assert.equal(counts.supplement,0);
    await confirm.click();
    await loc("#diary").filter({hasText:"今晚先写到这儿。"}).waitFor();
    assert.equal(counts.supplement,1);assert.equal(counts.diary,4);
    assert.ok(!await confirm.isVisible()&&!await supplement.isVisible());
    await click("[data-leaf=archive]");await p.keyboard.press("e");
    await loc("#panel[open]").waitFor();
    assert.ok(await loc("#panel [data-power]:not([data-locked]):visible").count()>0);
  }
  assert.ok(!await hint.isVisible());
  assert.equal(counts.probe,1);
});

run("load",async({app,p,loc,click,esc,service})=>{
  await openGame(app,{meeting:true,connected:true,service,meter:false});
  await firstLine(loc,"你好");
  await loc(".narrator-hint").waitFor();
  const before=performance.now();
  await using manual=await temporary();
  const dir=manual.path;
  const save=await exported(app,dir);
  await restore(app,save,dir);await esc();
  await loc("#wind-time").waitFor();
  assert.ok(performance.now()-before<13000);
  assert.equal(await loc(".narrator-hint").textContent(),"");
  assert.equal(await loc("#player[data-first-meeting]").count(),0);
  await expectNavigation(p,{records:true});
  assert.deepEqual(await loc("#speed option").evaluateAll(options=>options.map(o=>o.value)),["1","6","12","24"]);
  assert.equal(await loc("#advance-hour,#advance-day,#speed-value,#try-story-scene").count(),0);
  // Corrupt the exact live export, then require both refusal and continued access.
  const snapshot=readManualSave(save);
  snapshot.world.attributes["life.environment"].survey="unregistered";
  await restore(app,writeManualSave(snapshot),dir,{reject:true});await esc();
  await loc("#wind-time").waitFor();
  await expectNavigation(p,{records:true});
  await click("[data-leaf=archive]");await loc("#player[data-page=archive]").waitFor();
});

run("console",async({app,p,loc,click,shot,service})=>{
  await openGame(app,{meeting:true,connected:true,service,meter:false});
  await firstLine(loc,"你好");
  await loc("#wind-time").waitFor();
  await settings(p,"general");
  await loc("#transparent-mode").check();
  const panel=loc("#live-console");
  await panel.waitFor();
  await openComposer(p);
  await loc("#words").fill("今天过得怎么样？");await loc("#words").press("Enter");
  const row=kind=>panel.locator('details[data-kind="'+kind+'"]').first();
  await panel.locator('details[data-kind="发出"]').filter({hasText:"今天过得怎么样"}).first().waitFor();
  await row("收到").waitFor();
  await panel.locator('details[data-kind="变化"]').filter({hasText:"说「"}).first().waitFor();
  await shot("stream");
  const reply=panel.locator('details[data-kind="收到"]').filter({hasText:"先别说话"}).first();
  await reply.locator("summary").click();
  await reply.locator("pre").waitFor();
  await shot("detail");
  await panel.locator("select").selectOption("变化");
  assert.ok(!await row("发出").isVisible());
  await panel.getByText("清空",{exact:true}).click();
  assert.equal(await panel.locator("details").count(),0);
  await panel.getByText("收起",{exact:true}).click();
  await settings(p,"general");await loc("#transparent-mode").uncheck();
  assert.ok(!await panel.isVisible());
});

run("school",async({app,p,loc,click,shot,service,counts})=>{
  const box=loc("#pair-online"),state=loc("#school-state");
  const enabled=async yes=>{
    await state.filter({hasText:yes?"已连接":"未连接"}).waitFor();
    assert.equal(await box.count(),0);
  };
  await click("#town-start");
  await loc("#ordinary-effort").selectOption("max");
  for(const preset of ["openai","deepseek","kimi","custom"]){
    await loc("#ordinary-provider").selectOption(preset);
    assert.equal(await loc("#ordinary-effort").inputValue(),"max");
    for(const id of ["ordinary","task-express"])
      assert.deepEqual(await loc("#"+id+"-effort option:enabled").evaluateAll(items=>items.map(o=>o.value)),
        ["default","low","medium","high","xhigh","max"]);
  }
  await loc("#ordinary-base").fill(service.url);await loc("#ordinary-model").fill(service.model);
  assert.equal(await box.count(),0);
  await loc("#ordinary-effort").selectOption("medium");
  assert.equal(counts.probe,0);await shot("entry");await click("#ordinary-connect");
  await evening(loc);
  await firstLine(loc,"你好");
  await loc("#wind-time").waitFor();await settings(p,"models");
  await enabled(true);await shot("active");
  assert.equal(counts.probe,1,"one shared binding");
  await settings(p,"general");await click("#advance-morning");
  await loc("#settings-note").filter({hasText:"已到 07:00"}).waitFor();
  await click("#advance-evening");
  await loc("#settings-note").filter({hasText:"已到 18:00"}).waitFor({timeout:25000});
  await settings(p,"models");
  await click("#school-usage summary");await loc("#school-date").filter({hasText:"2026-12-07"}).waitFor();
  const rows=await loc("#school-usage tbody tr").evaluateAll(tr=>tr.map(r=>Array.from(r.cells,c=>c.textContent)));
  // The actual clock here advances between trusted clicks. Compare against the
  // realized day, not a different test's minute-aligned sequence of encounters.
  const engine=town.restore(readRuntimeCache(await checkpoint(p)).snapshot);
  const decisions=mindLog(engine).filter(e=>e.at>=Date.UTC(2026,11,7)&&e.kind==="turn"&&e.cue.scene==="peer"&&e.result);
  const tokens=await p.evaluate(()=>JSON.parse(localStorage.getItem("shoujo.model.tokens.v1")));
  assert.ok(decisions.length>=2&&counts.activity>=decisions.length);
  const completed=Object.values(counts).reduce((a,b)=>a+b,0);
  assert.deepEqual(tokens,{input:completed*12,output:completed*3});
  assert.match(await loc("#mc-tokens").innerText(),/累计输入.*输出/);
  const names={lead:"朝仓澪",chinatsu:"藤原千夏",rina:"水野莉奈",shiori:"小林诗织"};
  assert.deepEqual(rows,Object.entries(names).map(([id,name])=>[name,String(decisions.filter(e=>e.actor===id).length)]));
  console.log("Monday",rows,"tokens",tokens);
  await loc("#school-usage").evaluate(el=>el.scrollIntoView({block:"center"}));await shot("counts");
  assert.equal(await loc("#school-ledger,#school-budget").count(),0);
  await click("#ordinary-off");await enabled(false);
  assert.equal(await loc("#ordinary-effort").inputValue(),"medium");
  await loc("#ordinary-effort").selectOption("xhigh");
  await click("#ordinary-connect");await loc("#ordinary-off:enabled").waitFor();await enabled(true);
  assert.equal(counts.probe,2);
  await using manual=await temporary();
  const dir=manual.path;
  const save=await exported(app,dir),before={...counts};
  await restore(app,save,dir);await settings(p,"models");
  await enabled(false);assert.match(await state.innerText(),/本局曾开启/);
  assert.deepEqual(counts,before);
  await p.reload({waitUntil:"domcontentloaded"});
  await loc("#town-start[data-ready]:enabled").waitFor();
  await click("#entry-change");assert.equal(await box.count(),0);
  assert.equal(await loc("#ordinary-effort").inputValue(),"xhigh");
  await click("#entry-back");
  assert.deepEqual(counts,before);
});

const selected=values.only?.split(",")??[...cases.keys()];
for(const name of selected)assert.ok(cases.has(name),"Unknown scenario: "+name);
assert.equal(selected.length,new Set(selected).size,"Duplicate scenarios");
await mkdir(out,{recursive:true});
const failures=[],results=[];
for(const name of selected){
  try{
    const {counts,exit}=await scenario(name,cases.get(name));
    results.push({name,status:"pass",counts,exit});
    console.log(name,counts);
  }catch(error){
    results.push({name,status:"failed"});
    failures.push(error);console.error(name,error);
  }
}
await writeFile(join(out,"report.json"),JSON.stringify({selected,results},null,2)+"\n");
if(failures.length)throw new AggregateError(failures,"First-week verification failed");
