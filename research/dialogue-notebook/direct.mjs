// The notebook already pins its source checkout. Use its author card and frozen actor view.
export const directVariant='mio-v1-direct-daylog';
// Her own timetable is a plan, not evidence of attendance. Personal belongings are state, not habits.
function dailyBackground(life,person,at,occurrence,route,hm){
  const day=Math.floor(at/86400000), me=life.actors.lead;
  const days=['周日','周一','周二','周三','周四','周五','周六'];
  const schedule=[0,1].map(offset=>{
    const date=day+offset, when=(offset?'明天':'今天')+'（'+days[new Date(date*86400000).getUTCDay()]+'）';
    const entries=me.weekly.map(base=>occurrence(person,date,base)).filter(Boolean).sort((a,b)=>a.start-b.start);
    return when+'：'+(entries.map(p=>hm(p.start)+' '+life.actions[p.entry.action].label).join('；')||'没有固定安排')+'。';
  });
  const home=life.places.room, resources=person.resources;
  const belongings=['phone','umbrella','sketchbook','note'].filter(k=>resources[k]>0).map(k=>life.economy.items[k].label);
  const commute=route(life,{closed:[]},'room','classroom',day*86400000+8*3600000,'lead');
  const food=['raw-basic','raw-fresh','packed-meal','bento','pudding','milk'].filter(k=>resources[k]>0)
    .map(k=>life.economy.items[k].label.replace(/^一顿/,'')+' '+resources[k]+' 份');
  const facts=['你独住的公寓有'+home.areaSqm+'平方米。'+(home.facilities.includes('kitchen')?'家里有厨房。':''),
    commute?'平常从家步行到教室约 '+commute.travelMinutes+' 分钟。':'',
    '每月生活费 '+me.monthlyIncome+' 元，现在手头有 '+resources[life.economy.currency]+' 元。',
    belongings.length?'你有'+belongings.join('、')+'。':'',food.length?'你现有的食材和吃的有：'+food.join('、')+'。':''];
  return '你的固定日程\n'+schedule.join('\n')+'\n\n你的日常生活\n'+facts.filter(Boolean).join('\n');
}
export async function directNotebook(lib,town,engine){
  const [{interactionView},{profile},{fitMioNarrative},{occurrence},{lifeActor},{route}]=await Promise.all(
    ['interaction/state.ts','interaction/context.ts','model/mio-narrative.ts','life/calendar.ts','life/runtime.ts','life/places.ts'].map(lib));
  const life=town.config.life, day=86400000, phases={start:'开始',resume:'继续',complete:'完成',interrupt:'中断',abandon:'放下',fail:'未能完成'};
  const hm=t=>new Date(t).toISOString().slice(11,16);
  function prepare(input,turns){
    const at=engine.nowMs,s=interactionView(engine),from=Math.max(at-at%day,s.since);
    const rows=engine.historyBetween(from,at,new Set(['life.action'])).flatMap(h=>{
      const p=h.payload;
      if(h.kind!=='note'||p.actor!=='lead'||!Object.hasOwn(phases,p.phase))return [];
      const where=life.places[p.place]?.label;
      return [hm(h.atMs)+'　'+(where?where+'，':'')+phases[p.phase]+life.actions[p.action].label+'。'];
    });
    const log='你今天的行动记录（从 '+hm(from)+' 到 '+hm(at)+'）：\n'+
      (rows.join('\n')||'这段时间没有记下活动。')+'\n没有记录的时段，不代表你什么都没做。';
    const context=dailyBackground(life,lifeActor({getAttribute:key=>engine.attribute(key)},'lead'),at,occurrence,route,hm);
    const here=profile(life,town.options,{nowMs:at,getAttribute:key=>engine.attribute(key)},s,'lead');
    const recent=turns.filter(t=>t.status==='delivered').slice(-12).map(t=>({player:'〔游戏时间 '+(Number.isFinite(t.gameTime)?new Date(t.gameTime).toISOString().slice(0,16).replace('T',' '):'未记录')+'〕'+t.input,reply:t.reply}));
    const fitted=fitMioNarrative({data:{profile:here,input,evidence:[],recent},settings:{inputBudget:32000}},
      engine,s,{actor:'lead',input,choice:null,receipt:null},at);
    // The pinned #71 fitter appends the game protocol after the author card.
    // Remove only that protocol; keep the world boundary and any known appointment facts.
    const system=fitted.system.replace(/(只写澪说出口的话，不加名字、引号或旁白。)对白结束后，另起一行原样写 [^\n]+?(?=外界的声音没有实体)/u,'$1');
    return {system,prompt:context+'\n\n'+log+'\n\n'+fitted.prompt,settings:{maxOutput:4096},task:'express'};
  }
  return {prepare};
}
