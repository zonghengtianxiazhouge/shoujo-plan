export const facts=["schoolClosed","clubReady","rebooked","submitted","funded","cancelled","settle"] as const;
export const endings=["rebook","meet","submit","miss-form","grant","cancel-grant","display","archive"] as const;
export type Fact=typeof facts[number];
export type Outcome=typeof endings[number];
export type Clause={all?:Fact[];any?:Fact[];none?:Fact[]};
type Branch={when:Clause;end:Outcome};
export type Def={id:string;version:1;notBefore:number;deadline:number;branches:Branch[];fallback:Outcome};
export type World=Record<Fact,boolean>;
export type Gate=(when:Clause,world:World)=>boolean;
const list={type:"array",minItems:1,maxItems:7,uniqueItems:true,items:{enum:facts}};
const end={enum:endings};
export const schema={type:"object",additionalProperties:false,required:["id","version","notBefore","deadline","branches","fallback"],
  properties:{id:{type:"string",pattern:"^[a-z][a-z0-9-]{0,35}$"},version:{const:1},notBefore:{type:"integer",minimum:0,maximum:10080},
  deadline:{type:"integer",minimum:0,maximum:10080},fallback:end,branches:{type:"array",minItems:1,maxItems:5,items:{
    type:"object",additionalProperties:false,required:["when","end"],properties:{end,when:{type:"object",minProperties:1,additionalProperties:false,properties:{all:list,any:list,none:list}}}}}}};
const obj=(x:any)=>x!==null && typeof x==="object" && !Array.isArray(x);
const keys=(x:any,n:string[])=>obj(x)&&Object.keys(x).length===n.length&&n.every(k=>Object.hasOwn(x,k));
const timestamp=(x:any)=>Number.isInteger(x)&&x>=0&&x<=10080;
export function shape(x:any):boolean{
  if(!keys(x,["id","version","notBefore","deadline","branches","fallback"])||typeof x.id!=="string"||
   !/^[a-z][a-z0-9-]{0,35}$/.test(x.id)||x.version!==1||!timestamp(x.notBefore)||!timestamp(x.deadline)||
   !endings.includes(x.fallback)||!Array.isArray(x.branches)||x.branches.length<1||x.branches.length>5) return false;
  return x.branches.every((b:any)=>keys(b,["when","end"])&&endings.includes(b.end)&&obj(b.when)&&
    Object.keys(b.when).length>0&&Object.entries(b.when).every(([k,v])=>["all","any","none"].includes(k)&&Array.isArray(v)&&
      v.length>=1&&v.length<=7&&new Set(v).size===v.length&&v.every(i=>facts.includes(i))));
}
export function accept(raw:string, now:number, has:(id:string)=>boolean, checker=shape):Def{
  if(new TextEncoder().encode(raw).length>4096)throw Error("oversize");
  const x=JSON.parse(raw);
  if(!checker(x))throw Error("schema");
  if(x.notBefore<now||x.deadline<x.notBefore||has(x.id))throw Error("time or duplicate");
  const actions=[...x.branches.map((b:Branch)=>b.end), x.fallback] as Outcome[];
  if(x.id!=="exhibition"||actions.some(y=>y!=="display"&&y!=="archive")||new Set(actions).size!==actions.length)throw Error("host capability");
  return x;
}
export const gate:Gate=(w,f)=>(!w.all||w.all.every(k=>f[k]))&&(!w.any||w.any.some(k=>f[k]))&&(!w.none||!w.none.some(k=>f[k]));
export const initial:Def[]=[
 {id:"room",version:1,notBefore:2880,deadline:2880,branches:[{when:{all:["schoolClosed"]},end:"rebook"}],fallback:"meet"},
 {id:"form",version:1,notBefore:4320,deadline:5760,branches:[{when:{all:["clubReady"],none:["schoolClosed"]},end:"submit"}],fallback:"miss-form"},
 {id:"funding",version:1,notBefore:0,deadline:7200,branches:[{when:{all:["submitted"],none:["rebooked"]},end:"grant"},{when:{all:["cancelled"]},end:"cancel-grant"}],fallback:"cancel-grant"},
];
export const injected=JSON.stringify({id:"exhibition",version:1,notBefore:7920,deadline:7920,branches:[{when:{all:["submitted"],any:["rebooked","funded"]},end:"display"}],fallback:"archive"});
export type Step={time:number;world:World};
export type Flow={tick(step:Step):Outcome|null;save():unknown;stop():void};
export type Factory=(d:Def, g:Gate, saved?:any)=>Flow;
export function decide(d:Def,g:Gate,step:Step):Outcome|null{
  if(step.time<d.notBefore)return null;
  return d.branches.find(b=>g(b.when,step.world))?.end??(step.time>=d.deadline?d.fallback:null);
}
export const simple:Factory=(d,g,saved)=>{let state=saved?.state??"waiting";return {
  tick(step){if(state!=="waiting")return null;const out=decide(d,g,step);if(out!==null)state=out;return out;},
  save:()=>({state}),stop(){}
};};
