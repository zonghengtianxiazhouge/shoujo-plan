import assert from "node:assert/strict";
import test from "node:test";
import { DAY_MS } from "../src/core/clock.ts";
import { SeededRandom } from "../src/core/random.ts";
import { baselineMemory, rank, recall, remember, strengthAt } from "../src/interaction/memory.ts";
import { emptyState } from "../src/interaction/types.ts";
import type { Memory } from "../src/interaction/types.ts";

const scope={actor:"lead",timeline:"test",at:40*DAY_MS};
function memory(weight:number, text="那张海报用群青作为底色。", at=0) {
  const s=emptyState();s.timeline="test";s.memories.lead=[];
  return remember(s,"lead",at,"heard","trial",text,weight);
}
test("long distractor history, nickname and paraphrase retrieval: scoped IDF vs aliases, no privileged ranking",()=>{
  const target=memory(.6,"那张海报要用群青。");
  const list:Memory[]=[target,...Array.from({length:1000},(_,i)=>({...memory(.99,"第"+i+"次练习了折纸"),ref:"m-"+(i+1)}))];
  const cue="宣传画怎么设计的呀";
  assert.equal(rank(list,scope,cue,baselineMemory).length,0);
  const policy={...baselineMemory,aliases:[["宣传画","海报"],["小林","同桌"]]};
  assert.equal(rank(list,scope,cue,policy)[0]!.m.ref,target.ref);
  const foreign=[{...target,ref:"attack",timeline:"other"}, {...target,ref:"other",actor:"friend"}, {...target,ref:"future",at:scope.at+1}];
  assert.deepEqual(rank([...list,...foreign],scope,cue,policy),rank(list,scope,cue,policy));
  assert.equal(rank([memory(.5,"当时同桌借走了本子")],scope,"小林的事",policy).length,1);
  assert.equal(rank([target],scope,"没有共有词组",policy).length,0);
});
test("PCG seed distribution separates importance, virtual decay and specific reminders; only a successful retrieval reinforces",()=>{
  const samples=1024;
  const counts=(importance:number,age:number,cue:string)=>{
    let success=0;
    for(let seed=0;seed<samples;seed++){
      const m=memory(importance), rng=new SeededRandom(seed), at=age*DAY_MS;
      const before=strengthAt(m,at,baselineMemory);
      const r=recall([m],{...scope,at},cue,baselineMemory,()=>rng.next(),[]);
      if(r.found.length) {success++;assert.equal(m.lastRecall,at);assert.ok(m.strength>=before);}
      else assert.equal(m.lastRecall,null);
    }
    return success;
  };
  const current=counts(.25,0,"海报群青底色"), old=counts(.25,40,"海报群青底色");
  const important=counts(.95,40,"海报群青底色"), weak=counts(.25,40,"海报"), unrelated=counts(.25,40,"新消息");
  assert.ok(current>old+100 && important>old+70 && old>weak+40 && weak>0 && unrelated===0,
    JSON.stringify({current,old,important,weak,unrelated}));
  console.log("memory distribution",JSON.stringify({samples,current,old,important,weak,unrelated}));
});
