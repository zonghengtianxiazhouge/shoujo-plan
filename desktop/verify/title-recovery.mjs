import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {setTimeout as sleep} from "node:timers/promises";
import {officialTown} from "../../src/app/town-session.ts";
import {TOWN_RUNTIME_KEY,TOWN_STORAGE_GENERATION} from "../../src/storage/town-format.ts";
import {readManualRecord,writeManualSave,writeRuntimeCache} from "../../src/storage/schemas.ts";
import {checkpoint} from "../../tools/frontend-browser.mjs";
import {enterTestTown,entryServer} from "../../tools/model-entry-fixture.mjs";
import {openNativeSave,requireBenchmarkProfile} from "./game.mjs";
import {exportedNative} from "./manual-json-observation.mjs";

export async function verifyTitleRecovery(app,tmp,mark){
  requireBenchmarkProfile(app,tmp);
  const p=app.page,start=p.locator("#town-start:enabled"),note=p.locator("#town-backup-status");
  const reload=()=>p.reload({waitUntil:"domcontentloaded"});
  const engine=officialTown().start(undefined,"aoniwa");
  const cache=snapshot=>writeRuntimeCache({snapshot,checkpointWallMs:Date.now()});
  const initial=cache(engine.snapshot()),obsolete=engine.snapshot();
  delete obsolete.world.attributes["town.life"].schoolEdition;
  const old=cache(obsolete),invalid=writeManualSave(obsolete),nonString={damaged:true};
  engine.advanceVirtual(17*60_000+125);
  const at=engine.nowMs,parent="life-"+randomUUID().replaceAll("-","");
  const manual=writeManualSave(engine.snapshot(),{id:parent,parent:null,forkAt:null});
  // Even a structurally current payload is unacceptable in a retired envelope.
  const previous=file=>JSON.stringify({...JSON.parse(file),version:1});
  const prior=previous(initial),priorManual=previous(manual);
  const service=await entryServer();
  try{
    await mark("prior-slots-do-not-block-a-new-town");
    await start.waitFor({timeout:90_000});
    const slots={runtime:"shoujo.town.player.runtime.v2",timeline:"shoujo.town.timelines.v2",archive:"shoujo.town.life-archives.v2"};
    await checkpoint(p,prior,slots.runtime);
    await checkpoint(p,"prior timeline",slots.timeline);
    await p.evaluate(key=>localStorage.setItem(key,"prior archive"),slots.archive);
    const preserved=async()=>{
      assert.equal(await checkpoint(p,undefined,slots.runtime),prior);
      assert.equal(await checkpoint(p,undefined,slots.timeline),"prior timeline");
      assert.equal(await p.evaluate(key=>localStorage.getItem(key),slots.archive),"prior archive");
    };
    await reload();
    await start.filter({hasText:"开始"}).waitFor();
    assert.ok((await p.locator(".town-build").innerText()).endsWith("进度 v"+TOWN_STORAGE_GENERATION));
    assert.equal(await checkpoint(p),undefined);
    await preserved();
    // Pin a real remembered loopback route before injecting faults. If a bad
    // title ever offers quick continue, a request will reach this same counter.
    await mark("remember-isolated-loopback-route");
    await enterTestTown(p,{service:{...service,remember:true}});
    await p.locator(".evening-page").waitFor();
    assert.deepEqual(service.counts,{probes:1,unexpected:0});
    const setupProbes=service.counts.probes;
    const blocked=async(source,attempts=0)=>{
      assert.equal(await p.locator(".evening-page,#page-heading,#time,#life-canvas").count(),0);
      assert.deepEqual(await checkpoint(p),source,"Recovery overwrote the original progress");
      assert.deepEqual(service.counts,{probes:setupProbes+attempts,unexpected:0});
    };
    await mark("progress-becomes-unreadable-after-title");
    await checkpoint(p,initial);await reload();
    await p.locator("#town-start[data-ready]:enabled").waitFor();
    await checkpoint(p,nonString);
    await start.click();
    await p.locator("#ordinary-status[data-error]").waitFor();
    await blocked(nonString);

    const cases={"non-string":nonString,malformed:'{"kind":',"read-failure":initial,"previous-format":prior,obsolete:old};
    for(const [name,source] of Object.entries(cases)){
      await mark("protected-title-"+name);
      await checkpoint(p,source);
      // Fail the game's first checkpoint lookup once, not the independent
      // read-back. The underlying record is valid in this case.
      if(name==="read-failure")await p.addInitScript(key=>{
        if(sessionStorage.qaReadFailure)return;
        const store=IDBObjectStore.prototype,get=store.get;
        store.get=function(k){
          if(k!==key)return get.call(this,k);
          store.get=get;
          sessionStorage.qaReadFailure="injected";
          throw new DOMException("QA read failure","UnknownError");
        };
      },TOWN_RUNTIME_KEY);
      await reload();
      await start.filter({hasText:"离线恢复"}).waitFor();
      if(name==="read-failure")assert.equal(await p.evaluate(()=>sessionStorage.qaReadFailure),"injected");
      assert.equal(await p.locator(".entry-sheet").isVisible(),false);
      await blocked(source);
      if(name==="obsolete")await p.screenshot({path:join(app.options.out,"protected-title.png")});
      await openNativeSave(app,name==="previous-format"?priorManual:invalid,tmp,()=>start.click());
      await note.filter({hasText:/无法读取这份存档.*原件已保留/}).waitFor();
      assert.equal(await start.innerText(),"离线恢复");
      await blocked(source);
    }
    await mark("current-manual-file-still-requires-verification");
    await openNativeSave(app,manual,tmp,()=>start.click());
    await note.filter({hasText:/已读取手动存档.*请手动存档/}).waitFor();
    await p.locator("#town-start[data-ready]:enabled").filter({hasText:"继续"}).waitFor();
    await blocked(old);
    const offlineProbes=service.counts.probes-setupProbes;
    service.unavailable=true;
    await start.click();
    await p.locator("#ordinary-status[data-error]").waitFor();
    assert.equal(await p.locator("#pair-online").isChecked(),false);
    await sleep(1100); // More than two normal player pulses at 1×.
    await blocked(old,1);
    const failedProbes=service.counts.probes-setupProbes;

    await mark("verified-retry-advances-only-imported-branch");
    service.unavailable=false;
    const retry=performance.now();
    await p.locator("#ordinary-connect:enabled").click();
    await p.locator("#life-canvas[data-life-ready]").waitFor({timeout:65_000});
    const first=Date.parse(await p.locator("#time").getAttribute("datetime"));
    assert.ok(first>=at&&first-at<=performance.now()-retry+100,"Time advanced before the successful retry");
    await p.waitForFunction(t=>Date.parse(document.querySelector("#time").dateTime)>t,first);
    const result=readManualRecord(await exportedNative(app,tmp),true);
    await p.locator("#cache-status").filter({hasText:"手动保存到文件"}).waitFor();
    await p.screenshot({path:join(app.options.out,"recovery-export.png")});
    assert.equal(result.timeline?.parent,parent);
    assert.equal(result.timeline.forkAt,at);
    assert.ok(result.snapshot.world.nowMs>first);
    await reload();
    await start.filter({hasText:"离线恢复"}).waitFor();
    await blocked(old,2);
    await preserved();
    return {cases:Object.keys(cases),previousSlotsPreserved:true,setupProbes,offlineProbes,failedProbes,verifiedRetries:service.counts.probes-setupProbes-failedProbes,
      originalPreserved:true,importedAtMs:at,liveAdvanceMs:result.snapshot.world.nowMs-at,branchVerified:true};
  }finally{await service.close();}
}
