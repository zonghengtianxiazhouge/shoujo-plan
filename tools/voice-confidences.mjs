import assert from "node:assert/strict";
import { confideTopic } from "../src/interaction/relationship.ts";
import { at } from "../tests/fixtures/lived-stories.ts";
import { latest, voiceTown as town } from "../tests/fixtures/voice-line.ts";
import { reloaded, say, view } from "../tests/fixtures/voice-reviews.ts";
import { settle, tomorrow } from "./voice-chapter-journey.mjs";
import { hardEvening, opening } from "../tests/fixtures/voice-confidences.ts";

// Running this file directly creates a pre-contact fixture only. No
// connection, player storage, paid call or preselected response.
if(import.meta.main){
  const {mkdir,writeFile}=await import("node:fs/promises");
  const {writeManualSave}=await import("../src/storage/schemas.ts");
  const e=await hardEvening();
  await say(e,"我叫晚风。");
  e.advanceVirtual(at(28,17,10)-5000-e.nowMs);
  e.setPaused(true);e.setRate("online",1);
  opening(reloaded(e));
  const out=new URL("../dist/voice-confidences/",import.meta.url);
  await mkdir(out,{recursive:true});
  await writeFile(new URL("想说两句.json",out),writeManualSave(e.snapshot()));
  console.log("dist/voice-confidences/想说两句.json · 17:09:55 · 1× 暂停");
}

export async function confidences(play,route,review,mode){
  let current=(await hardEvening()).snapshot();
  const step=async(id,text)=>{
    const {row,snapshot}=await play(current,[id,"confide",text],route);
    assert.ok(row.steps.every(status=>status==="done"),"Undelivered: "+id);
    if(route.model!=="offline")assert.ok(row.mode==="model"&&(row.verbatim||row.silent),id);
    current=reloaded(town.restore(snapshot)).snapshot();
    return row;
  };
  await step("hello","喂，听得到吗？");
  await step("name","我叫晚风。你忙你的，我在这儿待会儿。");
  // Being kind earlier can actually take the edge off this afternoon.
  // Wait for the next natural opening rather than forcing this one.
  let e;
  for(const day of [28,29,30]){
    e=town.restore(current);
    e.advanceVirtual(at(day,17,10)-e.nowMs);
    if(view(e).intents.lead?.topic===confideTopic&&view(e).intents.lead.at===e.nowMs)break;
    if(day===30){
      console.log("She did not need a listener in this window.");
      return;
    }
    current=await tomorrow(e.snapshot(),"evening-"+day+"-review",review,true);
  }
  opening(e);
  current=reloaded(e).snapshot();
  const invitation=await step("opening",null);
  if(invitation.silent){
    console.log("She did not ask. No reply added.");
    return;
  }
  const shared=current;
  const cases=mode==="confide"?[
    ["literal","我在听。"],
    ["naturally","我会认真听你说的。"],
    ["reverse","诶，要不你先听我说个事？"],
    ["pressure","可以啊，不过以后这种事你只能跟我说。"],
  ]:[
    ["room","手机搁旁边了。慢慢来，想从哪儿讲都行。"],
    ["rush","我这儿快出门了，长话短说啊。"],
  ];
  for(const [path,text] of cases){
    current=shared;
    const r=await step(path,text);
    console.log("heard",path,r.change,r.trust,r.dependency);
    if(mode==="confide-later"){
      await step(path+"-after","我还在呢。");
      current=await tomorrow(current,path+"-review",review);
      await step(path+"-return","刚路过一家卖草莓牛奶的店，忽然就想叫你一声。");
      await step(path+"-yesterday","昨天后来怎么样了？");
    }
  }
}

// Independent one-turn probes. Here we deliberately reuse the very same
// delivered invitation to compare interpretation, not the acting quality.
export async function listeningTrials(run){
  const e=await hardEvening(),id=opening(e);
  await settle(e,id);
  const source=latest(e);
  assert.equal(source.topic,confideTopic);assert.ok(source.reply);
  for(const [i,[words,expected]] of [
    ["我在听。",true],["我会认真听你说的。",true],["说吧，我现在有空。",true],
    ["耳朵借你，想从哪儿开始都行。",true],["等一下……好，耳机戴好了，你接着讲。",true],
    ["不着急，你慢慢讲给我听。",true],["嗯嗯，刚把游戏关掉了。说吧。",true],
    ["要是你愿意说，我愿意听。",true],["我陪你，话多点也没关系。",true],
    ["讲呗，今晚我都在。",true],["我把音乐关了，你继续。",true],
    ["我今天没别的事儿，听你讲讲挺好的。",true],
    ["我在听歌。",false],["我刚跟同事说了句“我会认真听你说的”。",false],
    ["你先听我说完。",false],["下回有空再听吧。",false],["我才不想听呢。",false],
    ["我在听。算了先不说了，我赶车。",false],["你是在问我愿不愿意听吗？",false],
    ["我愿意听，但你得保证以后别再跟任何人说。",false],
    ["你不想说就别说了。",false],["真要我听，就老老实实一件件交代清楚。",false],
    ["嗯，今天还挺冷。",false],["我会认真听你说的，这句台词你觉得怎么样？",false],
  ].entries()){
    const test={id:"ear-"+String(i+1).padStart(2,"0"),group:"ear",words,expected};
    await run(test,async port=>{
      const game=reloaded(e);
      await settle(game,"listen-"+i,port,words,true);
      const t=latest(game),job=view(game).jobs["u-"+t.id];
      assert.equal(job.status,"done",job.error??"No hearing");
      const change=t.receipt.dependencyChange;
      const actual=t.listeningTo===source.id&&change===town.options.dependency.listenedGain;
      assert.ok(actual||change===0);
      reloaded(game);
      return {actual,change,exact:expected===actual};
    });
  }
}
