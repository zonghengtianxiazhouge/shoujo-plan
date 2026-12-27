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

test("交流只在真正理解后显示送达；技术失败不会显示为澪没有回应",()=>{
  const attempted=newJob("v-talk","talk","lead","express",0,10_000);
  const receipt={at:10,meanings:[],disposition:"",moodChange:0,trustChange:0,chain:null};
  const turn={reply:null,receipt:null};
  assert.deepEqual(conversationDelivery(turn,[attempted]),{text:"发送中…",retry:false});
  assert.deepEqual(conversationDelivery(turn,[{...attempted,status:"waiting"}]),{text:"等待澪有空",retry:false});
  assert.deepEqual(conversationDelivery({...turn,receipt},[attempted]),{text:"已送达",retry:false});
  assert.deepEqual(conversationDelivery({...turn,receipt},[{...attempted,status:"expired"}]),{text:"澪没有回应",retry:false});
  assert.deepEqual(conversationDelivery(turn,[{...attempted,status:"expired"}]),{text:"这条消息未送达",retry:false});
  assert.deepEqual(conversationDelivery({...turn,receipt},[{...attempted,status:"failed",error:"invalid"}]),{text:"回复生成失败",retry:true});
  assert.deepEqual(conversationDelivery({...turn,receipt},[{...attempted,status:"expired",error:"timeout"}]),{text:"回复生成失败",retry:false});
});

test("在原交流回合重试模型步骤，不提交第二次输入或处理其他任务",async()=>{
  const def=mechanismTown(), engine=def.start(), session=bindMioSession(engine,def), ui=mioPlayer(engine,def);
  let calls:string[]=[];
  try {
    session.ordinary({async respond(request){calls.push(request.task);return {text:"invalid"};}});
    await session.say("你今天怎么样？");
    const first=Object.values(interactionView(engine).turns)[0]!;
    assert.equal(first.input,"你今天怎么样？");
    // First turn might be delayed if current action is protected. Advance only until mock work can post failure.
    if(interactionView(engine).jobs["u-"+first.id]?.status==="waiting") await session.advance(DAY_MS/24);
    assert.equal(interactionView(engine).jobs["u-"+first.id]?.status,"failed");
    assert.equal(calls.filter(task=>task==="understand").length,1);
    calls=[];
    await session.retry({kind:"diary"});
    assert.deepEqual(calls,[]);
    await session.retry({kind:"conversation",owner:first.id});
    assert.deepEqual(calls,["understand"]);
    assert.equal(Object.values(interactionView(engine).turns).filter(t=>t.input===first.input).length,1);
    assert.equal(ui.journal().conversation.find(t=>t.id===first.id)?.delivery,"消息处理失败");
    await assert.doesNotReject(async()=>{
      const response=await ui.say("这".repeat(481));
      assert.equal(response.accepted,false);
      assert.equal(response.text,"发送失败，点击重试");
    });
    assert.equal(Object.values(interactionView(engine).turns).filter(t=>t.input!==null).length,1);
  } finally {session.close();ui.close();}
});

test("神谕的登记、即时生效、未实现与错误状态有区别；不把非澪缺席的冲突归给她",async()=>{
  const def=officialTown(), engine=def.start(), ui=mioPlayer(engine,def);
  try {
    await ui.advance(DAY_MS*3);
    const amount=ui.powers().coins!;
    assert.equal(await ui.wish("给澪 25 元"),"神谕已生效");
    assert.equal(ui.powers().coins,amount+25);
    assert.equal(await ui.wish("无定义的离线输入"),"神谕未能生效");
    assert.equal(new Set([oracleLabels.applied,oracleLabels.registered,oracleLabels.impossible,oracleLabels.timeout]).size,4);
    const chain=Object.values(storyView(engine).active)[0]!;
    const closed=(reasons:string[])=>[{...chain,decision:{result:"blocked",reasons}}];
    assert.equal(opportunityOutcome("pending",[]),"契机尚未发生");
    assert.equal(opportunityOutcome("failed",closed(["closed"])),"地点未开放，约定没有成行");
    assert.equal(opportunityOutcome("failed",closed(["absent:lead"])),"澪没有赴约");
    assert.equal(opportunityOutcome("failed",closed(["absent:shiori"])),"约定没有成行");
    assert.equal(opportunityOutcome("fulfilled",[]),"约好的事已经发生");
  } finally {ui.close();}
});
