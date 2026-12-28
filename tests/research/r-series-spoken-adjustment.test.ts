import assert from "node:assert/strict";
import test from "node:test";
import { json } from "../../src/core/json.ts";
import { spokenAppointmentNotice } from "../../src/interaction/appointment-notice.ts";
import type { InteractionState } from "../../src/interaction/types.ts";
import { knownBy } from "../../src/story/ledger.ts";
import type { StoryState } from "../../src/story/types.ts";
import { playerRuntime } from "../../src/player/runtime.ts";
import { readManualRecord,writeManualSave } from "../../src/storage/schemas.ts";

const origin=Date.UTC(2026,11,6,18), arrival=Date.UTC(2026,11,7,15,50), wake=Date.UTC(2026,11,7,16,15);
const request="等下课了，要是你想换个地方待一会儿，愿意去学校图书馆看会儿书吗？你不必陪我，时间你自己挑。";
const spoken="行，我会到学校图书馆读一会儿书。";
const follow="你接下来还有什么安排？";
const reply=(raw:unknown)=>Promise.resolve({text:JSON.stringify(raw)});

function caseFile(){
  let clock=0, cache:string|null=null, calls=0;
  const checkpoint={read:()=>cache,write(next:string){cache=next;},readAuthority:async()=>cache,
    async compareAndWrite(old:string|null,next:string){assert.equal(cache,old);cache=next;}};
  let projected:unknown;
  const open=()=>playerRuntime(new Date(origin),()=>clock,checkpoint,false,true,undefined,()=>origin,undefined,undefined,
    {world:"r-series-review.v1",personalPlanning:true,independentReflection:true,service:{
      respond(r){
        calls++;
        if(r.task==="understand"){
          const items=r.data.original===request?[{kind:"arrange",quote:request}]:[{kind:"ask",quote:follow}];
          return reply({items,scope:"personal",social:{signals:[],links:[]}});
        }
        if(r.data.intentionCheck===1){
          return reply(r.data.said===spoken?{verdict:"match",decision:"accept",offerRef:"read",quote:spoken,reason:null}:
            {verdict:"match",decision:"none",offerRef:null,quote:null,reason:null});
        }
        if((r.history??[]).some(x=>x.role==="user"&&x.content.includes(follow))||r.data.input===follow){
          projected=r.data.intentionKnownCommitments;
          return reply({say:"还留了一会儿给自己。",refs:[],intention:{decision:"none",offerRef:null}});
        }
        return reply({say:spoken,refs:[],intention:{decision:"accept",offerRef:"read"}});
      },
    }});
  const snapshot=(p:ReturnType<typeof open>)=>readManualRecord(p.save());
  const interaction=(p:ReturnType<typeof snapshot>)=>p.snapshot.world.attributes["interaction.world"] as InteractionState;
  const story=(p:ReturnType<typeof snapshot>)=>p.snapshot.world.attributes["story.world"] as StoryState;
  async function at(p:ReturnType<typeof open>,target:number){
    clock+=target-p.observe().time;
    p.tick();await p.settled();return snapshot(p);
  }
  return {open,at,snapshot,interaction,story,calls:()=>calls,projected:()=>projected};
}

async function book(){
  const scene=caseFile();
  const {open,at,interaction,story}=scene,p=open();
  try{
    await p.interact(g=>g.advance(arrival-p.observe().time));
    const wait=await p.interact(g=>g.say(request));
    assert.deepEqual([wait.text,scene.calls()],["等待澪有空",0]);
    const first=await at(p,wake);
    const turn=Object.values(interaction(first).turns).find(t=>t.input===request)!;
    const terms=turn.intentDelivery!.terms!;
    assert.equal(terms.start,Date.UTC(2026,11,7,16,38));
    assert.ok(!knownBy(story(first),"lead",wake).some(n=>n.tag===spokenAppointmentNotice));
    return {scene,turn,terms,adjusted:await at(p,terms.end+1)};
  }finally{p.close();}
}
test("受保护的活动挤占原约：只有澪收到调整通知，不能算履约",async()=>{
  const {scene,turn,terms,adjusted}=await book();
  const world=scene.story(adjusted),when=adjusted.snapshot.world.nowMs;
  const slot=world.active[terms.chain]!.slot!;
  assert.deepEqual([slot.start,slot.done],[Date.UTC(2026,11,8,12,18),[]]);
  for(const actor of ["lead","shiori","rina","chinatsu"]){
    const messages=knownBy(world,actor,when).filter(n=>n.tag===spokenAppointmentNotice);
    assert.deepEqual(messages.map(n=>n.channel),actor==="lead"?["notified"]:[]);
  }
  const state=scene.interaction(adjusted);
  assert.deepEqual(state.turns[turn.id]!.reply,turn.reply);
  assert.ok(state.memories.lead!.some(m=>m.text==="收到通知：原约 2026-12-07 16:38 已改到 2026-12-08 12:18，通知时尚未执行。"));
});

test("篡改收件人不通过；原档重开，已说的话没变，新请求使用新时段",async()=>{
  const {scene,turn,terms,adjusted}=await book();
  const world=scene.story(adjusted),notices=world.observations.filter(n=>n.tag===spokenAppointmentNotice);
  assert.deepEqual(notices.map(n=>[n.observer,n.channel,n.chain]),[["lead","notified",terms.chain]]);
  const p=scene.open();
  try{
    const withoutRecipient={...adjusted.snapshot,world:{...adjusted.snapshot.world,attributes:{...adjusted.snapshot.world.attributes,
      "story.world":json({...world,facts:world.facts.map(f=>f.id===notices[0]!.fact?
        {...f,data:{...(f.data as object),recipient:"shiori"}}:f)})}}};
    assert.throws(()=>p.load(writeManualSave(withoutRecipient,adjusted.timeline)),/改期通知|主张被替换/u);
    p.load(writeManualSave(adjusted.snapshot,adjusted.timeline));
    assert.deepEqual(scene.interaction(scene.snapshot(p)).turns[turn.id]!.reply,turn.reply);
    await p.interact(g=>g.say(follow));
    const offered=scene.projected();
    assert.ok(Array.isArray(offered));
    assert.ok(offered.some(x=>x.key==="offer-"+turn.id&&x.start===world.active[terms.chain]!.slot!.start));
  }finally{p.close();}
});
