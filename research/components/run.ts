import {options} from "./variants.ts";
import {trial,run} from "./world.ts";
import {facts,gate,shape,injected,type Clause,type World} from "./wire.ts";
import {jsonlogic} from "./adapters.ts";
import validate from "./validator.generated.cjs";
import {extras} from "./extras.ts";
const sample:Clause[]=[{all:["clubReady"],none:["schoolClosed"]},{all:["submitted"],any:["funded","rebooked"]},{any:["submitted","cancelled"],none:["rebooked"]},{none:["schoolClosed"]}];
let truth=0;
for(let n=0;n<2**facts.length;n++){
  const w=Object.fromEntries(facts.map((f,i)=>[f,Boolean(n&(1<<i))])) as World;
  for(const r of sample){if(gate(r,w)!==jsonlogic(r,w))throw Error("condition delta");truth++;}
}
const good=JSON.parse(injected);
const corpus=[good,null,[],{}, {...good,version:2},{...good,deadline:3.3},{...good,id:"_bad"}, {...good,fallback:"no-such"},
  ...[{}, {all:[]},{all:["clubReady","clubReady"]},{none:[1]},{any:["unknown"]},{all:["submitted"],extra:true}].map(when=>({...good,branches:[{when,end:"display"}]})),
  {...good,branches:[]},{...good,branches:[{when:{all:["submitted"]},result:"display"}]},
];
for(const x of corpus)if(shape(x)!==validate(x))throw Error("schema delta");
const results:Record<string,{result:any;times:number[];medianMs:number}>={};
const entries=Object.entries(options);
for(const [name,o] of entries)results[name]={result:trial(o.factory,o.guard,o.check),times:[],medianMs:0};
for(let i=0;i<9;i++)for(let j=0;j<entries.length;j++){
 const [name,o]=entries[(i+j)%entries.length]!;
 const start=performance.now();run(o);results[name]!.times.push(performance.now()-start);
}
for(const d of Object.values(results))d.medianMs=[...d.times].sort((a,b)=>a-b)[4]!;
console.log(JSON.stringify({truthRows:truth,schemaCorpus:corpus.length,results,extras:await extras()},null,2));
