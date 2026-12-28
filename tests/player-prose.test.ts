import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { MINUTE } from "../src/life/types.ts";
import { notebookReader } from "../src/observation/notebook.ts";
import { observeWorld } from "../src/observation/adapter.ts";
import { timeWord } from "../src/observation/scene-prose.ts";
import { actionLine, actionProse, actionReadings, environmentLine, sceneProse, shortActivity } from "../src/observation/player-prose.ts";

import {detailLine,detailReadings} from "../src/observation/detail-prose.ts";
import {publicTransition} from "../src/observation/prose-transition.ts";

test("地点词库只按场所、时段和现有设施取词",()=>{
  const town=officialTown(),life=town.config.life,e=town.start();
  const banks=Object.values(sceneProse);
  assert.equal(new Set(banks.map(bank=>bank.join("|"))).size,banks.length);
  for(const [id,place] of Object.entries(life.places)){
    const options=sceneProse[id];assert.ok(options?.length,id);
    for(const [i] of options.entries()){
      const time=i*240*MINUTE,line=environmentLine(id,place.label,time,place.facilities);
      assert.ok(line.trim()&&options.map(x=>x.replaceAll("{时}",timeWord(time))).includes(line),id);
    }
  }
  assert.match(environmentLine("new-place","新地点",0),/新地点/);
  const room={...life.places.room!,facilities:["desk"]};
  const restricted=observeWorld(e,{...life,places:{...life.places,room}});
  const samples=sceneProse.room!.map((_,i)=>environmentLine("room",room.label,e.nowMs+i*240*MINUTE,room.facilities));
  for(const text of [restricted.paragraphs[0]!,...samples])assert.doesNotMatch(text,/阳台|厨房|桌和床|床和书桌|柜子|做饭|餐桌/);
});

test("无上下文时不杜撰同伴、设施或动作成果，私密活动只留关门画面",()=>{
  const town=officialTown(),life=town.config.life,a=observeWorld(town.start(),life).town!.action!;
  for(const id of Object.keys(life.actions)){
    if(id==="shower"||id==="wash"){
      assert.deepEqual([actionLine(id,"澪",4,"room"),shortActivity(id,"私密内容")],["浴室门关着。","浴室门关着"]);
    }else assert.ok(actionProse[id],id);
  }
  for(const id of Object.keys(actionProse)){
    const rows=actionReadings(id,"千夏",null,undefined,undefined,"雨");
    assert.equal(rows.length,1,id);assert.doesNotMatch(rows[0]!.text,/澪|\{[^}]+\}/);
  }
  assert.doesNotMatch(actionLine("unregistered","澪",0,null),/unregistered/);
  assert.ok(actionReadings("talk-old-friend","澪","park","千夏").some(x=>x.text.includes("和千夏")));
  const tickets=actionReadings("buy-ticket","澪","cinema").map(x=>x.text);
  assert.equal(new Set(tickets).size,1);
  assert.match(tickets[0]!,/买.*票/);assert.doesNotMatch(tickets[0]!,/购物|采购/);
  assert.equal(shortActivity("buy-ticket","购物"),"买电影票");
  for(const [id,facility,location,place] of [["staples","counter","supermarket","小镇超市"],["read","desk","room","澪的公寓"],["rest","living-room","room","澪的公寓"]] as const){
    const known={now:a.started+33*MINUTE,place,facilities:[facility],action:{...a,id,facility}};
    for(const row of actionReadings(id,"澪",location,undefined,undefined,undefined,known))
      assert.doesNotMatch(row.text,/买好了|已经买|读完|没起身|拿起|觉得|几本|没喝完|澪在澪的公寓|\{[^}]+\}/);
  }
});

test("一天连续跟拍：同一快照的段落稳定，承接只引用当时可知的完成事实",()=>{
  const town=officialTown(),life=town.config.life,e=town.start(),base=e.nowMs,control=town.start();
  const opening=observeWorld(e,life);
  assert.deepEqual([opening.people[0].name,opening.people[0].activity,opening.weatherLabel],["澪","预习",undefined]);
  assert.match(opening.paragraphs[1]!,/澪.*(?:预习|准备|温习|课程)/);
  assert.doesNotMatch(opening.paragraphs[0]!,/晴|阴|晨光|灯/);
  const links=new Map<number,string|null>([[0,null],[35,"预习"],[157,null],[815,"吃过一片面包"],[1110,"吃过自己做的饭"]]);
  for(const minute of [0,1,35,140,157,815,840,860,1095,1110,1175]){
    if(minute)e.advanceVirtual(base+minute*MINUTE-e.nowMs);
    const snap=e.snapshot(),view=observeWorld(e,life),frame=view.town!;
    assert.deepEqual(view.paragraphs,observeWorld(town.restore(snap),life).paragraphs);
    assert.ok(view.paragraphs.length>=1&&view.paragraphs.length<=3);
    assert.doesNotMatch(view.paragraphs.join(""),/\{[^}]+\}|loyalty|origin|进度|积分|眼下正在进行的是|心里|悄悄想着/);
    if(minute===1)assert.deepEqual(view.paragraphs,opening.paragraphs);
    if(minute===140)assert.deepEqual(view.paragraphs,["浴室门关着。"]);
    if(minute===815){assert.equal(frame.location,null);assert.match(view.people[0].activity,/^前往/);}
    if(minute===1110)assert.equal(frame.action?.id,"rooftop");
    const expected=links.get(minute),text=publicTransition(e,life,frame,"澪");
    if(expected===null)assert.equal(text,undefined);else if(expected)assert.ok(text?.includes(expected),text);
    assert.deepEqual(e.snapshot(),snap);
  }
  control.advanceVirtual(1175*MINUTE);assert.deepEqual(e.snapshot(),control.snapshot());
});

test("足迹隐藏私密行动，原始一周记录仍在",()=>{
  const t=officialTown(),e=t.start(),book=notebookReader(e,t.config.life);
  assert.equal(book().history[0]?.text,"澪在家预习。");
  for(let i=0;i<7;i++){
    e.advanceVirtual(1440*MINUTE);
    assert.doesNotMatch(book().history.map(x=>x.text).join(""),/洗澡|洗漱|干净衣服/);
  }
  assert.ok(e.historyTail(e.historySize).some(({id,payload})=>id==="life.action"&&typeof payload==="object"&&payload!==null&&
    !Array.isArray(payload)&&["wash","shower"].includes(String(payload.action))));
});

test("局部天气只在现场播报；雨停后不再写雨声",()=>{
  const t=officialTown(),e=t.start();
  for(const moving of [false,true]){
    if(moving)e.advanceVirtual(815*MINUTE);
    for(const [weather,label] of [["clear","晴"],["cloudy","阴"],["rain","雨"]] as const){
      const copy=e.snapshot();
      Object.assign(copy.world.attributes["life.environment"]!,{weather:{room:weather}});
      const view=observeWorld(t.restore(copy),t.config.life);
      assert.equal(view.weatherLabel,moving?undefined:label);
    }
  }
  for(const serial of [0,1,29]){
    for(const weather of ["晴","阴",undefined] as const)
      assert.equal(actionLine("listen-rain","澪",serial,"room",undefined,undefined,weather),"澪还在窗边。");
    assert.match(actionLine("listen-rain","澪",serial,"room",undefined,undefined,"雨"),/雨/);
    assert.doesNotMatch(actionLine("teacher-talk","澪",serial,"library"),/班主任|老师|千夏|诗织/);
  }
});

test("课堂里同场不等于同行，课间回来改用续接证据，不重播开场",()=>{
  const t=officialTown(),e=t.start(),life=t.config.life;
  e.advanceVirtual(860*MINUTE);
  const frame=observeWorld(e,life).town!,friend={id:"other",name:"千夏",action:"homework"};
  const alone={...frame,present:[]},together={...frame,present:[friend]};
  assert.equal(frame.location,"classroom");
  assert.equal(detailLine(alone,undefined),undefined);assert.match(detailLine(alone,"阴")!,/阴/);
  for(const [action,line] of [["homework","千夏也在教室里。"],[frame.action!.id,"千夏也在上课。"],["shower",undefined]] as const)
    assert.equal(detailLine({...frame,present:[{...friend,action}]},undefined),line);
  assert.equal(detailLine({...together,location:null},undefined),undefined);
  assert.equal(detailLine({...together,action:{...frame.action!,partners:["other"]}},undefined),undefined);
  for(const id of ["shower","wash"]){
    const privateAction={...frame.action!,id};
    for(const patch of [{action:privateAction},{concurrent:[privateAction]}])assert.equal(detailLine({...together,...patch},"雨"),undefined);
  }
  e.advanceVirtual(68*MINUTE);
  const view=observeWorld(e,life),resumed=view.town!,action=resumed.action!;
  assert.equal(action.id,"morning-class");
  const evidence={action,place:view.place,now:view.time,facilities:life.places.classroom!.facilities!,details:detailReadings(resumed,view.weatherLabel)};
  const rows=actionReadings(action.id,"澪",resumed.location,undefined,undefined,view.weatherLabel,evidence);
  assert.equal(new Set(rows.map(x=>x.text+(x.detail??""))).size,rows.length);
  assert.ok(!rows.some(x=>x.lens==="onset"||x.lens==="duration"));
  for(const lens of ["action","place","focus","resumed","weekday","presence"])assert.ok(rows.some(x=>x.lens===lens),lens);
  const bare=actionReadings(action.id,"澪",null,undefined,undefined,undefined,{...evidence,now:action.started,facilities:[],details:[]});
  assert.ok(!bare.some(x=>["focus","duration","presence","place","weather","cross-period"].includes(x.lens)));
});

test("时长和跨时段描述看当前连续片段，不把中断时间算成阅读",()=>{
  const town=officialTown(),a=observeWorld(town.start(),town.config.life).town!.action!,start=a.started;
  for(const [minutes,resume,must,forbidden] of [
    [0,0,"",["duration","cross-period","resumed"]],[15,0,"duration",[]],[70,0,"cross-period",[]],
    [70,65,"resumed",["duration","cross-period","onset"]]
  ] as const){
    const action={...a,id:"read",segmentStart:start+resume*MINUTE};
    const rows=actionReadings("read","澪","room",undefined,undefined,undefined,
      {place:"澪的公寓",now:start+minutes*MINUTE,action,facilities:["desk"]});
    if(must)assert.ok(rows.some(x=>x.lens===must));
    for(const lens of forbidden)assert.ok(!rows.some(x=>x.lens===lens));
  }
});
