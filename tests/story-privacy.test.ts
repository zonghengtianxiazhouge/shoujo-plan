import assert from "node:assert/strict";
import test from "node:test";
import { campusLife } from "../src/content/story-lab.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { MINUTE } from "../src/life/types.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { addFact, knownBy, observe, sift, trace } from "../src/story/ledger.ts";
import { createStoryRegistry, restoreStoryWorld, sendStoryInput, startStoryWorld, STORY, storyView } from "../src/story/runtime.ts";
import type { ObservationRule, StoryState } from "../src/story/types.ts";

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

test("restore preserves the order, sender and story of each character's evidence", () => {
  const { beforeMidnight, restore } = scenario();
  const engine = beforeMidnight({ privateObservation: true }, false, true);
  sendStoryInput(engine, { op: "tell", request: "forward", actor: "lead", to: "friend", observation: "k-0" });
  const saved = engine.snapshot();
  const observations = (snapshot: typeof saved) => (snapshot.world.attributes[STORY] as StoryState).observations;
  assert.deepEqual(restore(saved).snapshot(), saved);
  for (const damage of [
    (obs: StoryState["observations"]) => { obs[0]!.at = engine.nowMs; },
    (obs: StoryState["observations"]) => { obs[0]!.from = "lead"; },
    (obs: StoryState["observations"]) => { obs.at(-1)!.chain = "other-group"; },
  ]) {
    const bad = structuredClone(saved);
    damage(observations(bad));
    assert.throws(() => restore(bad), /人物所知/);
  }
});

for (const { name, change, sharedParent } of cases) test(`character daily picks are independent of ${name}`, () => {
  const { beforeMidnight } = scenario();
  const a = beforeMidnight({}, sharedParent, change.group);
  const b = beforeMidnight(change, sharedParent, change.group);
  a.advanceVirtual(midnight - a.nowMs);
  b.advanceVirtual(midnight - b.nowMs);
  const left = storyView(a), right = storyView(b);
  const allLead = (s: StoryState) => sift({ ...s, limits: { ...s.limits, dailyPicks: 10 } }, day, ["lead"], []).characters.lead;
  assert.deepEqual(knownBy(left, "lead", a.nowMs), knownBy(right, "lead", b.nowMs));
  assert.deepEqual(left.reports[0]!.characters.lead, right.reports[0]!.characters.lead);
  assert.deepEqual(allLead(left), allLead(right)); // Includes ranking, pattern, score, and every evidence reference.
  assert.equal(left.reports[0]!.characters.lead!.length, 1);
  const visible = knownBy(right, "lead", b.nowMs);
  assert.ok(allLead(right)!.every((c) => c.evidence.every((id) => visible.some((r) => r.id === id))));
  if (change.importance) {
    assert.notDeepEqual(left.reports[0]!.world, right.reports[0]!.world);
    const top = (s: StoryState) => s.facts.find((f) => f.id === s.reports[0]!.world[0]!.anchor)?.tag;
    assert.deepEqual([top(left), top(right)], ["library-notice", "room-changed"]);
  }
  if (change.privateObservation) {
    const internal = (s: StoryState) => s.observations.find((o) => o.tag === "room-changed")?.id;
    assert.notEqual(internal(left), internal(right));
    assert.deepEqual(knownBy(right, "friend", b.nowMs).map((o) => o.tag), ["staff-note"]);
    assert.equal(knownBy(left, "friend", a.nowMs).length, 0);
  }
  if (change.causes || change.otherCause) {
    const worldCause = (s: StoryState) => trace(s, s.facts.find((f) => f.tag === "room-changed")!.id, "causes").map((f) => f.tag);
    assert.notDeepEqual(worldCause(left), worldCause(right));
  }
  if (change.kind || change.group) assert.notDeepEqual(left.facts, right.facts);
});

test("actor-scoped evidence survives save, replay and legitimate forwarding without renumbering the internal ledger", () => {
  const { beforeMidnight, restore } = scenario();
  const original = beforeMidnight({ privateObservation: true });
  const savedBefore = original.snapshot();
  const loaded = restore(savedBefore);
  const recordedV1 = restore(savedBefore);
  const tellAndClose = (engine: typeof original) => {
    const source = knownBy(storyView(engine), "lead", engine.nowMs).find((o) => o.tag === "room-changed")!;
    sendStoryInput(engine, { op: "tell", request: "tell-visible", actor: "lead", to: "friend", observation: source.id });
    sendStoryInput(engine, { op: "tell", request: "tell-visible-again", actor: "lead", to: "friend", observation: source.id });
    engine.advanceVirtual(midnight - engine.nowMs);
  };
  tellAndClose(original);
  tellAndClose(loaded);
  assert.deepEqual(loaded.snapshot(), original.snapshot());
  assert.deepEqual(restore(original.snapshot()).snapshot(), original.snapshot());
  const state = storyView(loaded);
  assert.equal(knownBy(state, "lead", savedBefore.world.nowMs)[0]!.id, "k-0");
  assert.deepEqual(knownBy(state, "friend", loaded.nowMs).map((o) => [o.id, o.channel, o.tag]),
    [["k-0", "notified", "staff-note"], ["k-1", "told", "room-changed"]]);
  assert.equal(state.observations.find((o) => o.channel === "told")?.source, "o-1");
  assert.throws(() => sendStoryInput(recordedV1, { op: "tell", request: "tell-not-owned", actor: "lead", to: "friend", observation: "o-0" }),
    /发送者没有这条观察/);
  sendStoryInput(recordedV1, { op: "tell", request: "old-tell", actor: "lead", to: "friend", observation: "o-1" });
  sendStoryInput(recordedV1, { op: "tell", request: "new-tell", actor: "lead", to: "friend", observation: "k-0" });
  assert.deepEqual(storyView(recordedV1).observations, state.observations);
});

test("older daily records are rejected, and later limit changes do not alter new reports", () => {
  const { beforeMidnight, restore } = scenario();
  const engine = beforeMidnight({ privateObservation: true, importance: true });
  engine.advanceVirtual(midnight - engine.nowMs);
  const clean = engine.snapshot();
  const v1 = structuredClone(clean);
  const legacy = v1.world.attributes[STORY] as StoryState;
  const old = {
    day, version: 1, lastOrder: legacy.reports[0]!.lastOrder, world: legacy.reports[0]!.world,
    hooks: legacy.reports[0]!.hooks, generated: legacy.reports[0]!.generated,
    characters: { lead: [{ version: 1, pattern: "turning-point", score: 19, reason: "turning-point:0",
      anchor: "o-1", evidence: ["o-1"], unresolved: false }], friend: [] },
  };
  Object.assign(legacy.reports[0]!,old);
  const original=structuredClone(v1);
  assert.throws(()=>restore(v1),/日结|剧情/);
  assert.deepEqual(v1,original);
  const current = restore(clean);
  const snap = current.snapshot();
  const state = storyView(current);
  assert.deepEqual(snap.journal, v1.journal);
  assert.deepEqual(snap.world.events, v1.world.events);
  assert.deepEqual(state.facts, legacy.facts);
  assert.deepEqual(state.observations, legacy.observations);
  assert.deepEqual(state.reports, (clean.world.attributes[STORY] as StoryState).reports);
  sendStoryInput(current, { op: "limits", request: "change-cap", limits: { dailyPicks: 2 } });
  assert.deepEqual(storyView(restore(current.snapshot())).reports, state.reports);
});
