import assert from "node:assert/strict";

const ID="r25b.life-detail", RECORD="r25b.record-life";
const foods={
  "eat-home":["菜饭","鸡蛋面","米饭和炒青菜"],
  "eat-lunch":["豆腐和米饭","青菜丸子饭","土豆胡萝卜盖饭"],
  "eat-bento":["鸡肉饭便当","蔬菜饭团便当","煎蛋饭便当"],
  "eat-pudding":["布丁"],"drink-milk":["草莓牛奶"],
};
const jobs={
  homework:["数学错题","英语阅读题","语文课堂笔记"],
  "library-study":["数学课笔记","英语课词组","语文课堂整理"],
  "team-project":["小组作业的分工记录"],
  read:["《旧桥旁的空邮箱》","《雨夜里的空座位》"],
  "library-read":["《第七码头的借条》","《只有三盏灯的走廊》"],
  sketch:["书桌上的杯子","窗台边的夹子","折起来的纸袋"],
};
const campus={
  "school-board":"看了校门口的通知","school-exam":"做了一次阶段测验","morning-reading":"参加了晨读",
  "compare-roles":"和别人核对小组作业的分工表","teacher-talk":"和班主任谈了分组情况",
};
const use={read:"读", "library-read":"读",homework:"整理", "library-study":"补记",
  "team-project":"整理",sketch:"画"};
const who={lead:"澪",chinatsu:"千夏",rina:"莉奈",shiori:"诗织",teacher:"班主任"};
const DAY=86_400_000;
const describe=(e,bookSelection)=>{
  const f=e.payload, action=f.action, nth=(options,index=f.serial)=>options[index%options.length];
  if(foods[action]&&f.phase==="complete")return {type:"meal",text:"吃了"+nth(foods[action])};
  if(jobs[action]&&f.phase==="start")return {type:"start",text:"正在"+use[action]+
    nth(jobs[action],action==="read"?bookSelection:f.serial)};
  if(jobs[action]&&f.phase==="complete")return {type:"end",
    text:action==="read"||action==="library-read"?"结束了一次阅读；读完整本与确切页码未记录":
      action==="sketch"?"结束了一次速写；不代表整幅画完成":"结束了一次作业或笔记时段；不代表所有作业写完"};
  if(campus[action]&&f.phase==="complete")return {type:"campus",text:campus[action]};
  if(f.phase==="complete"&&who[f.counterpart])return {type:"contact",text:"刚和"+who[f.counterpart]+"有过实际接触"};
};
const empty={book:0,rows:[]};
const valid=x=>Number.isSafeInteger(x?.book)&&x.book>=0&&Array.isArray(x.rows)&&x.rows.every(r=>
  typeof r.id==="string"&&Number.isSafeInteger(r.at)&&Number.isSafeInteger(r.serial)&&typeof r.text==="string"&&
  typeof r.action==="string"&&["start","end","meal","campus","contact"].includes(r.type));
export function installLife(registry){
  registry.registerAttribute({id:ID,initial:empty,accepts:valid});
  registry.registerBehavior({id:RECORD,run(ctx,raw){
    const state=ctx.getAttribute(ID);
    assert.ok(Array.isArray(raw));
    for(const e of raw){
      assert.equal(e.id,"life.action");
      assert.equal(e.atMs,ctx.nowMs,"不得给过去的生活补造细节");
      const f=e.payload;
      if(f.actor!=="lead")continue;
      if(f.action==="buy-novel"&&f.phase==="complete")state.book++;
      let desc=describe(e,state.book);
      if(!desc)continue;
      if((f.action==="read"||f.action==="library-read")&&f.phase==="complete"){
        const start=state.rows.find(r=>r.serial===f.serial&&r.type==="start");
        if(start){
          const progress=state.rows.filter(r=>r.project===start.text).length+1;
          desc={...desc,project:start.text,text:start.text.replace(/^正在/u,"")+"；完成了这本书的第 "+progress+
            " 个阅读小节。没记录页码，也不等于读完整本。"};
        }
      }
      const id="r25b-life-"+f.serial+"-"+desc.type;
      if(!state.rows.some(row=>row.id===id))state.rows.push({id,at:e.atMs,serial:f.serial,action:f.action,...desc});
    }
    if(raw.length)ctx.setAttribute(ID,state);
  }});
}
export function lifeClock(engine){
  let cursor=engine.historySize;
  return {
    harvest(){
      const newRows=engine.historyTail(engine.historySize-cursor);
      cursor=engine.historySize;
      const notes=newRows.filter(r=>r.kind==="note"&&r.id==="life.action"&&r.payload.actor==="lead");
      if(!notes.length)return;
      engine.runBehavior(RECORD,notes);
      cursor=engine.historySize;
    },
    advance(ms){
      assert.ok(Number.isSafeInteger(ms)&&ms>=0);
      const until=engine.nowMs+ms;
      // Keep the same engine event order and record contents at the event's own
      // clock tick, including large or cross-day advances. No post-hoc filling.
      do{
        if(engine.ended)return;
        const next=engine.snapshot().world.events[0]?.atMs??until;
        engine.advanceVirtual(Math.min(until,next)-engine.nowMs);
        this.harvest();
      }while(engine.nowMs<until);
    },
  };
}
export function lifeContext(engine,at){
  const r=engine.attribute(ID).rows.filter(x=>x.at<=at);
  const active=new Set(engine.attribute("life.person.lead").active.map(a=>a.serial));
  const latest=r.filter(x=>x.at>=at-DAY);
  const pick=[
    ...r.filter(x=>x.type==="start"&&active.has(x.serial)),
    ...["meal","campus","contact","end"].flatMap(type=>latest.filter(x=>x.type===type).slice(-1))
  ];
  return pick.map(x=>({id:x.id,at:x.at,text:x.type==="start"?x.text:
    new Date(x.at).toISOString().slice(0,16).replace("T"," ")+" 时，"+x.text+(x.text.endsWith("。")?"":"。")}));
}
export function inspectLife(engine){
  return engine.attribute(ID);
}
