import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { MINUTE } from "../src/life/types.ts";
import { notebookReader } from "../src/observation/notebook.ts";
import { observeWorld } from "../src/observation/adapter.ts";
import { timeWord } from "../src/observation/scene-prose.ts";
import { actionLine, actionProse, actionReadings, environmentLine, sceneProse, shortActivity } from "../src/observation/player-prose.ts";

test("每个正式地点只从当地文案选景，按实际时间补足时段",()=>{
  const {config:{life}}=officialTown();
  for(const [id,{label, facilities}] of Object.entries(life.places)){
    const bank=sceneProse[id];
    assert.ok(bank?.length,id);
    for (const [i] of bank.entries()) {
      const at=i*240*MINUTE;
      const line=environmentLine(id,label,at,facilities);
      assert.ok(line.trim() && bank.some(text=>text.replaceAll("{时}",timeWord(at))===line),id);
    }
  }
  assert.equal(new Set(Object.values(sceneProse).map(lines=>lines.join("|"))).size,Object.keys(sceneProse).length);
  assert.match(environmentLine("new-place","新地点",0),/新地点/);
});

test("常见行动随实例变化、使用正确角色和已知同行者，私密行为不外露",()=>{
  const {config:{life}}=officialTown();
  for(const id of Object.keys(life.actions)){
    if (!["wash","shower"].includes(id)) assert.ok(actionProse[id],id);
  }
  // Without a frame, only the bare action is known.
  for(const id of Object.keys(actionProse)){
    const sparse=actionReadings(id,"千夏",null,undefined,undefined,"雨");
    assert.equal(sparse.length,1,id);
    assert.doesNotMatch(sparse[0]!.text,/澪|\{[^}]+\}/);
  }
  assert.ok(actionReadings("talk-old-friend","澪","park","千夏").some(r=>/和千夏/.test(r.text)));
  for(const id of ["wash","shower"]){
    assert.equal(actionLine(id,"澪",4,"room"),"浴室门关着。");
    assert.equal(shortActivity(id,"私密内容"),"浴室门关着");
  }
  assert.doesNotMatch(actionLine("unregistered","澪",0,null),/unregistered/);
});

test("观察文字与公开活动一致，重绘不消耗世界随机流；在途显示前往",()=>{
  const town=officialTown(), life=town.config.life, engine=town.start(), control=town.start();
  const start=observeWorld(engine,life);
  assert.equal(start.people[0].name,"澪");
  assert.equal(start.weatherLabel,undefined);
  assert.equal(start.people[0].activity,"预习");
  assert.match(start.paragraphs[1]!,/澪.*(?:预习|准备|温习|课程)/);
  assert.doesNotMatch(start.paragraphs[0]!,/晴|阴|晨光|灯/);
  engine.advanceVirtual(MINUTE);
  assert.deepEqual(observeWorld(engine,life).paragraphs,start.paragraphs);
  engine.advanceVirtual(814*MINUTE);
  const walking=observeWorld(engine,life);
  assert.match(walking.people[0].activity,/^前往/);
  control.advanceVirtual(815*MINUTE);
  assert.deepEqual(engine.snapshot(),control.snapshot());
});

test("只报实有晴阴雨；在途不继承出发地的局部天气",()=>{
  const town=officialTown(), {life}=town.config, opening=town.start().snapshot();
  let engine=town.restore(opening);
  for (const [weather,label] of [["clear","晴"],["cloudy","阴"],["rain","雨"]] as const){
    const state=structuredClone(opening);
    Object.assign(state.world.attributes["life.environment"]!,{weather:{room:weather}});
    engine=town.restore(state);
    assert.equal(observeWorld(engine,life).weatherLabel,label);
  }
  const inTransit=town.start();
  inTransit.advanceVirtual(815*MINUTE);
  const state=inTransit.snapshot();
  Object.assign(state.world.attributes["life.environment"]!,{weather:{room:"rain"}});
  const walking=observeWorld(town.restore(state),life);
  assert.match(walking.people[0].activity,/^前往/);
  assert.equal(walking.weatherLabel,undefined);
});


test("正式观察足迹使用澪，排除私密行动但不删原始历史",()=>{
  const town=officialTown(), life=town.config.life, engine=town.start();
  const read=notebookReader(engine,life);
  assert.equal(read().history[0]!.text,"澪在家预习。");
  for(let tick=0;tick<7;tick++){
    engine.advanceVirtual(24*60*MINUTE);
    assert.doesNotMatch(read().history.map(e=>e.text).join(""),/洗澡|洗漱|干净衣服/);
  }
  const raw=engine.historyTail(engine.historySize);
  assert.ok(raw.some(e=>e.id==="life.action" && typeof e.payload==="object" && e.payload!==null && !Array.isArray(e.payload) && ["wash","shower"].includes(String(e.payload.action))));
});

test("正式入口只使用当地实际设施；买电影票不显示成购物",()=>{
  const town=officialTown(), life=town.config.life, engine=town.start();
  const place=life.places.room!;
  const restricted={...life,places:{...life.places,room:{...place,facilities:["desk"]}}};
  for(let i=0;i<sceneProse.room!.length;i++){
    const at=observeWorld(engine,life).time + i*240*MINUTE;
    assert.doesNotMatch(environmentLine("room",place.label,at,["desk"]),/阳台|厨房|桌和床|床和书桌|柜子|做饭|餐桌/);
  }
  assert.doesNotMatch(observeWorld(engine,restricted).paragraphs[0]!,/阳台|厨房|床|柜子|做饭|餐桌/);
  const desc = actionReadings("buy-ticket","澪","cinema").map(r=>r.text);
  assert.equal(new Set(desc).size,1,"柜台、时刻等都未知时，只写已知购票动作");
  for(const line of desc){
    assert.match(line,/买.*票/);
    assert.doesNotMatch(line,/购物|采购/);
  }
  assert.equal(shortActivity("buy-ticket","购物"),"买电影票");
});

test("细节只取同一时刻的公开事实，不把同场写成同行或谈话",async()=>{
  const {detailLine}=await import("../src/observation/detail-prose.ts");
  const t=officialTown(),e=t.start(); e.advanceVirtual(860*MINUTE);
  const frame=observeWorld(e,t.config.life).town!;
  assert.equal(frame.location,"classroom");
  const alone={...frame,present:[]};
  assert.equal(detailLine(alone,undefined),undefined);
  assert.match(detailLine(alone,"阴")!,/阴/);
  const friend={id:"other",name:"千夏",action:"homework"};
  const here={...frame,present:[friend]};
  assert.equal(detailLine(here,undefined),"千夏也在教室里。");
  assert.equal(detailLine({...here,present:[{...friend,action:frame.action!.id}]},undefined),"千夏也在上课。");
  assert.equal(detailLine({...here,present:[{...friend,action:"shower"}]},undefined),undefined);
  assert.equal(detailLine({...here,action:{...frame.action!,partners:["other"]}},undefined),undefined);
  assert.equal(detailLine({...here,location:null},undefined),undefined);
  for(const id of ["wash","shower"]){
    assert.equal(detailLine({...here,action:{...frame.action!,id}},"雨"),undefined);
    assert.equal(detailLine({...here,concurrent:[{...frame.action!,id}]},"雨"),undefined);
  }
});

test("听雨中的天候变动不会继续凭空下雨；未命名的交谈对象不补上具体人",()=>{
  for(const serial of [0,1,29]){
    for(const w of ["晴","阴",undefined] as const)
      assert.equal(actionLine("listen-rain","澪",serial,"room",undefined,undefined,w),"澪还在窗边。");
    assert.match(actionLine("listen-rain","澪",serial,"room",undefined,undefined,"雨"),/雨/);
    assert.doesNotMatch(actionLine("teacher-talk","澪",serial,"library"),/班主任|老师|千夏|诗织/);
  }
});

test("自然一日：恢复同一现场仍得到同一段落，观察不写世界也不改变公开活动",()=>{
  const t=officialTown(),e=t.start(),control=t.start();
  let prev=0;
  for(const min of [0,140,815,840,860,1095,1110,1175]){
    e.advanceVirtual((min-prev)*MINUTE);prev=min;
    const before=e.snapshot(),v=observeWorld(e,t.config.life);
    assert.deepEqual(observeWorld(t.restore(before),t.config.life).paragraphs,v.paragraphs);
    assert.deepEqual(e.snapshot(),before);
    assert.ok(v.paragraphs.length>=1 && v.paragraphs.length<=3);
    assert.doesNotMatch(v.paragraphs.join(""),/\{[^}]+\}|loyalty|origin|进度|积分|眼下正在进行的是|心里|悄悄想着/);
    if(min===140)assert.deepEqual(v.paragraphs,["浴室门关着。"]);
    if(min===815)assert.equal(v.town!.location,null);
    if(min===1110)assert.equal(v.town?.action?.id,"rooftop");
  }
  control.advanceVirtual(1175*MINUTE);
  assert.deepEqual(e.snapshot(),control.snapshot());
});

test("真实一堂课的不同观察切口有不同证据，课间回来不复用开课时的描述",async()=>{
  const {detailReadings}=await import("../src/observation/detail-prose.ts");
  const t=officialTown(),e=t.start();e.advanceVirtual(928*MINUTE);
  const v=observeWorld(e,t.config.life), f=v.town!,a=f.action!;
  assert.equal(a.id,"morning-class");
  const evidence={action:a,place:v.place,now:v.time,facilities:t.config.life.places.classroom!.facilities!,details:detailReadings(f,v.weatherLabel)};
  const readings=actionReadings(a.id,"澪",f.location,undefined,undefined,v.weatherLabel,evidence);
  const lenses=new Set(readings.map(r=>r.lens));assert.ok(!lenses.has("onset")&&!lenses.has("duration"));
  for(const id of ["action","place","focus","resumed","weekday","presence"])assert.ok(lenses.has(id),id);
  const texts=readings.map(r=>r.text+(r.detail??""));assert.equal(new Set(texts).size,texts.length);
  const withdrawn=actionReadings(a.id,"澪",null,undefined,undefined,undefined,{...evidence,now:a.started,facilities:[],details:[]});
  assert.ok(withdrawn.every(r=>!["focus","duration","presence","place","weather","cross-period"].includes(r.lens)));
});

test("只在真实行动续接、持续时间或跨时段的条件成立时使用对应句子",()=>{
  const t=officialTown(),e=t.start(),v=observeWorld(e,t.config.life),a=v.town!.action!,start=a.started;
  const lines=(now:number,segmentStart=start)=>actionReadings("read","澪","room",undefined,undefined,undefined,
    {place:"澪的公寓",now,action:{...a,id:"read",segmentStart},facilities:["desk"]});
  assert.ok(lines(start).every(r=>!["duration","cross-period","resumed"].includes(r.lens)));
  assert.ok(lines(start+15*MINUTE).some(r=>r.lens==="duration"));
  assert.ok(lines(start+70*MINUTE).some(r=>r.lens==="cross-period"));
  const resumed=lines(start+70*MINUTE,start+65*MINUTE);
  assert.ok(resumed.some(r=>r.lens==="resumed"));
  assert.ok(resumed.every(r=>!["duration","cross-period","onset"].includes(r.lens)));
});

test("承接句只读行动开始那一刻的公开已完成事实，不带出私密行为",async()=>{
  const {publicTransition}=await import("../src/observation/prose-transition.ts");
  const t=officialTown(),life=t.config.life;
  for(const [min,check] of [[0,null],[35,"预习"],[157,null],[815,"吃过一片面包"],[1110,"吃过自己做的饭"]] as const){
    const en=t.start();en.advanceVirtual(min*MINUTE);const frame=observeWorld(en,life).town!;
    const previous=publicTransition(en,life,frame,"澪");
    if(check===null)assert.equal(previous,undefined);else assert.ok(previous?.includes(check),previous);
  }
});

test("购买、读书、休息的当下文字不报告结果，不补姿势、数量或角色动机",()=>{
  const t=officialTown(),e=t.start(),a=observeWorld(e,t.config.life).town!.action!;
  for(const [id,facility,location,place] of [["staples","counter","supermarket","小镇超市"],["read","desk","room","澪的公寓"],["rest","living-room","room","澪的公寓"]] as const){
    const lines=actionReadings(id,"澪",location,undefined,undefined,undefined,{
      now:a.started+33*MINUTE,place,facilities:[facility],action:{...a,id,facility}});
    for(const r of lines)assert.doesNotMatch(r.text,/买好了|已经买|读完|没起身|拿起|觉得|几本|没喝完|澪在澪的公寓|\{[^}]+\}/);
  }
});
