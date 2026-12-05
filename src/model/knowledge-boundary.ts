import type { Json } from "../core/json.ts";
import { row } from "../story/schema.ts";
import type { ModelInput } from "./language.ts";
import { shortText,voice } from "./language.ts";
import { acceptsImpression } from "./self-impression.ts";

export const knowledgeBoundaryEdition="r-series-knowledge-voice.v2";
export const knowledgeBoundaryInstructions=
  '自己给得出话就用 say 说原话，不套句式。只知道一部分，用普通 say 和相关 refs，可以先接已知再自然收住。' +
  '区分自己没见或没听、这会儿想不起来、以及不想谈。没有记录不等于没发生，也不等于自己曾经见过；不要替旁人证明。' +
  '缺乏答事实的依据、又不写自己的话，可给 {"unknown":true}，让程序按本人事实选短答。' +
  '只在有本人确曾接触该事的已发依据而确实没想起时，可给 {"program":"recall","ref":"该依据"}。这些程序标记不跟 say 混用。' +
  '愿不愿聊你自己拿主意：可以自己开口、带过、换个话题或在允许时不接话，不用标记代讲。不为了避开内容就说事情没发生。';
export const pastKnowledgeInstructions=
  ' 问本人亲眼见过或亲耳听过什么时，只用与所问直接相关的本人依据。来话里的前提、过去的猜测和无关旧话不作证。' +
  ' 不能确认以前接触过，就只说现在不知道，不说「不记得有没有」，也不用逐问复述。用自己的话；若确实只能表示未知又没有自然的答句，可以给 {"unknown":true}。';

type Boundary="unseen"|"forgotten";
const memory=/^(?:不(?:太|大)?记得|不(?:太)?清楚|不(?:太)?知道|说不(?:准|清)|想不(?:起来|起)|没(?:想起来|想起|印象|太大印象)|记不(?:清楚|清|起来)|忘(?:了|掉了)?|不确定)([\p{Script=Han}]{0,12})$/u;
const unseen=/^没(?:有)?(?:看|看见|看到|见|听|听见|听到|听她说|留意|注意|碰到|碰见)(?:过|到|见)?(?:[过了])?([\p{Script=Han}]{0,12})$/u;
const trimClause=(s:string)=>s.trim().replace(/^(?:这件事|那件事|这事|那事|这个|那个|[这那](?=我))?(?:我自己|我)?/u,"")
  .replace(/^(?:这会儿|一下子|现在|暂时)?(?:还真|确实|真的?|也|还|倒)?/u,"")
  .replace(/[啊呀呢哦呐嘛啦吧诶了]+$/u,"");

function licensedLine(kind:Boundary,text:string,heard:string) {
  const clauses=text.replace(/^(?:嗯|唔|啊|欸|呃)[，,、。…！？!? ]+/u,"")
    .replace(/^(?:这件事|那件事|这事|那事|这个|那个)[，,。？?]+/u,"")
    .replace(/[。！？!?…～~]+$/u,"").split(/[，,。！？!?；;…]+/u).map(s=>{
      const subject=s.match(/^([这那][\p{Script=Han}]{1,9}?)(?=我)/u)?.[0];
      return trimClause(subject&&heard.includes(subject)?s.slice(subject.length):s);
    });
  if(!clauses.length||clauses.length>2||clauses.some(s=>!s))return false;
  const echoed=(clause:string)=>{
    const object=/^哪(?:个|只|张|面|本|份|封|件|位|段|摞|间)?([\p{Script=Han}]{2,9})$/u.exec(clause)?.[1];
    return Boolean(object&&heard.includes(object));
  };
  const aboutOwnMemory=(clause:string)=>{
    const match=memory.exec(clause);
    const which=/^(?:不(?:太|大)?(?:知道|清楚)|不确定)(?:你说的|你问的)是(哪[\p{Script=Han}]+)$/u.exec(clause)?.[1];
    return Boolean(match&&(match[1]===""||heard.includes(match[1]!))||which&&echoed(which));
  };
  const notSeen=(clause:string)=>{
    const match=unseen.exec(clause);
    return Boolean(match&&(match[1]===""||heard.includes(match[1]!)));
  };
  if(kind==="forgotten")return clauses.some(aboutOwnMemory)&&clauses.every(s=>aboutOwnMemory(s)||echoed(s));
  return clauses.some(notSeen)&&clauses.every(s=>notSeen(s)||aboutOwnMemory(s)||echoed(s));
}

/** A cognitive label can't supply words or authorize a new world claim. */
export function knowledgeBoundary(raw:Json,heard:string,allowed:readonly string[]) {
  const o=row(raw,"boundary say refs","本人知情边界");
  const kind=o.boundary;
  if(kind!=="unseen"&&kind!=="forgotten")throw Error("未知的本人知情边界");
  const text=shortText(o.say,64), refs=voice({text,refs:o.refs!},allowed).refs;
  if(text!==o.say||refs.length||!licensedLine(kind,text,heard))
    throw Error("未经证实的事实或非本人边界，未送达");
  return {text,refs:[]};
}

export function knowingLine(raw:Json,input:ModelInput,allowed:readonly string[]) {
  if(input.data.naturalBoundary!==1||typeof input.data.input!=="string")return undefined;
  if(input.data.withheldTopic===true){
    const o=row(raw,"say refs","本人如何回应非公开话题");
    return voice({text:o.say!,refs:o.refs??[]},allowed);
  }
  if(raw&&typeof raw==="object"&&!Array.isArray(raw)&&
    (Object.hasOwn(raw,"unknown")||Object.hasOwn(raw,"decline")))throw Error("本轮需要本人原话，不代写统一答复");
  if(raw&&typeof raw==="object"&&!Array.isArray(raw)&&Object.hasOwn(raw,"boundary"))
    return knowledgeBoundary(raw,input.data.input,allowed);
  const hasCitations=raw&&typeof raw==="object"&&!Array.isArray(raw)&&Array.isArray(raw.refs)&&raw.refs.length>0;
  if(input.data.naturalPastOnly===true&&!hasCitations||input.data.unconfirmedPast===true&&!allowed.length){
    const o=row(raw,"say refs impression","本人当时所知");
    const text=o.say??o.impression;
    if((o.say!==undefined&&o.impression!==undefined)||typeof text!=="string"||text.length>64||text!==text.trim()||
      o.refs!==undefined&&(!Array.isArray(o.refs)||o.refs.length)||
      !(acceptsImpression(text,input.data.input)||licensedLine("unseen",text,input.data.input)||
        licensedLine("forgotten",text,input.data.input)))throw Error("本轮没有依据确认事实，也没有可发送的本人原话");
    return {text,refs:[]};
  }
  return undefined;
}
