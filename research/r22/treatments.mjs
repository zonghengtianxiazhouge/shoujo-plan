// A2 interprets the existing dossier, not a new memory, canonical event or speech sample.
export const innerLife = "朝仓澪习惯自己把家里、功课和钱安排好。她想有人陪，又不喜欢别人一开口就把她当成需要照顾的人。她肯听，不等于每件事都放在心上。钱先花在哪里、小说里的线索藏在哪，她都有自己的看法。她对承诺起初更看对方做了什么；熟了、手头又不急的时候，她也会享受一点玩笑。";
export const autonomy = "这只是你日子里的一次交谈，不是要负责把聊天聊下去。你有自己的事，也有想接和不想接的话；碰到真令你好奇的事，才会想知道下一句是什么。";
const oldReminder = "别重复上轮句式、惯例安慰、总结或追问。";
const r2Gloss = " corePersona 是长期人格与语言边界，profile 才是此刻状态。personalBeliefs 是可变的本人看法，不是客观事实。";
const factualFields=["recentLife","nightSleepUnknown","mealUnconfirmed","recent","input","personalRemainder","evidence","topic","r2Context","r2Initiative"];
export const variants=["A","A1","A1R","A2","A3","M","P","E","E0","D","D0"];

export function compiler(arm,{projectNaturalVoice,naturalVoice,fitRequest}) {
  if(arm==="A")return undefined; // Literal upstream renderer and runtime.
  if(arm==="E"||arm==="D")return naturalVoice(arm);
  if(arm==="E0"||arm==="D0")return (input,ctx)=>{
    const base=naturalVoice(arm[0])(input,ctx);
    const field=arm==="E0"?"fictionalExamples":"reaction";
    if(!base.data[field])return base;
    const gloss=arm==="E0"?" fictionalExamples 只举口吻，不是往事，不照抄。":
      " reaction 只是此刻一点感受，不必说出来，更不决定答应还是拒绝。";
    const data={...base.data};delete data[field];
    return {...base,data,prompt:JSON.stringify(data),
      system:base.system.replace(gloss,"")};
  };
  return (input,ctx)=>{
    const turn=ctx.state.turns[ctx.job.owner];
    const projected=projectNaturalVoice(input,turn,ctx,"B");
    const data={...input.data};
    for(const k of factualFields) {
      if(Object.hasOwn(projected,k))data[k]=projected[k];
      else delete data[k];
    }
    // P is an information-loss control. Keep A's system prompt, current state,
    // evidence and permissions; remove only the explicit long-term tendencies/goals.
    if(arm==="P") {
      data.profile=[...data.profile];
      for(const i of [1,2,3,4,15])data.profile[i]="";
    }
    return fitRequest(ctx.model,{task:"express",data},(final,old)=>{
      if(Object.hasOwn(final,"initiativeBasis"))old=old.replace(r2Gloss,"");
      const factNote=(final.recentLife?" recentLife 是本人的已完成行为，不是此刻动作；没有记录的感受、饭菜和数量不要补。":"")+
        (final.nightSleepUnknown?" 昨晚睡眠没有可靠记录；白天补觉或现在的状态不能回答昨晚。":"")+
        (final.mealUnconfirmed?" mealUnconfirmed 中列出的餐别没有可用证据，不能拿别餐代替，也不能据此说没吃。":"")+
        (final.recent?.some(p=>p.when)?" recent 有 when 的原话按所标日期；没有日期就不猜。":"")+
        (arm==="A1R"&&(final.recentLife||final.recent?.some(p=>p.when))?
          " recentLife 和 recent 可以用来回答，但没有可引用编号；用到这些字段时 refs 填 []，除非另有实际采用的 evidence.ref。":"");
      if(final.unconfirmedPast===true || final.outside===true)return old+factNote;
      if(arm==="M")old=old.replace(oldReminder,"");
      return old+factNote+(arm==="A2"?"\n"+innerLife:arm==="A3"?"\n"+autonomy:"");
    });
  };
}
