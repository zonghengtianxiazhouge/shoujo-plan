'use strict';

// Only the lead's combined diary/review. The host derives this grammar
// independently from the dated material; no arbitrary schema crosses IPC.
const who=require('./voice-hearing.json').format.schema.properties.association.properties.who;
const text={type:'string'};
const nil={type:'null'};
const object=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const optional=field=>({anyOf:[nil,field]});
const list=(items,maxItems,minItems=0)=>({type:'array',items,minItems,maxItems});
function keys(values){
  if(values.length>256||!values.every(x=>typeof x==='string'&&/^[a-z0-9_.-]{1,96}$/i.test(x)))
    throw Error('回顾候选编号不受支持');
  return {type:'string',enum:[...new Set(values)]};
}
module.exports=function reviewFormat(prompt){
  const {voiceReview:v,evidence,goalMenu}=JSON.parse(prompt);
  const sources=[...v.today,...v.earlier,...(v.changes??[]),...(v.previous?[v.previous]:[])];
  const from=list(keys(sources.map(x=>x.id)),6,1);
  const acts=Object.keys(v.activities);
  const available=new Set([...v.today,...v.earlier].map(x=>x.id));
  const lines=(v.quoteChoices??[]).filter(id=>available.has(id));
  const keep=object({text,who,remind:acts.length?optional(keys(acts)):nil,from,
    quoteFrom:lines.length?optional(keys(lines)):nil});
  const review=object({keep:list(keep,v.period==='week'?5:3),impression:optional(object({text,from}))});
  const has=evidence.length>0;
  const ref=has?keys(evidence.map(e=>e.ref)):text;
  const refs=list(ref,Math.min(evidence.length,8));
  const goal=has&&goalMenu?.length?optional(object({key:keys(goalMenu.map(g=>g.key)),ref})):nil;
  return {format:{type:'json_schema',name:'voice_review_v1',strict:true,schema:object({
    diary:text,refs,summaries:list(object({text,refs:{...refs,minItems:has?1:0}}),has?4:0),...(goalMenu?{goal}:{}),review
  })}};
};
