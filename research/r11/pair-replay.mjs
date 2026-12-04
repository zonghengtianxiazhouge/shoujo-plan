import {evaluateHeard, heardImpact} from "../../src/interaction/appraisal.ts";
import {beliefIsActive, subjectiveAppraisal} from "../../src/interaction/subjective-appraisal.ts";

// Take a real accepted interpretation from a fixed donor in each model's
// run. Change only the stated recipient feature, without another API call.
const comparisons=[
  ["pity-belief","pity-lead","pity-no-beliefs","beliefs"],
  ["pity-person","pity-lead","pity-shiori","actor"],
  ["tease-trust","tease-friend","tease-stranger","trust"],
  ["tease-ease","tease-friend","tease-tired","ease"],
];
export function replayPairs(groups) {
  const byPreset=new Map();
  for(const g of groups) {
    const preset=g.manifest.preset;
    if(!preset) continue;
    const key=preset.model+"/"+preset.effort;
    if(!byPreset.has(key)) byPreset.set(key,new Map());
    for(const t of g.trials) if(t.arm==="C") byPreset.get(key).set(t.scene,{...t,batch:g.name});
  }
  const out=[];
  for(const [preset,rows] of byPreset) for(const [pair,donor,other,feature] of comparisons) {
    const from=rows.get(donor), to=rows.get(other);
    const receipt=from?.turn.receipt, a=receipt?.appraisal, b=to?.turn.receipt?.appraisal;
    if(a?.source!=="model" || b?.rules!==subjectiveAppraisal || from.input!==to.input) {
      out.push({preset,pair,donor,other,feature,status:"missing-shared-model-evidence"});
      continue;
    }
    const subjectA=a.subject;
    const subjectB=feature==="actor" ? b.subject : {...subjectA,[feature]:b.subject[feature]};
    if(feature==="trust") subjectB.beliefs=subjectA.beliefs.filter(x=>beliefIsActive(x,subjectB.trust));
    const event={event:a.event,timeline:a.timeline,actor:a.actor,at:a.at,source:"model",
      original:from.input,items:receipt.meanings,scope:receipt.scope,social:a.evidence};
    const derive=(subject,actor)=>{
      const value=evaluateHeard({...event,actor},subject,subjectiveAppraisal);
      return {actor,subject,feelings:value.feelings,used:value.evidence,impact:heardImpact(value,subject,{moodScale:2,relationScale:1})};
    };
    out.push({preset,pair,donor,other,feature,status:"computed",input:event.original,hearing:event.social,
      evidenceBatch:from.batch,from:derive(subjectA,a.actor),to:derive(subjectB,feature==="actor"?b.actor:a.actor)});
  }
  return out;
}
