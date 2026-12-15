import { DAY_MS } from "../core/clock.ts";
import type { Signal } from "../model/voice-hearing.ts";
import type { VoiceBook } from "./voice-book.ts";
import type { Turn } from "./types.ts";

// A separate, heard declaration can coexist with a question about the
// past. This does NOT turn the whole question into a game or a new memory.
export function separateStatement(t:Turn){
  const r=t.receipt,scope=r?.scope;
  if(!t.input||t.pointedAt||t.choice||r?.scene||r?.chain||!r?.association?.signals?.length||
      typeof scope!=="object"||!scope.past?.length)return;
  return scope.personal.join("\n");
}

// One interpretation per heard line, shared by the book, the calendar,
// memory and initiative. [] is an abstention, not a keyword fallback.
// A complete, explicit "leave me alone" is a stop even if omitted by the
// model. A legacy recording keeps the literal rules it originally used.
export function speech(book:VoiceBook,t:Turn,line:string){
  const listener=t.receipt?.association,hints=listener?.signals,w=book.life,l=book.literal;
  const local=listener===null;
  const has=(kind:Signal["kind"],fallback:RegExp)=>hints?hints.some(s=>s.kind===kind):fallback.test(line);
  const value=(kind:Signal["kind"],fallback?:RegExp)=>{
    if(!hints)return fallback?.exec(line)?.[1];
    const clue=hints.find(s=>s.kind===kind);
    return clue?clue.value??"":undefined;
  };
  const literalName=(re:RegExp)=>{
    const found=re.exec(line)?.[1];
    return found&&!l.ambiguous.test(found)?found:undefined;
  };
  const name=local?literalName(l.name):value("name");
  const call=local?literalName(l.call):value("call",book.callMe);
  const dropCall=local?literalName(l.drop):value("dropCall",book.dropName),retractName=value("retractName");
  const like=value("like",w.preference),unlike=value("unlike",w.dislike);
  const divine=has("divine",book.introduction),denyDivine=has("denyDivine",book.retract);
  const quiet=local||hints?l.quiet.test(line)||!!hints?.some(s=>s.kind==="quiet"):w.quiet.test(line);
  const resume=local?l.resume.test(line):has("resume",w.resume);
  const decline=local&&l.decline.test(line);
  return {
    name,call,dropCall,retractName,like,unlike,divine,denyDivine,quiet,resume,
    statement:!!(name||call||dropCall!==undefined||retractName!==undefined||like||unlike||divine||denyDivine),
    care:has("care",w.care),press:(!local||l.demand.test(line))&&has("press",w.press),askToLook:has("askToLook",w.askToLook),
    claimSight:has("claimSight",book.claim),inviteTest:!decline&&has("inviteTest",book.inviteTest),repeatTest:has("repeatTest",book.repeat),
    stop:has("stop",book.stop),
    play:hints?hints.some(s=>s.kind==="play"):w.play.test(line)&&!/上次|上回|以前|还记得|谁赢|谁输|第一次|那局/u.test(line),
    next:!decline&&has("next",w.next),changeSign:has("changeSign",/换个|重新约|改一下|另一个/u),
    sign:has("sign",w.sign)||!!hints?.some(s=>s.kind==="changeSign"),draw:has("draw",/画|题材|速写|帮你选/u),
    sky:(["starts","stops","bright"] as const).find(k=>has(k,w.sky[k])),retractSky:has("retractSky",w.retractSky)
  };
}

// Only a reference to the still-open visit can cancel it. Even a valid
// listener result cannot transfer "tonight" onto tomorrow's reservation.
export function cancelsVisit(book:VoiceBook,t:Turn,line:string,after:number){
  const a=t.receipt?.association;
  if(a!==null&&!a?.signals)return book.life.cancel.test(line);
  const quote=a===null?book.literal.cancel.exec(line)?.[0]:a.signals?.find(s=>s.kind==="cancel")?.quote;
  if(!quote)return false;
  const days=Math.floor(after/DAY_MS)-Math.floor(t.at/DAY_MS);
  return (!book.literal.today.test(quote)||days===0)&&(!book.literal.tomorrow.test(quote)||days===1);
}

type Mention={name:string;id:string};
export type Address={stated?:Mention;requested?:Mention};
// Saying one's name and granting a form of address are independent. Neither
// is proof of identity. Withdrawing a different handle has no effect.
export function updateAddress(address:Address,heard:ReturnType<typeof speech>,id:string,
  retire?:(id:string,replacedHandle:boolean)=>void){
  const update=(key:keyof Address,next:string|undefined,drop:string|undefined)=>{
    const old=address[key];
    if(old&&(next&&next!==old.name||drop===""||drop===old.name)){
      retire?.(old.id,key==="requested"&&!!next&&old.name!==next);
      delete address[key];
    }
    if(next)address[key]={name:next,id};
  };
  update("stated",heard.name,heard.retractName);
  update("requested",heard.call,heard.dropCall);
}
