import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {dirname,join} from "node:path";
import {setTimeout as sleep} from "node:timers/promises";
import {officialTown} from "../../src/app/town-session.ts";
import {TOWN_RUNTIME_KEY} from "../../src/storage/town-format.ts";
import {readManualRecord,writeManualSave,writeRuntimeCache} from "../../src/storage/schemas.ts";
import {checkpoint} from "../../tools/frontend-browser.mjs";
import {enterTestTown,entryServer} from "../../tools/model-entry-fixture.mjs";
import {openNativeSave,requireBenchmarkProfile} from "./game.mjs";
import {exportedNative} from "./manual-json-observation.mjs";


function fixtures(){
  const world=officialTown().start(undefined,"aoniwa");
  const cache=()=>writeRuntimeCache({snapshot:world.snapshot(),checkpointWallMs:Date.now()});
  const initial=cache(),nonString={damaged:true};
  world.advanceVirtual(17*60_000+125);
  const at=world.nowMs,parent="life-"+randomUUID().replaceAll("-","");
  const manual=writeManualSave(world.snapshot(),{id:parent,parent:null,forkAt:null});
  const damage=raw=>JSON.stringify({...JSON.parse(raw),data:null});
  return {at,parent,manual,initial,nonString,cases:[
    {name:"non-string",source:nonString,reject:initial},
    {name:"malformed",source:initial.slice(0,30),reject:damage(manual)},
    {name:"read-failure",source:initial,reject:initial},
    {name:"wrong-kind",source:manual,reject:initial},
    {name:"damaged-data",source:damage(cache()),reject:damage(manual)}
  ]};
}

// Make only the game's first lookup fail. Both the independent readback and
// the next title visit have to see the untouched original.
async function failLookupOnce(p){
  await p.addInitScript(key=>{
    if(sessionStorage.qaReadFailure)return;
    const prototype=IDBObjectStore.prototype,original=prototype.get;
    prototype.get=function(k){
      if(k!==key)return original.call(this,k);
      prototype.get=original;
      sessionStorage.qaReadFailure="injected";
      throw new DOMException("QA read failure","UnknownError");
    };
  },TOWN_RUNTIME_KEY);
}

export async function verifyTitleRecovery(app,tmp,mark){
  requireBenchmarkProfile(app,tmp);
  const p=app.page,start=p.locator("#town-start:enabled"),note=p.locator("#town-backup-status");
  const reload=()=>p.reload({waitUntil:"domcontentloaded"});
  const title=p.locator("#town-start[data-ready]:enabled"),error=p.locator("#ordinary-status[data-error]");
  const {initial,at,parent,manual,nonString,cases}=fixtures();
  const service=await entryServer();
  try{
    await mark("isolated-title-and-build");
    await start.filter({hasText:"开始"}).waitFor({timeout:90_000});
    const {default:asar}=await import("@electron/asar");
    const archive=join(dirname(app.options.exe),"resources","app.asar");
    const {buildLabel}=JSON.parse(asar.extractFile(archive,"package.json").toString("utf8"));
    assert.ok(typeof buildLabel==="string"&&buildLabel.length);
    assert.equal(await p.locator(".town-build").innerText(),"开发版 "+buildLabel);
    assert.equal(await checkpoint(p),undefined);
    await mark("remember-isolated-loopback-route");
    await enterTestTown(p,{service:{...service,remember:true}});
    await p.locator(".evening-page").waitFor();
    assert.deepEqual(service.counts,{probes:1,unexpected:0});
    const setupProbes=service.counts.probes;
    async function protectedState(source,attempts=0){
      assert.equal(await p.locator(".evening-page,#page-heading,#time,#life-canvas").count(),0);
      assert.deepEqual(await checkpoint(p),source,"Recovery overwrote the original progress");
      assert.deepEqual(service.counts,{probes:setupProbes+attempts,unexpected:0});
    }
    await mark("progress-becomes-unreadable-after-title");
    await checkpoint(p,initial);await reload();await title.waitFor();
    await checkpoint(p,nonString);
    await start.click();await error.waitFor();await protectedState(nonString);

    const recovery=start.filter({hasText:"离线恢复"});
    for(const {name,source,reject} of cases){
      await mark("protected-title-"+name);
      await checkpoint(p,source);
      if(name==="read-failure")await failLookupOnce(p);
      await reload();await recovery.waitFor();
      if(name==="read-failure")assert.equal(await p.evaluate(()=>sessionStorage.qaReadFailure),"injected");
      assert.equal(await p.locator(".entry-sheet").isVisible(),false);
      await protectedState(source);
      await openNativeSave(app,reject,tmp,()=>recovery.click());
      await note.filter({hasText:/无法读取这份存档.*原件已保留/}).waitFor();
      assert.equal(await start.innerText(),"离线恢复");
      await protectedState(source);
    }
    await p.screenshot({path:join(app.options.out,"protected-title.png")});
    const original=cases.at(-1).source;
    await mark("manual-import-does-not-authorize-a-session");
    await openNativeSave(app,manual,tmp,()=>recovery.click());
    await note.filter({hasText:/已读取手动存档.*请手动存档/}).waitFor();
    await title.filter({hasText:"继续"}).waitFor();
    await protectedState(original);
    const offlineProbes=service.counts.probes-setupProbes;
    service.unavailable=true;
    await start.click();await error.waitFor();
    assert.equal(await p.locator("#pair-online").isChecked(),false);
    await sleep(1100);
    await protectedState(original,1);
    const failedProbes=service.counts.probes-setupProbes;

    await mark("verified-retry-advances-only-imported-branch");
    service.unavailable=false;
    const retry=performance.now();
    await p.locator("#ordinary-connect:enabled").click();
    await p.locator("#life-canvas[data-life-ready]").waitFor({timeout:65_000});
    const first=Date.parse(await p.locator("#time").getAttribute("datetime"));
    assert.ok(first>=at&&first-at<=performance.now()-retry+100,"Time advanced before successful retry");
    await p.waitForFunction(t=>Date.parse(document.querySelector("#time").dateTime)>t,first);
    const result=readManualRecord(await exportedNative(app,tmp),true);
    await p.locator("#cache-status").filter({hasText:"手动保存到文件"}).waitFor();
    await p.screenshot({path:join(app.options.out,"recovery-export.png")});
    assert.equal(result.timeline?.parent,parent);
    assert.equal(result.timeline.forkAt,at);
    const liveAdvanceMs=result.snapshot.world.nowMs-at;
    assert.ok(liveAdvanceMs>first-at);
    await reload();await recovery.waitFor();await protectedState(original,2);
    return {cases:cases.map(c=>c.name),buildLabel,setupProbes,offlineProbes,failedProbes,
      verifiedRetries:service.counts.probes-setupProbes-failedProbes,
      originalPreserved:true,importedAtMs:at,liveAdvanceMs,branchVerified:true};
  }finally{await service.close();}
}
