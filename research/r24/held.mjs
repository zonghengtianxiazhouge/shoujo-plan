import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { authorCommit } from "./materials.mjs";

export async function heldStudy(suite,freezePath,protectedPath) {
  const pin=JSON.parse(await readFile(freezePath,"utf8"));
  assert.equal(pin.stage,"frozen");
  assert.equal(pin.authorCommit,authorCommit);
  assert.equal(pin.commit,execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),"运行代码不是入围时的固定提交");
  const gitStatus=execFileSync("git",["status","--porcelain","--","src","research/r24","research/r23/api.mjs"],{encoding:"utf8"});
  assert.equal(gitStatus.trim(),"","入围后不能改候选、材料或实验代码");
  if (protectedPath) {
    assert.ok(resolve(protectedPath).toLowerCase().startsWith((resolve("research/r24/local")+sep).toLowerCase()),
      "私有评测题只从本机忽略目录读取");
  }
  const source=protectedPath?await readFile(protectedPath,"utf8"):execFileSync("git",["show",
    authorCommit+":research/r24/author/evaluation-holdout.json"],{encoding:"utf8"});
  const raw=JSON.parse(source);
  const setup=({relation,state})=>{
    assert.ok(typeof relation==="string"&&typeof state==="string");
    return {trust:relation==="初识"?15:relation==="亲近"?91:82,ease:/低落|烦|不悦|戒备/u.test(state)?24:
      /放松|轻松|有兴致/u.test(state)?76:53,offset:60};
  };
  if(suite==="scripts"){
    assert.ok(protectedPath?raw.trajectories.length>0:raw.trajectories.length===6);
    const tracks=raw.trajectories.map(x=>({id:x.id,setup:setup(x),turns:x.turns.map(t=>{
      assert.equal(typeof t.player,"string");
      assert.ok(t.advance===undefined||t.advance==="next-virtual-day");
      return {text:t.player,advance:t.advance};
    })}));
    if(!protectedPath)assert.ok(tracks.every(t=>t.turns.length===8));
    return {pin,tracks};
  }
  if(!protectedPath)assert.equal(raw.single.length,32);
  const singles=raw.single.map(x=>({id:x.id,cluster:x.id,text:x.player,setup:setup(x)}));
  const crossed=(raw.crossed??[]).flatMap(x=>x.conditions.map((y,i)=>
    ({id:x.id+"-"+(i+1),cluster:x.id,text:x.player,setup:setup(y)})));
  if(!protectedPath)assert.equal(crossed.length,16);
  return {pin,selected:[...singles,...crossed]};
}
