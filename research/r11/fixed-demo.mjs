import {evaluateHeard, experimentalAppraisal, heardImpact} from "../../src/interaction/appraisal.ts";
import {subjectiveAppraisal} from "../../src/interaction/subjective-appraisal.ts";
import {mioDossierV1} from "../../src/content/town/mio-language.ts";

// Hand-authored engineering probes, not labels generated for the owner's holdout.
const q="我知道你挺累的", p="自己撑着也太惨了", j="嘿，你又搞反啦", g="先把余额全花了";
const profiles={ordinary:{ease:24,trust:20},friend:{ease:76,trust:80},tired:{ease:19,trust:80},stranger:{ease:76,trust:20}};
const probes=[
  {id:"mixed",profile:"ordinary",input:q+"，"+p,items:[{kind:"care",quote:q}],signals:[{kind:"care",quote:q},{kind:"pity",quote:p}],
    links:[{id:"belief:not-a-weakling",relation:"touches",quote:p}]},
  {id:"mixed-no-belief",profile:"ordinary",input:q+"，"+p,items:[{kind:"care",quote:q}],signals:[{kind:"care",quote:q},{kind:"pity",quote:p}],
    links:[{id:"belief:not-a-weakling",relation:"touches",quote:p}],noBeliefs:true},
  ...["friend","stranger","tired"].map(profile=>({id:"tease-"+profile,profile,input:j,items:[{kind:"criticize",quote:j}],
    signals:[{kind:"tease",quote:j}],links:[]})),
  {id:"indirect-goal",profile:"ordinary",input:g,items:[{kind:"suggest",quote:g}],signals:[{kind:"advice",quote:g}],
    links:[{id:"goal:save-book",relation:"conflicts",quote:g}]},
];
for (const {id,profile,input,items,signals,links,noBeliefs} of probes) {
  const subject={...profiles[profile],temperament:42,autonomy:66,goals:["save-book"],
    beliefs:noBeliefs ? [] : mioDossierV1.appraisalBeliefs};
  const plain={...profiles[profile],temperament:42,autonomy:66,goals:["攒钱买一本想读的书"]};
  const common={event:id,actor:"lead",timeline:"local-probes",at:0,source:"model",original:input,items,scope:"personal"};
  for(const [arm,rules] of [["A",undefined],["B",experimentalAppraisal],["C",subjectiveAppraisal]]) {
    const a=evaluateHeard({...common,social:{signals,links}},arm==="C" ? subject : plain,rules);
    console.log(JSON.stringify({id,arm,input,items,signals,links,a,impact:heardImpact(a,subject,{moodScale:2,relationScale:1})}));
  }
}
