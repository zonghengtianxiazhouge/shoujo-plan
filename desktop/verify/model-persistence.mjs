import assert from "node:assert/strict";
import {createServer} from "node:http";
import {randomUUID} from "node:crypto";
import {access,readFile} from "node:fs/promises";
import {join} from "node:path";
import {setTimeout as sleep} from "node:timers/promises";
import {checkpoint,history,openComposer,settings} from "../../tools/frontend-browser.mjs";
import {interactionMock} from "../../src/model/interaction-mock.ts";
import {openGame,restore,requireScene,waitForSubmission} from "./game.mjs";
import {exportedNative} from "./manual-json-observation.mjs";
import {launch,normalExit,requireCleanExit} from "./process.mjs";

// Packaged Windows, real DPAPI; the local process uses an isolated test
// profile and fixture credentials. No public provider endpoints are contacted.
export async function verifyModelPersistence(app,tmp,profile,mark){
  const keys={root:"fixture-"+randomUUID(),express:"fixture-"+randomUUID(),wish:"fixture-"+randomUUID(),changed:"fixture-"+randomUUID()};
  const models={root:"persistence-root",express:"persistence-express",wish:"persistence-wish",changed:"persistence-changed"};
  const counters={root:0,express:0,wish:0,changed:0,unexpected:0};
  const echoInputs=[];
  let probes=0;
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
        probes++;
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
    assert.ok(!await p.locator("#ordinary-remember").isChecked());
    assert.deepEqual(counters,{root:0,express:0,wish:0,changed:0,unexpected:0});
    await expand(p,"ordinary-endpoint");
    await p.locator("#ordinary-base").fill(base);
    await p.locator("#ordinary-model").fill(models.root);
    await p.locator("#ordinary-key").fill(keys.root);
    await p.locator("#ordinary-remember").check();
    // The actual seven-switch form replaces the retired per-actor policy UI.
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
    await p.locator("#task-express-base").fill(base);
    await p.locator("#task-express-model").fill(models.express);
    await p.locator("#task-express-key").fill(keys.express);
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
    await p.locator("#wish-base").fill(wishBase);
    await p.locator("#wish-model").fill(models.wish);
    await p.locator("#wish-key").fill(keys.wish);
    await p.locator("#wish-remember").check();
    await mark("remember-wish-through-real-settings");
    await connected(app,"wish",wishBase);
    assert.equal(probes,3,"No duplicate validation after first remember");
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
    await mark("editing-and-connecting-does-not-overwrite-saved-profile");
    await settings(p,"models");
    await p.locator("#ordinary-off").click();
    await p.locator("#ordinary-status").filter({hasText:"离线示例"}).waitFor();
    await p.locator("#ordinary-base").fill(changedBase);
    await p.locator("#ordinary-model").fill(models.changed);
    await p.locator("#ordinary-key").fill(keys.changed);
    const expressKey=p.locator("#task-express-key");
    await expressKey.evaluate(el=>{for(let d=el.closest("details");d;d=d.parentElement?.closest("details"))d.open=true;});
    await expressKey.fill(keys.express);
    assert.ok(!await p.locator("#ordinary-remember").isChecked());
    await p.locator("#ordinary-connect").click();
    await enabled(p,"ordinary");
    assert.ok(oldOrdinary.equals(await readFile(rootFile)) && oldestWish.equals(await readFile(wishFile)),
      "Connecting amended settings without a fresh opt-in must not overwrite either encrypted file");
    const previous={...counters}, beforeReconnectProbes=probes;
    const close=requireCleanExit(await normalExit(app));
    await app.close();
    await mark("relaunch-same-isolated-profile-no-network");
    next=await launch("electron",app.options,profile);
    const w=next.page;
    await w.locator("#town-start:enabled").waitFor({timeout:60_000});
    await sleep(300);
    assert.deepEqual(counters,previous,"Starting the desktop must not call a provider");
    await w.locator("#town-start").click();
    await w.locator(".entry-sheet").waitFor();
    assert.equal(await w.locator("#ordinary-base").inputValue(),base);
    assert.equal(await w.locator("#task-express-model").inputValue(),models.express);
    assert.equal(await w.locator("#task-daily-provider").inputValue(),"use:express");
    assert.equal(await w.locator("#task-daily-model").inputValue(),models.express);
    assert.equal(await w.locator("#task-daily-effort").inputValue(),"low");
    assert.equal(await w.locator("#ordinary-key").inputValue(),"");
    assert.equal(await w.locator("#task-express-key").inputValue(),"");
    assert.deepEqual(counters,previous,"Opening multi-service settings must not call a provider");
    await w.locator("#ordinary-connect").click();
    await w.locator("#page-heading").waitFor();
    assert.equal(probes,beforeReconnectProbes+2,"Only the two ordinary routes should be verified");
    assert.equal(counters.wish,previous.wish);
    await requireScene(w);await mark("reopened-in-scene");
    await selectModels(w);
    await w.locator("#ordinary-remember-note").filter({hasText:"已在本机记住"}).waitFor();
    assert.equal(await w.locator("#ordinary-base").inputValue(),base);
    assert.equal(await w.locator("#wish-base").inputValue(),wishBase);
    assert.equal(await w.locator("#ordinary-protocol").inputValue(),"chat");
    assert.equal(await w.locator("#task-express-model").inputValue(),models.express);
    assert.equal(await w.locator("#task-express-effort").inputValue(),"low");
    assert.equal(await w.locator("#ordinary-key").inputValue(),"");
    assert.equal(await w.locator("#wish-key").inputValue(),"");
    assert.equal(await w.locator("#task-express-key").inputValue(),"");
    const afterTitle={...counters};
    await mark("manual-restore-preserves-profiles-without-network");
    await restore(next,savedGame,tmp);
    await requireScene(w);await mark("restored-in-scene");
    await selectModels(w);
    await w.locator("#ordinary-remember-note").filter({hasText:"已在本机记住"}).waitFor();
    assert.deepEqual(counters,afterTitle,"Loading the game must not call a provider");
    await mark("explicit-reconnect-with-empty-password-fields");
    await connected(next,"ordinary",base);
    await expand(w,"mc-advanced");await expand(w,"task-oracle-group");await expand(w,"wish-options");
    await connected(next,"wish",wishBase);
    assert.equal(probes,beforeReconnectProbes+5,"Reconnect validates each shared route only once");
    assert.ok(counters.root>previous.root && counters.express>previous.express && counters.wish>previous.wish && counters.unexpected===0);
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
      firstConnectionAndRelaunchBlockEcho:echoInputs.length===2,noOverwriteWithoutNewOptIn:true,probes,counters};
  }finally{await next?.close();await new Promise(resolve=>server.close(resolve));}
}
