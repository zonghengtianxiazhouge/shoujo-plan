import { shortText } from "../../model/language.ts";
import type { Json } from "../../core/json.ts";
import { hasPrivateText } from "../../core/private-text.ts";
import { row } from "../../story/schema.ts";
import { person,type Concern,type TurnResult,type Cue,type Source,date } from "./types.ts";
import { DAY_MS } from "../../core/clock.ts";

export function check(ok:unknown):asserts ok {if(!ok)throw Error("心智回执与本人经历不符");}
export const words=(v:unknown,n=160)=>{
  const text=shortText(v,n);
  check(!hasPrivateText(text));return text;
};
export function list<T>(v:Json|undefined,n:number,read:(x:Json)=>T){
  check(Array.isArray(v)&&v.length<=n);return v.map(read);
}
export const reminders=["evening","tomorrow","next_free","read","sketch","eat-lunch","library-read","browse-books","riverside","listen-rain"];
export function concern(v:Json,allowDrop=false):Concern{
  const c=row(v,"text remind","挂念");
  const remind=words(c.remind,32);
  check(person(remind)||reminders.includes(remind));
  return {text:allowDrop&&c.text===""?"":words(c.text),remind};
}
function thought(v:unknown){
  if(v==="")return "";
  const text=words(v,240);
  check(!/[＊*【】]|^[（(]|^(?:澪|她|少女|我)?(?:不由得|下意识地?|轻轻地?|默默地?)?(?:抬起头|低下头|抬眼|低头看|叹了口气|皱了皱眉|转过身|咬了咬|攥紧|看了眼|看了一眼|愣了|停下了)/u.test(text));
  return text;
}
export function turnResult(raw:Json,cue:Cue):TurnResult{
  const v=row(raw,"mind say mood do","人物回应");
  const mind=thought(v.mind),say=v.say===""?"":words(v.say,360);
  check(!/(?:我|我们)(?:原来|果然|就|只|真的|竟然|本来|也|还|真|居然){0,3}是(?:个|一个|你)?(?:(?:你|这个|这款)?游戏(?:里|中)?的?|虚拟的?)?(?:NPC|纸片人|虚拟角色|游戏角色|角色程序|虚拟人物|角色[啊呀。！])|(?:我是|我在)《?少女计划》?(?:里|中)/iu.test(mind+say));
  if(cue.scene==="solo"&&(cue.actor!=="lead"||cue.notice))check(!say);
  let mood:TurnResult["mood"]=null;
  if(v.mood!=null){
    const m=row(v.mood,"feeling about intensity delta","心情");
    const {intensity,delta}=m;
    check((intensity==="light"||intensity==="medium"||intensity==="high")&&(delta===1||delta===0||delta===-1));
    mood={feeling:words(m.feeling,40),about:words(m.about),intensity,delta};
  }
  const d=row(v.do??{},"beat volume concern action","选择");
  const beat=d.beat??"drop",volume=d.volume??"normal";
  check((beat==="drop"||beat==="open"||beat==="leave")&&(volume==="normal"||volume==="whisper"));
  return {mind,say,mood,do:{beat,volume,concern:d.concern==null?null:concern(d.concern,true),
    action:d.action==null?null:typeof d.action==="object"&&!Array.isArray(d.action)&&Object.keys(d.action).length===1&&typeof d.action.candidateId==="string"?
      d.action.candidateId:typeof d.action==="string"?d.action.slice(0,80):"invalid"}};
}

// The caller owns the immutable, already projected ledger. Neither tool can change its scope.
export function lookup(raw:Json,sources:Source[],cutoff:number){
  const none={status:"not_found"} as const;
  try{
    const t=row(raw,"tool query days_back kind date","翻书");
    let matches:Source[];
    if(t.tool==="query_own_record"){
      row(raw,"tool kind date","本人记录");
      check(typeof t.kind==="string"&&["activity","spending","speech","appointment","meal"].includes(t.kind));
      matches=sources.filter(s=>s.at<=cutoff&&date(s.at)===t.date&&s.kind===t.kind);
    }else{
      row(raw,"tool query days_back","回忆");
      check(t.tool==="recall_memory");
      const q=words(t.query,64),days=t.days_back;
      check(typeof days==="number"&&Number.isInteger(days)&&days>=1&&days<=365);
      const terms=q.split(/[ ，、,。]+/u).filter(Boolean);
      matches=sources.filter(s=>s.at<=cutoff&&s.at>=cutoff-days*DAY_MS&&terms.some(w=>s.text.includes(w)||w===s.tag||w===s.peer));
    }
    return matches.length?{status:"ok" as const,records:matches.slice(-16)}:none;
  }catch{return none;}
}
