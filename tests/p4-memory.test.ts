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
test("千条干扰只在本人可见材料中参与排序；同义提示不越过时间、分支、排除表",()=>{
  const diary=emptyState();
  diary.timeline=scope.timeline;
  const list=diary.memories.lead=[] as Memory[];
  const add=(line:string,weight:number)=>remember(diary,"lead",0,"heard","trial",line,weight);
  const target=add("那张海报要用群青。",.6), desk=add("当时同桌借走了本子",.5);
  for(let i=0;i<1000;i++)add("第"+i+"次练习了折纸",.99);
  const policy={...baselineMemory,aliases:[["宣传画","海报"],["小林","同桌"]]};
  const cue="宣传画怎么设计的呀";
  assert.deepEqual(rank(list,scope,cue,baselineMemory),[]);
  assert.deepEqual(rank(list,scope,"小林的事",policy).map(x=>x.m),[desk]);
  assert.deepEqual(rank(list,scope,"没有共有词组",policy),[]);
  const normal=rank(list,scope,cue,policy);
  assert.deepEqual(normal.map(x=>x.m.ref),[target.ref]);
  for(const change of [{actor:"friend"},{timeline:"sibling"},{at:scope.at+1}]){
    const secret={...target,...change,ref:"foreign"};
    const withSecret=[secret,...list];
    assert.deepEqual(rank(withSecret,scope,cue,policy),normal);
    assert.deepEqual(rank(withSecret,scope,cue,policy,[target.ref]),[]);
  }
});

test("同一千零二十四个种子逐对比较时间、权重与提醒；未命中不强化，也不空抽",()=>{
  function sample(seed:number,weight:number,days:number,cue="海报群青底色"){
    const item=memory(weight), before={...item}, at=days*DAY_MS, random=new SeededRandom(seed);
    const {found,rolls}=recall([item],{...scope,at},cue,baselineMemory,()=>random.next(),[]);
    assert.equal(rolls.length,cue==="新消息"?0:1);
    if(found.length===0){assert.deepEqual(item,before);return 0;}
    assert.equal(found[0],item);
    assert.equal(item.lastRecall,at);
    assert.ok(item.strength>=strengthAt(before,at,baselineMemory));
    return 1;
  }
  let fresh=0,old=0,important=0,weak=0;
  for(let i=0;i<1024;i++){
    const previous=sample(i,.25,40), now=sample(i,.25,0), priority=sample(i,.95,40), hint=sample(i,.25,40,"海报");
    assert.ok(now>=previous&&priority>=previous&&previous>=hint);
    assert.equal(sample(i,.25,40,"新消息"),0);
    fresh+=now;old+=previous;important+=priority;weak+=hint;
  }
  assert.ok(fresh-old>100&&important-old>70&&old-weak>40&&weak>0,JSON.stringify({fresh,old,important,weak}));
});
