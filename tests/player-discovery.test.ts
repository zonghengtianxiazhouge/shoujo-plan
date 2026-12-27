import assert from "node:assert/strict";
import test from "node:test";
import { DAY_MS } from "../src/core/clock.ts";
import { canUseOracle, createDiscovery, discoveryPreferences } from "../src/player/discovery.ts";
import type { DiscoveryFrame } from "../src/player/discovery.ts";

const now=21*DAY_MS+18*60*60*1000;
const none={rain:false,grantCoins:false,opportunity:false};
const frame:DiscoveryFrame={lineage:"new",guided:true,start:now,time:now,contact:"watching",diaryDates:[],powers:none};

test("发送进入世界即引出地图；引导、沉默与否不改变任何权限",()=>{
  const ui=createDiscovery();
  let model=ui.read(frame,"observe",false);
  assert.deepEqual(model,{town:false,records:false,oracle:false,power:false,hint:"看看她正在做什么。",powerNotice:"",unread:false});
  ui.writing();
  assert.equal(ui.read(frame,"observe",false).hint,"试着和澪说句话吧。");
  ui.skip();
  model=ui.read({...frame,contact:"met"},"observe",false);
  assert.ok(model.town);
  assert.equal(model.records,false);
  assert.equal(model.power,false);
  assert.equal(model.hint,"");
  assert.deepEqual(frame.powers,none);
});

test("跨日被动打开地图与回顾；没有日记和权能的世界不显示虚假通知",()=>{
  const ui=createDiscovery();
  ui.read(frame,"observe",false);
  assert.equal(ui.read({...frame,time:22*DAY_MS-1},"observe",false).records,false);
  const today={...frame,time:22*DAY_MS};
  let model=ui.read(today,"observe",false);
  assert.deepEqual(model,{town:true,records:true,oracle:false,power:false,hint:"",powerNotice:"",unread:false});
  const authored={...today,diaryDates:["2026-12-06"]};
  model=ui.read(authored,"observe",false);
  assert.equal(model.unread,true);
  assert.equal(ui.read(authored,"diary",false).unread,false);
  assert.equal(ui.read(authored,"observe",false).unread,false);
});

test("已有授权一开始可用但不重报；实际授权转换仅产生一条可关闭提示",()=>{
  const ui=createDiscovery();
  const rain={...none,rain:true};
  assert.equal(canUseOracle(none),false);
  assert.equal(canUseOracle(rain),true);
  assert.equal(canUseOracle({...none,opportunity:true}),true);
  assert.equal(ui.read(frame,"observe",false).oracle,false);
  const authorized={...frame,time:22*DAY_MS,powers:rain};
  assert.equal(ui.read(authorized,"observe",true).powerNotice,"现在可以降雨。");
  ui.dismissPower();
  assert.equal(ui.read(authorized,"observe",true).powerNotice,"");
  assert.equal(ui.read({...authorized,powers:{...rain,grantCoins:true}},"observe",true).powerNotice,"现在可以赠予金钱。");
  assert.equal(ui.read({...authorized,lineage:"previous",guided:false},"observe",false).powerNotice,"");
  assert.equal(ui.read({...authorized,lineage:"previous",guided:false},"observe",false).oracle,true);
});

test("切换/读回不串线不补发历史通知；旧返回可继续逐日收取新日记",()=>{
  const ui=createDiscovery();
  const prior={...frame,diaryDates:["2026-12-06"],time:22*DAY_MS};
  assert.equal(ui.read(prior,"observe",false).unread,false);
  assert.equal(ui.read({...prior,diaryDates:["2026-12-06","2026-12-07"]},"observe",false).unread,true);
  const legacy={...frame,lineage:"older",guided:false};
  const model=ui.read(legacy,"observe",false);
  assert.equal(model.unread,false);
  assert.equal(model.records,true);
  assert.equal(model.oracle,false);
  assert.equal(ui.read({...prior,lineage:"rewound"},"observe",false).unread,false);
});

test("初遇看收束，不看输入次数；读到有效沉默也能开地图，首夜仍可按真实授权看权能",()=>{
  const ui=createDiscovery();
  const waiting=ui.read({...frame,contact:"opening"},"observe",false);
  assert.equal(waiting.town,false);
  assert.equal(waiting.hint,"");
  assert.equal(waiting.records,false);
  const met={...frame,contact:"met" as const};
  const evening=ui.read(met,"observe",false);
  assert.ok(evening.town);
  assert.equal(evening.records,false);
  assert.equal(evening.power,false);
  assert.equal(evening.hint,"看看她生活的地方。");
  const authorized=ui.read({...met,powers:{...none,modern:true,passage:true,oracle:false}},"town",false);
  assert.ok(authorized.power);
  assert.equal(authorized.oracle,false);
  assert.equal(authorized.records,false);
  assert.equal(authorized.powerNotice,"通行已觉醒。");
});

test("恢复已完成初遇的当前进度不要求重新说话，没有声称已觉醒的空入口，旧权限也不重报",()=>{
  const ui=createDiscovery();
  const restored={...frame,guided:false};
  const resumed=ui.read(restored,"observe",false);
  assert.ok(resumed.town&&resumed.records);
  assert.equal(resumed.hint,"");
  assert.equal(resumed.power,false);
  const old=ui.read({...restored,lineage:"old",powers:{...none,rain:true}},"observe",false);
  assert.ok(old.town&&old.records&&old.power&&old.oracle);
  assert.equal(old.powerNotice,"");
});

test("本机只对首次新局启用引导；重开、已介绍的局、手动档与分支不重锁",()=>{
  const kv=new Map<string,string>();
  const store={getItem:(key:string)=>kv.get(key)??null,setItem:(key:string,value:string)=>{kv.set(key,value);}};
  const id=(digit:string)=>"life-"+digit.repeat(32);
  const pref=discoveryPreferences(store);
  assert.equal(pref.begin(id("a"),null,false),false);
  assert.equal(pref.begin(id("a"),null,true),true);
  pref.skip();
  const again=discoveryPreferences(store);
  assert.equal(again.skipped,true);
  assert.equal(again.begin(id("a"),null,false),false);
  assert.equal(again.begin(id("a"),null,true),false);
  assert.equal(again.begin(id("b"),id("a"),false),false);
  assert.equal(again.begin(id("b"),id("a"),true),false);
  assert.equal(again.begin(id("c"),id("d"),false),false);
  assert.equal(discoveryPreferences(undefined).begin(id("a"),null,false),false);
  assert.equal(discoveryPreferences(undefined).begin(id("a"),null,true),true);
});
