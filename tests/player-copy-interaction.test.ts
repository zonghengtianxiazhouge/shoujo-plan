import { mechanismTown } from "./fixtures/mechanism-town.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { officialTown } from "../src/app/town-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { interactionView } from "../src/interaction/state.ts";
import { newJob } from "../src/interaction/types.ts";
import { storyView } from "../src/story/runtime.ts";
import { mioPlayer, conversationDelivery, opportunityOutcome, oracleLabels } from "../src/player/mio.ts";

test("回执和任务状态共同决定文案，生成错误不伪装成沉默",()=>{
  const job=newJob("v-talk","talk","lead","express",0,10_000);
  const heard={at:10,meanings:[],disposition:"",moodChange:0,trustChange:0,chain:null};
  for(const [receipt,update,text,retry] of [
    [null,{},"发送中…",false],
    [null,{status:"waiting"},"等待澪有空",false],
    [heard,{},"已送达",false],
    [null,{status:"expired"},"这条消息未送达",false],
    [heard,{status:"expired"},"澪没有回应",false],
    [heard,{status:"failed",error:"invalid"},"回复生成失败",true],
    [heard,{status:"expired",error:"timeout"},"回复生成失败",false],
  ] as const)assert.deepEqual(conversationDelivery({reply:null,receipt},[{...job,...update}]),{text,retry});
});

test("一条交流重试只重做原理解步骤，日记重试和超长输入不多发请求",async()=>{
  const town=mechanismTown(),e=town.start(),session=bindMioSession(e,town),player=mioPlayer(e,town);
  const sent:string[]=[],input="你今天怎么样？";
  const inputs=()=>Object.values(interactionView(e).turns).filter(t=>t.input!==null);
  try{
    session.ordinary({async respond({task}){sent.push(task);return {text:"invalid"};}});
    await session.say(input);
    const owner=inputs()[0]!.id,status=()=>interactionView(e).jobs["u-"+owner]?.status;
    if(status()==="waiting")await session.advance(DAY_MS/24);
    assert.equal(status(),"failed");assert.equal(sent.filter(task=>task==="understand").length,1);
    sent.length=0;
    await session.retry({kind:"diary"});assert.deepEqual(sent,[]);
    await session.retry({kind:"conversation",owner});
    assert.equal(player.journal().conversation.find(turn=>turn.id===owner)?.delivery,"消息处理失败");
    const result=await player.say("这".repeat(481));
    assert.deepEqual([result.accepted,result.text],[false,"发送失败，点击重试"]);
    assert.deepEqual(sent,["understand"]);
    assert.deepEqual(inputs().map(t=>[t.id,t.input]),[[owner,input]]);
  }finally{session.close();player.close();}
});

test("神谕生效以实际余额为准，契机失败按闭馆或具体缺席者解释",async()=>{
  const t=officialTown(),e=t.start(),ui=mioPlayer(e,t);
  try{
    await ui.advance(3*DAY_MS);
    const cash=ui.powers().coins!;
    assert.equal(await ui.wish("给澪 25 元"),"神谕已生效");
    assert.equal(await ui.wish("无定义的离线输入"),"神谕未能生效");
    assert.equal(ui.powers().coins,cash+25);
    assert.equal(new Set([oracleLabels.applied,oracleLabels.registered,oracleLabels.impossible,oracleLabels.timeout]).size,4);
    const chain=Object.values(storyView(e).active)[0]!;
    const failures={"closed":"地点未开放，约定没有成行","absent:lead":"澪没有赴约","absent:shiori":"约定没有成行"};
    for(const [reason,text] of Object.entries(failures))
      assert.equal(opportunityOutcome("failed",[{...chain,decision:{result:"blocked",reasons:[reason]}}]),text);
    assert.deepEqual([opportunityOutcome("pending",[]),opportunityOutcome("fulfilled",[])],["契机尚未发生","约好的事已经发生"]);
  }finally{ui.close();}
});
