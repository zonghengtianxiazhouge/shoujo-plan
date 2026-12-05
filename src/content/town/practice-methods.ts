import type { PracticeMethod } from "../../interaction/practice-candidate.ts";
import type { PracticeEvolutionTarget } from "../../interaction/evolution.ts";
import { consumedTrackedItem,energyPreparation } from "../../interaction/practice-sequence.ts";
import { attributeLimit,sum } from "../../life/attributes.ts";
import type { LifeConfig } from "../../life/types.ts";
import { socialTags } from "../../r3/local-social.ts";
import { localSocialPrefix,STORY } from "../../story/runtime.ts";
import type { StoryState } from "../../story/types.ts";
import { townSocial } from "./autonomy.ts";

export const townPracticeMethods={
  libraryNotes:Object.freeze({id:"library-notes",action:"library-read",place:"library",minWorkedMinutes:35,withinMinutes:50}),
  seatedRest:Object.freeze({id:"seated-rest",action:"rest",place:null,minWorkedMinutes:26,withinMinutes:40,
    outcome:Object.freeze({kind:"energy",minGain:2})}),
  basicMeal:Object.freeze({id:"basic-meal",action:"cook",place:null,minWorkedMinutes:23,withinMinutes:40,
    outcome:Object.freeze({kind:"meal",ingredient:"raw-basic",output:"packed-meal"})}),
  peerChat:Object.freeze({id:"peer-chat",action:townSocial.chat,place:null,minWorkedMinutes:12,withinMinutes:25,
    outcome:Object.freeze({kind:"joint"})}),
} as const satisfies Record<string,PracticeMethod>;

export const townEvolutionTargets={
  libraryNotes:{method:townPracticeMethods.libraryNotes,nearActions:["read"],postedHours:true},
} as const satisfies Record<string,PracticeEvolutionTarget>;

export const townPracticeFamilies={...townEvolutionTargets,
  seatedRest:{method:townPracticeMethods.seatedRest,nearActions:["idle","listen-music","park-bench"]},
  basicMeal:{method:townPracticeMethods.basicMeal,nearActions:["cook-fresh","eat-home"]},
  peerChat:{method:townPracticeMethods.peerChat,nearActions:[townSocial.browse,"shared-reading","sit-cafe"]},
} as const satisfies Record<string,PracticeEvolutionTarget>;

/** Bound measurements only: do not turn an ordinary action into a remembered
 * skill or change what the character does. Social readiness is the person's
 * own received commitment, not another person's unspoken willingness. */
export function sampleTownPractice(life:LifeConfig,sequences=false) {
  const rest=townPracticeMethods.seatedRest, cook=townPracticeMethods.basicMeal;
  if(sequences)life.supplyProvenance={"packed-meal":["cook","cook-fresh"]};
  life.practiceSample=(view,f,owner)=>{
    if(f.action===rest.action||sequences&&energyPreparation(life,f.action))
      return {kind:"energy",value:sum(owner.attributes,"energy"),capacity:attributeLimit(life,owner,"energy")};
    if(sequences&&f.phase==="start"){
      const item=consumedTrackedItem(life,f.action);
      if(item){
        const first=owner.nextLot?.(item);
        return {kind:"batch",item,until:first?.until??null,maker:first?.maker??null};
      }
    }
    if(f.action===cook.action&&f.phase==="start"){
      const item=cook.outcome.output;
      return {kind:"stock",item,free:life.inventoryCaps[item]!-sum(owner.resources,item)};
    }
    if(f.action!==townSocial.chat||f.phase!=="start"||!f.origin?.startsWith(localSocialPrefix))return;
    const story=view.getAttribute(STORY) as StoryState, slot=story.active[f.origin]?.slot;
    const peer=slot?.actors.find(a=>a!==f.actor), mark=slot?.commitment;
    if(!peer||!mark||slot.actors.length!==2||!slot.actors.includes(f.actor)||slot.action!==f.action||slot.place!==f.place)return;
    const fact=story.facts[Number(mark.slice(2))];
    if(fact?.id===mark&&fact.chain===f.origin&&(fact.tag===socialTags.arranged||fact.tag===socialTags.revised)&&
      story.observations.some(o=>o.observer===f.actor&&o.fact===mark&&o.channel==="notified"&&o.at<=view.nowMs))
      return {kind:"joint",commitment:mark,peer};
  };
}
