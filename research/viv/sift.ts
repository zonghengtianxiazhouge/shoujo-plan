import { EntityType, constructTreeDiagram, initializeVivRuntime, runSiftingPattern } from "@siftystudio/viv-runtime";
import bundle from "./campus.json" with {type:"json"};
import { lean } from "./lean.ts";
export async function siftOnly(){
  const history=lean().s.history;
  const entities:Record<string,any>={};
  for(const id of ["lead","peer"]){
    entities[id]={entityType:EntityType.Character,id,name:id,location:"room",
      memories:Object.fromEntries(history.filter(x=>x.seenBy.includes(id)).map(x=>[x.id,{forgotten:false,
        salience:8,associations:x.kind==="rebook"||x.kind==="submit"?["repair"]:[]}]))};
  }
  entities.room={entityType:EntityType.Location,id:"room",name:"room"};
  const ancestors=(id:string):string[]=>{const x=history.find(t=>t.id===id)!;return [...new Set(x.causes.flatMap(a=>[a,...ancestors(a)]))];};
  for(const x of history){
    entities[x.id]={entityType:EntityType.Action,id:x.id,name:x.kind,location:"room",timestamp:x.time,timeOfDay:null,
      initiator:"lead",partners:["lead"],recipients:x.seenBy.filter(id=>id!=="lead"),bystanders:[],present:x.seenBy,
      active:x.seenBy,ancestors:ancestors(x.id),causes:x.causes,
      caused:history.filter(t=>t.causes.includes(x.id)).map(t=>t.id),
      descendants:history.filter(t=>ancestors(t.id).includes(x.id)).map(t=>t.id),relayedActions:[],
      tags:[],report:null,gloss:null,importance:5,scratch:{},bindings:{lead:["lead"]}};
  }
  const read=(id:string)=>structuredClone(entities[id]);
  const denied=()=>{throw Error("read-only sifting adapter cannot write");};
  initializeVivRuntime({contentBundle:{...bundle,actions:{},plans:{},metadata:{...bundle.metadata,referencedFunctionNames:[]}},
    adapter:{getEntityView:read,getEntityLabel:(id)=>read(id).name,getCurrentTimestamp:()=>10080,
    getEntityIDs:type=>Object.keys(entities).filter(id=>entities[id].entityType===type),getVivInternalState:()=>null,
    saveVivInternalState:denied,saveActionData:denied,provisionActionID:denied,saveCharacterMemory:denied,
    saveItemInscriptions:denied,debug:{validateAPICalls:true}}});
  const match=await runSiftingPattern({patternName:"repaired-day",precastBindings:{protagonist:["peer"]}});
  const graph=await constructTreeDiagram({actionID:"display",ansi:false});
  if(!match?.repair?.some(x=>x==="rebook"||x==="submit")||!graph.includes("closure")||!graph.includes("display"))throw Error("sifting-only regression");
  return {match,graph,notes:"Read-only Viv query/diagram over the host's own trace; no Viv planner or execution enabled."};
}
