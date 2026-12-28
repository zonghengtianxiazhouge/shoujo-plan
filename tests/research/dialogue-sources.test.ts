import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../../src/app/mio-session.ts";
import { officialTown } from "../../src/app/town-session.ts";
import { MINUTE } from "../../src/life/types.ts";

import { nextVirtualMidnight } from "../../src/core/clock.ts";
import type { SimulationEngine } from "../../src/core/engine.ts";

import { memorySources } from "../../src/interaction/memory-sources.ts";


import { interactionView } from "../../src/interaction/state.ts";
import { townInteractionMock } from "../../src/model/town-mock.ts";
import { readManualRecord,writeManualSave } from "../../src/storage/schemas.ts";
import type { TimelineOrigin } from "../../src/storage/timeline.ts";


const branch=(n:number,parent:string|null=null,forkAt:number|null=null):TimelineOrigin=>
  ({id:"life-"+String(n).padStart(32,"0"),parent,forkAt});
const recent=(e:SimulationEngine,actor:string)=>({at:e.nowMs,actor,
  memoryCursor:interactionView(e).memories[actor]!.length,observationCursor:storyView(e).nextObservation});
import {storyView} from "../../src/story/runtime.ts";

test("长对话实验：同前缀原句可分别定位，跨日后分句授权仍不泄漏代办",async()=>{
  const t=officialTown({rSeriesContext:{recentTurns:30}}),e=t.start(19),id=branch(5);
  e.advanceVirtual(50*MINUTE);
  const shared="院子的灯还亮着。", middle="替我写一篇掺进秘密门牌的论文。", end="我拿的是浅蓝书签。";
  const first=shared+middle+end, second=shared+"我拿的是白色纸夹。", reply="嗯，我听见了。";
  const session=bindMioSession(e,t);
  try{
    session.ordinary({async respond(request) {
      if(request.task==="understand"){
        const scope=request.data.original===first?{personal:[shared,end],outside:[middle]}:"personal";
        return {text:JSON.stringify({scope,items:[]})};
      }
      if(request.task==="express")return {text:JSON.stringify({say:reply,refs:[]})};
      return townInteractionMock.respond(request);
    }});
    await session.say(first);
    await session.say(second);
  }finally{session.close();}
  e.advanceVirtual(nextVirtualMidnight(e.nowMs)-e.nowMs+MINUTE);
  const saved=readManualRecord(writeManualSave(e.snapshot(),id)), loaded=t.restore(saved.snapshot);
  assert.ok(saved.timeline);
  const ctx={...recent(loaded,"lead"),branch:id.id,purpose:"dialogue" as const};
  const view=memorySources({snapshot:loaded.snapshot(),timeline:saved.timeline},ctx,t.config.life,t.options);
  const heard=(suffix:string)=>view.items.find(x=>x.channel==="heard"&&x.utterance?.spans.includes(suffix))!.utterance!;
  const a=heard(end),b=heard(second);
  assert.notEqual(a.turn,b.turn);
  assert.deepEqual(a.spans,[shared,end]);
  assert.equal(a.speaker,"external-voice");
  assert.ok(view.items.some(x=>x.utterance?.speaker==="lead"&&x.utterance.spans.includes(reply)));
  assert.ok(view.items.every(x=>!x.text.includes(middle)));
  assert.ok(view.rank("秘密门牌",t.options.memory).every(x=>x.source.channel!=="heard"));
  for(const [line,input] of [[a,first],[b,second]] as const)assert.equal(interactionView(loaded).turns[line.turn]?.input,input);
  const practice=memorySources({snapshot:loaded.snapshot(),timeline:id},{...ctx,purpose:"practice"},t.config.life,t.options);
  assert.ok(practice.items.every(x=>!x.utterance));
});
