import {castIds} from "../content/town/cast.ts";
import {lifeActor} from "../life/runtime.ts";
import {playerMetric} from "./town-labels.ts";
import {describeAttitude} from "./attitude.ts";
import {observeCalls,readable,type LiveRow} from "../app/live-trace.ts";
import {NOTE,MODE,type Entry} from "../interaction/mind/types.ts";
import type {HistoryEntry} from "../core/world.ts";
import type {Fact,LifeConfig} from "../life/types.ts";
import {element,timeLabel} from "./reading-elements.ts";
import type {PlayerRuntime} from "./runtime.ts";

export function describeChange(event:HistoryEntry,life:LifeConfig){
  const who=(id:string)=>life.actors[id]?.label??id;
  if(event.id===MODE)return event.payload?"已连接模型":"已断开模型";
  if(event.id==="divine.commit")return "神谕已结算";
  if(event.kind!=="note")return;
  if(event.id===NOTE){
    const p=event.payload as Entry,name=who(p.actor);
    switch(p.kind){
      case "turn":{
        const r=p.result;
        if(!r)return name+" · 本轮没有采用模型回复"+(p.error?"，请求或校验失败":"");
        return name+(r.say?" 说「"+r.say+"」":" 没有说话")+(r.mood?" · 感到"+r.mood.feeling:"")+
          (p.decision?" · "+p.decision:"")+(p.booking?" · 已约好 "+timeLabel(p.booking.time):"")+(p.ignored?" · 有动作未执行":"");
      }
      case "heard":return p.booking?name+" 和"+who(p.peer)+"约好了":
        p.missed?who(p.peer)+" 错过了"+name+"的话":p.say?name+" 的话被"+p.listeners.map(who).join("、")+"听到了":name+" 没有出声";
      case "judge":return name+" · "+(p.changes.map(c=>describeAttitude(c.from)+" → "+describeAttitude(c.to)).join("，")||"判断没有改变");
      case "review":return name+" · 写下日记，整理了 "+p.value.memory_cards.length+" 条记忆";
      case "growth":return name+" · "+(p.patch?"更新了人物设定，原因是"+p.patch.reason:"本次未改变性格");
    }
  }
  if(event.id==="life.action"){
    const f=event.payload as Fact;
    if(f.phase==="progress")return;
    const verb={start:"开始",complete:"完成",interrupt:"中断",resume:"继续",abandon:"放弃",fail:"未能完成"}[f.phase];
    return who(f.actor)+" 在"+(life.places[f.place]?.label??f.place)+verb+(life.actions[f.action]?.label??f.action);
  }
  if(event.id==="life.resource"){
    const r=event.payload as {actor:string;resource:string;delta:number;balance:number};
    const item=r.resource===life.economy?.currency?"现金":life.economy?.items[r.resource]?.label??r.resource;
    return who(r.actor)+" · "+item+" "+(r.balance-r.delta)+" → "+r.balance;
  }
  const labels:Record<string,string>={"life.schedule":"日程有变化","life.opportunity":"处理了活动机会","life.external":"执行了生活指令",
    "story.fact":"记录了一件新经历","town.ending":"小镇已进入结局","life.stock":"店铺库存有变化"};
  return labels[event.id];
}
function format(text:string){
  try{
    return JSON.stringify(JSON.parse(text),(key,value)=>{
      if((key==="content"||key==="input"||key==="text")&&typeof value==="string"&&value.startsWith("{")){
        try{return JSON.parse(value);}catch{ /* plain text */ }
      }
      return value;
    },2);
  }catch{return text;}
}

export function liveConsole(world:PlayerRuntime){
  const panel=element("aside"),bar=element("header"),list=element("div"),filter=element("select");
  panel.id="live-console";panel.hidden=true;panel.ariaLabel="全知调试窗";
  const title=element("strong","","全知视角"),clear=element("button","","清空"),fold=element("button","","收起");
  filter.ariaLabel="筛选记录";
  for(const name of ["全部","发出","收到","变化","失败"])filter.add(new Option(name,name));
  bar.append(title,filter,clear,fold);panel.append(bar,list);document.body.append(panel);
  const empty=element("p","","正在观察。展开记录可看正文，关闭全知视角后清空。");
  list.append(empty);
  let current:PlayerRuntime["debugEngine"],stop:(()=>void)|undefined,timer:number|undefined,cursor=0,size=0;
  const rows:{node:HTMLDetailsElement;kind:string;size:number}[]=[];
  function metrics(){
    const engine=current;
    const result=new Map<string,number>();
    if(engine&&world.game?.aoniwa)for(const id of castIds){
      const person=lifeActor({getAttribute:key=>engine.attribute(key)},id);
      for(const [key,value] of Object.entries({...person.attributes,...person.mood.immediate})){
        const name=playerMetric(key);
        if(name)result.set(id+" "+name,Math.round(value*100)/100);
      }
    }
    return result;
  }
  let previous=new Map<string,number>();
  function reset(){
    previous=metrics();
    list.replaceChildren(empty);empty.hidden=false;rows.length=size=0;
    cursor=current?.historySize??0;
  }
  function visible(kind:string){return filter.value==="全部"||filter.value===kind;}
  function append(row:LiveRow){
    if(!current||current!==world.debugEngine)return;
    const node=element("details"),head=element("summary"),badge=element("b","",row.kind);
    node.dataset.kind=row.kind;
    head.append(element("time","",timeLabel(row.at)),badge,element("span","",row.title));
    node.append(head);
    node.ontoggle=()=>{
      if(node.open&&!node.querySelector("pre"))node.append(element("pre","",format(row.detail)));
      else if(!node.open)node.querySelector("pre")?.remove();
    };
    node.hidden=!visible(row.kind);
    if(!node.hidden)empty.hidden=true;
    list.insertBefore(node,empty.nextSibling);
    size+=row.detail.length;
    rows.push({node,kind:row.kind,size:row.detail.length});
    while(rows.length>150||size>1600000){
      const old=rows.shift()!;size-=old.size;old.node.remove();
    }
    if(list.scrollTop<8)list.scrollTop=0;
  }
  function poll(){
    sync();
    const engine=current;
    if(!engine||engine.historySize===cursor||!world.game)return;
    const count=engine.historySize-cursor;
    cursor=engine.historySize;
    const life=world.game.life();
    for(const event of engine.historyTail(Math.min(count,300))){
      const caption=describeChange(event,life);
      if(caption)append({kind:"变化",at:event.atMs,title:readable(caption),detail:readable(JSON.stringify(event.payload))});
    }
    const next=metrics();
    for(const id of castIds){
      const changes:string[]=[];
      for(const [key,value] of next){
        const from=previous.get(key);
        if(key.startsWith(id+" ")&&from!==undefined&&from!==value)
          changes.push(key.slice(id.length+1)+" "+from+" → "+value);
      }
      if(changes.length)append({kind:"变化",at:engine.nowMs,title:life.actors[id]!.label+" · "+changes.slice(0,2).join("，")+
        (changes.length>2?" 等 "+changes.length+" 项":""),detail:changes.join("\n")});
    }
    previous=next;
    if(count>300)append({kind:"变化",at:engine.nowMs,title:"快速推进，已抽取最近 300 条事件",detail:"可在时间线回看当天经历。"});
  }
  function detach(){
    stop?.();stop=undefined;window.clearInterval(timer);current=undefined;reset();
  }
  function sync(){
    if(current===world.debugEngine)return;
    detach();current=world.debugEngine;panel.hidden=!current;
    if(current){
      reset();stop=observeCalls(current,row=>append(row));
      timer=window.setInterval(poll,200);
    }
  }
  filter.onchange=()=>{
    for(const row of rows)row.node.hidden=!visible(row.kind);
    empty.hidden=rows.some(row=>!row.node.hidden);list.scrollTop=0;
  };
  clear.onclick=()=>{reset();if(current)stop=observeCalls(current,row=>append(row));};
  fold.onclick=()=>{
    list.hidden=!list.hidden;filter.hidden=clear.hidden=list.hidden;
    if(!list.hidden)reposition();
    fold.textContent=list.hidden?"展开":"收起";
  };
  let offset:{x:number;y:number}|undefined;
  title.onpointerdown=e=>{
    const box=panel.getBoundingClientRect();offset={x:e.clientX-box.left,y:e.clientY-box.top};
    title.setPointerCapture(e.pointerId);
  };
  title.onlostpointercapture=()=>{offset=undefined;};
  title.onpointermove=e=>{
    if(!offset)return;
    panel.style.left=Math.max(0,Math.min(innerWidth-panel.offsetWidth,e.clientX-offset.x))+"px";
    panel.style.top=Math.max(0,Math.min(innerHeight-panel.offsetHeight,e.clientY-offset.y))+"px";
  };
  const reposition=()=>{panel.style.left=panel.style.top="";};
  window.addEventListener("resize",reposition);
  return {sync,destroy(){detach();window.removeEventListener("resize",reposition);panel.remove();}};
}
