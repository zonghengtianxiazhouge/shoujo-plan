import { castIds } from "../../src/content/town/cast.ts";
import { reconsiderLife } from "../../src/life/runtime.ts";
import { schoolFeedback } from "../../src/r3/education.ts";
import { publishWorldFact } from "../../src/story/runtime.ts";

// Research-only outward input: same authored feedback delivered to all
// four recipients, through the real observation ledger, before evaluation.
export function installStudyFixture(def){
  const id="r3.lab-assessment", life=def.config.life;
  def.registry.registerBehavior({id,run(ctx,score){
    if(typeof score!=="number"||!Number.isFinite(score)) throw Error("无效的实验反馈分值");
    const result=schoolFeedback([...castIds],null,score);
    if(result) publishWorldFact(ctx,life,result,(c,s,first)=>def.bridge.observed(c,life,s,first));
    for(const actor of castIds) reconsiderLife(ctx,actor,"r3-assessment-delivered");
  }});
  return (engine,grade)=>{engine.runBehavior(id,grade);engine.advanceVirtual(0);};
}
