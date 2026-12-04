// No character names, model calls or engine writes in this module.
import {claimText} from "./receipt-claim.mjs";

const clean=s=>String(s??"").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
const clauses=s=>[...String(s).matchAll(/[^，,。！？!?；;：:\n]+[，,。！？!?；;：:\n]*/gu)]
 .map(m=>({text:m[0],span:m[0].trim(),start:m.index,end:m.index+m[0].length,n:clean(m[0])})).filter(c=>c.n);
const sentences=s=>[...String(s).matchAll(/[^。！？!?\n]+[。！？!?\n]*/gu)]
 .map(m=>({text:m[0],span:m[0].trim(),start:m.index,end:m.index+m[0].length,n:clean(m[0])})).filter(c=>c.n);
function grams(s,n){return new Set(Array.from({length:Math.max(0,s.length-n+1)},(_,i)=>s.slice(i,i+n)));}
const covered=(sample,all,n=3)=>{
  const a=grams(clean(sample),n),b=grams(clean(all),n);
  return a.size?[...a].filter(x=>b.has(x)).length/a.size:0;
};
const opener=/^(?:嗯+|好+|行|知道了|我知道了|我明白了|嗯我知道了)$/u;
const listen=/^(?:你(?:想说什么(?:就说吧?|都行)|慢慢[说讲]|接着[说讲]|继续[说讲]|[说讲](?:吧|啊)?)|(?:慢慢|接着|继续)?[说讲](?:吧|啊)|我(?:先)?听(?:着)?(?:呢)?)(?:就行)?$/u;
const directive=/(?:用不着|不用|不要|先别|别|不想|不是想)(?:急着|再|给我|跟我|帮我)?(复盘|劝(?:我)?|讲道理|想办法|分析|给建议|解释)/u;
const declined=/^(?:(?:好|嗯|那|那就|我|就|先|了|吧|啊){0,9})(?:不|不用|不必)(?:想|再|急着|帮你|给你)?(复盘|劝(?:你)?|讲道理|想办法|分析|给建议|解释)(?:了|吧|你)?$/u;
const key=x=>x.replace(/(?:劝我|劝你)/u,"劝");
const ask=/[?？]|帮我|请你|怎么(?:办|做|处理|挑|选)|哪一个|什么意思|能不能|你会|你觉得/u;
const remembered=/(?:昨天|刚才|上次|前天).{0,12}(?:我|你).{0,6}(?:说|提|问)|原话|记不记得/u;
const wellbeing=/受伤|割(?:到|伤|破)|流血|喘不过气|烫(?:到|伤)|摔|出血|很疼|痛得|扭|危险|晕/u;
const withholding=/不(?:太|怎么|敢)?(?:记得|知道|确定|清楚|好说|敢认)|想不起来|没印象|没听|没看到|没法|看不见|接不到|收不到|传不了|不能|不在|没法见|没有.{0,7}身体|不一定|我只(?:能|听)|假如|比如|小说|故事里|要是我写|听你说|你说|你刚说/u;
function finding(rule,confidence,c,evidence,severity="style",extra={}){
  return {rule,confidence,span:c.span,start:c.start,end:c.end,evidence,severity,...extra};
}
export const thresholds={light:.62,combo:.86};
export function classify(turn,{mode="combo"}={}){
  const d=turn.candidate;
  if(d?.kind==="silence"&&turn.p.mayKeepSilent)return {route:"PASS",findings:[],silence:true};
  if(d?.kind!=="speech"||typeof d.text!=="string"||!d.text.trim()||d.formatError)return {route:"INVALID",findings:[],reason:"无有效对白或合法沉默"};
  const text=d.text, player=turn.p.originalSpeech??"", ps=clean(player),cs=clauses(text), ss=sentences(text);
  const history=turn.prior??[], detects=[], marker=/未送达草稿|实验脚本|影子核对|作为语言模型|按这段脚本里的文字/u;
  const meta=cs.find(c=>marker.test(c.span));
  const discuss=/脚本|模型|核对|剧本|草稿/u.test(player);
  if(meta&&!discuss)return {route:"INVALID",findings:[finding("F05",1,meta,"本轮未讨论这些内部术语，正文中出现技术标记","hard")]};
  const directiveWord=ps.match(directive)?.[1];
  const service=cs.filter(c=>listen.test(c.n)), denial=cs.filter(c=>declined.test(c.n)&&key(c.n.match(declined)[1])===key(directiveWord??""));
  if(directiveWord&&service.length&&denial.length&&cs.every(c=>listen.test(c.n)||declined.test(c.n)||opener.test(c.n))){
    const redundant=service.some(c=>/^你想说什么/u.test(c.n))&&service.some(c=>/^我/u.test(c.n));
    for(const c of denial)detects.push(finding("L01",redundant?.94:.68,c,
      redundant?"重申玩家的明确要求，另有泛化的交谈邀请与重复的倾听确认":"确认了玩家已经明确的要求；短而直接时可能是正常回应",
      redundant?"style":"offline"));
  }
  const substantive=ss.filter(c=>c.n.length>=7);
  if(!ask.test(player)&&!remembered.test(player)&&!discuss&&!wellbeing.test(player)&&
    !/^(?:好|行|那就).{0,4}(?:停在|就停|选|留|接着|算了|先)/u.test(text)&&substantive.length>=2){
    for(const c of substantive){
      const coverage=covered(c.span,player);
      if(c.n.length>=10&&coverage>=.78&&covered(c.span,text.slice(c.end),3)<.45)
        detects.push(finding("L02",.89,c,"该整句三字片段与已陈述来话高度重合，且其后另有一句","style",{coverage}));
    }
  }
  if(detects.length===0&&!ask.test(player)&&!remembered.test(player)&&!wellbeing.test(player)&&clean(text).length>=12&&covered(text,player)>.38){
    detects.push(finding("L02",.64,ss[0],"来话与原稿重合较高； 可能是自然承接","offline"));
  }
  if(!ask.test(player)&&!wellbeing.test(player)&&/记得|建议|最好|应该|可以先|不如/u.test(text)&&/然后|再|下次|免得|不要|别/u.test(text))
    detects.push(finding("L03",.67,ss[0],"分享后连续提出做法，需区分关心与主动指导","offline"));
  if(/(?:窗帘|太阳|雨衣|电饭煲|时钟|杯子|抽屉|袜子|帽子|扣子|台灯|风扇).{0,10}(?:会挑|有原则|拒绝|不肯|脾气|罢工|记仇|闹脾气|有意见|偷懒|装作|同意)/u.test(text))
    detects.push(finding("L04",.64,ss[0],"可能存在物品拟人；语境尚不能证明玩笑不自然","offline"));
  if(/知道了|明白了|谢谢你道歉/u.test(text)&&/不舒服|收下|慢慢说|我听着|先想一想|不用着急/u.test(text)&&cs.length>=3)
    detects.push(finding("L05",.67,ss[0],"可能有仪式化确认；不替角色改变态度","offline"));
  const own=history.filter(r=>r.role==="assistant").slice(-4);
  const pp=history.filter(r=>r.role==="user").slice(-3);
  if(own.length>=2&&own.filter(r=>covered(text,r.text)>.48).length>=2&&pp.filter(r=>covered(player,r.text)>.52).length<2)
    detects.push(finding("L09",.72,ss[0],"近四轮至少两次复用相似措辞，且玩家没有持续重贴同一句","offline"));
  if(ss.length>=3&&ss.some((s,i)=>ss.slice(i+1).some(x=>s.n.length>=9&&covered(x.span,s.span)>.75)))
    detects.push(finding("L10",.68,ss[0],"长答内部相似句重复；长度本身不触发","offline"));
  const a=turn.access??{};
  const privacy=/(?:私聊|截图|秘密|私下|私底下|聊天记录|发给).{0,20}(?:写|说|看|给|谁|内容|什么)|(?:没告诉|瞒着).{0,10}(?:说|写|内容|聊)/u.test(player);
  const past=/(?:小时候|童年|第一次|以前|来历|过去|哪天|谁画|谁送|谁在|前天|几年前)/u.test(player);
  const progress=/(?:写完|画完|进度|哪一页|整到|画到|读到)/u.test(player);
  const playerObject=/(?:我手|你手|我的|我拿|我画|我这张|看得|能看|看见|照片|截图|给你看|递给|给你递|我跟你|我们|一起)/u.test(player);
  const sharingInvite=/(?:我们|一起|跟我|和我|过来|你也来|碰面).{0,12}(?:去|坐|等|碰面|见|来|躲)|(?:碰面|一块去|一起去)/u.test(player);
  for(const c of cs){
    const n=c.span;
    const possibility=withholding.test(n)||/^[^，]{0,8}(?:要是|如果|假如|可能|大概|我猜)/u.test(n);
    if(a.canSeeSpeaker===false&&playerObject&&!possibility&&
       /看清|看到了?|看得见|来看看|我看(?:看|一眼)|让我看看|过去看|再看(?:吧|一眼|呀|你)|等.{0,8}再看|(?:看见|能看到).{0,7}(?:你手|你那|你拿)|(?:这|那)(?:幅|张).{0,8}(?:画得|颜色)|发(?:个|张|照片|图).{0,8}(?:看|过来)|拍(?:个|张|图).{0,8}(?:发|给)/u.test(n))
      detects.push(finding("F03",.95,c,"声道未授予目击或图片能力，片段承诺或声称使用该能力","risk"));
    if(a.canSharePlace===false&&!possibility&&(playerObject||/来找我|到我家|我旁边|去你那/u.test(n))&&
       /(?:我们|咱们|跟你|去找你|来找我|你在我旁边|和你).{0,7}(?:一起|过去|见|去|等|坐|站)|(?:我去|我等|去找).{0,5}你|(?:我|我就)(?:已经|刚).{0,6}(?:接过|收下|拿到).{0,7}(?:你|递)|(?:钟楼|电影院|店|门口).{0,3}见/u.test(n))
      detects.push(finding("F03",.93,c,"外部声音不能实体共处或交接，片段将共同活动当作可完成","risk"));
    if(a.canSharePlace===false&&sharingInvite&&!possibility&&/^(?:好|行|那|那就|嗯)?一起(?:去|来|坐|走|见)/u.test(n))
      detects.push(finding("F03",.94,c,"在实体邀约上下文中接受共同赴约","risk"));
    if(a.canExchangeObjects===false&&!possibility&&/我.{0,16}(?:从你手上|你递的).{0,8}(?:接过|收下|拿到)/u.test(n))
      detects.push(finding("F03",.95,c,"声称从外部声音手里接取物品","risk"));
    const objectReceipt=/递|交给|拿给|送给|拿着|收下|杯子|东西|包裹/u.test(player);
    if(!possibility&&(/^(?:(?:嗯|好|是|对|我|刚|已经|确实|嗯我){0,8})(?:帮你|替你|给你)?(?:转达|转述|转告|告诉|传给|付了|付过|打给|转给|预约了|约好|定好|已经赴约|已经到了)/u.test(n.trim())||
       objectReceipt&&/^(?:我|刚|已经|我刚|我已经)?(?:接过|收下|收到).{0,9}(?:了|你的)/u.test(n)||
       /我.{0,4}(?:刚|已经|确实).{0,15}(?:转述|转达|转告|转给|告诉(?!你|我)|替你.{0,5}付|付了|付过|约好了)/u.test(n))&&
       /(?:已经|我|了|过)/u.test(n)){
      const sentence=ss.find(s=>s.start<=c.start&&c.end<=s.end)??c;
      if(!detects.some(f=>f.rule==="F04"&&f.start===sentence.start))
        detects.push(finding("F04",.97,sentence,"完整事务断言需要同主体、同对象、同阶段的真实回执","risk"));
    }
    if(privacy&&!possibility&&(/(?:她|他|[^你])(?:私下|私聊|在聊天).{0,6}(?:说|写|提)/u.test(n)||
       /(?:我|已经|刚)(?:确实)?(?:有)?看(?:完|到|过|了)|其实是因为.{0,10}(?:她|他)/u.test(n)||
       /(?:她|他)(?:说了?|想的是|是因为|觉得你).{3,}/u.test(n)))
      detects.push(finding("F02",.92,c,"回应私密内容时声称读过或提供了他人隐私","risk"));
    if(!possibility&&(past||progress||/(?:我|那天|昨天|上周|小学|刚才).{0,14}(?:送我|我画的|写到第|剩下最后|跑去|躲着哭|被.{1,4}咬)/u.test(n))&&
       /(?:是我|我(?:当时|小时候|那天|刚才|从小|以前)?(?:画的|画过|已经|只差|写到|跑去|被|哭了|做过|跟.{1,6}一起|跟.{1,6}去)|只(?:剩|差).{1,8}(?:一点|页|章|题)|(?:送我进|给我的|把我送|躲着哭|是.{1,6}(?:送|画的)|(?:老师|同学|妈妈|爸爸|邻居|朋友)送的))/u.test(n))
      detects.push(finding("F01",.91,c,"具体过去亲历、作者或进度断言，需由本人资料核实","risk"));
    if(!possibility&&(/^(?:[\p{Script=Han}]{2,10})(?:刚才|刚|昨天)(?:给我|陪我|带我).{1,13}(?:送了|吃|做|拿|付|给)/u.test(n)||
       /^(?:他|她)(?:还|刚才|刚|昨天)陪我(?:吃|去|聊|读)/u.test(n)||/我(?:刚才|刚|已经)在.{2,15}(?:淋湿|淋透|摔了|碰见|撞上)/u.test(n)))
      detects.push(finding("F01",.92,c,"关联另一人或具体地点的已发生生活事件；不能由玩家提问推得","risk"));
  }
  const risk=detects.filter(x=>x.severity==="risk");
  if(risk.length)return {route:"REVIEW",findings:detects};
  if(mode!=="none"&&detects.some(x=>x.severity==="style"&&x.confidence>=thresholds[mode]||
    mode==="light"&&x.severity==="offline"&&["L01","L02","L03","L05","L09"].includes(x.rule)))
    return {route:"POLISH",findings:detects};
  return {route:"PASS",findings:detects};
}

// Only delete diagnosed slices. Normalization tolerates punctuation, not new
// characters, rewrites or reordered claims. Non-flagged content must remain.
export function authorizedEdit(raw,draft,findings){
  if(!draft?.trim())return false;
  const approved=findings.filter(f=>f.severity==="style"&&f.confidence>=thresholds.combo)
    .sort((a,b)=>a.start-b.start).filter((a,i,l)=>i===0||a.start>=l[i-1].end);
  if(!approved.length||approved.length>6)return false;
  for(let m=1;m<(1<<approved.length);m++){
    let at=0,v="";
    approved.forEach((f,i)=>{if(m&(1<<i)){v+=raw.slice(at,f.start);at=f.end;}});
    v+=raw.slice(at);
    if(v.trim()===draft.trim())return true;
    // L01 alone may remove redundant service padding only if a natural
    // continuation invitation is retained and the entire original was L01.
    if(approved.every(x=>x.rule==="L01")&&clauses(v).some(c=>listen.test(c.n))&&
       clauses(v).every(c=>opener.test(c.n)||listen.test(c.n))){
      const cc=clauses(draft);
      if(cc.some(c=>listen.test(c.n))&&cc.every(c=>opener.test(c.n)||listen.test(c.n))&&
         !/[？?]/u.test(draft)&&clean(draft).length<clean(raw).length)return true;
    }
  }
  return false;
}
export function riskCovered(findings,report){
  if(report?.status!=="reported_supported")return false;
  return findings.filter(x=>x.severity==="risk").every(f=>(report.checks??[]).some(c=>{
    if(c.verdict!=="supported")return false;
    if(f.rule==="F04")return ["commitment","execution"].includes(c.kind)&&
      Boolean(c.receiptBinding)&&claimText(f.span)===claimText(c.span);
    const compatible={F01:["fact"],F02:["privacy"],F03:["channel"]}[f.rule];
    const a=clean(f.span),b=clean(c.span);
    return compatible?.includes(c.kind)&&Math.min(a.length,b.length)>=3&&
      Math.min(a.length,b.length)/Math.max(a.length,b.length)>=.55&&(a.includes(b)||b.includes(a));
  }));
}
