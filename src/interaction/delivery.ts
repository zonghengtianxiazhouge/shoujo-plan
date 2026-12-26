import { identifier,type Json } from "../core/json.ts";
import { row } from "../story/schema.ts";
import { heardDialogue } from "./recent-dialogue.ts";
import type { InteractionState,Sent,Turn } from "./types.ts";

export function submitted(value:Json,pointedAt?:string):Sent {
  const v=row(value,"replaces paper service","发送记录");
  if(v.service!==undefined&&v.service!==true||v.paper!==undefined&&(!pointedAt||typeof v.paper!=="boolean"))
    throw Error("发送记录与原话不符");
  if(v.replaces!==undefined)identifier(v.replaces);
  return v as Sent;
}

// An edit is another submitted turn, never a mutation of the old text.
// An outstanding revision only pauses the other attempts. A genuine hearing
// (including a silent response) retires them, even after restoring a save.
export function revisions(s:InteractionState) {
  const roots=new Map<string,string>(), groups=new Map<string,Turn[]>();
  for(const t of Object.values(s.turns)){
    const previous=t.sent?.replaces;
    if(!previous){roots.set(t.id,t.id);continue;}
    const original=s.turns[previous],root=roots.get(previous);
    if(!original?.input||original.actor!==t.actor||!t.input||t.choice||!root||original.at>t.at)
      throw Error("找不到要修改的原话");
    const group=groups.get(root)??[original];
    group.push(t);groups.set(root,group);roots.set(t.id,root);
  }
  const states=new Map<string,"replaced"|"pending"|"failed">();
  for(const group of groups.values()){
    const active=group.filter(t=>heardDialogue(t,Infinity)||["waiting","ready","running"].includes(s.jobs["u-"+t.id]?.status??""));
    if(active.length>1)throw Error("同一句话不能重复送达");
    const chosen=active[0];
    for(const t of group)if(t!==chosen&&!t.receipt)states.set(t.id,!chosen?"failed":chosen.receipt?"replaced":"pending");
  }
  return states;
}

export function mayRevise(s:InteractionState,id:string) {
  const t=s.turns[id],state=revisions(s).get(id);
  return !!t?.input&&t.actor==="lead"&&!t.receipt&&s.jobs["u-"+id]?.status==="failed"&&(!state||state==="failed");
}
