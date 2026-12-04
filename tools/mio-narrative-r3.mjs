// Optional cross-branch check, not a dependency of the formal player or CI.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { profile } from "../src/interaction/context.ts";
import { speakerProfile } from "../src/interaction/speaker-knowledge.ts";
import { interactionView } from "../src/interaction/state.ts";
import { MIO_REVIEW, registerMioNarrativeReview, withMioReviewSnapshot } from "../src/interaction/mio-narrative-review.ts";
import { decodeMioReply, fitMioNarrative } from "../src/model/mio-narrative.ts";
import { providerCompletion } from "../src/adapters/provider-api.ts";
import { flashSettings } from "../src/model/tasks.ts";
import { storyView } from "../src/story/runtime.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";

const path=process.argv[2];
assert.ok(path,"用法：node tools/mio-narrative-r3.mjs <R3 工作树>");
const from=file=>import(pathToFileURL(resolve(path,"src",file)).href);
const [{officialTown},{mechanisms},{directPower},{supportPlan}]=await Promise.all([
  from("app/town-session.ts"),from("r3/types.ts"),from("divine/runtime.ts"),from("content/town/interventions.ts"),
]);
const town=officialTown({r3:mechanisms});
registerMioNarrativeReview(town.registry);
const e=town.start(83), day=86_400_000;
function compiled(engine,input="你今天过得怎么样？") {
  const s=interactionView(engine), p=profile(town.config.life,town.options,
    {nowMs:engine.nowMs,getAttribute:id=>engine.attribute(id)},s,"lead");
  const turn={actor:"lead",input,receipt:null};
  return fitMioNarrative({task:"express",prompt:"",system:"",settings:{...flashSettings,inputBudget:32_000},
    data:{input:turn.input,profile:speakerProfile(town.options,p,false),evidence:[],recent:[]}},engine,s,turn,engine.nowMs);
}
const initial=compiled(e).system;
assert.doesNotMatch(initial,/你和她聊过一会儿|现在愿意考虑请信得过的老师/u);
const plans={6:["teacher","family"],8:["lesson"],9:["reading"],10:["friend"]};
for(let d=1;d<=13;d++){
  e.advanceVirtual(day);
  if(d===4)directPower(e,"funds-4",{operations:[{op:"resource",actor:"lead",key:"cny",delta:205}]});
  for(const k of plans[d]??[])directPower(e,k+"-"+d,supportPlan(k,e.nowMs,k+"-"+d));
}
const old=e.snapshot();
const story=storyView(e);
const encounter=story.observations.filter(o=>o.observer==="lead"&&o.tag==="r3-social-completed").at(-1);
assert.ok(encounter?.fact);
assert.ok(story.facts[Number(encounter.fact.slice(2))]?.actors.includes("chinatsu"));
const proofs=["study-help","study-tutor-return"].map(tag=>story.observations.find(o=>o.tag===tag&&o.observer==="lead")?.id);
assert.ok(proofs.every(Boolean));
e.runBehavior(MIO_REVIEW,{evidence:proofs,reason:"本人两次答疑，R3 合读验证使用已批准的求助文案。"});
const restore=snapshot=>town.restore(withMioReviewSnapshot(readManualSave(writeManualSave(snapshot))));
const changed=restore(e.snapshot());
const before=compiled(restore(old)).system,after=compiled(changed).system;
assert.match(before,/你和她聊过一会儿/u);
assert.match(after,/你和她聊过一会儿/u);
assert.match(after,/现在愿意考虑请信得过的老师点拨一下/u);
assert.doesNotMatch(before,/现在愿意考虑请信得过的老师点拨一下/u);
assert.doesNotMatch(after,/也可能担心欠下人情/u);
assert.deepEqual(storyView(changed),storyView(e));
console.log(JSON.stringify({time:new Date(changed.nowMs).toISOString(),completion:encounter.fact,observation:encounter.id,
  proofs,card:after.split("\n").filter(x=>/你和她聊过|现在愿意考虑/u.test(x))},null,2));
if(process.argv[3]==="--live"){
  const model="gpt-6.2-sol",effort="low",key=process.env.OPENAI_API_KEY;
  assert.ok(key,"需要已配置的 OPENAI_API_KEY");
  for(const input of ["最近你和千夏有碰面吗？","碰到不会的题，你一般怎么办？"]){
    const compiledRequest=compiled(changed,input);
    const result=await providerCompletion({protocol:"responses",baseURL:"https://api.openai.com/v1",effort},
      model,key,compiledRequest.system,compiledRequest.prompt,4096,undefined,async (url,init)=>{
        const response=await fetch(url,init);
        if(response.ok){
          const json=await response.clone().json();
          assert.equal(json.model,model);assert.equal(json.reasoning?.effort,effort);
        }
        return response;
      });
    console.log(JSON.stringify({model,effort,input,reply:decodeMioReply(result.text,[],false)}));
  }
}
