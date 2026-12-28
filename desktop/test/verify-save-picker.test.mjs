import {test} from "node:test";
import assert from "node:assert/strict";
import {join,basename,dirname} from "node:path";
import {mkdir,readdir,writeFile,link} from "node:fs/promises";
import {temporary} from "../storage.mjs";
import {observeNativeExport} from "../verify/manual-json-observation.mjs";
import {verifySaveProbe} from "../verify/dpi.mjs";
import {fixture} from "../verify/game.mjs";

const official="少女计划-朝仓澪存档.json";
test("each native export has a fresh private target and must parse as a current save",async()=>{
  await using job=await temporary();
  const seen=new Set(),manual=fixture(1).data;
  const observe=write=>observeNativeExport({evaluate:async()=>"saved"},job.path,async file=>{
    const dir=dirname(file);
    assert.equal(dirname(dir),job.path);assert.match(basename(dir),/^native-save-[a-z0-9]+$/i);
    assert.equal(basename(file),official);
    assert.equal(seen.has(dir),false);seen.add(dir);
    assert.deepEqual(await readdir(dir),[]);
    await write(file);
  });
  assert.equal(await observe(path=>writeFile(path,manual,{flag:"wx"})),manual);
  await assert.rejects(observe(async path=>{
    await writeFile(path,"invalid");
    await writeFile(path+".json",manual);
    await writeFile(join(dirname(path),"private.json"),"private");
  }),e=>{
    const diagnostic=e.nativeDiagnostic;
    assert.ok(diagnostic.parseErrorType);
    assert.equal(diagnostic.rendererSaveStatus,"saved");
    assert.equal(diagnostic.expectedFile.bytes,7);
    assert.equal(diagnostic.possibleDoubleExtension.bytes,Buffer.byteLength(manual));
    assert.ok(!JSON.stringify(diagnostic).includes("private.json"));
    return true;
  });
  const other=join(job.path,"existing.json");
  await writeFile(other,manual);
  for(const create of [path=>mkdir(path),path=>link(other,path)])
    await assert.rejects(observe(create),e=>e.nativeDiagnostic.expectedFile.regular===false);
});
test("native cancellation needs visible controls inside the dialog, a timely renderer notice and an enabled export action",async()=>{
  const visible={buttonsVisible:true,monitor:[0,0,800,600],dialog:[20,20,650,500],save:[420,400,480,430],cancel:[495,400,550,430]};
  function check({notice="已取消。",enabled=true,budget=1300,...change}={}){
    const page={locator:selector=>{
      if(selector==="#save-file")return {isEnabled:async()=>enabled};
      assert.equal(selector,"#settings-note");
      return {filter:({hasText})=>({waitFor:async({timeout})=>{
        assert.equal(timeout,budget);assert.match(notice,hasText);
      }})};
    }};
    return verifySaveProbe(page,{...visible,...change},budget);
  }
  assert.deepEqual(await check(),{...visible,cancelled:true});
  for(const bad of [{buttonsVisible:false},{save:null},{cancel:[660,300,690,330]},{monitor:[0,0,400,500]},
    {notice:"已导出这一刻的存档。"},{enabled:false},{budget:0}])await assert.rejects(check(bad));
});
