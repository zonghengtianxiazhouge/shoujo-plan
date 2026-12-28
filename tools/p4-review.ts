import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { interactionLife, interactionOptions } from "../src/content/interaction-lab.ts";
import { campusStories } from "../src/content/story-lab.ts";
import { createInteractionRegistry, startInteractionWorld, restoreInteractionWorld, command } from "../src/interaction/runtime.ts";
import { BEGIN, interactionView } from "../src/interaction/state.ts";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { interactionMock } from "../src/model/interaction-mock.ts";
import { mockSettings } from "../src/model/tasks.ts";
import { SeededRandom } from "../src/core/random.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import type { EngineSnapshot } from "../src/core/world.ts";
import { MINUTE } from "../src/life/types.ts";

const out="dist/p4-evidence/review";
const save=(name:string,data:unknown)=>writeFile(resolve(out,name),JSON.stringify(data,null,2)+"\n");
const life=interactionLife(), config=interactionOptions();
const questions=[
  "还记得宣传画定了什么底色吗？","标题那块呢？","今天这件事你怎么想？","想歇一会儿吗？",
  "周末的暗号是什么？","同桌是怎么说的？","最近读到哪一段了？","那我们明天再聊。"
];
async function fixture(aliases:boolean) {
  const options=interactionOptions();
  if(!aliases) options.memory.aliases=[];
  const registry=createInteractionRegistry(life,campusStories(),options);
  let engine=startInteractionWorld(registry,{seed:31,startMs:Date.UTC(2026,11,7,7)});
  const history=["海报用群青，标题留白。","周末的暗号是薄荷渡口。",
    ...Array.from({length:24},(_,i)=>["窗边又多了一张剪纸。","我带来一枚新书签。","操场那棵树长出了新叶。"][i%3]!)];
  let index=0;
  for(const block of [history,questions]){
    const runner=new InteractionRunner(engine,options,{defaults:mockSettings},{mock:interactionMock});
    try{
      for(const input of block){
        const id="review-"+index++;
        command(engine,BEGIN,{id,actor:"lead",input});
        await runner.run();
        const turn=interactionView(engine).turns[id]!;
        assert.equal(turn.input,input);
        assert.ok(turn.reply?.text.trim(),"审阅样本缺少已送达的回应 "+id);
        engine.advanceVirtual(MINUTE);
      }
    }finally{runner.close();}
    const file=writeManualSave(engine.snapshot());
    engine=restoreInteractionWorld(registry,life,options,readManualSave(file));
    assert.equal(writeManualSave(engine.snapshot()),file);
  }
  return engine.snapshot();
}
function delivered(snap: EngineSnapshot,actor:string) {
  const registry=createInteractionRegistry(life,campusStories(),config);
  const engine=restoreInteractionWorld(registry,life,config,snap);
  return Object.values(interactionView(engine).turns).filter(t=>t.actor===actor && t.input!==null && t.reply)
    .map(t=>({input:t.input!,reply:t.reply!.text}));
}
type Ballot={pair:string; natural:"X"|"Y"|"tie"; persona:"X"|"Y"|"tie"};
type Key={pair:string; armAtX:"A"|"B"};
async function main() {
  const args=process.argv.slice(2);
  if(args[0]==="score" && args.length===3) {
    const read=async(path:string)=>JSON.parse(await readFile(path,"utf8"));
    const keys:Key[]=await read(resolve(out,"key.json")), r1:Ballot[]=await read(args[1]!), r2:Ballot[]=await read(args[2]!);
    const agree={natural:0,persona:0};
    for(const all of [r1,r2]) {
      assert.equal(all.length,keys.length);assert.deepEqual(all.map(r=>r.pair).sort(),keys.map(k=>k.pair).sort());
      assert.ok(all.every(r=>["X","Y","tie"].includes(r.natural)&&["X","Y","tie"].includes(r.persona)));
    }
    for(const k of keys) for(const axis of ["natural","persona"] as const) {
      const x=r1.find(r=>r.pair===k.pair)![axis], y=r2.find(r=>r.pair===k.pair)![axis];
      if(x===(y==="X"?"Y":y==="Y"?"X":"tie")) agree[axis]++;
    }
    console.log(JSON.stringify({pairs:keys.length,positionAgreement:agree}));return;
  }
  let a:EngineSnapshot,b:EngineSnapshot,actor:string,mode:string;
  if(args[0]==="--fixtures" && args.length===1) {
    a=await fixture(false);b=await fixture(true);actor="lead";mode="两份离线固定模型的流程样本";
  } else if(args.length===3) {
    [a,b]=await Promise.all(args.slice(0,2).map(async p=>readManualSave(await readFile(p,"utf8")))) as [EngineSnapshot,EngineSnapshot];
    actor=args[2]!;mode="独立审阅者提供的两份存档";
  } else throw new Error("使用 --fixtures，或传入两份 P4 手动存档路径和角色 ID。评分使用 score 第一轮答卷 第二轮答卷。");
  const left=delivered(a,actor),right=delivered(b,actor);
  assert.deepEqual(left.map(t=>t.input),right.map(t=>t.input),"两组须为同一玩家输入序列");
  if(args[0]==="--fixtures")assert.deepEqual(left.slice(-8).map(t=>t.input),questions);
  if(left.length<8) throw new Error("至少需要八轮实际送达对白");
  const rng=new SeededRandom(709), tail=left.length-8, keys:Key[]=[];
  const pairs=Array.from({length:4},(_,i)=>{
    const at=tail+2*i, pair="P"+(i+1), flip=rng.next()<.5;
    keys.push({pair,armAtX:flip?"B":"A"});
    return {pair,role:config.personas[actor]!.identity,player:left.slice(at,at+2).map(t=>t.input),
      X:(flip?right:left).slice(at,at+2).map(t=>t.reply),Y:(flip?left:right).slice(at,at+2).map(t=>t.reply)};
  });
  const reversed=[...pairs].reverse().map(p=>({...p,X:p.Y,Y:p.X}));
  for(const [i,pair] of pairs.entries()){
    const swapped=reversed[pairs.length-i-1]!;
    assert.deepEqual([swapped.pair,swapped.player,swapped.X,swapped.Y],[pair.pair,pair.player,pair.Y,pair.X]);
  }
  await mkdir(out,{recursive:true});
  const rubric="分别评自然度 natural 和人格连贯度 persona，各填 X、Y 或 tie。事实、来源和未知原因另按程序证据核对。";
  await Promise.all([save("round-1.json",{rubric,pairs}),save("round-2.json",{rubric,pairs:reversed}),
    save("key.json",keys),save("ballot.json",keys.map(k=>({pair:k.pair,natural:null,persona:null})))]);
  console.log(JSON.stringify({mode,deliveredTurns:left.length,blindPairs:pairs.length,ratings:"待独立填写"}));
}
await main();
