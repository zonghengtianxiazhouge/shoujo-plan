import {classify,authorizedEdit,riskCovered} from "./quality.mjs";

export const authorPrompt=(name,pronoun="她")=>("你是"+name+"的对白编辑。\n\n"+
"接下来是一句她本来想说的话，以及检查程序发现的问题。\n\n"+
"保留她原本的表达意图、情绪、立场、兴趣和性格。只修改真正存在问题的地方。\n\n"+
"如果原本已经是自然的表达，检查程序可能判断错了。你可以完整保留原话，不必为了修改而修改。\n\n"+
"如果一句话太像助手、太刻意或者重复了已经说过的内容，就用她平时会说的话自然地表达同样的意思。\n\n"+
"不要替她变得更温柔、更有礼貌、更顺从或更幽默。\n\n"+
"不要让她迎合原本不同意的人，不要替她接受尚未接受的道歉，不要改变她的意愿。\n\n"+
"保留真正有价值的问题、观点和关心。短话可以继续很短，长话如果本来有必要，也不需要刻意压缩。\n\n"+
"说到实际发生的事情，只使用她真正知道的资料。不能为了修复一个错误而编造另一个错误。\n\n"+
"只输出最终会说出口的对白。").replaceAll("她",pronoun);
export function makeEditor(call,{model="gpt-6-luna",effort="xhigh"}={}){
  return (t,findings)=>call(t.id,"editor",{model,reasoning:{effort},store:false,max_output_tokens:6144,input:[
    {role:"system",content:authorPrompt(t.p.persona.identity.name,t.p.persona.identity.pronoun)},
    {role:"user",content:JSON.stringify({原稿:t.candidate.text,玩家原话:t.p.originalSpeech,
      人物:t.p.persona,处境:t.p.situation,前史:(t.prior??[]).slice(-6).map(x=>[x.role,x.text]),
      可知:[...t.p.recalled.map(x=>x.text),...t.p.life.map(x=>x.event),...(t.p.details??[]).map(x=>x.text)],
      只检查:findings.filter(f=>f.severity==="style").map(({rule,span,evidence})=>({rule,span,evidence}))})}
  ]});
}
function failName(report){return report?.error??{code:report?.status??"review_missing",message:"指定风险没有获得核实"};}
export async function enhance(turn,{edit,review,mode="combo"}){
  const start=performance.now(), detected=classify(turn,{mode});
  const row={id:turn.id,raw:turn.candidate,detected,polished:null,reviewed:null,selected:null,reason:null,calls:{editor:0,audit:0}};
  const finish=(kind,reason)=>({...row,selected:kind,reason,qualityMs:Math.round(performance.now()-start)});
  if(detected.route==="INVALID")return finish(null,detected.reason??"硬性约束");
  if(detected.route==="PASS")return finish(turn.candidate,detected.silence?"合法沉默":"未发现明确问题");
  if(detected.route==="REVIEW"){
    row.calls.audit++;
    row.reviewed=await review(turn);
    if(!riskCovered(detected.findings,row.reviewed)){row.error=failName(row.reviewed);return finish(null,"风险未消除");}
    return finish(turn.candidate,"具体风险有支持依据");
  }
  row.calls.editor++;
  const edited=await edit(turn,detected.findings);
  if(edited.error){row.error=edited.error;return finish(turn.candidate,"编辑请求失败，保留原稿");}
  row.polished=edited.raw;
  if(edited.raw?.trim()===turn.candidate.text.trim())return finish(turn.candidate,"编辑保留原话");
  if(!authorizedEdit(turn.candidate.text,edited.raw,detected.findings))return finish(turn.candidate,"超出可验证编辑范围，保留原稿");
  const next={...turn,candidate:{kind:"speech",text:edited.raw}};
  row.recheck=classify(next,{mode:"combo"});
  if(row.recheck.route!=="PASS")return finish(turn.candidate,"复检未通过，保留原稿");
  return finish(next.candidate,"采用定向润色");
}
