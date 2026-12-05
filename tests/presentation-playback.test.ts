import test from "node:test";
import assert from "node:assert/strict";
import { ScenePlayback } from "../src/presentation/playback.ts";

const commands = [
  { id: "set", kind: "stage" },
  { id: "score", kind: "audio", channel: "bgm" },
  { id: "flick", kind: "audio", channel: "sfx" },
  { id: "first", kind: "line", text: "先写分工。", voiceKey: "test-voice" },
  { id: "pause", kind: "wait", durationMs: 300 },
  { id: "reaction", kind: "expression" },
  { id: "second", kind: "line", text: "那我先写自己的。" },
] as const;
function harness() {
  const calls: string[] = [];
  let clears = 0;
  const player = new ScenePlayback(commands, {
    cue(cue, scope) {
      assert.equal(scope.signal.aborted, false);
      calls.push((scope.initialFold ? "fold:" : "") + cue.id);
    },
    clear() { clears++; },
  }, { autoDelayMs: 250 });
  return { player, calls, cleared: () => clears };
}
test("manual reading first completes text, then advances, and explicit waits do not stretch on large frames", async () => {
  const { player, calls, cleared } = harness();
  player.start();
  assert.deepEqual(calls, ["set", "score", "flick", "first"]);
  player.advance();
  assert.equal(player.snapshot.text, "先写分工。");
  assert.equal(player.snapshot.seen.length, 1);
  player.advance();
  assert.equal(player.snapshot.waiting, true);
  player.tick(10_000);
  assert.equal(player.snapshot.waiting, true);
  player.tick(50);
  assert.equal(player.snapshot.line?.id, "second");
  player.advance(); player.advance();
  assert.equal(await player.completion, "finished");
  player.stop("skipped");
  assert.equal(cleared(), 1);
});
test("preview seeks from a stable cue, rebuilding persistent stage but never prior dialogue/SFX", async () => {
  const { player, calls } = harness();
  player.start("second");
  assert.deepEqual(calls, ["fold:set", "fold:score", "fold:reaction", "second"]);
  assert.deepEqual(player.snapshot.seen, []);
  player.stop("skipped");
  assert.equal(await player.completion, "skipped");
  assert.equal(player.signal.aborted, true);
});
test("auto respects active voice and pause; stale cue cannot stall the next line", () => {
  const { player } = harness();
  player.start(); player.advance(); player.setAuto(true);
  player.setVoiceActive("first", true);
  for (let i = 0; i < 10; i++) player.tick(250);
  assert.equal(player.snapshot.line?.id, "first");
  player.setVoiceActive("first", false);
  player.setPaused(true); player.tick(250);
  assert.equal(player.snapshot.line?.id, "first");
  player.setPaused(false); player.tick(250); player.tick(250);
  assert.equal(player.snapshot.waiting, true);
  player.tick(250); player.tick(50);
  player.advance(); player.setVoiceActive("first", true);
  for (let i = 0; i < 4; i++) player.tick(250);
  assert.equal(player.snapshot.end, "finished");
});

test("seeking folds only effective stage, audio and CG states", () => {
  const calls:string[]=[];
  const script=[
    {id:"stage-0",kind:"stage"}, {id:"audio-0",kind:"audio",channel:"bgm"},
    {id:"expression-0",kind:"expression",actorId:"a"}, {id:"cg-0",kind:"cg"},
    {id:"sfx",kind:"audio",channel:"sfx"}, {id:"first",kind:"line",text:"旧的。"},
    {id:"stage-1",kind:"stage"}, {id:"audio-1",kind:"audio",channel:"bgm"},
    {id:"cg-1",kind:"cg"}, {id:"expression-1",kind:"expression",actorId:"a"},
    {id:"target",kind:"line",text:"新的。"},
  ];
  const player=new ScenePlayback(script,{cue(c,scope){calls.push(c.id+":"+scope.initialFold);},clear(){}});
  player.start("target");
  assert.deepEqual(calls,["stage-1:true","audio-1:true","cg-1:true","expression-1:true","target:false"]);
  player.stop();
});

test("changing reading speed mid-line does not erase already visible text",()=>{
  const {player}=harness(); player.setOptions({charsPerSecond:12}); player.start();
  player.tick(250); const before=player.snapshot.text;
  player.setOptions({charsPerSecond:8}); player.tick(10);
  assert.ok(player.snapshot.text.startsWith(before)); player.stop();
});

test("manual advance stops voice during a wait; auto recovers from an overlong missing-ended voice",()=>{
  const stopped:string[]=[]; const warnings:string[]=[];
  const player=new ScenePlayback(commands,{cue(){},clear(){},leaveLine:id=>{stopped.push(id);},diagnostic:id=>{warnings.push(id);}},
    {autoDelayMs:250});
  player.start(); player.advance(); player.setVoiceActive("first",true); player.setAuto(true);
  for (let i=0;i<250;i++) player.tick(250);
  assert.deepEqual(warnings,["first"]); assert.ok(stopped.includes("first"));
  player.stop();
  const manual=new ScenePlayback(commands,{cue(){},clear(){},leaveLine:id=>{stopped.push(id);}});
  manual.start(); manual.advance(); manual.setVoiceActive("first",true); manual.advance();
  assert.equal(manual.snapshot.text,"先写分工。"); assert.equal(manual.snapshot.waiting,true);
  assert.equal(stopped.at(-1),"first"); manual.stop();
});
