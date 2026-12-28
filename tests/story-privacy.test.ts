import assert from "node:assert/strict";
import test from "node:test";
import { campusLife } from "../src/content/story-lab.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { MINUTE } from "../src/life/types.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { addFact, knownBy, observe, sift, trace } from "../src/story/ledger.ts";
import { createStoryRegistry, restoreStoryWorld, sendStoryInput, startStoryWorld, STORY, storyView } from "../src/story/runtime.ts";
import type { ObservationRule, StoryState } from "../src/story/types.ts";
import { rejectAtomic, rejectEdits } from "./fixtures/world-contract.ts";

const day = Math.floor(Date.UTC(2026, 11, 7) / DAY_MS);
const midnight = (day + 1) * DAY_MS;
const input = "test.private-observation";
type Notice = { tag: string; importance: number; parents?: string[]; to?: string; kind?: string; chain?: string };
type Variation = { importance?: boolean; privateObservation?: boolean; causes?: boolean; otherCause?: boolean;
  kind?: boolean; group?: boolean };

function scenario() {
  const life = campusLife();
  const registry = createStoryRegistry(life, { limits: { dailyPicks: 1 } });
  registry.registerBehavior({ id: input, run(ctx, raw) {
    const notice = raw as Notice;
    const state = ctx.getAttribute(STORY) as StoryState;
    const worldFact = addFact(state, ctx.nowMs, {
      chain: notice.chain ?? null, tag: notice.tag, kind: notice.kind ?? "done", actors: [], place: null,
      causes: (notice.parents ?? []).map((id) => ({ id, reason: "behind-the-scenes" })),
      related: [], data: null, importance: notice.importance,
    });
    if (notice.to) {
      const rule: ObservationRule = { actor: notice.to, channel: "notified", tag: notice.tag };
      observe(state, worldFact, rule);
    }
    ctx.setAttribute(STORY, state);
  } });
  const initial = startStoryWorld(registry, { startMs: day * DAY_MS, seed: 20261201 }).snapshot();
  const restore = (data: typeof initial) => restoreStoryWorld(registry, life, readManualSave(writeManualSave(data)));
  function beforeMidnight(change: Variation = {}, sharedVisibleParent = false, storyGroups = false) {
    const engine = restore(initial);
    if (storyGroups) for (const id of ["first-group", "other-group"]) {
      sendStoryInput(engine, { op: "register", request: `add-${id}`, id, definition: {
        id, version: 1, size: "small", deadline: 1450, entry: "wait",
        nodes: { wait: { kind: "objective", start: 1441, end: 1450, branches: [{ on: "done", next: "completed", tag: "later" }] } },
      } });
    }
    function notice(minute: number, data: Notice) {
      engine.advanceVirtual(day * DAY_MS + minute * MINUTE - engine.nowMs);
      engine.runBehavior(input, data);
    }
    notice(1, { tag: change.otherCause ? "inspection" : "water-leak", importance: 0 });
    notice(4, { tag: "staff-note", importance: 0, ...(change.privateObservation ? { to: "friend" } : {}) });
    if (sharedVisibleParent) notice(9, { tag: "desk-notice", importance: 1, to: "lead" });
    notice(10, { tag: "room-changed", importance: change.importance ? 4 : 1, to: "lead",
      parents: [change.causes ? "f-2" : "f-0"], ...(change.kind ? { kind: "blocked" } : {}),
      ...(storyGroups ? { chain: change.group ? "other-group" : "first-group" } : {}) });
    notice(11, { tag: "library-notice", importance: 2, to: "lead", ...(storyGroups ? { chain: "other-group" } : {}) });
    return engine;
  }
  return { beforeMidnight, restore };
}

const cases: { name: string; change: Variation; sharedParent?: boolean }[] = [
  { name: "unannounced world importance", change: { importance: true } },
  { name: "another character's earlier observation", change: { privateObservation: true } },
  { name: "an unannounced causal link between two visible claims", change: { causes: true }, sharedParent: true },
  { name: "world event classification", change: { kind: true } },
  { name: "world story grouping", change: { group: true } },
  { name: "the combined room-change reproduction", change: { importance: true, privateObservation: true, otherCause: true } },
];

test("转述只用本人 k-*；拒绝命中的内部编号，原始来源仍可回查", () => {
  const {beforeMidnight, restore}=scenario();
  const original=beforeMidnight({privateObservation:true},false,true);
  const loaded=restore(original.snapshot());
  for(const w of [original,loaded]) {
    const send=(observation:string, request="share")=>
      sendStoryInput(w,{op:"tell",request,actor:"lead",to:"friend",observation});
    const own=knownBy(storyView(w),"lead",w.nowMs);
    assert.equal(own[0]!.id,"k-0");
    assert.equal(own[0]!.tag,"room-changed");
    for(const ref of ["o-0","o-1","o-2","k-2","k-00"])
      rejectAtomic(w,()=>send(ref),/发送者没有这条观察/);
    send(own[0]!.id);
    send(own[0]!.id,"repeat");
    const state=storyView(w);
    assert.deepEqual(knownBy(state,"friend",w.nowMs).map(o=>[o.id,o.channel,o.tag]),
      [["k-0","notified","staff-note"],["k-1","told","room-changed"]]);
    assert.equal(state.observations.at(-1)!.source,"o-1");
    w.advanceVirtual(midnight-w.nowMs);
  }
  const saved=original.snapshot();
  assert.deepEqual(loaded.snapshot(),saved);
  assert.deepEqual(restore(saved).snapshot(),saved);
  const rows=(s:typeof saved)=>(s.world.attributes[STORY] as StoryState).observations;
  rejectEdits(saved,restore,{
    "观察日期":s=>{rows(s)[0]!.at=midnight;},
    "接收者伪造来源":s=>{rows(s)[0]!.from="lead";},
    "转述换链":s=>{rows(s).at(-1)!.chain="other-group";},
    "转述换父证据":s=>{rows(s).at(-1)!.source="o-0";},
  },/人物所知/);
});

for(const {name,change,sharedParent} of cases) test("隐藏世界的差异不会改变本人证据："+name,()=>{
  const {beforeMidnight,restore}=scenario();
  const project=(variation:Variation)=>{
    const w=beforeMidnight(variation,sharedParent,change.group);
    const source=knownBy(storyView(w),"lead",w.nowMs);
    w.advanceVirtual(midnight-w.nowMs);
    const state=storyView(restore(w.snapshot()));
    const picked=state.reports[0]!.characters.lead!;
    const ranked=sift({...state,limits:{...state.limits,dailyPicks:10}},day,["lead"],[]).characters.lead!;
    assert.equal(picked.length,1);
    assert.deepEqual(source,knownBy(state,"lead",w.nowMs));
    assert.ok(ranked.every(r=>r.evidence.every(ref=>source.some(o=>o.id===ref))));
    const changeOfRoom=state.facts.find(f=>f.tag==="room-changed")!;
    return {visible:{source,picked,ranked},internal:state.observations.find(o=>o.tag===changeOfRoom.tag)!.id,
      friend:knownBy(state,"friend",w.nowMs).map(o=>o.tag),
      first:state.facts.find(f=>f.id===state.reports[0]!.world[0]!.anchor)?.tag,
      causes:trace(state,changeOfRoom.id,"causes").map(f=>f.tag),facts:state.facts};
  };
  const a=project({}), b=project(change);
  assert.deepEqual(b.visible,a.visible);
  if(change.importance) assert.deepEqual([a.first,b.first],["library-notice","room-changed"]);
  if(change.causes||change.otherCause) assert.notDeepEqual(a.causes,b.causes);
  if(change.group||change.kind) assert.notDeepEqual(a.facts,b.facts);
  if(change.privateObservation) {
    assert.notEqual(a.internal,b.internal);
    assert.deepEqual([a.friend,b.friend],[[],["staff-note"]]);
  }
});

test("每日选取数量只影响未来，缺字段和夹带内部证据的日结均拒绝",()=>{
  const {beforeMidnight,restore}=scenario();
  const w=beforeMidnight({importance:true});
  sendStoryInput(w,{op:"tell",request:"share-room",actor:"lead",to:"friend",observation:"k-0"});
  w.advanceVirtual(midnight-w.nowMs);
  const saved=w.snapshot(), report=(s:typeof saved)=>(s.world.attributes[STORY] as StoryState).reports[0]!;
  assert.deepEqual(restore(saved).snapshot(),saved);
  // 同一条消息在两人各自的视角都是 k-0，但一人收到通知，另一人听到转述。
  const {lead,friend}=report(saved).characters;
  assert.deepEqual([lead,friend].map(rows=>rows?.map(r=>[r.anchor,r.reason])),
    [[["k-0","observation:notified"]],[["k-0","observation:told"]]]);
  rejectEdits(saved,restore,{
    "缺少报告标识":s=>{Reflect.deleteProperty(report(s),"version");},
    "后台证据":s=>{report(s).characters.lead![0]!.evidence[0]="o-0";},
    "同学的日结":s=>{report(s).characters.lead=report(s).characters.friend!;},
  },/日结|剧情/);
  sendStoryInput(w,{op:"limits",request:"limit",limits:{dailyPicks:2}});
  w.advanceVirtual(DAY_MS);
  const [first,next]=storyView(restore(w.snapshot())).reports;
  assert.deepEqual(first,report(saved));
  assert.equal(next?.characterLimit,2);
});
