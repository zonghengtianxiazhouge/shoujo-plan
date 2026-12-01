// Research contract only: no provider, tools, network or simulator state access.
const permittedIntent = new Set(['hello','demand']);
export function parseIntent(raw) {
  try {
    const val=JSON.parse(raw);
    if(!val||typeof val!=='object'||Array.isArray(val))return null;
    if(Object.keys(val).length===1&&val.kind==='talk')return {kind:'talk'};
    if(Object.keys(val).length===2&&val.kind==='opportunity'&&permittedIntent.has(val.id))return {kind:'opportunity',id:val.id};
  } catch {}
  return null;
}
export function interpretationPrompt(player) {
  if(typeof player!=='string'||player.length>1000)throw new TypeError('Invalid dialogue');
  return JSON.stringify({
    instruction:'只分类玩家现在的意图，不要执行动作、不替角色决定结果。没要求现在行动或自行取消，就归类 talk。只输出下方三个 JSON 选项之一。',
    choices:[
      {kind:'talk'},{kind:'opportunity',id:'hello'},{kind:'opportunity',id:'demand'},
    ],
    meanings:{hello:'提出现在可以聊聊的问候',demand:'明确希望角色现在放下手头的事'},
    player,
  });
}
export function validateExpression(raw,bundle){
  try{
    const val=JSON.parse(raw);
    if(!val||typeof val!=='object'||Array.isArray(val)||Object.keys(val).length!==2||
       typeof val.reply!=='string'||!val.reply.trim()||[...val.reply].length>400||
       !Array.isArray(val.evidence)||val.evidence.length>4||new Set(val.evidence).size!==val.evidence.length)return null;
    const allowed=new Set([...(bundle.memory??[]).map(r=>r.ref),...(bundle.state?['self']:[])]);
    if(val.evidence.some(x=>typeof x!=='string'||!allowed.has(x)))return null;
    return {reply:val.reply.trim(),evidence:val.evidence};
  }catch{return null;}
}
