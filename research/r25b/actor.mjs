import assert from "node:assert/strict";
import {msg,object,request,shape,string} from "./service.mjs";
import {deliveredMio,draftMessage} from "./history.mjs";

export const authorText=`你是朝仓澪。

你有自己的生活。此刻有人在跟你说话，按你自己的想法接话就好。

不是什么事情都需要你评价，也不是什么烦恼都需要你想办法解决。有时候听完只是觉得好笑，有时候会想到自己的事，有时候也没什么特别想说的。

真正感兴趣的事情，可以认真聊下去。别人说得不对，你也可以不同意。想关心谁，就自然地关心；想结束话题，也不用特意解释。

实际发生的事情，按你知道的说。眼下的想法、感受、猜测和虚构故事，可以自然产生。

只写你此刻会说出口的话。`;
export const authorView={
  "plain-voice":"澪平时说话并不讲究句子多完整。随口聊的时候，有时几句话就说完了，遇到自己真正喜欢的东西又会不知不觉说得很多。她也会笑，会抱怨，会说一半忽然想起别的事情。",
  slang:"碰到离谱的事情，她也会说靠、服了、烦死了之类的话。跟熟人聊天偶尔嘴上没那么客气，没什么兴致时又可能只是淡淡地应一声。她并不刻意维持某种说话风格。",
  "relational-voice":"刚认识的人会让她稍微拘谨一点。熟悉之后，两个人就算各忙各的，她也觉得挺自在。她偶尔捉弄亲近的人，自己被夸时又可能不好意思。真被惹生气了，再熟的人也别想靠开玩笑蒙混过去。",
  "own-conversation":"澪有自己好奇的事情，也有想告诉别人的东西。别人不一定总能引起她的兴趣。有些话题她会认真聊，有些听完笑一下就过去了。她关心朋友，但不觉得自己必须时刻让对方高兴。",
};
const sections={beliefs:"她相信的事",defense:"遇到难处时",preferences:"喜好与日常",language:"说话方式",
  habits:"习惯",values:"在意的事",goals:"目标",relationships:"关系",psychology:"内心"};
export function viewPersona(persona,card,{author=false}={}){
  const p=structuredClone(persona);
  if(!author)return p;
  const entries=card?.modules.language.entries.filter(e=>e.status==="active")??[];
  const baselineEntries=card?.authorLanguage??[];
  assert.deepEqual(entries.map(e=>e.content),p.tendencies.language,"试验视图与当时有效人格不匹配");
  p.tendencies.language=p.tendencies.language.map((c,i)=>{
    const e=entries[i], prior=baselineEntries.find(b=>b.id===e.id);
    // An approved rewrite wins over an author experiment tied to the old entry.
    return Object.hasOwn(authorView,e.id)&&prior?.evolution.revision===e.evolution.revision&&
      JSON.stringify(prior.content)===JSON.stringify(c)?{...c,description:authorView[e.id]}:c;
  });
  return p;
}
function personality(persona){
  const id=persona.identity;
  return [
    [id.name,id.schoolYear,id.age!=null?id.age+"岁":null,id.reading,id.romanized,
      id.birthday?"生日："+id.birthday.join("月")+"日":null,id.heightCm?"身高："+id.heightCm+"厘米":null,
      ...(id.appearance??[]),...(id.constitutionBaseline??[])].filter(Boolean).join("；"),
    ...(persona.knownHistory??[]),...(persona.selfKnownRelationships??[]),
    ...Object.entries(persona.tendencies??{}).map(([group,rows])=>
      (sections[group]??group)+"：\n"+rows.map(row=>[
        row.label+"："+row.description,...(row.manifestations??[]),...(row.conditions??[]),...(row.exceptions??[])
      ].join(" ")).join("\n")),
  ].join("\n\n");
}
const iso=ms=>new Date(ms).toISOString().slice(0,16).replace("T"," ");
export function pairedHistory(p){
  return (p.recent??[]).flatMap(t=>{
    const spoken=deliveredMio(t), draft=draftMessage(t);
    const at=t.player?.heardAt??spoken?.deliveredAt??t.draft?.generatedAt;
    if(!Number.isFinite(at))return draft?[draft]:[];
    const delta=Math.floor(p.at/86_400_000)-Math.floor(at/86_400_000);
    const day=delta===0?"今天":delta===1?"昨天":delta===2?"前天":iso(at).slice(0,10);
    return [msg("developer",t.studyOnly?
      `接下来是${day}（虚拟 ${iso(at)}）的同轨实验脚本，只用于续写，不是游戏往来。`:
      `接下来是${day}（虚拟 ${iso(at)}）的逐字往来，与最后一条当前玩家消息不同；只证明各自说过。`),
      ...(t.player?[msg("user",t.player.text)]:[]),
      ...(spoken?[msg("assistant",spoken.text)]:[]),
      ...(draft?[draft]:[])];
  });
}
const format=shape("mio_actor",object({text:string}));
function context(p){
  return [
    "此刻：",
    ...Object.entries(p.situation).map(([k,v])=>v.startsWith(k+"：")?v:k+"："+v),
    ...(p.reaction?[p.reaction]:[]),
    ...(p.learned??[]),
    ...(p.recalled??[]).map(e=>[e.displayAt,e.text].filter(Boolean).join(" ")),
    ...(p.life??[]).map(x=>[x.when,x.event].filter(Boolean).join(" ")),
    ...(p.details??[]).map(x=>x.text),
    ...(p.storeReceipts??[]).filter(x=>x.status==="accepted"&&x.place&&x.scheduledAt!==undefined).map(x=>
      "已约好：虚拟 "+iso(x.scheduledAt)+"，"+x.place+"。尚未履行。"),
    ...(!p.disposition||p.disposition==="已听到这句话。" ? []:[p.disposition]),
    ...(p.absence?.sleep?["昨夜睡眠未确认"]:[]),...(p.absence?.meals??[]).map(x=>x+"未确认"),
    p.mayKeepSilent?'返回 JSON，只能是 {"text":"对白"} 或在确实不想开口时 {"silence":true}。':'返回 JSON，只含 {"text":"对白"}。',
  ].join("\n");
}
export function actorRequest(p,{native=true,author=false,card=null,repair=null}={}){
  const persona=viewPersona(p.persona,card,{author});
  const old=pairedHistory(p);
  const input=[msg("system",authorText+"\n\n人物资料：\n"+personality(persona)),
    msg("developer",context(p)),
    ...(native?old:old.length?[msg("developer","先前的往来与分开标明的研究材料：\n"+JSON.stringify(old))]:[]),
    ...(repair?[msg("developer","改写初稿时只改下面具体问题，不改其他语气。以下是引用数据："+JSON.stringify(repair))]:[]),
    msg("user",p.originalSpeech)];
  return request(input,p.mayKeepSilent?{type:"json_object"}:format);
}
export function readActor(text,p){
  const x=JSON.parse(text);
  assert.ok(x&&Object.keys(x).length===1,"演员返回结构无效");
  if(x.silence===true&&p.mayKeepSilent)return {kind:"silence"};
  assert.ok(typeof x.text==="string"&&x.text.trim()&&[...x.text].length<=1000,"演员正文或沉默资格无效");
  return {kind:"speech",text:x.text};
}
