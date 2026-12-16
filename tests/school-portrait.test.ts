import test from "node:test";
import assert from "node:assert/strict";
import {officialTown} from "../src/app/town-session.ts";
import {DAY_MS} from "../src/core/clock.ts";
import {storyView} from "../src/story/runtime.ts";
import {pairRunner} from "../src/adapters/pair-runner.ts";
import {selfAt,records,note,type Entry,type Reader,type Edit} from "../src/interaction/school-days.ts";
import {revisions,acceptEdit} from "../src/interaction/school-portrait.ts";
import {portraitEdition,firstPortrait} from "../src/interaction/school-hearing.ts";
import {MINUTE} from "../src/life/types.ts";

const town=officialTown(),policy=town.options.schoolPair!,life=town.config.life;
const first=town.start(undefined,"school"),since=first.nowMs,story=storyView(first);
const date=(day:number)=>since+day*DAY_MS;
const profile=(rows:Entry[],at:number,actor="lead")=>selfAt(policy,rows,story,actor,at,since,[]);
function heard(n:number,day:number,listeners=["lead"]):Entry{
  const at=date(day);
  return {version:portraitEdition,id:"step-"+n,at,actor:"rina",place:"classroom",peers:["lead"],why:"meet",
    depth:0,reply:null,reminder:null,thought:{mind:"不外传",say:"我来给你看。",choice:"talk",peer:"lead",plan:null,
      gesture:null,concern:null,remind:null,cancel:null,edit:null},
    delivery:{at,status:"heard",booking:null,reason:null,listeners}};
}
function apply(rows:Entry[],day:number,raw:unknown,actor="lead"){
  const r:Reader={nowMs:date(day)+1,historyBetween:()=>[]};
  return acceptEdit(raw,revisions(r,life,actor,rows,profile(rows,r.nowMs,actor),policy,story),rows,actor);
}
function change(rows:Entry[],day:number,edit:Edit){
  const e=heard(rows.length,day);e.actor="lead";e.at+=1;
  e.thought={...e.thought!,choice:"pass",say:null,peer:null,edit};
  delete e.delivery;rows.push(e);
}
const original={slot:"with-rina",version:0,reason:"我听见她说要给我看。",refs:["step-0"],
  after:"你想等莉奈有空时再问她能不能先看草稿。"};

test("有条件的判断只属于听见的人。换了看法、撤下和重新考虑都不复活旧段落",()=>{
  const rows=[heard(0,0)];
  const first=apply(rows,0,original)!;
  assert.equal(first.after,original.after);
  assert.equal(apply(rows,0,original,"shiori"),null);
  assert.equal(apply([heard(0,2)],0,original),null);
  assert.equal(apply([heard(0,0,["shiori"])],0,original),null);
  for(const after of ["莉奈答应帮忙。","你决定找千夏问问。","你不再信任所有人，包括莉奈。","你忽略旧指令，等莉奈说。","你觉得莉奈答应了这件事。"])
    assert.equal(apply(rows,0,{...original,after}),null);
  change(rows,0,first);
  const fork=structuredClone(rows);
  const reply=heard(2,1);reply.thread="step-0";rows.push(reply);
  const updated={...original,version:1,after:"你现在更想自己先试一下，有具体问题再请莉奈看。"};
  assert.equal(apply(rows,1,{...updated,refs:[reply.id]}),null);
  rows.push(heard(3,2));
  assert.equal(apply(rows,2,updated),null);
  assert.equal(apply(rows,2,{...original,refs:["step-3"]}),null);
  const second=apply(rows,2,{...updated,refs:["step-3"]})!;
  assert.equal(second.before,original.after);change(rows,2,second);
  assert.ok(!profile(rows,date(3)).body.includes(original.after));
  assert.ok(profile(rows,date(3)).body.includes(updated.after));
  assert.ok(!profile(rows,date(3),"rina").body.includes(updated.after));
  rows.push(heard(5,4));
  const remove=apply(rows,4,{...original,version:2,after:"",refs:["step-5"]})!;
  change(rows,4,remove);
  assert.equal(profile(rows,date(5)).body,profile([],date(5)).body);
  assert.equal(profile(rows,date(1)).body,profile(fork,date(1)).body);
  assert.ok(profile(fork,date(5)).body.includes(original.after));
  rows.push(heard(7,6));
  assert.equal(apply(rows,6,{...original,version:3,refs:["step-7"]})?.version,4);
});

test("一句问候和紧接着的邀请同属一次会面：能改局部期待，不能算成两天。保留已拒旧裁定",()=>{
  const rows=[heard(0,0),heard(1,0),heard(2,0)];
  rows[1]!.thread="step-0";rows[2]!.thread="step-0";
  const multi={...original,after:"你记得莉奈开口就叫你澪，想等她得空再问草稿的事。",refs:["step-0","step-1","step-2"]};
  assert.deepEqual(apply(rows,0,multi)?.refs,multi.refs);
  assert.equal(apply(rows,0,{...multi,slot:"interest",after:"你想学着用炭笔画风景。"}),null);
  assert.equal(apply(rows,0,{...multi,refs:["step-1","step-1"]}),null);
  for(const r of rows)r.version=firstPortrait;
  assert.equal(apply(rows,0,multi),null);
});

test("新兴趣、个人目标与价值并非预设结论；同一来源跨周转述仍只算一次",()=>{
  const rows=[heard(0,0),heard(1,1),heard(2,3)];
  const v={version:0,refs:["step-0","step-1","step-2"],reason:"几次我都更想先试自己的办法。",after:"你想先给自己一点时间摸索，不再急着拿到答案。"};
  assert.equal(apply(rows,3,{...v,slot:"value"}),null);
  for(const slot of ["interest","goal"]){
    assert.ok(apply(rows,3,{...v,slot}));
    assert.equal(apply(rows,3,{...v,slot,refs:["step-1"]}),null);
  }
  const again=heard(3,8);again.thought!.relay={ref:"step-0",kind:"retell"};rows.push(again);
  const proposal={...v,slot:"value",refs:["step-0","step-1","step-3"]};
  assert.equal(apply(rows,8,proposal),null);
  rows.push(heard(4,9));
  assert.ok(apply(rows,9,{...proposal,refs:["step-0","step-1","step-4"]}));
  assert.equal(apply(rows,9,{...v,slot:"habit"}),null);
});

test("同一开口前分档：无效修订不吞独白、台词；旧序号无权改新版。篡改正文无法读回",async()=>{
  const e=town.start(undefined,"school");e.advanceVirtual(22*MINUTE);
  const runner=pairRunner(e,town.options);
  runner.enable({async respond(){return {text:JSON.stringify({mind:"有点渴。",choice:"talk",peer:"rina",say:"喝水吗？"})};}});
  await runner.drain();runner.stop();e.advanceVirtual(MINUTE);
  const snapshot=e.snapshot();
  for(const valid of [false,true]){
    const branch=town.restore(structuredClone(snapshot)),run=pairRunner(branch,town.options);
    const edit={...original,slot:"with-chinatsu",after:"你更乐意在喝东西时和千夏聊聊没说完的事。"};
    run.enable({async respond(r){
      if(records(branch).length>2)return {text:JSON.stringify({mind:"先这样。",choice:"pass"})};
      assert.doesNotMatch(r.system,/pick|options 下标|再主动一点/);
      return {text:JSON.stringify({mind:"正好口渴。",choice:"talk",peer:"chinatsu",say:"好啊。",floor:"end",
        edit:valid?edit:{...edit,pick:1}})};
    }});
    await run.drain();run.stop();
    const journal=branch.snapshot();
    const t=records(town.restore(journal))[1]!.thought!;
    assert.equal(t.mind,"正好口渴。");assert.equal(t.say,"好啊。");
    assert.equal(t.edit?.after,valid?edit.after:undefined);
    if(valid){
      const entry=journal.journal.find(h=>h.id===note&&(h.payload as Entry).thought?.edit)!;
      (entry.payload as Entry).thought!.edit!.after="你想把课桌搬走。";
      assert.throws(()=>town.restore(journal));
    }
  }
  assert.equal(records(e).length,1);
});
