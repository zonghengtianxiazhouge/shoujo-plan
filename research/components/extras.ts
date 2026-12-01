import {Engine} from "json-rules-engine";
import {Compiler,Story} from "inkjs/full";
import {cases,run} from "./world.ts";
import {type Fact,gate, type Clause,type World} from "./wire.ts";
const conditions=(w:Clause)=>({all:[
  ...(w.all??[]).map(fact=>({fact,operator:"equal",value:true})),
  ...(w.none??[]).map(fact=>({fact,operator:"equal",value:false})),
  ...(w.any?[{any:w.any.map(fact=>({fact,operator:"equal",value:true}))}]:[]),
]});
export async function extras(){
  const probes:{clause:Clause;world:World;expected:boolean}[]=[];
  const outcomes={};
  for(const [name,value] of Object.entries(cases)){
    const r=run({...value,guard:(clause,world)=>{const expected=gate(clause,world);probes.push({clause,world,expected});return expected;}});
    Object.assign(outcomes,{[name]:r.state.outcomes});
  }
  const engines=new Map<string,Engine>();const t=performance.now();
  for(const {clause,world,expected} of probes){
    const key=JSON.stringify(clause);
    if(!engines.has(key)){const e=new Engine();e.addRule({conditions:conditions(clause),event:{type:"match"}});engines.set(key,e);}
    const result=await engines.get(key)!.run(world);
    if((result.events.length>0)!==expected)throw Error("rules engine disagreed");
  }
  const scripts=String.raw`VAR submitted = false
VAR room_closed = false
-> checkpoint
=== checkpoint ===
她等在公告栏旁。
* [去看结果] -> result
=== result ===
{ submitted:
  { room_closed:
改订后，展览照常。
  - else:
社团展览照常。
  }
- else:
申请未提交，材料归档。
}
-> END
`;
  const compiled=new Compiler(scripts).Compile().ToJson();
  const ink={};
  for(const [name,outcome] of Object.entries(outcomes) as [string,Record<string,number>][]){
    const a=new Story(compiled); const before=a.ContinueMaximally().trim();
    const saved=a.state.ToJson(); const b=new Story(compiled);b.state.LoadJson(saved);
    let result="";
    for(const story of [a,b]){
      story.variablesState.$("submitted",Object.hasOwn(outcome,"submit"));
      story.variablesState.$("room_closed",Object.hasOwn(outcome,"rebook"));
      story.ChooseChoiceIndex(0);
      const text=story.ContinueMaximally().trim();
      if(result&&text!==result)throw Error("Ink save diverged");result=text;
    }
    if(!before||result!==(name==="intervene"?"改订后，展览照常。":name==="control"?"社团展览照常。":"申请未提交，材料归档。"))throw Error(JSON.stringify({name,before,result}));
    Object.assign(ink,{[name]:{before,result,restored:true}});
  }
  return {ruleEngine:{same:probes.length,distinctRules:engines.size,conditionPassMs:performance.now()-t},
    ink:{compiledBytes:new TextEncoder().encode(compiled).length,cases:ink}};
}
