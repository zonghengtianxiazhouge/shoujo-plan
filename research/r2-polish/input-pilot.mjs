import assert from "node:assert/strict";
import {mkdir,readFile} from "node:fs/promises";
import {resolve,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {load,allowed} from "./pin.mjs";
import {everydayScenes,everydayTracks,everydayMove} from "./everyday.mjs";
const [archive,existing,dir,replay]=process.argv.slice(2),rt=await load(archive);
const local=resolve(fileURLToPath(new URL("./local/",import.meta.url))),out=resolve(dir);
assert.ok(out.startsWith(local+sep));await mkdir(out);
const log=rt.b.service.logAt(out),call=rt.client(log);
const previous=(await readFile(resolve(existing,"results.jsonl"),"utf8")).trim().split(/\r?\n/u).map(JSON.parse);
const roots=["low-stakes","disagree","book-corner"];
const openings=["一出地铁，手里那个袋子底就破了。","海报贴出来了。上头名字写了一排，就是没我的。","这本书有一页印反了。我还以为作者在藏线索。"];
const cases=replay?(await readFile(resolve(replay,"sample.jsonl"),"utf8")).trim().split(/\r?\n/u).map(JSON.parse)
 .filter(x=>x.kind==="new-opening"&&x.mio).map(x=>({...x,kind:"same-context-new-player",
   scenario:{...everydayTracks.find(s=>x.scenario.id.startsWith(s.id)),id:x.scenario.id+"-replay"}})):
 everydayTracks.flatMap((scenario,i)=>["new-opening","existing-context"].map(kind=>{
 const old=previous.find(x=>x.id===roots[i]+".baseline.2");
 assert.ok(old?.turn&&old.actualDelivery.text);
 return {scenario:{...scenario,id:scenario.id+"-"+kind},kind,
   player:kind==="new-opening"?openings[i]:old.turn.p.originalSpeech,
   mio:kind==="new-opening"?null:old.actualDelivery.text};
}));
await rt.b.service.pool(cases,async x=>{
  if(x.mio===null){
    const scene=everydayScenes.find(e=>e.id===x.scenario.scene),
      f=rt.context.fromFixture(rt.b,rt.b.reference.make({...scene,id:x.scenario.id,text:x.player,prior:undefined}));
    const actor=rt.context.bodyFor(rt.b,f,"P",allowed);
    const a=await call(x.scenario.id,"actor",actor.body);
    if(a.error){await log("sample",{...x,response:{error:a.error}});return;}
    x.mio=rt.context.decode(rt.b,"P",actor.p,a.raw).text;
  }
  const lane=rt.context.timeline();
  lane.add("user",x.player,10);lane.add("assistant",x.mio,10);
  const m=await everydayMove(rt,call,lane,x.scenario,10,2,allowed);
  await log("sample",{...x,response:m});
  console.log(JSON.stringify({id:x.scenario.id,text:m.text,error:m.error??null,state:m.state}));
},6);
