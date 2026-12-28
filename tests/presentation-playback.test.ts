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
  const calls: string[] = [],left:string[]=[],warnings:string[]=[];
  let clears = 0;
  const player = new ScenePlayback(commands, {
    cue(cue, scope) {
      assert.equal(scope.signal.aborted, false);
      calls.push((scope.initialFold ? "fold:" : "") + cue.id);
    },
    clear() { clears++; },
    leaveLine(id){ left.push(id); },
    diagnostic(id){ warnings.push(id); },
  }, { autoDelayMs: 250 });
  return { player, calls, left, warnings, cleared: () => clears };
}
for(const frame of [250,10_000])test("手动读完、停声和等待边界，帧长 "+frame,async()=>{
  const {player,calls,left,warnings,cleared}=harness();
  player.start();player.setVoiceActive("first",true);
  assert.deepEqual(calls,["set","score","flick","first"]);
  player.advance();
  assert.equal(player.snapshot.text,"先写分工。");
  assert.deepEqual(player.snapshot.seen.map(c=>c.id),["first"]);
  player.advance();
  assert.deepEqual(left,["first"]);
  assert.equal(player.snapshot.text,"先写分工。");
  player.advance();player.tick(frame);player.tick(49);
  assert.equal(player.snapshot.waiting,true);
  player.tick(1);
  assert.equal(player.snapshot.line?.id,"second");
  player.advance();player.advance();
  assert.equal(await player.completion,"finished");
  assert.deepEqual(left,["first","second"]);
  assert.deepEqual(warnings,[]);
  player.stop("skipped");
  assert.equal(cleared(),1);
});

test("定位只应用持久状态，旧台词、等待及一次性音效不回放",async()=>{
  const {player,calls,cleared}=harness();
  assert.throws(()=>player.start("flick"),/stable dialogue cue/);
  player.start("second");
  assert.deepEqual(calls,["fold:set","fold:score","fold:reaction","second"]);
  assert.deepEqual(player.snapshot.seen,[]);
  player.stop("skipped");player.tick(250);
  assert.equal(await player.completion,"skipped");
  assert.ok(player.signal.aborted);
  assert.equal(cleared(),1);
});

for(const missingEnd of [true,false])test("自动模式下配音结束事件缺失："+missingEnd,()=>{
  const {player,warnings,left}=harness();
  player.start();player.advance();player.setAuto(true);
  player.setVoiceActive("first",true);
  const frames=missingEnd?239:10;
  for(let i=0;i<frames;i++)player.tick(250);
  if(!missingEnd)player.setVoiceActive("first",false);
  player.setPaused(true);player.tick(250);
  assert.equal(player.snapshot.line?.id,"first");
  assert.deepEqual(warnings,[]);
  player.setPaused(false);player.tick(250);player.tick(250);
  assert.deepEqual(warnings,missingEnd?["first"]:[]);
  assert.ok(left.includes("first"));
  assert.ok(player.snapshot.waiting);
  player.tick(250);player.tick(50);
  player.advance();player.setVoiceActive("first",true);
  for(let i=0;i<4;i++)player.tick(250);
  assert.equal(player.snapshot.end,"finished");
});

test("跨场定位保持声画状态和新的演员表情，不带出上场未覆写的演员",()=>{
  const script=[
    {id:"stage-0",kind:"stage"}, {id:"audio-0",kind:"audio",channel:"bgm"},
    {id:"expression-0",kind:"expression",actorId:"a"}, {id:"cg-0",kind:"cg"},
    {id:"sfx",kind:"audio",channel:"sfx"}, {id:"first",kind:"line",text:"旧的。"},
    {id:"actor-b",kind:"expression",actorId:"b"},
    {id:"stage-1",kind:"stage"}, {id:"middle",kind:"line",text:"转场。"},
    {id:"audio-1",kind:"audio",channel:"bgm"}, {id:"cg-1",kind:"cg"},
    {id:"silent",kind:"expression",actorId:"a"}, {id:"expression-1",kind:"expression",actorId:"a"},
    {id:"target",kind:"line",text:"新的。"},
  ];
  for(const [target,persistent] of [
    ["first",["stage-0","audio-0","expression-0","cg-0"]],
    ["middle",["audio-0","cg-0","stage-1"]],
    ["target",["stage-1","audio-1","cg-1","expression-1"]],
  ] as const){
    const received:string[]=[],folded:string[]=[];
    const player=new ScenePlayback(script,{
      cue(command,scope){(scope.initialFold?folded:received).push(command.id);},clear(){},
    });
    player.start(target);
    assert.deepEqual(received,[target]);assert.deepEqual(folded,persistent);
    assert.deepEqual(player.snapshot.seen,[]);
    player.stop();
  }
});

test("途中调整打字速度只能增加已显示的字",()=>{
  const {player}=harness();
  player.setOptions({charsPerSecond:12});player.start();
  player.tick(250);
  const before=player.snapshot.text;
  assert.equal(before,"先写分");
  player.setOptions({charsPerSecond:8});player.tick(10);
  assert.ok(player.snapshot.text.startsWith(before));
  player.tick(250);
  assert.equal(player.snapshot.text,"先写分工。");
  player.stop();
});
