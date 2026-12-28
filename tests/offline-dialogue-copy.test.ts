import assert from "node:assert/strict";
import { test } from "node:test";
import type { Turn } from "../src/interaction/types.ts";
import { offlineDisplayLine } from "../src/player/offline-dialogue-copy.ts";

type Reply=NonNullable<Turn["reply"]>;
const local=(text:string,fields:Partial<Reply>={}):Reply=>({at:0,mode:"mock",refs:[],text,...fields});
import {bindMioSession} from "../src/app/mio-session.ts";
import {officialTown} from "../src/app/town-session.ts";
import {interactionView} from "../src/interaction/state.ts";
import {mioPlayer} from "../src/player/mio.ts";
import {firstExchange} from "../src/player/narrator.ts";
import {townChronicle} from "../src/player/town-chronicle.ts";
import {playerEntries} from "../src/player/archive-presentation.ts";
import {readManualSave,writeManualSave} from "../src/storage/schemas.ts";

test("离线显示只改确切语境，原始、主动、引用和模型话语不动",()=>{
  const cases=[
    ["早安","嗯，你好。你想说什么？","早。"],
    ["晚上好","嗯，你好。你想说什么？","晚上好。"],
    ["刚刚怎么回事","嗯，我听见了。","这句我没接上。你换个说法？"],
    ["刚才是这样吗。","嗯，我在听。","这句我没接上。你换个说法？"],
    ["好吧","嗯，我听见了。","嗯。"],
    ["今天过得挺快","嗯，我听见了。","我在听，你接着说。"],
    ["我说件事","好，你说。我在听。","说吧，我听着。"],
    ["你忙什么","没忙什么。","这会儿没什么事。"],
  ] as const;
  for(const [input,canonical,display] of cases){
    const raw=Object.freeze(local(canonical));
    assert.equal(offlineDisplayLine(input,raw),display);
    assert.deepEqual(raw,local(canonical));
    for(const fields of [{mode:"model" as const},{refs:["memory"]},{perspective:"self-impression" as const}])
      assert.equal(offlineDisplayLine(input,local(canonical,fields)),canonical);
    assert.equal(offlineDisplayLine(null,raw),canonical);
  }
});

test("接受、拒绝、未决定和混合建议不可互换；金额、时间、状态及引语不改写",()=>{
  const offer="嗯……给自己留一会儿，坐下来缓口气也好。",refusal="等一下。怎么就替我定好了？";
  for(const [input,source,fields,expected] of [
    ["先歇会儿",offer,{takeIdea:true},"好。我等会儿找个空歇一下。"],
    ["先歇会儿",offer,{},offer],
    ["你必须先休息",refusal,{takeIdea:false},"先别替我定。想歇的时候，我自己会停。"],
    ["你必须先写作业",refusal,{takeIdea:false},"别替我做主。作业我会自己安排。"],
    ["先歇会再写作业",refusal,{takeIdea:false},refusal]
  ] as const)assert.equal(offlineDisplayLine(input,local(source,fields)),expected);
  for(const source of ["16:40排不开。","正吃着呢。还没吃完。","那次没做完。","那盒草莓牛奶，我买的时候是 4 块。","我说的是「嗯，我在听。」"])
    assert.equal(offlineDisplayLine("然后呢？",local(source)),source);
});

test("同一句话在初遇、聊天记录和档案两种视角一致；对照原始会话跨日、存读无漂移",async()=>{
  const town=officialTown(),actor=town.start(19,"aoniwa-opening"),baseline=town.restore(actor.snapshot());
  const control=bindMioSession(baseline,town),ui=mioPlayer(actor,town);
  const input="我今天去散步了",text="我在听，你接着说。",speaker="澪（离线示例）";
  try{
    await control.say(input);
    assert.equal((await ui.say(input)).text,text);
    for(const stage of ["now","tomorrow","restore"]){
      if(stage==="tomorrow"){await control.advance(6*3600_000);await ui.advance(6*3600_000);}
      const state=stage==="restore"?town.restore(readManualSave(writeManualSave(actor.snapshot()))):actor;
      const player=state===actor?ui:mioPlayer(state,town);
      try{
        const turn=Object.values(interactionView(state).turns).find(x=>x.input===input)!;
        assert.equal(turn.reply!.text,"嗯，我听见了。");
        assert.deepEqual(firstExchange(state),{heard:input,reply:text,speaker});
        assert.deepEqual(player.journal().conversation.find(x=>x.id===turn.id)!.reply,{at:turn.reply!.at,text,speaker,source:"离线示例"});
        const archive=townChronicle(state,town.config.life);
        for(const show of [true,false]){
          const rows=playerEntries(archive.between(archive.from,state.nowMs,show),show);
          assert.deepEqual(rows.filter(x=>x.id==="life.conversation").map(x=>x.payload),["你说："+input,speaker+"说："+text]);
        }
        assert.equal(writeManualSave(state.snapshot()),writeManualSave(baseline.snapshot()),stage);
      }finally{if(player!==ui)player.close();}
    }
  }finally{control.close();ui.close();}
});
