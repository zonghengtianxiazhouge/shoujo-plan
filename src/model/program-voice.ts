import type { Json } from "../core/json.ts";
import { row } from "../story/schema.ts";

const legacyEdition="r-series-program-voice.v1";
export const programVoiceEdition="r-series-program-voice.v2";
const historicalLines=[
  {id:"private-01",kind:"private",text:"这个我不想说。"},
  {id:"private-02",kind:"private",text:"这事先别提了吧。"},
  {id:"private-03",kind:"private",text:"我不想聊这个。"},
  {id:"surprise-01",kind:"surprise",text:"真的吗…？"},
  {id:"surprise-02",kind:"surprise",text:"诶，还有这回事？"},
] as const; // Read already delivered v1 receipts; never offer these lines again.
const unchangedLines=[
  {id:"recall-01",kind:"recall",text:"啊…有这件事吗…",light:true},
  {id:"recall-02",kind:"recall",text:"我完全没有印象了…"},
  {id:"recall-03",kind:"recall",text:"我不记得有这种事情发生"},
  {id:"recall-04",kind:"recall",text:"呃，我不记得有你说的"},
  {id:"recall-05",kind:"recall",text:"想不起来了。"},
  {id:"recall-06",kind:"recall",text:"这段我真没印象。"},
  {id:"unseen-01",kind:"not_read",text:"我没看过。"},
  {id:"unseen-02",kind:"not_seen",text:"我没看到。"},
  {id:"unseen-03",kind:"elsewhere",text:"那会儿我不在。"},
  {id:"unseen-04",kind:"unknown",text:"这我不知道。"},
  {id:"unseen-05",kind:"not_told",text:"她没跟我提过。"},
  {id:"unknown-01",kind:"unknown",text:"这个我不清楚。"},
  {id:"unknown-02",kind:"unknown",text:"不知道诶。",light:true},
] as const;

export const programVoiceLines=[...unchangedLines,
  {id:"unknown-03",kind:"unknown",text:"嗯？这我答不上来。",light:true},
  {id:"unknown-04",kind:"unknown",text:"这个呀……我不知道。",light:true},
  {id:"unknown-05",kind:"unknown",text:"唔，我不清楚。"},
  {id:"unknown-06",kind:"unknown",text:"这我还真不知道。"},
  {id:"recall-07",kind:"recall",text:"唔……一下子想不起来。"},
  {id:"recall-08",kind:"recall",text:"我想想……没想起来。"},
  {id:"recall-09",kind:"recall",text:"细的我想不起来了。"},
  {id:"not-read-02",kind:"not_read",text:"没呀，我没翻过。",light:true},
  {id:"not-read-03",kind:"not_read",text:"这个我没看过诶。",light:true},
  {id:"not-read-04",kind:"not_read",text:"没，没看过。"},
  {id:"not-seen-02",kind:"not_seen",text:"没，我没亲眼见到。"},
  {id:"not-seen-03",kind:"not_seen",text:"我没见着呀。",light:true},
  {id:"elsewhere-02",kind:"elsewhere",text:"我那会儿不在呀。",light:true},
  {id:"elsewhere-03",kind:"elsewhere",text:"那时候我不在那儿。"},
  {id:"not-told-02",kind:"not_told",text:"她没跟我说过呀。",light:true},
  {id:"not-told-03",kind:"not_told",text:"嗯，她没提到这个。"},
] as const;

export type Situation=typeof programVoiceLines[number]["kind"];
export type ProgramVoiceRequest={kind:"unknown"|"recall";ref:string|null;pick?:string};
type LegacyKind=typeof historicalLines[number]["kind"];
type LegacyRequest={kind:ProgramVoiceRequest["kind"]|LegacyKind;ref:string|null};
export type ProgramVoiceReceipt=
  |{edition:typeof programVoiceEdition;id:string;kind:Situation;request:ProgramVoiceRequest}
  |{edition:typeof legacyEdition;id:string;kind:Situation|LegacyKind;request:LegacyRequest};

const pickID=(v:Json|undefined)=>typeof v==="string"&&/^[a-z-]+-\d{2}$/u.test(v);
export function readProgramRequest(raw:Json, options?:Json):ProgramVoiceRequest|undefined {
  if(!raw||typeof raw!=="object"||Array.isArray(raw))return;
  const allowed=(id:Json|undefined)=>id===undefined || pickID(id)&&options&&typeof options==="object"&&!Array.isArray(options)&&
    Array.isArray(options.choices)&&options.choices.some(o=>o&&typeof o==="object"&&!Array.isArray(o)&&o.id===id);
  if(Object.hasOwn(raw,"unknown")){
    const value=row(raw,"unknown pick","程序未知");
    if(value.unknown!==true||!allowed(value.pick))throw Error("未知状态或程序候选无效");
    return {kind:"unknown",ref:null,...typeof value.pick==="string"?{pick:value.pick}:{}};
  }
  if(!Object.hasOwn(raw,"program"))return;
  const o=row(raw,"program ref pick","程序对白请求");
  if(o.program==="recall"&&typeof o.ref==="string"&&/^m-\d+$/u.test(o.ref)&&
    allowed(o.pick))return {kind:"recall",ref:o.ref,...typeof o.pick==="string"?{pick:o.pick}:{}};
  throw Error("程序对白类型或依据无效");
}

export function readProgramVoice(raw:Json, text:string):ProgramVoiceReceipt {
  const o=row(raw,"edition id kind request","程序原话回执");
  const older=o.edition===legacyEdition;
  const request=row(o.request,older?"kind ref":"kind ref pick","程序原话来源");
  const line=(older ? [...unchangedLines,...historicalLines] : programVoiceLines).find(p=>p.id===o.id);
  if(!line||!older&&o.edition!==programVoiceEdition||line.kind!==o.kind||line.text!==text||
    !["unknown","recall",...older?["private","surprise"]:[]].includes(String(request.kind))||
    (request.kind==="recall"?typeof request.ref!=="string"||!/^m-\d+$/u.test(request.ref):request.ref!==null)||
    request.pick!==undefined&&(!pickID(request.pick)||request.pick!==line.id))
    throw Error("程序原话版本、文字或出处不符");
  return older ? {edition:legacyEdition,id:line.id,kind:line.kind,request:request as LegacyRequest} :
    {edition:programVoiceEdition,id:line.id,kind:line.kind as Situation,request:request as ProgramVoiceRequest};
}
