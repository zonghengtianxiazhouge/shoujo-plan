import assert from "node:assert/strict";
import test from "node:test";
import { experimentFrame,renderArm } from "../../research/persona/frame.ts";

const offer="这份点心，我可没说要分给你。";
const dialogue=[{player:"你又来了。",reply:"我听见啦。"},{player:"当真？",reply:"当真。"}];

test("交付方式：亲近和休息充足缺一不可；不改人物原始切面",()=>{
  const states=[undefined,"close","distant-rested","close-rested"];
  const jokes=states.map(state=>{
    const {frame,receipt}=experimentFrame(state,offer);
    const before=structuredClone(frame);
    const [plain,adaptive]=(["B","C"] as const).map(arm=>renderArm(arm,frame,offer,dialogue,8192,receipt));
    assert.ok(plain && adaptive);
    assert.doesNotMatch(plain.prompt,/直接反驳|顺着对方的话打个趣/);
    assert.match(adaptive.prompt,/直接反驳/);
    assert.deepEqual(adaptive.data.recent,dialogue);
    assert.equal(adaptive.data.fictionalExamples,undefined);
    assert.deepEqual(before,frame);
    return adaptive.prompt.includes("顺着对方的话打个趣");
  });
  assert.deepEqual(jokes,[false,false,false,true]);
  const changed=experimentFrame("changed","聊聊你的兴趣。");
  assert.doesNotMatch(renderArm("C",changed.frame,offer).prompt,/喜欢用速写本画生活小事/);
});

for(const group of ["A","B","C","D"])test(group+"：压缩不丢停课原因，也不补造失去的证据",()=>{
  for(const [condition,q] of [["reason","那张写着停课的通知，有写原因吗？"],["forgotten","昨天定的暗号是什么？"]] as const){
    const {frame,receipt}=experimentFrame(condition,q);
    const saved=structuredClone(frame);
    const {prompt,system,data}=renderArm(group,frame,q,[],1850,receipt);
    assert.ok(Buffer.byteLength(system+prompt)+64<=1850);
    assert.equal(data.input,q);
    assert.equal(data.receipt,receipt);
    assert.equal(data.fictionalExamples,undefined);
    assert.deepEqual(frame,saved);
    // Identity, energy, mood, relationship, place, action, goals and timestamp survive both layouts.
    const profile=data.profile;
    assert.ok(Array.isArray(profile));
    const shift=group==="A"?3:0;
    assert.equal(profile.length,saved.profile.length-shift);
    assert.equal(profile[0],saved.profile[0]);
    for(const i of [5,7,8,9,10,15,17,18])assert.equal(profile[i-shift],saved.profile[i]);
    if(condition==="forgotten"){assert.deepEqual(data.evidence,[]);continue;}
    const reason=saved.evidence.find(({ref})=>ref==="m-1");
    assert.ok(reason);
    assert.match(reason.text,/校舍安全检查/);
    assert.deepEqual((data.evidence as typeof frame.evidence).filter(e=>e.ref==="m-1"),[reason]);
  }
});

test("每个相邻对照组出两张反序盲评单，审阅方只有摘录与编号",async()=>{
  // @ts-expect-error Standalone diagnostic CLI.
  const {blindPairs}=await import("../../research/persona/blind.mjs");
  const texts=Object.fromEntries(Array.from("ABCD",arm=>[arm,[{text:"原话"+arm}]]));
  const sheets=blindPairs("sc-1",{anchor:"出处"},texts) as {
    packet:number;key:{left:string;right:string;sheet:string};sheet:unknown
  }[];
  const packets=new Map<string,number>();
  for(const {key,packet,sheet} of sheets){
    assert.deepEqual(sheet,{sheet:key.sheet,anchor:"出处",left:texts[key.left],right:texts[key.right]});
    packets.set(key.left+key.right,packet);
  }
  assert.equal(new Set(sheets.map(s=>s.key.sheet)).size,6);
  assert.equal(packets.size,6);
  for(const [a,b] of ["AB","BC","CD"] as const)
    assert.deepEqual([packets.get(a!+b!),packets.get(b!+a!)].sort(),[1,2]);
});
