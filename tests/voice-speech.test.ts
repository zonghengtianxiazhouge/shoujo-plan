import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { townVoiceBook as book } from "../src/content/town/voice-book.ts";
import { STATE } from "../src/interaction/state.ts";
import type { InteractionState } from "../src/interaction/types.ts";
import { associationMenu } from "../src/interaction/voice-association.ts";
import { voiceView } from "../src/interaction/voice-book.ts";
import { quietRequested, sharedMemory } from "../src/interaction/voice-memory.ts";
import { associatedHearing, voiceReceipt, type Association, type Signal } from "../src/model/voice-hearing.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { voiceReading } from "../src/player/voice-reader.ts";
import { evening, latest, voiceFixture, voiceTown as town } from "./fixtures/voice-line.ts";
import { afternoon, night, reloaded, say, view, type TownEngine } from "./fixtures/voice-reviews.ts";
import { mainLine, meetingLine } from "./fixtures/voice-life.ts";
import { exchange } from "./fixtures/voice-contract.ts";
import { rejectEdits } from "./fixtures/world-contract.ts";

const base={who:"speaker",topic:"ordinary",askingBack:false,recall:[]};
const signal=(kind:Signal["kind"],quote:string,value:string|null=null)=>({kind,quote,value});
const wire=(signals:Signal[])=>({items:[],scope:"personal",association:{...base,signals},about:null,idea:null});
const project=(e:TownEngine,t=latest(e))=>{
  const s=view(e),turns=Object.values(s.turns).filter(x=>x.actor===book.actor);
  const memory=sharedMemory(book,turns,e.nowMs);
  assert.equal(!!memory.pause,quietRequested(book,turns,e.nowMs));
  const v=voiceView(book,s,t,s.jobs["v-"+t.id]!.created);
  assert.equal(v.prompt.requestedName,memory.nickname);
  assert.equal(v.prompt.statedName,memory.statedName);
  return {...v,memory};
};

// The stub supplies interpretation only, not simulated calendar events,
// impressions, actions or a preferred response. Inspect the actual wire.
async function speak(e:TownEngine,input:string,signals:Signal[],scope:unknown="personal",recall:string[]=[],who:Association["who"]="speaker"){
  const s=bindMioSession(e,town);
  let outgoing="";
  const calls:string[]=[];
  try{
    s.ordinary({voiceAssociations:true,async respond(r){
      calls.push(r.task);
      if(r.task==="understand"){
        assert.equal(JSON.parse(r.prompt).original,input);
        return {text:JSON.stringify({...wire(signals),scope,association:{...base,who,askingBack:!!recall.length,recall,signals}})};
      }
      if(r.task==="express"){
        outgoing=r.prompt;
        return {text:JSON.stringify({say:"嗯。",refs:[]})};
      }
      return townInteractionMock.respond(r);
    }});
    const turn=await exchange(s,input);
    assert.deepEqual(calls,["understand","express"]);
    assert.equal(turn.reply.text,"嗯。");
    const heard=turn.receipt.association;
    assert.ok(heard);
    assert.equal(heard.who,who);
    assert.deepEqual(heard.recall,recall);
    assert.deepEqual(heard.signals,signals);
    assert.ok(outgoing);
    return outgoing;
  }finally{s.close();}
}
const menu=(e:TownEngine)=>associationMenu(view(e),book,{...latest(e),id:"future",at:e.nowMs});
async function appointment(){
  const e=town.restore(await voiceFixture("right"));
  await say(e,...mainLine,...meetingLine);
  assert.equal(project(e).memory.appointment?.from,latest(e).id);
  return e;
}

test("本人原话才可作表态，模型不能补造姓名、信任、委托，也不能跳过信号字段",()=>{
  const input="我叫宋原。替我编个叫阿雪的人。";
  const scoped=(c:Signal[])=>({...wire(c),scope:{personal:["我叫宋原。"],outside:["替我编个叫阿雪的人。"],specificEpisode:[]}});
  const name=signal("name","我叫宋原","宋原");
  assert.deepEqual(associatedHearing(scoped([name]),input).association.signals,[name]);
  for(const bad of [
    [name,name],[{...name,kind:"belief"}],[{...name,trust:100}],[{...name,value:"宋圆"}],
    [signal("call","叫阿雪","阿雪")],[signal("call","我叫宋原")],[signal("quiet","我叫宋原","宋原")],
    [signal("name","我叫宋原。","宋原。")],
  ])assert.throws(()=>associatedHearing(scoped(bad as Signal[]),input));
  assert.throws(()=>associatedHearing({...wire([name]),scope:"outside"},input));
  const original={items:[],scope:"personal",association:base};
  assert.throws(()=>associatedHearing(original,input));
  assert.throws(()=>voiceReceipt(original,input),/线索/);
  assert.equal(voiceReceipt({...original,association:null},input).association,null);
  assert.deepEqual(voiceReceipt(wire([]),input).association,{...base,signals:[]});
  assert.throws(()=>associatedHearing({...original,association:null},input));
});

test("姓名和昵称分别举证：暂停不妨碍改称呼，撤销旧称呼不抹掉现用昵称",async()=>{
  const e=evening();
  await say(e,"澪？","是我。");
  const input="我是叶川，你呢，跟他们一样叫我阿川吧。";
  const outgoing=await speak(e,input,[signal("name","我是叶川","叶川"),signal("call","叫我阿川吧","阿川")]);
  const first=latest(e).id;
  assert.match(outgoing,/那头说自己叫「叶川」/);
  assert.match(outgoing,/那头让你叫自己「阿川」/);
  assert.doesNotMatch(outgoing,/signals|association|dropCall/);
  await night(e);
  afternoon(e);
  assert.equal(project(reloaded(e)).memory.nickname,"阿川");
  const branch=reloaded(e);
  await speak(branch,"这段时间等我先开口。",[signal("quiet","等我先开口")]);
  const instruction=await speak(branch,"以后喊我Rin7吧。",[signal("call","喊我Rin7","Rin7")]);
  const second=latest(branch).id;
  assert(!instruction.includes("阿川"));
  const now=project(reloaded(branch));
  assert.equal(now.memory.nickname,"Rin7");
  assert.equal(now.memory.statedName,"叶川");
  assert.equal(now.sources.get("对方自报的名字"),first);
  assert.equal(now.sources.get("对方希望的称呼"),second);
  assert(now.memory.pause);
  assert.match(JSON.stringify(voiceReading(book,view(branch),branch.nowMs)),/Rin7/);
  await speak(branch,"别再喊我阿川了。",[signal("dropCall","别再喊我阿川了","阿川")]);
  assert.equal(project(branch).memory.nickname,"Rin7");
  await speak(branch,"之前的名字是逗你玩的。",[signal("retractName","之前的名字是逗你玩的")]);
  assert.equal(project(branch).memory.statedName,undefined);
  assert.equal(project(branch).memory.nickname,"Rin7");
  await speak(branch,"有事随时找我。",[signal("resume","有事随时找我")]);
  assert(!project(reloaded(branch)).memory.pause);
  assert.equal(project(e).memory.nickname,"阿川");
  assert.equal(project(e).memory.statedName,"叶川");
  rejectEdits(branch.snapshot(),town.restore,{
    missingSignals:s=>{
      const source=(s.world.attributes[STATE] as InteractionState).turns[second]!;
      Reflect.deleteProperty(source.receipt!.association!,"signals");
    },
    alteredName:s=>{
      const source=(s.world.attributes[STATE] as InteractionState).turns[second]!;
      source.receipt!.association!.signals[0]!.value="Rin";
    },
  });
});

test("同一晚两位当事人的生日，只能带出被选中的原话；同句的外部委托不入档",async()=>{
  let e=evening();
  const pet="我家小狗栗子的生日是八月九日。",mine="我的生日是三月二日。";
  await speak(e,pet,[],"personal",[],"other");
  assert.equal(menu(e).memories.find(m=>m.memory.includes(pet))?.who,"other");
  await speak(e,mine+"替我查个地址。",[],{personal:[mine],outside:["替我查个地址。"],specificEpisode:[]});
  await night(e,p=>{
    const keep=(who:string,text:string,input:string)=>{
      const id=p.today.find(t=>t.input===input)!.id;
      assert(p.quoteChoices.includes(id));
      return {text,who,from:[id],quoteFrom:id};
    };
    return {keep:[keep("speaker","那头也说了自己的生日。",mine),keep("other","原来它也有生日。",pet)],impression:null};
  });
  e=reloaded(e);afternoon(e);
  const options=menu(e).memories;
  assert.doesNotMatch(JSON.stringify(options),/替我查个地址/);
  const initial=reloaded(e);
  for(const [who,words,query,other] of [
    ["speaker",mine,"我生日那天呢？","八月九日"],["other",pet,"那栗子呢？","三月二日"]
  ] as const){
    const cue=options.find(m=>m.theirWords===words)!;
    assert.equal(cue.who,who);
    const out=await speak(e,query,[],"personal",[cue.key],who);
    assert.ok(out.includes("那头当时说：「"+words+"」"));
    assert(!out.includes(other));
    const remembered=new Map(voiceReading(book,view(e),e.nowMs)).get("这次想起的片段")!;
    assert(remembered.includes(words)&&!remembered.includes(other));
    assert.doesNotMatch(out,/替我查个地址|quoteFrom|quoteChoices|talk-/);
  }
  for(const branch of [e,initial]){
    const missing=await speak(branch,"那我妹妹呢？",[],"personal",[],"other");
    assert.doesNotMatch(missing,/八月九日|三月二日/);
    assert.deepEqual(latest(reloaded(branch)).receipt?.association?.recall,[]);
  }
});

test("明确没有新表态时，引用、否定、玩笑不能触发画像、催促、约会或试探",async()=>{
  const e=evening();
  await say(e,"澪？","叫我晚风就好。");
  for(const text of ["以后喊我一声就行。","我没说你必须听我的。","别给我做个动作让我猜。","我不想明晚再聊。","我是神明，开玩笑的。"]){
    const branch=reloaded(e);
    await speak(branch,text,[]);
    const {prompt,tags,memory}=project(reloaded(branch));
    assert.equal(memory.nickname,"晚风");
    assert(!memory.pause&&!tags.has("selfReported"));
    assert(!prompt.menu?.readings.includes("pushy"));
    assert(!prompt.menu?.moves.includes("testWave")&&!prompt.menu?.offers?.includes("visit"));
  }
});

test("自称神明只能记录为自述，不能得到神明或试探成功结论",async()=>{
  const e=evening();
  await say(e,"澪？","叫我晚风就好。");
  assert(!project(e).tags.has("selfReported"));
  await speak(e,"嗯，神明说的就是我。",[signal("divine","神明说的就是我")]);
  await speak(e,"所以，你信啦？",[]);
  const {tags,prompt}=project(reloaded(e));
  assert(tags.has("selfReported"));
  assert(!tags.has("divine")&&!tags.has("matched")&&!prompt.menu?.readings.includes("divine"));
});

test("取消要命中本人确实存在的约定；否定、假设、他人和错日均无效",async()=>{
  const e=await appointment(),made=latest(e).id;
  const fork=reloaded(e);
  for(const line of ["我没说要取消约定呀。","同学明晚来不了。","如果明晚我来不了呢？"]){
    await speak(e,line,[]);
    assert.equal(project(reloaded(e)).memory.appointment?.state,"planned");
    assert(!latest(e).encounter?.cancel);
  }
  await speak(e,"今晚来不了。",[signal("cancel","今晚来不了")]);
  assert(!latest(e).encounter?.cancel);
  assert.equal(project(reloaded(e)).memory.appointment?.state,"planned");
  await speak(e,"明晚那次只能改天了。",[signal("cancel","明晚那次只能改天了")]);
  assert.equal(latest(e).encounter?.cancel,made);
  assert.equal(project(reloaded(e)).memory.appointment?.state,"cancelled");
  assert.equal(project(fork).memory.appointment?.state,"planned");
  const start=evening();
  await speak(start,"明晚的事算了吧。",[signal("cancel","明晚的事算了吧")]);
  assert(!latest(start).encounter?.cancel);
});

test("提议不是开局；同句话要求安静时禁止约下次见面",async()=>{
  const start=evening();
  await speak(start,"明晚的事算了吧。",[signal("cancel","明晚的事算了吧")]);
  await speak(start,"石头剪子布？",[signal("play","石头剪子布")]);
  assert(project(start).prompt.menu?.offers?.includes("duel"));
  assert(!latest(start).reaction?.offer&&!latest(start).hand&&!latest(start).encounter?.pick);
  await speak(start,"明晚再说吧，我想先静静。",[signal("next","明晚再说吧"),signal("quiet","我想先静静")]);
  assert(!project(reloaded(start)).prompt.menu?.offers?.includes("visit"));
  assert(project(start).memory.pause);
});

test("改称呼只撤销旧用法；混合回忆保留小狗原句，直至撤回该话题",async()=>{
  const e=evening();
  await say(e,"澪？","叫我晚风就好。");
  const old=latest(e).id;
  const dog="我家的小狗叫栗子，爱追自行车。";
  await say(e,dog);
  const pet=latest(e).id;
  const note="晚风家的小狗叫栗子，一见自行车就追着跑。";
  await night(e,()=>({keep:[{text:note,from:[old,pet],who:"speaker",quoteFrom:pet},
      {text:"我还没叫惯。",from:[old],who:"pair",quoteFrom:old}],
    impression:{text:"晚风说起小狗就很高兴。",from:[old,pet]}}));
  afternoon(e);
  const before=menu(reloaded(e));
  assert.equal(before.speaker,"晚风");
  assert.ok(before.memories.some(m=>m.theirWords===dog));
  await speak(e,"给我换个称呼吧，往后喊我小岑。",[signal("call","往后喊我小岑","小岑")]);
  const after=menu(reloaded(e));
  assert.equal(after.speaker,"小岑");
  const fragment=after.memories.find(m=>m.memory.includes(note));
  assert.ok(fragment);
  assert.match(fragment.memory,/称呼后来换过/);
  assert.equal(fragment.theirWords,dog);
  assert.ok(!after.memories.some(m=>m.theirWords?.includes("晚风")));
  let carried=false;
  await night(e,p=>{
    carried=p.earlier.some(a=>a.id===fragment.key&&a.text.includes(note)&&a.text.includes("称呼后来换过"));
    assert.match(p.previous!.text,/称呼后来换过/);
    assert.deepEqual(p.earlier.map(a=>a.theirWords),[dog,undefined]);
    return {keep:[],impression:null};
  });
  assert(carried);
  afternoon(e);
  const branch=reloaded(e);
  const prompt=await speak(branch,"追车的那个小家伙叫什么？",[],"personal",[fragment.key]);
  assert.match(prompt,/小岑/);
  assert.match(prompt,/称呼后来换过.*栗子/);
  await say(branch,"关于栗子的事别再提了。");
  assert.doesNotMatch(JSON.stringify(menu(reloaded(branch))),/栗子/);
  assert.doesNotMatch(await speak(branch,"刚说到哪了？",[]),/栗子/);
  assert.equal(view(reloaded(branch)).turns[pet]!.input,dog);
  assert(menu(e).memories.some(m=>m.key===fragment.key));
});

test("追问历史时只更新同句自述和暂停，不把过去的游戏当成现在",async()=>{
  const e=evening();
  await say(e,"澪？");
  const personal="我叫阿山。最近先别来找我。",past="你昨晚在哪儿猜拳的？";
  await speak(e,personal+past,[signal("name","我叫阿山","阿山"),signal("quiet","最近先别来找我")],
    {personal:[personal],outside:[],specificEpisode:[past]});
  const {prompt,memory}=project(reloaded(e));
  assert(memory.pause);
  assert.equal(memory.statedName,"阿山");
  assert(!prompt.menu?.offers?.includes("duel"));
  assert(!latest(e).encounter?.pick);
  assert.deepEqual(latest(e).receipt?.scope,{personal:[personal],past:[past]});
  await speak(e,"随时都能找我。",[signal("resume","随时都能找我")]);
  assert(!project(e).memory.pause);
  await speak(e,"别再来找我了。",[]);
  assert(project(reloaded(e)).memory.pause);
});

test("字面模式分别更新名字、称呼和停止意愿，叫一声不作改名",async()=>{
  const e=evening();
  await say(e,"澪？","我叫叶川。","叫我Alex吧。","以后喊我一声就行。","我叫你。");
  let state=project(reloaded(e)).memory;
  assert.equal(state.statedName,"叶川");
  assert.equal(state.nickname,"Alex");
  await say(e,"我叫什么？");
  assert.match(latest(e).reply!.text,/叶川/);
  await say(e,"以后别再叫我Alex了。");
  state=project(e).memory;
  assert(!state.nickname&&!state.pause);
  await say(e,"先不要主动喊我，等我找你。","以后喊我小雨吧。");
  assert(project(e).memory.pause);
  await say(e,"我回来了。");
  state=project(reloaded(e)).memory;
  assert(!state.pause);
  assert.equal(state.nickname,"小雨");
});

test("字面模式同样要匹配本人和日期才能取消约会",async()=>{
  const other=await appointment();
  for(const words of ["我没说要取消约定。","同学明晚来不了。","今晚来不了。"]){
    await say(other,words);
    assert.equal(project(reloaded(other)).memory.appointment?.state,"planned");
    assert.equal(latest(other).encounter?.cancel,undefined);
  }
});
