import assert from "node:assert/strict";
import {createServer} from "node:http";
import {randomUUID} from "node:crypto";
import {access,readFile} from "node:fs/promises";
import {join} from "node:path";
import {setTimeout as sleep} from "node:timers/promises";
import {checkpoint,history,openComposer,settings} from "../../tools/frontend-browser.mjs";
import {interactionMock} from "../../src/model/interaction-mock.ts";
import {openGame,closeGame,requireBenchmarkProfile,restore,requireScene,waitForSubmission} from "./game.mjs";
import {exportedNative} from "./manual-json-observation.mjs";
import {launch,normalExit,requireCleanExit} from "./process.mjs";

// Packaged Windows, real DPAPI; the local process uses an isolated test
// profile and fixture credentials. No public provider endpoints are contacted.
export async function verifyModelPersistence(app,tmp,profile,mark){
  requireBenchmarkProfile(app,tmp);
  const keys={root:"fixture-"+randomUUID(),express:"fixture-"+randomUUID(),wish:"fixture-"+randomUUID(),changed:"fixture-"+randomUUID()};
  const models={root:"persistence-root",express:"persistence-express",wish:"persistence-wish",changed:"persistence-changed"};
  const counters={root:0,express:0,wish:0,changed:0,unexpected:0};
  const echoInputs=[];
  const validations=[];
  const server=createServer(async(req,res)=>{
    res.setHeader("Content-Type","application/json");
    res.setHeader("Connection","close");
    let body="";
    try {
      for await(const part of req){body+=part;if(body.length>256*1024)throw Error();}
      const parsed=JSON.parse(body);
      const slot=Object.keys(models).find(slot=>models[slot]===parsed.model);
      const route=(slot==="wish"?"/wish":slot==="changed"?"/changed":"")+"/v1/chat/completions";
      if(!slot || req.method!=="POST" || req.url!==route || req.headers.authorization!=="Bearer "+keys[slot] ||
        Object.values(keys).some(key=>body.includes(key)))throw Error();
      const input=parsed.messages.at(-1).content;
      let content;
      if(input.startsWith("返回 {")){
        validations.push(slot);
        content='{"ok":true}';
      } else if(slot==="express") {
        echoInputs.push(JSON.parse(input).incoming_messages);
        content=JSON.stringify({say:"Authorization: Bearer "+keys.express,refs:[]});
      } else content=(await interactionMock.respond({task:"understand",data:JSON.parse(input)})).text;
      counters[slot]++;
      res.end(JSON.stringify({choices:[{finish_reason:"stop",message:{role:"assistant",content}}]}));
    } catch { counters.unexpected++;res.writeHead(400).end("{}"); }
  });
  await new Promise((resolve,reject)=>server.once("error",reject).listen(0,"127.0.0.1",resolve));
  const base="http://127.0.0.1:"+server.address().port+"/v1", wishBase=base.replace("/v1","/wish/v1"),
    changedBase=base.replace("/v1","/changed/v1");
  const avoidSecrets=values=>values.every(value=>Object.values(keys).every(key=>!String(value).includes(key)));
  // Lane metadata and secrets have different lifetimes. Follow the same
  // controls on title, settings, then after the native restore.
  async function inspectFields(p,withWish){
    const expected={
      "ordinary-base":changedBase,"ordinary-model":models.changed,"ordinary-effort":"high","ordinary-key":"","task-express-model":models.express,
      "task-express-key":"","task-daily-provider":"use:express","task-daily-model":models.express,"task-daily-effort":"low"
    };
    if(withWish)Object.assign(expected,{"wish-base":wishBase,"wish-key":"","ordinary-protocol":"chat","task-express-effort":"low"});
    for(const [field,value] of Object.entries(expected)){
      const actual=await p.locator("#"+field).inputValue();
      if(field.endsWith("-key"))assert.ok(!actual,"A protected credential was displayed");
      else assert.equal(actual,value,field);
    }
  }
  async function bind(p,field,slot,url){
    for(const [part,value] of [["base",url],["model",models[slot]],["key",keys[slot]]])
      await p.locator("#"+field+"-"+part).fill(value);
  }
  function assertVerifications(from,expected){
    assert.deepEqual(validations.slice(from).sort(),expected.toSorted(),"Unexpected verification routes");
    assert.equal(counters.unexpected,0);
  }
  const rootFile=join(profile,"model-settings-v1","ordinary.bin"), wishFile=join(profile,"model-settings-v1","wish.bin");
  let next;
  async function expand(page,id){
    const details=page.locator("#"+id);
    if(!await details.evaluate(d=>d.open))await details.locator(":scope > summary").click();
  }
  const selectModels=async p=>{await settings(p,"models");await p.locator("#ordinary-local-settings").waitFor();};
  const enabled=async(p,lane)=>p.locator("#"+lane+"-status").filter({hasText:"真实模型已连接"}).waitFor();
  const connected=async(a,lane,route)=>{
    assert.equal(await a.page.locator("#"+lane+"-base").inputValue(),route);
    await a.page.locator("#"+lane+"-connect").click();
    await enabled(a.page,lane);
    await a.page.locator("#"+lane+"-remember-note").filter({hasText:"已在本机记住"}).waitFor();
  };
  const verifyEchoBlocked=async(p,message)=>{
    await settings(p,"models");
    const debug=p.locator("#model-diagnostics-enabled");
    if(await debug.count() && !await debug.isChecked()){
      await expand(p,"mc-advanced");await debug.check();
    }
    const expected=echoInputs.length+1;
    await openComposer(p);
    await p.locator("#words").fill(message);
    await p.locator("#words").press("Enter");
    await waitForSubmission(p);
    // Advancing time during an in-flight request also triggers unrelated
    // autonomous dialogue. Only advance for a genuinely queued message.
    if(await p.locator("#composer-status").textContent()==="等待澪有空"){
      assert.equal(echoInputs.length,expected-1);
      await settings(p,"general");
      await p.locator("#settings-general [id^=advance-]:enabled").first().click();
      await p.locator("#settings-note").filter({hasText:"已到"}).waitFor();
    }
    assert.equal(echoInputs.length,expected,"The real exchange did not reach the echo fixture once");
    assert.deepEqual(echoInputs[expected-1],[message],"The echo must come from this player message");
    await history(p);
    assert.ok(avoidSecrets([await p.locator("#conversation-log").textContent()]));
    await p.locator("#conversation-close").click();
    await settings(p,"models");
    if(await debug.count()){
      const panel=p.locator("#model-diagnostics"), express=p.locator("#model-diagnostics-attempt").getByRole("option",{name:/生成回复/}).first();
      await p.locator("#model-diagnostics-attempt").selectOption(await express.getAttribute("value"));
      assert.ok(avoidSecrets([await panel.textContent()]),"Credential must not appear in any diagnostic field");
      assert.match(await panel.textContent(),/未送达|无法连接/);
    }
    assert.ok(avoidSecrets([await checkpoint(p)]),"Credential must not appear in runtime checkpoint");
  };
  try{
    await openGame(app,{meter:false});
    const p=app.page;
    await requireScene(p);
    if(await p.locator("#clock-pause").getAttribute("aria-pressed")!=="true")await p.locator("#clock-pause").click();
    await selectModels(p);
    assert.equal(await p.locator("#ordinary-remember").count(),0);
    assert.deepEqual(counters,{root:0,express:0,wish:0,changed:0,unexpected:0});
    await expand(p,"ordinary-endpoint");
    await bind(p,"ordinary","root",base);
    await expand(p,"mc-advanced");await expand(p,"task-daily-group");
    const daily=p.locator("#task-daily-enabled");
    assert.ok(await daily.isChecked());
    await daily.uncheck();await p.locator("#mc-drop").click();
    assert.ok(await daily.isChecked());
    for(const enabled of [false,true]){
      await daily.setChecked(enabled);
      await p.locator("#mc-save").click();
      assert.equal(await daily.isChecked(),enabled);
      assert.match(await p.locator("#mc-status").textContent(),/已应用/);
    }
    assert.deepEqual(counters,{root:0,express:0,wish:0,changed:0,unexpected:0});
    await expand(p,"task-express-group");
    await p.locator("#task-express-provider").selectOption("custom");
    await bind(p,"task-express","express",base);
    await p.locator("#task-express-effort-override").check();
    await p.locator("#task-express-effort").selectOption("low");
    // A shared service still has two distinct task grants after DPAPI reload.
    // With the same model and effort, it costs just one probe in either form.
    await p.locator("#task-daily-provider").selectOption("use:express");
    await p.locator("#task-daily-model").fill(models.express);
    await p.locator("#task-daily-effort-override").check();
    await p.locator("#task-daily-effort").selectOption("low");
    await mark("remember-ordinary-through-real-settings");
    await connected(app,"ordinary",base);
    await expand(p,"task-oracle-group");await expand(p,"wish-options");await expand(p,"wish-endpoint");
    await bind(p,"wish","wish",wishBase);
    await mark("remember-wish-through-real-settings");
    await connected(app,"wish",wishBase);
    assertVerifications(0,["root","express","wish"]);
    assert.ok(counters.root>0 && counters.express>0 && counters.wish>0 && counters.unexpected===0);
    await mark("first-saved-connection-already-rejects-credential-echo");
    await verifyEchoBlocked(p,"我想和你分享一件事。");
    for(const file of [rootFile,wishFile]){
      const binary=await readFile(file);
      assert.ok(Object.values(keys).every(key=>!binary.includes(Buffer.from(key)) && !binary.includes(Buffer.from(key,"utf16le"))),
        "Fixture credential must not be stored unencrypted");
    }
    const cache=await checkpoint(p);
    const webStorage=await p.evaluate(()=>JSON.stringify([Object.entries(localStorage),Object.entries(sessionStorage)]));
    const savedGame=await exportedNative(app,tmp);
    assert.ok(avoidSecrets([cache,webStorage,savedGame]),"Fixture credential must not be in web storage or game saves");
    const oldOrdinary=await readFile(rootFile), oldestWish=await readFile(wishFile);
    await mark("verified-edit-updates-only-ordinary-profile");
    await settings(p,"models");
    await p.locator("#ordinary-off").click();
    await p.locator("#ordinary-status").filter({hasText:"离线示例"}).waitFor();
    await bind(p,"ordinary","changed",changedBase);
    await p.locator("#ordinary-effort").selectOption("high");
    const expressKey=p.locator("#task-express-key");
    await expressKey.evaluate(el=>{for(let d=el.closest("details");d;d=d.parentElement?.closest("details"))d.open=true;});
    assert.equal(await expressKey.inputValue(),"");
    assert.equal(await p.locator("#ordinary-remember").count(),0);
    await p.locator("#ordinary-connect").click();
    await enabled(p,"ordinary");
    assert.ok(!oldOrdinary.equals(await readFile(rootFile)) && oldestWish.equals(await readFile(wishFile)),
      "Verified edits must replace only the ordinary profile");
    assertVerifications(3,["changed","express"]);
    const previous={...counters}, beforeReconnectProbes=validations.length;
    const close=requireCleanExit(await normalExit(app));
    await closeGame(app);
    await mark("relaunch-same-isolated-profile-no-network");
    next=await launch("electron",app.options,profile);
    requireBenchmarkProfile(next,tmp);
    const w=next.page;
    await w.locator("#town-start:enabled").waitFor({timeout:60_000});
    await sleep(300);
    assert.deepEqual(counters,previous,"Starting the desktop must not call a provider");
    await w.locator("#town-start").click();
    await w.locator(".entry-sheet").waitFor();
    await inspectFields(w,false);
    assert.deepEqual(counters,previous,"Opening multi-service settings must not call a provider");
    await w.locator("#ordinary-connect").click();
    await w.locator("#page-heading").waitFor();
    assertVerifications(beforeReconnectProbes,["changed","express"]);
    assert.equal(counters.wish,previous.wish);
    await requireScene(w);await mark("reopened-in-scene");
    await selectModels(w);
    await w.locator("#ordinary-remember-note").filter({hasText:"已在本机记住"}).waitFor();
    await inspectFields(w,true);
    const afterTitle={...counters};
    await mark("manual-restore-preserves-profiles-without-network");
    await restore(next,savedGame,tmp);
    await requireScene(w);await mark("restored-in-scene");
    await selectModels(w);
    await w.locator("#ordinary-remember-note").filter({hasText:"已在本机记住"}).waitFor();
    await inspectFields(w,true);
    assert.deepEqual(counters,afterTitle,"Loading the game must not call a provider");
    await mark("explicit-reconnect-with-empty-password-fields");
    await connected(next,"ordinary",changedBase);
    await expand(w,"mc-advanced");await expand(w,"task-oracle-group");await expand(w,"wish-options");
    await connected(next,"wish",wishBase);
    assertVerifications(beforeReconnectProbes+2,["changed","express","wish"]);
    assert.ok(counters.changed>previous.changed && counters.express>previous.express && counters.wish>previous.wish && counters.unexpected===0);
    await mark("reconnected-saved-credential-rejects-echo");
    await verifyEchoBlocked(w,"我今天还有件新鲜事。");
    const repeatSave=await exportedNative(next,tmp);
    assert.ok(avoidSecrets([repeatSave]),"Credential must not appear in a save after relaunch");
    await settings(w,"models");
    await w.locator("#ordinary-forget").click();
    await w.locator("#ordinary-status").filter({hasText:"离线示例"}).waitFor();
    await enabled(w,"wish");
    await assert.rejects(access(rootFile),{code:"ENOENT"});
    await access(wishFile);
    return {method:"packaged Windows DPAPI, two app processes with same isolated userData, loopback auth fixture",
      close,relaunchedWithoutCalls:true,manualLoadWithoutCalls:true,exactOrdinaryAndWishReuse:true,explicitTaskOverrideReused:true,
      forgettingOneLaneLeavesOtherConnected:true,encryptedFiles:true,webAndGameStorageCanaryAbsent:true,
      firstConnectionAndRelaunchBlockEcho:echoInputs.length===2,verifiedEditsPersist:true,probes:validations.length,counters,validations};
  }finally{
    try{if(next)await closeGame(next);}finally{await new Promise(resolve=>server.close(resolve));}
  }
}

// Also runnable against the staged Electron client, with a fresh test profile.
export async function verifyDisabledRoutes(p,profile,evening){
  const root=randomUUID(),other=randomUUID(),calls=[];
  const server=createServer(async(req,res)=>{
    let body="";
    for await(const part of req)body+=part;
    const {model,messages}=JSON.parse(body);
    const expected=model==="ordinary"?root:["separate","shared"].includes(model)?other:null;
    const ok=expected&&req.headers.authorization==="Bearer "+expected&&messages.at(-1).content.startsWith("返回 {");
    calls.push(ok?model:"unexpected");
    res.writeHead(ok?200:400,{"Content-Type":"application/json","Connection":"close"});
    res.end(JSON.stringify({choices:[{finish_reason:"stop",message:{role:"assistant",content:'{"ok":true}'}}]}));
  });
  await new Promise((resolve,reject)=>server.once("error",reject).listen(0,"127.0.0.1",resolve));
  const url="http://127.0.0.1:"+server.address().port+"/v1";
  const loc=id=>p.locator("#"+id),click=id=>loc(id).click();
  const open=async id=>{
    if(!await loc(id).evaluate(el=>el.open))await loc(id).locator(":scope > summary").click();
  };
  const enable=async(task,on)=>{
    await open("mc-advanced");await open("task-"+task+"-group");
    await loc("task-"+task+"-enabled").setChecked(on);
    await click("mc-save");
  };
  const bind=async(id,key,model)=>{
    await loc(id+"-provider").selectOption("custom");
    await loc(id+"-base").fill(url);await loc(id+"-model").fill(model);await loc(id+"-key").fill(key);
  };
  const file=join(profile,"model-settings-v1","ordinary.bin");
  const connect=()=>click("ordinary-connect");
  const model=loc("task-understand-model");
  try{
    await click("town-start");
    await bind("ordinary",root,"ordinary");
    await open("mc-advanced");await open("task-understand-group");
    await bind("task-understand",other,"separate");
    await open("task-daily-group");
    await loc("task-daily-provider").selectOption("use:understand");
    await loc("task-daily-model").fill("shared");
    await connect();await p.locator(".evening-page").waitFor();
    assert.deepEqual(calls.splice(0).sort(),["ordinary","separate","shared"]);
    const encrypted=await readFile(file);
    await p.reload({waitUntil:"domcontentloaded"});
    await click("town-start");await open("mc-advanced");await open("task-understand-group");
    assert.equal(await model.inputValue(),"separate");
    await model.fill("");await connect();
    await loc("ordinary-status").filter({hasText:"请为单独选择的服务填写模型 ID"}).waitFor();
    await enable("understand",false);
    await connect();
    await loc("ordinary-status").filter({hasText:"重新填写"}).waitFor();
    assert.equal(calls.length,0,"Enabled invalid routes and invalid shared services must fail before dispatch");
    await enable("daily",false);
    await connect();
    await loc("ordinary-status").filter({hasText:"整组配置未保存"}).waitFor();
    assert.deepEqual(calls.splice(0),["ordinary"]);
    assert.ok(encrypted.equals(await readFile(file)));
    await connect();
    await evening();
    await p.locator(".opening-model").click();
    await click("ordinary-off");await loc("ordinary-connect").waitFor();
    await open("mc-advanced");await open("task-understand-group");
    await model.fill("changed");await enable("understand",true);await connect();
    await loc("settings-note").filter({hasText:"重新填写"}).waitFor();
    assert.equal(calls.length,0);
    await enable("understand",false);
    await enable("growth",false);await loc("task-growth-model").fill("new-model");
    await connect();await loc("settings-note").filter({hasText:"整组配置未保存"}).waitFor();
    assert.deepEqual(calls.splice(0),["ordinary"]);
    assert.ok(encrypted.equals(await readFile(file)));
    await click("ordinary-off");await click("ordinary-restore");
    assert.equal(await model.inputValue(),"separate");
    // A valid consumer still uses the disabled owner's credential, never its model.
    await enable("daily",true);await connect();
    await loc("ordinary-status").filter({hasText:"真实模型已连接"}).waitFor();
    assert.deepEqual(calls.sort(),["ordinary","shared"]);
  }finally{await new Promise(resolve=>server.close(resolve));}
}
