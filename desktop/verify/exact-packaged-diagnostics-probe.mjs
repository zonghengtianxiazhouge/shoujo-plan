import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomUUID, createHash } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { dirname, join, basename } from "node:path";
import { go, settings, history, checkpoint } from "../../tools/frontend-browser.mjs";
import { interactionMock } from "../../src/model/interaction-mock.ts";
import { launch, requireCleanExit, normalExit } from "./process.mjs";
import { openGame } from "./game.mjs";
import { ownedDialog } from "./native-ui.mjs";

assert.equal(process.platform,"win32");
assert.equal(process.env.GITHUB_ACTIONS,"true");
assert.equal(process.env.RUNNER_ENVIRONMENT,"github-hosted");
const exe=process.env.SHOUJO_DIAGNOSTICS_PROBE_EXE;
assert.ok(exe&&basename(exe)==="少女计划.exe","Missing exact extracted player");
const temp=await mkdtemp(join(process.env.RUNNER_TEMP,"shoujo-diagnostic-probe-"));
const credential="local-fixture-only-"+randomUUID(), originalPlayerLine="我还想和你分享一件事。";
const visible="这次我听到了。", fence=String.fromCharCode(96).repeat(3);
const wireReply=fence+"json\n"+JSON.stringify({say:visible,refs:[]})+"\n"+fence;
const models=["fixture-understand","fixture-express"], records=new Map();
const audit={nativeConsent:false,listCount:0,probes:0,wrongAuth:0,unexpected:0,localOriginOnly:true};
const sha=s=>createHash("sha256").update(s).digest("hex");
const server=createServer(async (req,res)=>{
  try {
    res.setHeader("Content-Type","application/json");res.setHeader("Connection","close");
    if(req.headers.authorization!=="Bearer "+credential){audit.wrongAuth++;return res.writeHead(401).end("{}");}
    if(req.method==="GET"&&req.url==="/v1/models"){audit.listCount++;return res.end(JSON.stringify({data:models.map(id=>({id}))}));}
    if(req.method!=="POST"||req.url!=="/v1/chat/completions"){audit.unexpected++;return res.writeHead(404).end("{}");}
    let wire="";for await(const chunk of req){wire+=chunk;if(wire.length>300000)throw Error("Oversize request");}
    const request=JSON.parse(wire), latest=request.messages.at(-1).content;
    if(!models.includes(request.model)||wire.includes(credential))throw Error("Unexpected request model or credential in body");
    let raw;
    if(latest.startsWith("返回 {")){audit.probes++;raw='{"ok":true}';}
    else{
      const mode=request.model===models[1]?"express":"understand";
      if(records.has(mode))throw Error("Additional model call");
      const data=JSON.parse(latest);
      raw=mode==="express"?wireReply:(await interactionMock.respond({task:mode,data})).text;
      if(typeof raw!=="string")throw Error("No fixture reply");
      records.set(mode,{wire,raw,assembled:latest});
    }
    res.end(JSON.stringify({choices:[{finish_reason:"stop",message:{content:raw,reasoning_content:"not-a-player-reply-fixture-marker"}}]}));
  } catch {
    audit.unexpected++;
    res.writeHead(400).end("{}");
  }
});
await new Promise((ok,fail)=>server.once("error",fail).listen(0,"127.0.0.1",ok));
const endpoint="http://127.0.0.1:"+server.address().port+"/v1";
let game,phase="launch";
try {
  game=await launch("electron",{exe,graphics:"swiftshader",width:1330,height:950,nativeAccessibility:true},join(temp,"profile"));
  const p=game.page, id=s=>p.locator("#"+s);
  const pageErrors=[];
  p.on("pageerror",()=>pageErrors.push(true));
  await openGame(game,{meter:false});
  assert.equal(new URL(p.url()).origin,"null");
  assert.match(p.url(),/^shoujo:\/\/game\/index\.html/);
  await go(p,"observe");await p.locator('[data-mode="text"]').click();
  await id("text-view").waitFor();assert.ok(await id("life-canvas").isHidden());
  if(await id("clock-pause").getAttribute("aria-pressed")!=="true")await id("clock-pause").click();
  assert.equal(await id("clock-pause").getAttribute("aria-pressed"),"true");
  phase="configure native settings";
  await settings(p,"models");
  assert.equal(await id("model-diagnostics-enabled").isChecked(),false);
  await id("ordinary-provider").selectOption("custom");
  await id("ordinary-base").fill(endpoint);await id("ordinary-key").fill(credential);
  await ownedDialog(game,"grant",endpoint,()=>id("ordinary-fetch-models").click());
  await id("ordinary-model-list-note").filter({hasText:"找到 2 个模型"}).waitFor();
  audit.nativeConsent=true;await id("ordinary-model").fill(models[0]);
  await id("task-express-provider").evaluate(el=>{for(let d=el.closest("details");d;d=d.parentElement?.closest("details"))d.open=true;});
  await id("task-express-provider").selectOption("custom");
  await id("task-express-base").fill(endpoint);await id("task-express-model").fill(models[1]);await id("task-express-key").fill(credential);
  await id("ordinary-connect").click();
  await id("ordinary-status").filter({hasText:"真实模型已连接"}).waitFor();
  assert.equal(await id("ordinary-key").inputValue(),"");
  phase="opt in and play";
  await id("model-diagnostics-enabled").check();
  const list=id("model-diagnostics-attempt");
  assert.equal(await list.locator("option").count(),0);
  await go(p,"observe");await id("words").fill(originalPlayerLine);await id("words").press("Enter");
  await p.waitForFunction(()=>!document.querySelector("#words").value);
  await settings(p,"general");
  if(!records.has("express")){
    await id("advance-hour").click();await id("settings-note").filter({hasText:"已推进一小时"}).waitFor();
  }
  const end=Date.now()+20_000;
  while(records.size<2&&Date.now()<end)await new Promise(resolve=>setTimeout(resolve,50));
  assert.equal(records.size,2,"Did not receive actual understand and express requests through Electron");
  phase="match delivered trace to wire";
  await settings(p,"models");
  const row=list.getByRole("option",{name:/生成回复 · 1/});
  await row.waitFor({state:"attached"});
  assert.equal(await list.locator("option").count(),2);
  await list.selectOption(await row.getAttribute("value"));
  const panel=id("model-diagnostics"), field=name=>panel.locator('[data-trace-field="'+name+'"]');
  await p.waitForFunction(()=>document.querySelector('#model-diagnostics [data-trace-field="decision"]')?.textContent.includes("原样送达"));
  const sent=records.get("express");
  assert.ok(await field("request").textContent()===sent.wire,"Trace request differs from actual wire bytes");
  assert.ok(await field("response").textContent()===wireReply,"Trace changed original model output");
  assert.ok(JSON.parse(await field("assembly").textContent()).prompt===sent.assembled,"Trace assembly differs from last wire message");
  assert.equal(JSON.parse(await field("parsed").textContent()).text,visible);
  assert.match(await field("decision").textContent(),/原样送达/);
  assert.match(await field("final").textContent(),new RegExp(visible));
  const diagnosticsBody=await panel.textContent();
  assert.ok(!diagnosticsBody.includes(credential)&&!diagnosticsBody.includes("not-a-player-reply-fixture-marker"));
  const storeData=await p.evaluate(()=>JSON.stringify([Object.entries(localStorage),Object.entries(sessionStorage)]));
  assert.ok(!storeData.includes(credential)&&!(await checkpoint(p))?.includes(credential));
  phase="verify final player-visible text";
  await history(p);
  const perTurn=p.locator(".message-player").filter({hasText:originalPlayerLine}).locator(".model-trace-inline");
  await perTurn.locator("summary").first().click();
  await perTurn.locator(".model-trace-attempt").nth(1).waitFor();
  assert.equal(await perTurn.locator(".model-trace-attempt").count(),2);
  assert.equal(await p.locator(".message-mio").filter({hasText:visible}).count(),1);
  const inlineBody=await perTurn.textContent();
  assert.ok(!inlineBody.includes(credential)&&!inlineBody.includes("not-a-player-reply-fixture-marker"));
  assert.equal(audit.wrongAuth+audit.unexpected,0);
  assert.equal(pageErrors.length,0);
  phase="close real Windows game";
  const exit=requireCleanExit(await normalExit(game));
  console.log("EXACT_PACKAGED_DIAGNOSTICS_PASS "+JSON.stringify({
    artifactId:15934584929,build:"6995ad9b0bae457afdacad08aa581555f111757f",
    zipSHA256:"b2c5a4e310b6a38e5297918c5acfa485037b073a6abb9dde37905977c54983b4",
    packagedOrigin:"shoujo://game/index.html",nativeEndpointConsent:audit.nativeConsent,
    fixture:"localhost-only",probes:audit.probes,ordinaryModelCalls:records.size,
    actualRequestAndTraceSHA256:sha(sent.wire),assemblySHA256:sha(sent.assembled),
    originalReplySHA256:sha(wireReply),requestMatchesWire:true,assembledMatchesWire:true,originalReplyPreserved:true,
    programDecision:"sent-unmodified",playerVisibleReply:true,perTurnAttempts:2,secretAbsentFromUIAndStorage:true,
    reasoningBlockAbsent:true,pageErrors:0,nativeExit:exit.nodeExitCode
  }));
} catch(error) {
  console.error("PACKAGED_DIAGNOSTICS_FAILED phase="+phase+" "+String(error.message).split("\n")[0].replaceAll(credential,"[redacted]"));
  process.exitCode=1;
} finally {
  try{if(game)await game.close();}finally{await new Promise(resolve=>server.close(resolve));}
}
