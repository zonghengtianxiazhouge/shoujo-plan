import { NOTE as mindNote,type Entry as MindEntry } from "../interaction/mind/types.ts";
import type { SimulationEngine } from "../core/engine.ts";
import type { HistoryEntry } from "../core/world.ts";
import type { Fact,LifeConfig } from "../life/types.ts";
import { records,contact,note,type RecordPart,type SchoolPolicy,type Entry } from "../interaction/school-days.ts";
import { heardBy } from "../interaction/school-hearing.ts";
import { isPrivateAction } from "../observation/activity-labels.ts";
import type { Sight } from "../storage/schemas.ts";
import type { Leaf } from "./scrapbook.ts";

type Glimpse={at:number;site:string;place:string;text:string;speech:boolean;index:number;whisper?:string};
export function schoolWatch(engine:SimulationEngine,life:LifeConfig,policy:SchoolPolicy,saved?:Sight){
  const options=[
    ...policy.actors.map(id=>({id,name:life.actors[id]!.label})),
    ...Object.entries(life.places).filter(([,p])=>p.category!=="home").map(([id,p])=>({id:"@"+id,name:p.label}))
  ];
  const allowed=(id:string)=>options.some(o=>o.id===id);
  if(saved&&!allowed(saved.target))throw Error("观察对象无效");
  const sight:Sight={target:saved?.target??"lead",seen:[]};
  let cursor=engine.historySize,visible=false;
  let lines:Glimpse[]=[],lastBook:Leaf[]|undefined,book:Leaf[]=[];
  const watches=(place:string,actors:string[])=>sight.target==="@"+place||actors.includes(sight.target);

  // References point at a committed delivery, not an intention or a whole
  // conversation. Rendering a save can never discover the rest of that scene.
  function read(h:HistoryEntry,index:number,restore?:Map<string,Entry>):Glimpse|undefined{
    if(h.kind!=="note")return;
    const row=(site:string,text:string,speech=false)=>{
      const place=life.places[site];
      if(place&&place.category!=="home")return {index,site,place:place.label,text,speech,at:h.atMs};
    };
    if(h.id===mindNote){
      const e=h.payload as MindEntry;
      if(e.kind!=="heard"||e.missed||!restore&&!watches(e.place,[e.actor,...e.listeners]))return;
      const who=life.actors[e.actor]!.label,peer=life.actors[e.peer]!.label;
      if(!e.say)return row(e.place,who+"没有接话。");
      if(e.whisper){
        const visible=row(e.place,who+"和"+peer+"压低声音交谈。");
        return visible&&{...visible,whisper:[who,peer].sort().join("/")};
      }
      return row(e.place,who+"对"+peer+"说：「"+e.say+"」",true);
    }
    if(h.id===note){
      const part=h.payload as RecordPart;
      if(!contact(part.delivery))return;
      const e=restore?restore.get(part.id):records(engine,h.atMs).find(x=>x.id===part.id);
      const t=e?.thought;
      if(!e||!t?.peer||!e.delivery||h.atMs!==e.delivery.at)return;
      const name=(id:string)=>life.actors[id]!.label;
      const who=name(e.actor),peer=name(t.peer);
      if(!restore&&!watches(e.place,[e.actor,t.peer,...heardBy(e)]))return;
      if(t.say&&t.scope==="only"){
        const visible=row(e.place,who+"和"+peer+"压低声音交谈。");
        return visible&&{...visible,whisper:[who,peer].sort().join("/")};
      }
      if(t.say)return row(e.place,who+(t.gesture?t.gesture+"，":"")+"对"+peer+"说：「"+t.say+"」",true);
      return row(e.place,who+(t.choice==="leave"?"离开了谈话。":t.gesture?t.gesture+"。":e.reply?"没有接话。":"走到"+peer+"身旁。"));
    }
    if(h.id!=="life.action")return;
    const f=h.payload as Fact;
    if(!policy.actors.includes(f.actor)||!restore&&!watches(f.place,[f.actor])||
      isPrivateAction(f.action)||!["start","complete","interrupt","fail"].includes(f.phase)||
      !policy.activities.includes(f.action)&&!policy.director?.some(t=>t.action===f.action)&&
      !["compare-roles","shared-reading","talk-old-friend","lunch-seat","team-project"].includes(f.action))return;
    return row(f.place,life.actors[f.actor]!.label+(f.phase==="complete"?"完成了":f.phase==="start"?"开始了":"停下了")+
      "「"+life.actions[f.action]!.label+"」。");
  }
  // Adjacent whispers are one visible exchange, not a transcript of turns.
  let previous:Glimpse|undefined;
  function remember(line:Glimpse){
    sight.seen.push(line.index);
    const continuation=line.whisper&&previous?.whisper===line.whisper&&line.site===previous.site&&
      line.at-previous.at<=120000;
    previous=line;
    return !continuation;
  }
  if(saved?.seen.length){
    const history=engine.historyTail(cursor),past=new Map(records(engine).map(e=>[e.id,e]));
    for(const i of saved.seen){
      const line=history[i]&&read(history[i]!,i,past);
      if(!line)throw Error("手账没有对应的公开见闻");
      if(remember(line))lines.push(line);
    }
  }
  function sample(onScreen:boolean){
    const start=cursor,wasVisible=visible;
    cursor=engine.historySize;visible=onScreen;
    if(!onScreen||!wasVisible||cursor<=start)return [];
    const added:Glimpse[]=[];
    for(const [i,h] of engine.historyTail(cursor-start).entries()){
      const line=read(h,start+i);
      if(line&&remember(line))added.push(line);
    }
    if(added.length){lines=lines.concat(added);lastBook=undefined;}
    return added;
  }
  function scrapbook(base:Leaf[]){
    if(!lines.length)return base;
    if(lastBook===base)return book;
    lastBook=base;
    const days=new Map<string,Leaf>();
    for(const l of lines){
      const day=new Date(l.at).toISOString().slice(0,10);
      if(!days.has(day))days.set(day,{day,key:day+"/watch",subject:"亲眼所见",items:[],before:[],after:[]});
      days.get(day)!.items.push({id:"seen-"+l.index,at:l.at,title:l.place,line:l.text,site:l.site,place:l.place,...(l.speech?{heard:true as const}:{}),quiet:false,conversations:[]});
    }
    return book=[...base,...days.values()].sort((a,b)=>a.items.at(-1)!.at-b.items.at(-1)!.at);
  }
  return {options,sight,get lines(){return lines;},sample,scrapbook,
    follow(id:string){
      if(!allowed(id))throw Error("不能观察这里");
      if(sight.target===id)return;
      cursor=engine.historySize;sight.target=id;
    }};
}
