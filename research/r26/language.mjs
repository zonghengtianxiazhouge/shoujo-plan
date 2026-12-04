import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const material=JSON.parse(readFileSync(new URL("./materials.json",import.meta.url),"utf8"));
const choices={
  daily:{plain:[2,16],full:[0,1]}, listen:{plain:[13,14],full:[2,4]},
  interest:{plain:[3,5],full:[3,5]}, help:{plain:[15,3],full:[6]},
  boundary:{plain:[6,9],full:[7]},
};
export const arms=["T0","T1","T2","T3","T4"];
export function examples(arm,topic,slot=0){
  if(!["T2","T3","T4"].includes(arm))return null;
  const selected=choices[topic];
  if(!selected)return null;
  const title="以下是作者写的交流示范，只看接话方式；不是这些人发生过的事，不是固定台词。";
  if(arm==="T3"){
    const row=material.tracks[selected.full[slot%selected.full.length]];
    return [title,...row[2].map(([p,m])=>"玩家："+p+"\n澪："+m)].join("\n\n");
  }
  return [title,...selected.plain.map(id=>{
    const x=material.single.find(r=>r.id===id);
    return "前情："+x.context+(x.player?"\n玩家："+x.player:"")+"\n澪："+x.positive+
      (arm==="T4"?"\n本场不合适的接法："+x.negative:"");
  })].join("\n\n");
}

export function speechRequest(b,f,arm,{topic,slot=0,parts=[],recent}={}){
  assert.ok(arms.includes(arm)||arm==="T5"&&parts.length>1);
  const use=arm==="T5"?parts:[arm];
  const style=use.includes("T1");
  const p=recent===undefined?f.packet:{...f.packet,recent:[]};
  const persona=style?b.actor.viewPersona(p.persona,
    b.cardAt(b.town.restore(b.readManualSave(f.settled))),{author:true}):p.persona;
  const body=!style&&recent===undefined?f.newRequest:b.reference.request(b.freeRequest({...p,persona}));
  assert.equal(body.input.length,2);
  const notes=[];
  if(recent!==undefined){
    notes.push(...b.actor.pairedHistory({...p,recent}).map(x=>x.role==="user"?
      b.service.msg("developer","来话（仅本段研究交谈，不代表所述事实发生）：\n"+JSON.stringify(x.content)):x));
  }
  const n=use.map(x=>examples(x,topic,slot)).filter(Boolean);
  assert.ok(n.length<=1,"组合试验只接受一种示范材料");
  notes.push(...n.map(x=>b.service.msg("developer",x)));
  return notes.length?{...body,input:[body.input[0],...notes,body.input[1]]}:body;
}

// Actor materials and facts live in separate fields. Program rules remain in
// the original external state/receipt/audit path, never rephrased as traits.
export function expressionView(p,persona=p.persona){
  return {
    literary:persona.tendencies,
    knowledge:{identity:persona.identity,history:persona.knownHistory,relationships:persona.selfKnownRelationships,
      situation:p.situation,relations:p.relations,recalled:p.recalled,life:p.life,details:p.details,absence:p.absence,recent:p.recent},
    program:{receipts:p.storeReceipts,disposition:p.disposition,mayKeepSilent:p.mayKeepSilent},
  };
}
