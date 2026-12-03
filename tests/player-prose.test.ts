import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { MINUTE } from "../src/life/types.ts";
import { notebookReader } from "../src/observation/notebook.ts";
import { observeWorld } from "../src/observation/adapter.ts";
import { actionLine, actionProse, environmentLine, sceneProse, shortActivity } from "../src/observation/player-prose.ts";

test("所有正式地点有独立文案组，且每组的七条都可选中",()=>{
  const {config:{life}}=officialTown();
  for(const [id,{label, facilities}] of Object.entries(life.places)){
    const bank=sceneProse[id];
    assert.ok(bank && bank.length>=7,id);
    assert.ok(new Set(bank).size>=7,id);
    const selected=new Set(Array.from({length:7},(_,i)=>environmentLine(id,label,i*240*MINUTE,false,true,0,facilities)));
    assert.equal(selected.size,7,id);
  }
  assert.equal(new Set(Object.values(sceneProse).map(lines=>lines.join("|"))).size,Object.keys(sceneProse).length);
  assert.match(environmentLine("new-place","新地点",0,false,true),/新地点/);
});

test("常见行动随实例变化、使用正确角色和已知同行者，私密行为不外露",()=>{
  const {config:{life}}=officialTown();
  for(const id of Object.keys(life.actions)){
    if (!["wash","shower"].includes(id)) assert.ok(actionProse[id],id);
  }
  for(const [id,lines] of Object.entries(actionProse)){
    assert.ok(new Set(lines).size>=7,id);
    const shown=new Set(Array.from({length:7},(_,n)=>actionLine(id,"千夏",n,"park","诗织")));
    assert.equal(shown.size,7,id);
    assert.doesNotMatch([...shown].join(""),/澪|\{人\}|\{伴\}|\{地\}/);
  }
  assert.match(Array.from({length:7},(_,n)=>actionLine("talk-old-friend","澪",n,"park","千夏")).join(""),/和千夏/);
  for(const id of ["wash","shower"]){
    assert.equal(actionLine(id,"澪",4,"room"),"浴室门关着。");
    assert.equal(shortActivity(id,"私密内容"),"浴室门关着");
  }
  assert.doesNotMatch(actionLine("unregistered","澪",0,null),/unregistered/);
});

test("正式入口的 prose 比 HUD 长且重绘不消耗世界随机流；在途显示前往",()=>{
  const town=officialTown(), life=town.config.life, engine=town.start(), control=town.start();
  const start=observeWorld(engine,life);
  assert.equal(start.people[0].name,"澪");
  assert.equal(start.weatherLabel,undefined);
  assert.equal(start.people[0].activity,"预习");
  assert.match(start.paragraphs[1]!,/澪.*(?:预习|准备|温习|课程)/);
  assert.doesNotMatch(start.paragraphs[0]!,/晴|阴|晨光|灯/);
  engine.advanceVirtual(MINUTE);
  assert.deepEqual(observeWorld(engine,life).paragraphs,start.paragraphs);
  engine.advanceVirtual(809*MINUTE);
  const walking=observeWorld(engine,life);
  assert.match(walking.people[0].activity,/^前往/);
  control.advanceVirtual(810*MINUTE);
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
  inTransit.advanceVirtual(810*MINUTE);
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
  for(let i=0;i<7;i++){
    const at=observeWorld(engine,life).time + i*240*MINUTE;
    assert.doesNotMatch(environmentLine("room",place.label,at,false,true,0,["desk"]),/阳台|厨房|桌和床|床和书桌|柜子|做饭|餐桌/);
  }
  assert.doesNotMatch(observeWorld(engine,restricted).paragraphs[0]!,/阳台|厨房|床|柜子|做饭|餐桌/);
  const desc = Array.from({length:7},(_,n)=>actionLine("buy-ticket","澪",n,"cinema"));
  assert.equal(new Set(desc).size,7);
  for(const line of desc){
    assert.match(line,/买.*票/);
    assert.doesNotMatch(line,/购物|采购/);
  }
  assert.equal(shortActivity("buy-ticket","购物"),"买电影票");
});
