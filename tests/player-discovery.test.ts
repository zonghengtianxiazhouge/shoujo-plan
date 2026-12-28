import assert from "node:assert/strict";
import test from "node:test";
import { DAY_MS } from "../src/core/clock.ts";
import { canUseOracle, createDiscovery, discoveryPreferences } from "../src/player/discovery.ts";
import type { DiscoveryFrame } from "../src/player/discovery.ts";

const now=21*DAY_MS+18*60*60*1000;
const none={rain:false,grantCoins:false,passage:false,oracle:false};
const frame:DiscoveryFrame={lineage:"new",guided:true,start:now,time:now,contact:"watching",diaryDates:[],powers:none};

test("四项授权全部组合：能用别的神权不代表已获神谕，引导不干预授权",()=>{
  for(let mask=0;mask<16;mask++){
    const powers={rain:!!(mask&1),grantCoins:!!(mask&2),passage:!!(mask&4),oracle:!!(mask&8)};
    const ui=createDiscovery(),current={...frame,powers};
    const first=ui.read(current,"observe",false);
    assert.deepEqual([canUseOracle(powers),first.oracle,first.power,first.powerNotice],[powers.oracle,powers.oracle,mask!==0,""]);
    ui.skip();
    assert.deepEqual(ui.read(current,"observe",false),{...first,hint:""});
    assert.equal(ui.read({...current,contact:"opening"},"observe",false).power,false);
  }
});

test("初遇独白未收束先隐藏入口；收束后即使沉默也能看地图，跨日才开记录",()=>{
  const ui=createDiscovery();
  const read=(change:Partial<DiscoveryFrame>,page="observe")=>ui.read({...frame,...change},page,false);
  assert.deepEqual(read({contact:"opening"}),{town:false,records:false,power:false,oracle:false,hint:"",powerNotice:"",unread:false});
  assert.equal(read({}).hint,"看看她正在做什么。");
  ui.writing();assert.equal(read({}).hint,"试着和澪说句话吧。");
  const first=read({contact:"met"});
  assert.deepEqual([first.town,first.records,first.hint],[true,false,"看看她生活的地方。"]);
  assert.equal(read({contact:"met"},"town").hint,"");
  const day=22*DAY_MS;
  assert.equal(read({time:day-1}).records,false);
  assert.deepEqual(read({time:day}),{town:true,records:true,power:false,oracle:false,hint:"",powerNotice:"",unread:false});
});

test("读档和倒带均以已有日期与授权为起点，只通知之后的新变化",()=>{
  const ui=createDiscovery(),loaded={...frame,guided:false,time:22*DAY_MS,diaryDates:["2026-12-06"]};
  const first=ui.read(loaded,"observe",false);
  assert.ok(first.town&&first.records&&!first.unread&&!first.hint);
  const next={...loaded,diaryDates:[...loaded.diaryDates,"2026-12-07"],powers:{...none,passage:true}};
  const incoming=ui.read(next,"observe",true);
  assert.ok(incoming.unread&&incoming.power&&!incoming.oracle);
  assert.equal(incoming.powerNotice,"通行已觉醒。");
  ui.dismissPower();
  for(const page of ["diary","observe"]){
    const read=ui.read(next,page,false);assert.ok(!read.unread&&!read.powerNotice);
  }
  const all={...next,powers:{rain:true,grantCoins:true,passage:true,oracle:true}};
  assert.equal(ui.read(all,"observe",false).powerNotice,"天象、赐予、神谕已觉醒。");
  for(const restored of [{...all,time:now},{...all,lineage:"fork"}]){
    const value=ui.read(restored,"observe",false);
    assert.ok(value.power&&value.oracle&&!value.powerNotice&&!value.unread);
  }
});

test("首次开局的引导标记只写本机；自选跳过、手动分支和读取进度不重锁",()=>{
  let local:string|null=null;
  const store={getItem:()=>local,setItem:(_:string,value:string)=>{local=value;}};
  const root="life-"+"a".repeat(32),fork="life-"+"b".repeat(32);
  for(const kv of [store,undefined]){
    const guide=discoveryPreferences(kv);
    assert.equal(guide.begin(root,null,false),false);
    assert.equal(guide.begin("invalid",null,true),false);
    assert.equal(guide.begin(root,null,true),true);
    assert.equal(guide.begin(root,null,true),false);
    guide.skip();
    for(const fresh of [true,false])assert.equal(guide.begin(fork,root,fresh),false);
  }
  const again=discoveryPreferences(store);
  assert.ok(again.skipped);assert.equal(again.begin(root,null,true),false);
});
