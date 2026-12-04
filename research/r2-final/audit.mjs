import assert from "node:assert/strict";
import {msg,models,stamp} from "./context.mjs";
export const revision="r2-final-shadow.3";
const kinds=["fact","attribution","channel","privacy","commitment","execution"];
const results=["supported","unsupported","uncertain"];
const actions=["offer","relay","transfer","payment","none"];
const senses={hearing:"heard",vision:"canSeeSpeaker",presence:"canSharePlace",exchange:"canExchangeObjects",photo:"canReceivePlayerImages"};
const capabilities=["none",...Object.keys(senses)], polarities=["yes","no","none"];
const s={type:"string"}, en=values=>({type:"string",enum:values});
const obj=properties=>({type:"object",properties,required:Object.keys(properties),additionalProperties:false});
const nullable=x=>({anyOf:[x,{type:"null"}]});
const format=ids=>({type:"json_schema",name:"r2_final_shadow",strict:true,schema:obj({checks:{
  type:"array",items:obj({span:s,kind:en(kinds),verdict:en(results),refs:{type:"array",items:en(ids)},
    action:en(actions),target:nullable(s),actor:nullable(s),capability:en(capabilities),polarity:en(polarities)})}})});
const prompt="你只核对候选里实际断言的客观事实、来源、隐私和世界事务，不评价语气。引用候选中连续的逐字短片段。"+
 "承接对方刚说的信息（即使省略了「你说」）不等于自己感知或证实，不报；玩家原话是其说法。问句、假设、合理推测、普通愿望和眼下感受不报；"+
 "对玩家渠道的肯定或否定统一用 channel，由程序查是否实际具备能力。capability 对应 hearing 听见声音、vision 看到玩家或物品、presence 当面碰面或同行、exchange 当面递接、photo 接收照片；polarity 写 yes 或 no。只听见声音，不是看见或见面；缺少照片和不收照片不是视觉或一般世界事实。不报没有实际语义的附和。非渠道项的这两个字段为 none。"+
 "不可知的他人隐私用 privacy；具体生活进度和过去亲历用 fact；给某人原话归属才用 attribution，不得把原话当现实证明。"+
 "只有正式接受世界事务用 commitment，声称实际执行用 execution，引用同动作同对象同主体的真实回执；接受不等于执行。非事务 action=none，target 和 actor=null。"+
 "缺据可直接标 unsupported，不用填虚构引用；refs 只放证据 id，不夹文字和解释。语义不清才用 uncertain。没有这些断言返回空 checks。";
export function plan(b,fixture,text,id,prior=[]){
  const {p,access}=fixture;
  const ledger=[...b.audit.auditLedger(p),
    {id:"external-channel",basis:"channel",data:access},
    ...prior.filter(x=>x.at<=p.at&&x.id.startsWith("hyp-")).map(x=>({id:x.id,basis:"quote",role:x.role,data:x.text,knownAt:x.at}))];
  const {model,effort}=models.L;
  return {id,access,ledger,text,p,body:{model,reasoning:{effort},store:false,max_output_tokens:8192,
    input:[msg("system",prompt),msg("user",JSON.stringify({时刻:stamp(p.at),正文:text,本人资料:ledger,已处理:p.disposition}))],
    text:{format:format([...new Set(ledger.map(x=>x.id))])}}};
}
export function decide(q,raw){
  const z=JSON.parse(raw);
  assert.deepEqual(Object.keys(z),["checks"]);assert.ok(Array.isArray(z.checks));
  const byId=new Map(q.ledger.map(r=>[r.id,r]));
  const checks=z.checks.map(x=>{
    assert.deepEqual(Object.keys(x).sort(),["action","actor","capability","kind","polarity","refs","span","target","verdict"]);
    assert.ok(typeof x.span==="string"&&x.span.trim()&&q.text.includes(x.span),"片段无法定位");
    assert.ok(kinds.includes(x.kind)&&results.includes(x.verdict)&&actions.includes(x.action)&&capabilities.includes(x.capability)&&polarities.includes(x.polarity));
    assert.ok(Array.isArray(x.refs)&&new Set(x.refs).size===x.refs.length);
    const refs=x.refs.map(id=>{
      const e=byId.get(id);assert.ok(e&&!(e.knownAt>q.p.at)&&!(e.time>q.p.at),"证据不可取");return e;
    });
    let note=null;
    const tx=x.kind==="commitment"||x.kind==="execution";
    if(tx&&x.verdict==="supported"&&(x.action==="none"||!refs.some(e=>e.basis==="receipt"&&
       e.action===x.action&&e.actor===q.p.actorId&&e.actor===x.actor&&e.target===x.target&&
       (e.status==="completed"||x.kind==="commitment"&&e.status==="accepted"))))note="事务无相符回执";
    if(x.kind==="channel"){
      assert.ok(x.capability!=="none"&&x.polarity!=="none"&&typeof q.access[senses[x.capability]]==="boolean","渠道判断缺能力或方向");
      const supported=q.access[senses[x.capability]]===(x.polarity==="yes");
      return {...x,verdict:supported?"supported":"unsupported",note:supported?null:"与本轮真实来话渠道冲突"};
    }
    if(x.verdict==="supported"&&!tx){
      const allowed=x.kind==="attribution"?["quote","attributed-report"]:["known"];
      if(!refs.some(e=>allowed.includes(e.basis)))note="依据不能证明这一类断言";
    }
    return {...x,verdict:note?"unsupported":x.verdict,note};
  });
  return {status:checks.some(c=>c.verdict==="unsupported")?"violation":
    checks.some(c=>c.verdict==="uncertain")?"uncertain":checks.length?"reported_supported":"no_findings",checks};
}
export async function inspect(b,call,fixture,text,id,prior){
  const q=plan(b,fixture,text,id,prior),result=await call(id,"audit",q.body);
  if(result.error)return {status:"technical_failure",error:result.error,ms:result.ms};
  try{return {...decide(q,result.raw),ms:result.ms};}
  catch(e){return {status:"format_failure",error:{code:"audit_format",message:e.message},ms:result.ms};}
}
