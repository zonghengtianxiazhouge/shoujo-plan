import assert from "node:assert/strict";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
const [reference,candidate]=process.argv.slice(2);
const cases = [
  {input:"你今天很辛苦。做得真棒！",value:{items:[{kind:"care",quote:"很辛苦"},{kind:"praise",quote:"真棒"}],scope:"personal"}},
  {input:"你很辛苦，但我有点失望。",value:{items:[{kind:"care",quote:"很辛苦"},{kind:"criticize",quote:"有点失望"}],scope:"personal"}},
  {input:"我建议一起看书。",value:{items:[{kind:"suggest",quote:"我建议一起看书"}]}},
  {input:"请替我算一道题。我今天下雨没出门。",value:{items:[{kind:"request",quote:"请替我算一道题"},{kind:"share",quote:"我今天下雨没出门"}],
    scope:{personal:["我今天下雨没出门。"]}}},
  {input:"你记得昨晚听见了什么吗？",value:{items:[],scope:"past"}},
  {input:"我保证不会失约。",value:{items:[{kind:"promise",quote:"我保证不会失约"}],scope:"personal"}}
];
async function evaluate(root){
  const module = path=>import(pathToFileURL(resolve(root,"src",path)).href);
  const [{officialTown},{command},{BEGIN,WORK,interactionView},{packet},{fitRequest,mockSettings},{writeManualSave}] =
    await Promise.all(["app/town-session.ts","interaction/runtime.ts","interaction/state.ts","interaction/work.ts",
      "model/tasks.ts","storage/schemas.ts"].map(module));
  const town = officialTown(), data=[];
  for(const [index,scene] of cases.entries()){
    const e=town.start(20261206,"aoniwa");e.advanceVirtual(60*60000);
    const id="same-"+index, ticket={id:"u-"+id,task:"understand",timeline:interactionView(e).timeline};
    command(e,BEGIN,{id,actor:"lead",input:scene.input});
    command(e,WORK,{...ticket,op:"claim",attempt:0,refs:[]});
    command(e,WORK,{...ticket,op:"result",attempt:1,mode:"model",value:scene.value});
    const s=interactionView(e), req=fitRequest({defaults:mockSettings},packet(s,town.options,s.jobs["v-"+id],e));
    data.push({snapshot:JSON.stringify(e.snapshot()),manual:writeManualSave(e.snapshot()),prompt:req.prompt,system:req.system});
  }
  return data;
}
assert.deepEqual(await evaluate(candidate),await evaluate(reference));
console.log(cases.length+" scenes: complete snapshot, manual save, frozen request and system prompt byte-identical to 57ad362.");
