import assert from "node:assert/strict";
import test from "node:test";
import { experimentFrame,renderArm } from "../../research/persona/frame.ts";

test("C chooses delivery from current traits, energy, mood and trust without changing the frozen frame", () => {
  const question = "这份点心，我可没说要分给你。";
  for (const condition of [undefined, "close", "distant-rested", "close-rested"]) {
    const {frame, receipt} = experimentFrame(condition, question);
    const saved = structuredClone(frame);
    const history = [{player:"你又来了。",reply:"我听见啦。"}, {player:"当真？",reply:"当真。"}];
    const c = renderArm("C", frame, question, history, 8192, receipt);
    assert.equal(c.prompt.includes("顺着对方的话打个趣"), condition === "close-rested", String(condition));
    assert.match(c.prompt, /直接反驳/);
    assert.deepEqual(c.data.recent, history);
    assert.equal(c.data.fictionalExamples, undefined);
    assert.doesNotMatch(renderArm("B",frame,question).prompt, /直接反驳|顺着对方的话打个趣/);
    assert.deepEqual(frame, saved);
  }
  const {frame} = experimentFrame("changed", "聊聊你的兴趣。");
  assert.doesNotMatch(renderArm("C",frame,question).prompt, /喜欢用速写本画生活小事/);
});

test("1850-byte notice question retains the recalled cause across all four arms", t => {
  const input = "那张写着停课的通知，有写原因吗？";
  const {frame, receipt} = experimentFrame("reason", input);
  const original = structuredClone(frame);
  const cause = frame.evidence.find(item => item.ref === "m-1");
  assert.ok(cause);
  assert.match(cause.text, /校舍安全检查/);
  for (const arm of ["A", "B", "C", "D"]) {
    const request = renderArm(arm, frame, input, [], 1850, receipt);
    const bytes = Buffer.byteLength(request.system + request.prompt) + 64;
    const sent = request.data.evidence as typeof frame.evidence;
    t.diagnostic(arm + " " + bytes + "/1850 bytes, refs=" + sent.map(e => e.ref).join(","));
    assert.ok(bytes <= 1850);
    assert.ok(Array.isArray(request.data.evidence) && request.data.evidence.some(item =>
      JSON.stringify(item) === JSON.stringify(cause)), arm);
    assert.equal(request.data.fictionalExamples, undefined);
    assert.equal(request.data.receipt, receipt);
  }
  assert.deepEqual(frame, original);
  const forgotten = experimentFrame("forgotten", "昨天定的暗号是什么？");
  assert.deepEqual(renderArm("D", forgotten.frame, input, [], 1850, forgotten.receipt).data.evidence, []);
});

test("independent review packets swap every pair, keep excerpts and withhold arm and scene IDs",async()=>{
  // @ts-expect-error The review CLI is standalone Node ESM.
  const {blindPairs}=await import("../../research/persona/blind.mjs");
  const answers=Object.fromEntries(["A","B","C","D"].map(k=>[k,[{text:"原话"+k}]]));
  const pairs=blindPairs("fixture",{anchor:"出处"},answers) as {
    packet:number;key:{left:string;right:string;sheet:string};sheet:{left:unknown;right:unknown;sheet:string}
  }[];
  assert.equal(new Set(pairs.map(p=>p.sheet.sheet)).size,6);
  for(const p of pairs){
    const reverse=pairs.find(q=>q.key.left===p.key.right && q.key.right===p.key.left)!;
    assert.notEqual(reverse.packet,p.packet);
    assert.deepEqual(p.sheet.left,reverse.sheet.right);
    assert.deepEqual(Object.keys(p.sheet).sort(),["anchor","left","right","sheet"]);
  }
});
