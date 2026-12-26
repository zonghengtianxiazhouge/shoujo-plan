// Run from the repository root against a packaged Windows client. No external service or player profile.
import assert from "node:assert/strict";
import {mkdir} from "node:fs/promises";
import {createServer} from "node:http";
import {temporary} from "../storage.mjs";
import {resolve} from "node:path";
import {launch,normalExit,requireCleanExit} from "./process.mjs";
import {openGame,exported,restore,expectNavigation} from "./game.mjs";
import {walkTitle} from "./title-walk.mjs";
import {checkpoint,settings} from "../../tools/frontend-browser.mjs";
import {officialTown} from "../../src/app/town-session.ts";
import {meetingPrompt} from "../../src/content/town/first-contact.ts";
import {log as mindLog} from "../../src/interaction/mind/types.ts";
import {interactionView} from "../../src/interaction/state.ts";
import {readRuntimeCache,writeManualSave} from "../../src/storage/schemas.ts";

const exe=resolve(process.env.SHOUJO_VERIFY_EXE??"desktop/release/win-unpacked/少女计划.exe");
const town=officialTown(),original="喂，能听见我说话吗？",draft="那我再说一句。";
const screenshots=process.argv.includes("--screenshots");
const out="dist/first-week";
if(screenshots)await mkdir(out,{recursive:true});
async function run(name,exercise){
  const counts={probe:0,voice:0,judge:0,diary:0,activity:0},errors=[];
  const server=createServer(async(req,res)=>{
    try{
      assert.ok(!req.headers.authorization);
      let raw="";for await(const chunk of req)raw+=chunk;
      const {messages}=JSON.parse(raw),last=messages.at(-1).content;
      const data=last.startsWith("返回 {")?null:JSON.parse(last);
      let reply;
      if(!data){
        counts.probe++;
        if(service.unavailable){res.writeHead(503);res.end();return;}
        reply={ok:true};
      }
      else if(data.incoming_messages){
        counts.voice++;
        reply=(name==="retry"||name==="edit")&&counts.voice===1?{wrong:true}:{mind:"？",say:name==="edit"?"":"你能不能先别说话了？",
          ...messages[0].content.endsWith(meetingPrompt)?{next:"end"}:{}};
      }else if(data.actor&&data.date){
        // Both a failed overnight review and a normal diary must leave the recap usable.
        counts.diary++;reply=name==="day"?{wrong:true}:{diary:"写到这里。",memory_cards:[],friend_updates:[],
          mood_and_concerns:{drop_moods:[],keep_concerns:[]},growth_clues:[]};
      }else if(data.new_evidence_ids){counts.judge++;reply={changes:[]};}
      else{
        assert.ok(data.现场&&data.缘由);counts.activity++;
        reply=name==="school"&&data.对面?{mind:"嗯。",say:"嗯。",do:{beat:"open"}}:{mind:"嗯。",say:""};
      }
      res.setHeader("Content-Type","application/json");
      res.end(JSON.stringify({choices:[{finish_reason:"stop",message:{role:"assistant",content:JSON.stringify(reply)}}]}));
    }catch(e){errors.push(e.message);res.writeHead(400);res.end();}
  });
  await using job=await temporary("first-week-");
  const profile=job.path;
  await new Promise(r=>server.listen(0,"127.0.0.1",r));
  const service={url:"http://127.0.0.1:"+server.address().port+"/v1",model:"first-week"};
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
    await exercise({app,p,loc,click,esc,shot,turns,service,counts});
    assert.deepEqual(errors,[]);
    requireCleanExit(await normalExit(app));
  }catch(e){await shot("error").catch(()=>{});throw e;}
  finally{console.log(name,counts);server.close();await app.close();}
}

async function failFirst({app,loc,click,shot,service,turns},writeDraft){
  await openGame(app,{meeting:true,connected:true,service,meter:false});
  await loc("canvas[data-life-ready]").first().waitFor({timeout:25000});
  await loc("#words").fill(original);await loc("#words").press("Enter");await click(".slip-send");
  if(writeDraft)await loc("#words").fill(draft);
  await loc("#failed-line").waitFor();
  assert.equal(await loc(".original-line").textContent(),original);
  assert.ok(await loc("#player[data-first-meeting]").count());
  assert.ok(!await loc("#runtime-notice").isVisible());
  const failed=await turns();
  assert.equal(failed.length,1);assert.equal(failed[0].receipt,null);
  await shot("failed");
  return failed[0].id;
}

await run("retry",async ctx=>{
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

await run("edit",async ctx=>{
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

await run("rules",async({p,loc,click,shot,counts,service,esc})=>{
  const select=(id,value)=>loc("#mc-"+id).selectOption(value);
  const connect=()=>click("#ordinary-connect");
  const budget=async()=>{
    if(!await loc("#mc-policy").isVisible())await click("#mc-advanced > summary");
    await click("#mc-policy");
  };
  const pending=async()=>{
    await budget();await select("kind","all");await loc("#mc-f-cap").fill("0");
    await click("#mc-usage");await click("#mc-connect");await connect();
    await loc("#mc-pending").waitFor();
  };
  await click("#town-start");
  await loc("#ordinary-provider").selectOption("custom");
  await loc("#ordinary-base").fill(service.url);await loc("#ordinary-model").fill(service.model);
  await budget();await click("#mc-presets > summary");
  await loc("#mc-import").setInputFiles({name:"draft.json",mimeType:"application/json",
    buffer:Buffer.from(JSON.stringify({version:1,rules:{all:{cap:0}}}))});
  await loc("#mc-confirm").waitFor();await click("#mc-connect");await connect();
  assert.equal(counts.probe,0);assert.ok(!await loc("#mc-save").isVisible());
  await click("#mc-edit");await loc("#mc-accept").waitFor();await click("#mc-cancel");
  await pending();await shot("pending");
  await click("#mc-edit");assert.equal(await loc("#mc-f-cap").inputValue(),"0");
  await click("#entry-back");await click("#town-start");
  await loc("#mc-pending").waitFor();assert.equal(counts.probe,0);
  await click("#mc-save");assert.match(await loc("#mc-status").innerText(),/已应用，未联网/);await connect();
  const blocked=loc("#ordinary-status[data-error]");
  await blocked.waitFor();assert.match(await blocked.innerText(),/单价未知/);
  await budget();
  await loc("#mc-rate").locator("..").locator("summary").click();
  await loc("#mc-f-prices").fill("1 1 1 1");await click("#mc-apply");await click("#mc-connect");
  await connect();await blocked.waitFor();assert.match(await blocked.innerText(),/预算不足/);
  assert.equal(counts.probe,0);
  await budget();await click("#mc-reset");
  await select("kind","express");await select("f-enabled","false");await click("#mc-apply");
  await click("#mc-connect");await connect();await loc("#mc-editor").waitFor();
  assert.equal(await loc("#mc-actor").inputValue(),"lead");assert.equal(counts.probe,0);
  await select("actor","all");await select("f-enabled","true");await click("#mc-apply");
  await select("actor","lead");
  await select("f-enabled","false");await click("#mc-apply");await click("#mc-connect");
  await connect();await loc("#mc-editor").waitFor();
  assert.equal(await loc("#mc-actor").inputValue(),"lead");
  assert.equal(await loc("#mc-f-enabled").inputValue(),"false");
  assert.match(await loc("#mc-note").innerText(),/初遇/);
  assert.equal(await loc(".evening-page").count(),0);assert.equal(counts.probe,0);
  await shot("express");
  await select("f-enabled","true");await click("#mc-apply");
  await pending();await click("#mc-drop");assert.equal(counts.probe,0);
  await loc("#ordinary-remember").check();await connect();
  await loc(".evening-page").waitFor();assert.equal(counts.probe,1);
  // Reload before the first screen writes a progress record. A remembered route cannot bypass a draft.
  await p.reload({waitUntil:"domcontentloaded"});
  await loc("#town-start[data-ready]:enabled").waitFor();
  await walkTitle(p,{counts,shot});
  await click("#entry-change");await budget();await loc("#mc-f-cap").fill("0");
  await click("#entry-back");
  await walkTitle(p,{counts});
  await click("#town-start");await loc("#mc-pending").waitFor();
  assert.equal(counts.probe,1);
  await click("#mc-drop");await click("#entry-back");await click("#town-start");
  for(let i=1;i<=5;i++)await click('.evening-page[data-screen="'+i+'"]');
  await loc("#words").waitFor();assert.equal(counts.probe,2);
  await click(".opening-model");await click("#ordinary-off");
  await loc("#ordinary-connect:enabled").waitFor();
  await pending();assert.equal(counts.probe,2);
  await click("#mc-drop");await budget();await select("kind","express");await select("actor","lead");
  await select("f-enabled","false");await click("#mc-apply");await click("#mc-connect");
  await connect();await loc("#mc-editor").waitFor();assert.equal(counts.probe,2);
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
  // The old checkpoint has no first line at all. Resume without a second lock.
  await expectNavigation(p,{records:true});
  await click("#place-map");await loc("#player[data-page=town]").waitFor();
});

for(const compact of [false,true])await run(compact?"compact":"day",async({app,p,loc,click,shot,esc,service,counts})=>{
  if(compact)await p.setViewportSize({width:800,height:500});
  await openGame(app,{meeting:true,connected:true,service,meter:false});
  await loc("canvas[data-life-ready]").first().waitFor({timeout:25000});
  await loc("#words").fill("你好");await loc("#words").press("Enter");await click(".slip-send");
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
    await click("[data-leaf=archive]");await p.keyboard.press("e");
    await loc("#panel[open]").waitFor();
    assert.ok(await loc("#panel [data-power]:not([data-locked]):visible").count()>0);
  }
  assert.ok(!await hint.isVisible());
  assert.equal(counts.probe,1);
});

await run("load",async({app,p,loc,click,esc,service})=>{
  await openGame(app,{meeting:true,connected:true,service,meter:false});
  await loc("canvas[data-life-ready]").first().waitFor({timeout:25000});
  await loc("#words").fill("你好");await loc("#words").press("Enter");await click(".slip-send");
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
  // A pre-introduction manual save has no timeline origin or conversation.
  await restore(app,writeManualSave(town.start().snapshot()),dir);await esc();
  await loc("#wind-time").waitFor();
  await expectNavigation(p,{records:true});
  await click("[data-leaf=archive]");await loc("#player[data-page=archive]").waitFor();
});

await run("school",async({app,p,loc,click,shot,service,counts})=>{
  const box=loc("#pair-online"),state=loc("#school-state");
  const enabled=async yes=>{
    await state.filter({hasText:yes?"本次已开":"本次未开"}).waitFor();
    assert.equal(await box.isChecked(),yes);
  };
  await click("#town-start");
  await loc("#ordinary-provider").selectOption("custom");
  await loc("#ordinary-base").fill(service.url);await loc("#ordinary-model").fill(service.model);
  assert.ok(!await box.isChecked());
  await loc("#ordinary-remember").check();await box.check();await loc("#entry-school-cost").waitFor();
  assert.equal(counts.probe,0);await shot("entry");await click("#ordinary-connect");
  for(let i=1;i<=5;i++)await click('.evening-page[data-screen="'+i+'"]');
  await loc("canvas[data-life-ready]").first().waitFor({timeout:25000});
  await loc("#words").fill("你好");await loc("#words").press("Enter");await click(".slip-send");
  await loc("#wind-time").waitFor();await settings(p,"models");
  await enabled(true);await shot("active");await click("#pair-online");await enabled(false);
  assert.match(await state.innerText(),/本局曾开启/);
  await click("#pair-online");await enabled(true);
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
  const ledger=await p.evaluate(()=>JSON.parse(localStorage.getItem("shoujo.model.ledger.v1")).rows);
  const requests=ledger.filter(r=>r.day==="2026-12-07"&&r.kind==="social"&&!r.probe);
  assert.ok(decisions.length>=2&&requests.length>=2);
  assert.equal(ledger.length,Object.values(counts).reduce((a,b)=>a+b,0));
  const names={lead:"澪",chinatsu:"千夏",rina:"莉奈",shiori:"诗织"};
  assert.deepEqual(rows,Object.entries(names).map(([id,name])=>[name,
    String(decisions.filter(e=>e.actor===id).length),String(requests.filter(r=>r.actor===id).length)]));
  console.log("Monday",rows,"requests",ledger.map(r=>r.probe?"probe":r.actor+":"+r.kind));
  await loc("#school-usage").evaluate(el=>el.scrollIntoView({block:"center"}));await shot("counts");
  await click("#school-budget");await loc("#mc-editor").waitFor();await click("#mc-connect");
  await click("#ordinary-off");await enabled(false);
  await click("#ordinary-connect");await loc("#ordinary-off:enabled").waitFor();await enabled(false);
  assert.equal(counts.probe,2);
  await using manual=await temporary();
  const dir=manual.path;
  const save=await exported(app,dir),before={...counts};
  await restore(app,save,dir);await settings(p,"models");
  await enabled(false);assert.match(await state.innerText(),/本局曾开启/);
  assert.deepEqual(counts,before);
  await p.reload({waitUntil:"domcontentloaded"});
  await loc("#town-start[data-ready]:enabled").waitFor();
  assert.match(await loc("#entry-change").innerText(),/同学生活未开/);
  await click("#entry-change");assert.ok(!await box.isChecked());
  await loc("#entry-enrolled").waitFor();await click("#entry-back");
  assert.deepEqual(counts,before);
});
