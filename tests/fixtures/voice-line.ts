import { officialTown } from "../../src/app/town-session.ts";
import { bindMioSession } from "../../src/app/mio-session.ts";
import { InteractionRunner } from "../../src/adapters/interaction-runner.ts";
import { command } from "../../src/interaction/runtime.ts";
import { BEGIN, interactionView } from "../../src/interaction/state.ts";
import { trialOf } from "../../src/interaction/voice-book.ts";
import { MINUTE } from "../../src/life/types.ts";
import { mockSettings } from "../../src/model/tasks.ts";
import { townInteractionMock } from "../../src/model/town-mock.ts";
import { readManualSave, writeManualSave } from "../../src/storage/schemas.ts";

export const voiceTown=officialTown();
export const sightQuestion="你现在信我能看见你了吗？";
export const latest=(engine:ReturnType<typeof voiceTown.start>)=>Object.values(interactionView(engine).turns).at(-1)!;
export function evening(){
  const engine=voiceTown.start(undefined,true);
  engine.advanceVirtual(45*MINUTE);
  return engine;
}
// Four real seconds at 1x before the next eligible, independent activity.
export async function beforeIdle(){
  const engine=evening(),session=bindMioSession(engine,voiceTown);
  try{
    await session.say("我能看见你。");
    engine.advanceVirtual(132*MINUTE-4000);
    return engine;
  }finally{session.close();}
}

export async function voiceFixture(scene:string){
  const engine=evening(),session=bindMioSession(engine,voiceTown);
  try{
    if(scene!=="first"){
      for(const line of ["澪？","澪，你听得见我吗？","是我。","我能看见你。"])await session.say(line);
      const attempt=latest(engine);
      if(trialOf(attempt)!=="wave")throw Error("试探场景没有形成");
      if(scene!=="open"){
        if(scene!=="right"&&scene!=="wrong")throw Error("未知对照");
        await session.say(scene==="right"?"你挥手了。":"你点头了。");
        if(latest(engine).encounter?.answer?.to!==attempt.id)throw Error("答案没有交给澪");
      }
    }
    return readManualSave(writeManualSave(engine.snapshot()));
  } finally{session.close();}
}

// Frozen, synthetic mock *history* of the first comparison. For the same-question
// retest, change the expression context, not what the two people just said.
// No captured player data, provider responses or live credentials.
export async function firstVersionHistory(success:boolean){
  const engine=evening();
  const fixed=[
    ["澪？",null,{move:"look",reading:"uncertain"}],
    ["澪，你听得见我吗？","刚才叫我的……也是你？",{move:"look"}],
    ["是我。","所以，我说话你也听得到……",{move:"nod",reading:"someone"}],
    ["我能看见你。","等一下。……你说，我刚才做了什么？",{move:"testWave"}],
    success?["你挥手了。","……连这个都看得见？你到底在哪儿啊。",{reading:"limited"}] as const:
      ["你点头了。","咦？我刚刚挥的是手。",{reading:"chance"}] as const,
  ] as const;
  let i=0;
  const runner=new InteractionRunner(engine,voiceTown.options,{defaults:mockSettings,tasks:{express:{inputBudget:64_000}}},{mock:{async respond(r){
    if(r.task==="understand")return townInteractionMock.respond(r);
    const [line,say,reaction]=fixed[i++]!;
    if(r.task!=="express"||line!==r.data.input)throw Error("对照历史错位");
    return {text:JSON.stringify({...say?{say,refs:[]}:{silence:true},reaction})};
  }}});
  try{
    for(const [input] of fixed){
      command(engine,BEGIN,{id:"talk-"+engine.historySize,actor:"lead",input,choice:null});
      await runner.run();
      const turn=latest(engine);
      if(!turn.reply&&!turn.silence)throw Error("对照历史未完整送达");
    }
    return readManualSave(writeManualSave(engine.snapshot()));
  }finally{runner.close();}
}
