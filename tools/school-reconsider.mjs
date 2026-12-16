// Verify the actual v2 refusal on an isolated branch without sending anything.
// A separate controlled choice can be verified after both receipts exist.
import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {officialTown} from "../src/app/town-session.ts";
import {readManualSave,writeManualSave} from "../src/storage/schemas.ts";
import {records,ISSUE,ANSWER} from "../src/interaction/school-days.ts";
import {portraitEdition} from "../src/interaction/school-hearing.ts";
import {interactionView} from "../src/interaction/state.ts";
import {pairView} from "../src/adapters/pair-runner.ts";
import {opportunity,materials} from "../src/interaction/pair-life.ts";
import {schoolWire} from "./school-wire.mjs";

const dir=new URL("../dist/depth-live/",import.meta.url),town=officialTown();
const read=f=>readFileSync(new URL(f+".json",dir),"utf8");
const prior=readManualSave(read("B-3")),end=readManualSave(read("B-4"));
const source=records(town.restore(end))[56];
const tape=JSON.parse(read("calls"));
const request=id=>JSON.parse(read("request-"+(1+tape.findIndex(c=>c.id===id&&c.route==="B"))));
assert.ok(!source.thought.edit&&source.thought.ignored.includes("edit"));
const e=town.restore(structuredClone(prior));
let decision,accepted;
for(const event of end.journal.slice(prior.journal.length)){
  if(event.kind!=="behavior")continue;
  e.advanceVirtual(event.atMs-e.nowMs);
  const data=structuredClone(event.payload);
  if(event.id===ISSUE&&data.id===source.id)data.version=portraitEdition;
  e.runBehavior(event.id,data);
  e.advanceVirtual(0);
  if(event.id===ANSWER&&data.id===source.id){
    accepted=records(e).at(-1);
    assert.equal(accepted.thought.edit.after,data.result.edit.after);
    const {ignored,edit,...original}=source.thought;
    const {edit:applied,...remaining}=accepted.thought;
    assert.deepEqual(remaining,original);
    assert.deepEqual(accepted.delivery,source.delivery);
  }
  if(event.id!==ISSUE||data.actor!==source.actor||data.at<source.at)continue;
  const m=materials(pairView(e),town.config.life,town.options,data);
  const {body}=schoolWire({task:"express",data:{pair:m.data},system:m.system,prompt:JSON.stringify(m.data),settings:{maxOutput:2048}});
  const old=request(data.id);
  if(data.id===source.id){assert.deepEqual(body,old);continue;}
  const line=accepted.thought.edit.after;
  const before=old.input[0].content[0].text,after=body.input[0].content[0].text;
  assert.equal(after,before+"\n\n"+line);
  const {revisions,...scene}=JSON.parse(old.input[1].content);
  const {revisions:updated,...other}=m.data;
  assert.deepEqual(scene,other);
  decision={id:data.id,at:data.at,before,after,scene,prior:revisions,updated};
  break;
}
assert.ok(decision);
const snapshot=readManualSave(writeManualSave(e.snapshot()));
assert.deepEqual(records(town.restore(snapshot))[56],accepted);
assert.deepEqual(records(town.restore(end))[56],source);
writeFileSync(new URL("reconsider.json",dir),JSON.stringify({source,accepted,decision}));
console.log("Isolated old response",source.id,accepted.thought.edit.refs,"next",decision.id);

// Hold all later model work until the first real opportunity to meet the
// person concerned. This is a separate, controlled branch, never a third life.
export function meeting(){
  const branches=[false,true].map(changed=>{
    const e=town.restore(structuredClone(prior));
    for(const h of end.journal.slice(prior.journal.length)){
      if(h.kind!=="behavior")continue;
      e.advanceVirtual(h.atMs-e.nowMs);
      const data=structuredClone(h.payload);
      if(changed&&h.id===ISSUE&&data.id===source.id)data.version=portraitEdition;
      e.runBehavior(h.id,data);e.advanceVirtual(0);
      if(h.id===ANSWER&&data.id===source.id)break;
    }
    const before=writeManualSave(e.snapshot());
    const branch=town.restore(readManualSave(before));
    while(branch.nowMs<source.at+7*86400000){
      branch.advanceVirtual(60000);
      const view=pairView(branch);
      const cue=opportunity(view,town.config.life,town.options.schoolPair);
      if(cue?.actor!==source.actor||!cue.peers.includes("lead"))continue;
      const m=materials(view,town.config.life,town.options,cue);
      // Only expose slots available on both sides. No other text is changed.
      m.data.revisions=m.data.revisions.filter(v=>v.slot!==accepted.thought.edit.slot);
      return {e:branch,cue,m,changed};
    }
    throw Error("No shared meeting");
  });
  const [a,b]=branches;
  assert.deepEqual(a.cue,b.cue);
  assert.deepEqual(a.m.data,b.m.data);
  assert.ok(a.m.data.also.includes(source.thought.concern));
  assert.equal(b.m.system,a.m.system+"\n\n"+accepted.thought.edit.after);
  return branches;
}

// If present, check both controlled returns independently against the
// recorded requests, including their actual effects one minute later.
if(tape.filter(x=>x.route==="fork").length===2){
  for(const {e,cue,m,changed} of meeting()){
    const id=changed?"applied":"held";
    const index=tape.findIndex(x=>x.route==="fork"&&x.id===id);
    assert.ok(index>=0);
    const {body}=schoolWire({task:"express",data:{pair:m.data},system:m.system,prompt:JSON.stringify(m.data),settings:{maxOutput:2048}});
    assert.deepEqual(body,JSON.parse(read("request-"+(index+1))));
    e.runBehavior(ISSUE,cue);
    e.runBehavior(ANSWER,{id:cue.id,cursor:e.historySize,timeline:interactionView(e).timeline,
      actor:cue.actor,result:JSON.parse(tape[index].raw)});
    e.advanceVirtual(60000);e.setPaused(true);
    assert.deepEqual(JSON.parse(writeManualSave(e.snapshot())),JSON.parse(read("meeting-"+id)));
    assert.ok(records(e).at(-1).thought);
    console.log("Verified controlled return",id);
  }
}
