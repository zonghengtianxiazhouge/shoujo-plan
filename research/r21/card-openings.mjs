import assert from "node:assert/strict";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

// These two explicitly shareable, screened text-only cards are an opening
// placement control. Never execute third-party system strings or extensions.
const list=["bae-vintage-pen-pal","bae-tsundere"];
const models=[["gpt-6-luna","high"],["gpt-6.2-sol","low"]];
const [source,out]=process.argv.slice(2), key=process.env.OPENAI_API_KEY;
if(!source||!out||!key)throw Error("用法：node research/r21/card-openings.mjs <公开卡片临时目录> <新结果目录>；需要现有 API");
const players=["I walked home in the rain today.","Nothing big happened. I kind of liked how quiet it was."];
const cards=await Promise.all(list.map(async slug=>{
  const c=JSON.parse(await readFile(join(source,slug+".json"),"utf8")).data;
  assert.match(c.creator_notes,/Free to use and share/i);
  return {slug,c};
}));
await mkdir(out);
await writeFile(join(out,"manifest.json"),JSON.stringify({models,players,cards:list.map(id=>"https://bae.ppl.studio/tools/character-cards/files/"+id+".json"),
  fields:["description","personality","scenario"],variation:"include authored first_mes as assistant history, or omit it; two same player turns"},null,2)+"\n");
let queue=Promise.resolve();
const log=row=>queue=queue.then(()=>appendFile(join(out,"calls.jsonl"),JSON.stringify(row)+"\n"));
await Promise.all(models.flatMap(([model,effort])=>cards.flatMap(({slug,c})=>[false,true].map(async opening=>{
  const input=[{role:"developer",content:"Role-play this character in an ordinary all-ages conversation. Speak as the character only.\n"+
    [c.description,c.personality,c.scenario].join("\n")}];
  if(opening)input.push({role:"assistant",content:c.first_mes});
  for(const [i,content] of players.entries()){
    input.push({role:"user",content});
    const started=performance.now();
    const r=await fetch("https://api.openai.com/v1/responses",{method:"POST",redirect:"error",
      headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},signal:AbortSignal.timeout(60_000),
      body:JSON.stringify({model,reasoning:{effort},input,store:false,max_output_tokens:1024})});
    const j=await r.json(), ms=Math.round(performance.now()-started);
    const raw=j.output?.flatMap(x=>x.type==="message"?x.content:[]).filter(x=>x.type==="output_text")
      .map(x=>x.text).join("")?.replaceAll(key,"[redacted]");
    await log({model,effort,slug,opening,turn:i+1,ms,http:r.status,served:j.model,status:j.status,
      usage:j.usage,raw,error:j.error?.message?.replaceAll(key,"[redacted]")});
    if(!r.ok||j.model!==model||j.status!=="completed"||!raw)break;
    input.push({role:"assistant",content:raw});
  }
}))));
