// The notebook already pins its source checkout. Use its author card and frozen actor view.
export const directVariant='mio-v1-direct-daylog';
export async function directNotebook(lib,town,engine){
  const [{interactionView},{profile},{fitMioNarrative,decodeMioReply}]=await Promise.all(
    ['interaction/state.ts','interaction/context.ts','model/mio-narrative.ts'].map(lib));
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
    const here=profile(life,town.options,{nowMs:at,getAttribute:key=>engine.attribute(key)},s,'lead');
    const recent=turns.filter(t=>t.status==='delivered').slice(-12).map(t=>({player:t.input,reply:t.reply}));
    const fitted=fitMioNarrative({data:{profile:here,input,evidence:[],recent},settings:{inputBudget:32000}},
      engine,s,{actor:'lead',input,choice:null,receipt:null},at);
    return {system:fitted.system,prompt:log+'\n\n'+fitted.prompt,settings:{maxOutput:4096},task:'express'};
  }
  return {prepare,decode:raw=>decodeMioReply(raw,[],false).text};
}
