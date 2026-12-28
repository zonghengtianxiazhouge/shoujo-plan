import {test} from "node:test";
import assert from "node:assert/strict";
import {officialTown} from "../src/app/town-session.ts";
import {bindMioSession} from "../src/app/mio-session.ts";
import {MINUTE,type Fact} from "../src/life/types.ts";
import {observeWorld} from "../src/observation/adapter.ts";
import {schoolWatch} from "../src/player/school-watch.ts";
import {playerRuntime} from "../src/player/runtime.ts";
import {writeManualSave,readManualRecord,writeRuntimeCache,readRuntimeCache} from "../src/storage/schemas.ts";

const town=officialTown(),life=town.config.life;
const create=()=>town.start(undefined,"aoniwa");
const eyes=(e:ReturnType<typeof create>)=>schoolWatch(e,life,town.options.schoolPair!);
import {display} from "./fixtures/observed-display.ts";

test("切换跟随和驻点只换观察视角，不越过私人住所的门",()=>{
  const e=create(),watch=eyes(e);
  e.advanceVirtual(140*MINUTE);
  const before=e.snapshot(),lead=observeWorld(e,life);
  assert.deepEqual(lead.paragraphs,["浴室门关着。"]);
  assert.equal(lead.people[0].activity,"浴室门关着");
  assert.equal(watch.options.filter(x=>!x.id.startsWith("@")).length,4);
  for(const {id} of watch.options){
    watch.follow(id);
    const current=observeWorld(e,life,watch.sight.target);
    assert.equal(id.startsWith("@")?"@"+current.town?.location:current.town?.id,id);
    assert.deepEqual(watch.sample(true),[]);
  }
  watch.follow("lead");
  assert.throws(()=>watch.follow("@rina-home"));
  assert.deepEqual(observeWorld(e,life,watch.sight.target),lead);
  assert.deepEqual(e.snapshot(),before);
});

test("实钟每半秒刷新：操场从热身换到练跑只记一次；缺画面、换人、重读不补记",()=>{
  const e=town.start(19),at=Date.UTC(2026,11,8,11,10);
  e.advanceVirtual(at-1000-e.nowMs);
  const target=eyes(e).options.find(({id})=>!id.startsWith("@")&&observeWorld(e,life,id).town?.action?.id==="warm-up");
  assert.ok(target);
  const follow=()=>{const w=eyes(e);w.follow(target.id);return w;};
  const cameras=["through","blocked","switch","load","other","lost"].map(mode=>({mode,watch:follow(),screen:display()}));
  for(let n=-2;n<=5;n++){
    if(n!==-2)e.advanceVirtual(500);
    const view=observeWorld(e,life,target.id);
    assert.equal(view.town?.location,"field");
    for(const c of cameras){
      if(n===1&&c.mode==="switch"){c.watch.follow("@field");c.watch.follow(target.id);}
      if(n===1&&c.mode==="load")c.watch=follow();
      if(n===1&&c.mode==="lost")c.screen.lose();
      const state=c.screen.pulse(view,!(n===1&&c.mode==="blocked"));
      if(n===0)assert.equal(state,"transition");
      c.watch.sample(state,n===1&&c.mode==="other"?"park":"field");
      if(n<=0)assert.deepEqual(c.watch.sight.seen,[]);
    }
  }
  for(const {mode,watch} of cameras){
    const starts=watch.lines.filter(x=>x.at===at&&/开始了.*跑步/.test(x.text));
    assert.equal(starts.length,mode==="through"?1:0,mode);
    assert.equal(new Set(watch.sight.seen).size,watch.sight.seen.length);
  }
});

async function overhear(){
  const e=town.start(undefined,"aoniwa-opening");
  e.advanceVirtual(Date.UTC(2026,11,7,7,51)-e.nowMs);
  const room=eyes(e),away=eyes(e),hidden=eyes(e),mismatch=eyes(e),late=eyes(e);
  for(const w of [room,away,hidden,mismatch])w.follow(w===away?"@park":"@classroom");
  room.sample(true,"classroom");away.sample(true,"park");mismatch.sample(true,"park");
  late.sample(true,"classroom");late.follow("@classroom");
  const session=bindMioSession(e,town);
  const replies=[{say:"只说给你听。",do:{volume:"whisper",beat:"open"}},{say:"午饭再说吧。",do:{beat:"leave"}}];
  session.ordinary({async respond(request){
    const reply=request.data.mind==="peer"?replies.shift():undefined;
    return {text:JSON.stringify({mind:"私下的想法",say:"",...reply})};
  }});
  try{
    session.enablePairs();
    await session.drain();
    assert.ok(!room.sample(true,"classroom").some(x=>x.speech));
    await session.advance(2*MINUTE);
  }finally{session.close();}
  assert.equal(replies.length,0);
  for(const w of [room,late,hidden])w.sample(true,"classroom");
  for(const w of [away,mismatch])w.sample(true,"park");
  away.follow("@classroom");away.sample(true,"classroom");
  for(const w of [away,late,hidden,mismatch])assert.deepEqual(w.sight.seen,[]);
  return {snapshot:e.snapshot(),room};
}

test("当场只听到公开一句，存档和运行缓存保留同一组见闻引用",async()=>{
  const {snapshot,room}=await overhear();
  const book=JSON.stringify(room.scrapbook([]));
  assert.match(book,/压低声音/);
  assert.match(book,/午饭再说吧/);
  assert.doesNotMatch(book,/只说给你听|私下的想法/);
  assert.equal(room.lines.filter(l=>l.speech).length,1);
  const manual=(seen:number[])=>writeManualSave(snapshot,undefined,undefined,undefined,{...room.sight,seen});
  const file=manual(room.sight.seen);
  const cached=readRuntimeCache(writeRuntimeCache({snapshot,checkpointWallMs:1,sight:room.sight}));
  assert.deepEqual(cached.sight,readManualRecord(file).sight);
  const player=playerRuntime(new Date(2026,11,6),()=>0,undefined,false,true);
  try{
    player.load(file);
    assert.deepEqual(player.watch?.lines,room.lines);
    for(const bad of [[0],[1,1]]){
      assert.throws(()=>player.load(manual(bad)));
      assert.deepEqual(player.watch?.lines,room.lines);
    }
    player.load(writeManualSave(snapshot));
    assert.deepEqual(player.watch?.sight,{target:"lead",seen:[]});
    assert.deepEqual(player.watch?.lines,[]);
  }finally{player.close();}
});

test("做饭期间食材过期的失败时刻与次数不受读档影响",()=>{
  const local=officialTown(),rules=local.config.life;
  rules.economy!.items["raw-basic"]={...rules.economy!.items["raw-basic"]!,shelfMinutes:60};
  rules.actions.cook={...rules.actions.cook!,minutes:40};
  const e=local.start(),expires=e.nowMs+60*MINUTE;
  e.advanceVirtual(60*MINUTE-1);
  const failures=(run:typeof e)=>run.snapshot().journal.filter(h=>h.id==="life.action"&&
    (h.payload as Fact).phase==="fail"&&(h.payload as Fact).reason==="reserved-supply-unavailable");
  assert.deepEqual(failures(e),[]);
  e.advanceVirtual(1);
  const lost=failures(e);
  assert.ok(lost.some(h=>h.atMs===expires&&(h.payload as Fact).action==="cook"));
  const loaded=local.restore(e.snapshot());
  for(const run of [e,loaded]){run.advanceVirtual(360*MINUTE);assert.deepEqual(failures(run),lost);}
});
