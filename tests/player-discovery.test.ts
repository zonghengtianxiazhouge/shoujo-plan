import assert from "node:assert/strict";
import test from "node:test";
import { DAY_MS } from "../src/core/clock.ts";
import { canUseOracle, createDiscovery, discoveryPreferences } from "../src/player/discovery.ts";
import type { DiscoveryFrame } from "../src/player/discovery.ts";

const now=21*DAY_MS+18*60*60*1000;
const none={rain:false,grantCoins:false,opportunity:false};
const frame:DiscoveryFrame={lineage:"new",guided:true,start:now,time:now,spoke:false,diaryDates:[],powers:none};

test("发送进入世界即引出地图；引导、沉默与否不改变任何权限",()=>{
  const ui=createDiscovery();
  let model=ui.read(frame,"observe",false);
  assert.deepEqual(model,{town:false,records:false,oracle:false,power:false,hint:"看看她正在做什么。",powerNotice:"",unread:false});
  ui.writing();
  assert.equal(ui.read(frame,"observe",false).hint,"试着和澪说句话吧。");
  ui.skip();
  model=ui.read({...frame,spoke:true},"observe",false);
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

test("引导状态只是本机偏好，未知旧档不分配引导标记",()=>{
  const kv=new Map<string,string>();
  const store={getItem:(key:string)=>kv.get(key)??null,setItem:(key:string,value:string)=>{kv.set(key,value);}};
  const id=(digit:string)=>"life-"+digit.repeat(32);
  const pref=discoveryPreferences(store);
  assert.equal(pref.guided(id("a"),null,false),false);
  assert.equal(pref.guided(id("a"),null,true),true);
  pref.skip();
  const again=discoveryPreferences(store);
  assert.equal(again.skipped,true);
  assert.equal(again.guided(id("a"),null,false),true);
  assert.equal(again.guided(id("b"),id("a"),false),true);
  assert.equal(again.guided(id("c"),id("d"),false),false);
  assert.equal(discoveryPreferences(undefined).guided(id("a"),null,false),false);
  assert.equal(discoveryPreferences(undefined).guided(id("a"),null,true),true);
});
