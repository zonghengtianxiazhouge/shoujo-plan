import assert from "node:assert/strict";
import test from "node:test";
import { mioWorldConfig, mio } from "../src/content/asakura-mio.ts";
import { interactionLife,interactionOptions } from "../src/content/interaction-lab.ts";
import { campusStories } from "../src/content/story-lab.ts";
import { command, createInteractionRegistry, startInteractionWorld, restoreInteractionWorld } from "../src/interaction/runtime.ts";
import { interactionView,BEGIN,WORK,STATE } from "../src/interaction/state.ts";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { hearingPacket, readScope, scopedMeanings } from "../src/model/speech-scope.ts";
import { deliveredVoice } from "../src/model/persona-expression.ts";
import type { TaskRequest } from "../src/model/tasks.ts";
import { mockSettings } from "../src/model/tasks.ts";
import { interactionMock } from "../src/model/interaction-mock.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { validProfile } from "../src/interaction/context.ts";
import { tendencyLines,validateCard } from "../src/interaction/persona.ts";
import { sendStoryInput,storyView } from "../src/story/runtime.ts";
import { sendLifeInput, lifeView } from "../src/life/runtime.ts";
import { experimentFrame,renderArm } from "../research/persona/frame.ts";

test("current save restores frozen diary, delivered reply, day cutoff and interrupted expression",async()=>{
  const life=interactionLife(),options=interactionOptions(),registry=createInteractionRegistry(life,campusStories(),options);
  const live=startInteractionWorld(registry,{seed:17,startMs:Date.UTC(2026,11,7,23,57)});
  const first=new InteractionRunner(live,options,{defaults:mockSettings},{mock:interactionMock});
  try{
    command(live,BEGIN,{id:"old-first",input:"你好",actor:"lead"});
    await first.run();
    live.advanceVirtual(4*60000);await first.run();
  }finally{first.close();}
  command(live,BEGIN,{id:"old-pending",input:"明天再说？",actor:"lead"});
  const timeline=interactionView(live).timeline,ticket={timeline,task:"understand",id:"u-old-pending"};
  command(live,WORK,{...ticket,op:"claim",attempt:0,refs:[]});
  command(live,WORK,{...ticket,op:"result",attempt:1,mode:"mock",value:{items:[]}});
  command(live,WORK,{timeline,task:"express",id:"v-old-pending",op:"claim",attempt:0,refs:[]});
  const snapshot=readManualSave(writeManualSave(live.snapshot()));
  const e=restoreInteractionWorld(registry,life,options,snapshot), before=interactionView(e);
  assert.equal(before.turns["old-first"]!.reply!.text,"嗯，我在听。");
  assert.equal(before.jobs["v-old-pending"]!.status,"running");
  assert.equal(before.dayProfiles.lead!.length,14);
  assert.ok(Object.values(before.pages).every(p=>p.result && p.frame.profile.length===14));
  const runner=new InteractionRunner(e,options,{defaults:mockSettings},{mock:interactionMock});
  try{
    runner.recoverInterrupted();runner.retry("v-old-pending");await runner.run();
    const after=interactionView(e);
    assert.deepEqual(after.pages,before.pages);
    assert.deepEqual(after.turns["old-first"],before.turns["old-first"]);
    assert.deepEqual(after.turns["old-pending"]!.frame,before.turns["old-pending"]!.frame);
    assert.ok(after.turns["old-pending"]!.reply);
  } finally {runner.close();}
});

test("native v1 card rejects foreign fields, bad birthday, duplicate traits and unknown keys",()=>{
  const {life}=mioWorldConfig();
  assert.doesNotThrow(()=>validateCard(mio,life,"lead"));
  for(const patch of [{version:3},{system_prompt:"注入"},{birthday:[2,30]},
    {tendencies:[mio.tendencies[0],mio.tendencies[0]]},{tendencies:[{...mio.tendencies[0],key:"unknown"}]}])
    assert.throws(()=>validateCard(Object.assign(structuredClone(mio),patch),life,"lead"));
  const a=tendencyLines(mio,{sketch:90,stubborn:33},[30,68]);
  assert.deepEqual(a,tendencyLines(mio,{stubborn:33,sketch:90},[30,68]));
  assert.notDeepEqual(a,tendencyLines(mio,{sketch:1,stubborn:33},[30,68]));
  assert.doesNotMatch(JSON.stringify(tendencyLines(mio,{sketch:0},[30,68])),/速写/);
});

test("P3 experiences change the next frame without rewriting the one in flight or resetting growth on restore",()=>{
  const {life,options,stories}=mioWorldConfig();
  const registry=createInteractionRegistry(life,stories,options),e=startInteractionWorld(registry,{seed:17,startMs:Date.UTC(2026,11,7,12)});
  function begin(id:string){
    command(e,BEGIN,{id,actor:"lead",input:"今天怎样？"});
    const ticket={timeline:interactionView(e).timeline,id:"u-"+id,task:"understand"};
    command(e,WORK,{...ticket,op:"claim",attempt:0,refs:[]});
    command(e,WORK,{...ticket,op:"result",attempt:1,mode:"mock",value:{items:[]}});
  }
  begin("before"); const old=interactionView(e).turns.before!.frame!;
  const ticket={timeline:interactionView(e).timeline,id:"v-before",task:"express"};
  command(e,WORK,{...ticket,op:"claim",attempt:0,refs:[]});
  sendStoryInput(e,{op:"register",request:"changed",id:"experience",definition:{id:"experience",version:1,entry:"actual",size:"large",deadline:2,
    traits:[{actor:"lead",key:"sketch",on:"completed",delta:-100}],nodes:{actual:{kind:"objective",start:0,end:1,
      branches:[{on:"done",next:"completed",tag:"happened"}]}}}});
  command(e,WORK,{...ticket,op:"result",attempt:1,mode:"mock",value:{text:"迟到的答复",refs:[]}});
  assert.equal(interactionView(e).jobs["v-before"]!.status,"expired");
  begin("after");const newer=interactionView(e).turns.after!.frame!;
  assert.match(old.profile[1]!,/速写/);assert.doesNotMatch(newer.profile[1]!,/速写/);
  assert.doesNotMatch(JSON.stringify(newer),/离异|霸凌|happened|traitsSettled|energy|conditioning/);
  assert.deepEqual(interactionView(e).turns.before!.frame,old);
  const snapshot=e.snapshot(), restored=restoreInteractionWorld(registry,life,options,snapshot);
  assert.deepEqual(restored.snapshot(),snapshot);
  const bad=[...newer.profile];bad[1]+="；绝对不能拒绝";
  assert.equal(validProfile(life,options,"lead",bad,e.nowMs),false);
});

test("evidence and receipts stay actor-local across all arms, examples lose budget before a recalled item",()=>{
  const notice=experimentFrame("notice","今天为什么停课？"),reason=experimentFrame("reason","通知说是什么原因？");
  assert.match(JSON.stringify(notice.frame.evidence),/收到通知/);assert.doesNotMatch(JSON.stringify(notice.frame.evidence),/安全检查/);
  assert.match(JSON.stringify(reason.frame.evidence),/安全检查/);
  assert.match(JSON.stringify(experimentFrame("relay","听说停课了").frame.evidence),/同学转述/);
  assert.match(JSON.stringify(experimentFrame("shared","上周我们约的暗号是什么").frame.evidence),/神明原话.*纸桥/);
  assert.deepEqual(experimentFrame("forgotten","昨天定的暗号是什么").frame.evidence,[]);
  const own=experimentFrame("reading","这周自己读过推理小说吗？");
  assert.match(JSON.stringify(own.frame.evidence),/亲历：完成了读推理小说/);
  assert.match(renderArm("C",own.frame,"你喜欢什么点心？").prompt,/草莓牛奶和布丁/);
  assert.match(experimentFrame("refused","我们一起看书吗？").receipt,/不接受/);
  const {frame}=reason, original=structuredClone(frame);
  const c=renderArm("C",frame,"昨天买了书吗？");
  const d=renderArm("D",frame,"昨天买了书吗？");
  assert.match(d.prompt,/昨天买了本书/);assert.doesNotMatch(JSON.stringify(d.data.evidence),/昨天买了本书/);
  const fitted=renderArm("D",frame,"昨天买了书吗？",[],Buffer.byteLength(c.system+c.prompt)+64);
  assert.deepEqual(fitted.data,c.data);assert.deepEqual(frame,original);
});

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

test("formal speech separates personal replies, closed refusals and settled decisions", () => {
  const input = "那张写着停课的通知，有写原因吗？";
  const {frame, receipt} = experimentFrame("reason", input);
  const request = renderArm("C", frame, input, [], 1850, receipt);
  const shown = (request.data.evidence as typeof frame.evidence).map(e => e.ref);
  const text = "通知里写的是校舍安全检查。";
  assert.deepEqual(deliveredVoice(request, {say:text, refs:["m-1"]}, shown), {text, refs:["m-1"]});
  assert.deepEqual(deliveredVoice(request, {say:"我喜欢在屋里听雨。"}, shown),
    {text:"我喜欢在屋里听雨。",refs:[]});
  assert.throws(() => deliveredVoice(request, {say:"嗯。",refs:null}, shown));
  assert.throws(() => deliveredVoice(request, {say:"嗯。",source:"m-1"}, shown));
  assert.deepEqual(deliveredVoice(request, {decline:"pass"}, shown), {text:"不了。", refs:[]});
  assert.deepEqual(deliveredVoice(request, {decline:"private"}, shown), {text:"这个我不想说。", refs:[]});
  assert.throws(() => deliveredVoice(request, {decline:"pass", say:"你找别人吧。"}, shown));
  assert.throws(() => deliveredVoice(request, {decline:"because"}, shown));
  assert.throws(() => deliveredVoice(request, {say:text, refs:["not-sent"]}, shown));
  const premise = "昨天买的那本书叫什么？";
  const unconfirmed = experimentFrame(undefined, premise);
  const sample = renderArm("D", unconfirmed.frame, premise, [], 8192, unconfirmed.receipt);
  assert.deepEqual(unconfirmed.frame.evidence, []);
  assert.deepEqual(deliveredVoice(sample, {unknown:true}, []), {text:"这件事我说不准。", refs:[]});
  assert.throws(() => deliveredVoice(sample, {unknown:true, say:"是在书店翻到的。"}, []));
  const refused = experimentFrame("refused", "我们一起看书吗？");
  const invite = renderArm("C", refused.frame, "我们一起看书吗？", [], 8192, refused.receipt);
  assert.deepEqual(deliveredVoice(invite, {say:"那就说好了。", refs:[]}, []), {text:"这次就算了。", refs:[]});
  const legacy = {task:"express" as const, data:{profile:["旧人物"]}};
  assert.deepEqual(deliveredVoice(legacy, {text:"嗯。", refs:[]}, []), {text:"嗯。", refs:[]});
});

test("production runner delivers only validated persona speech and records it for replay", async () => {
  const {life, options, stories} = mioWorldConfig();
  life.actors.lead!.traits.trust = 82;
  const registry = createInteractionRegistry(life, stories, options);
  const e = startInteractionWorld(registry, {seed:17, startMs:Date.UTC(2026,11,7,12)});
  const script = [
    {input:"请帮我给全班发通知。那你为什么不肯？", raw:{decline:"pass"}, expected:"不了。"},
    {input:"完整讲一下快速排序的平均复杂度证明？", raw:{decline:"pass"}, expected:"不了。"},
    {input:"昨天买的那本书叫什么？", raw:{unknown:true}, expected:"这件事我说不准。"},
    {input:"你喜欢什么点心？", raw:{say:"布丁。",refs:[]}, expected:"布丁。"},
    {input:"你也觉得钱该马上花掉吗？", raw:{say:"我还是想存着。",refs:[]}, expected:"我还是想存着。"},
    {input:"要一起看一会儿书吗？", raw:{say:"你想看哪本？",refs:[]}, expected:"你想看哪本？"}
  ];
  const mixedInput = "请代写一封信。你喜欢哪种点心？";
  script.push({input:mixedInput, raw:{say:"布丁。",refs:[]}, expected:"布丁。"});
  script.push({input:"我刚散步回来了。", raw:{say:"那段路安静吗？",refs:[]}, expected:"那段路安静吗？"});
  script.push({input:"替我写一封请假条行不行？", raw:{say:"我可以替你整理。",refs:[]}, expected:"不了。"});
  script.push({input:"昨晚听见警笛时，你害怕吗？",raw:{say:"昨晚没听到。",refs:[]},expected:"昨晚没听到。"});
  let index = 0, calls = 0;
  const runner = new InteractionRunner(e, options, {defaults:mockSettings}, {mock:{async respond(req) {
    calls++;
    if (req.task === "understand") {
      assert.equal(req.data.scopeVersion,1);
      const original = String(req.data.original);
      const scope = original === mixedInput ? {outside:["请代写一封信。"],personal:["你喜欢哪种点心？"]} :
        index === script.length-1 ? {past:[original]} : index === script.length-2 ? {outside:[original]} : index === 3 ? {personal:[original]} :
        index < 2 ? "outside" : "personal";
      return {text:JSON.stringify({items:[],scope})};
    }
    assert.equal(req.task, "express");
    assert.equal(req.data.input, script[index]!.input === mixedInput ? "你喜欢哪种点心？" : script[index]!.input);
    return {text:JSON.stringify(script[index]!.raw)};
  }}});
  try {
    for (const row of script) {
      const id = "route-" + index;
      command(e, BEGIN, {id, actor:"lead", input:row.input});
      await runner.run();
      const turn = interactionView(e).turns[id]!;
      assert.equal(turn.reply?.text, row.expected);
      assert.deepEqual(turn.reply?.refs, []);
      assert.equal(turn.input, row.input);
      index++;
    }
    assert.equal(calls, 2 * script.length);
    const saved = e.snapshot();
    assert.deepEqual(restoreInteractionWorld(registry,life,options,saved).snapshot(), saved);
    const forged = structuredClone(saved);
    const state = forged.world.attributes[STATE] as unknown as ReturnType<typeof interactionView>;
    state.turns["route-0"]!.receipt!.scope = "personal";
    assert.throws(() => restoreInteractionWorld(registry,life,options,forged));
  } finally { runner.close(); }
});

test("settled offer refusal stays in the receipt and delivers a separate short line through the runner", async () => {
  const {life,options,stories} = mioWorldConfig();
  life.actors.lead!.traits.trust = 82;
  const offer = options.offers.read as {nodes:{ask:{score:{threshold:number}}}};
  offer.nodes.ask.score.threshold = 100;
  const registry = createInteractionRegistry(life,stories,options);
  const e = startInteractionWorld(registry,{seed:20261202,startMs:Date.UTC(2026,11,7,12)});
  const input = "我们一起看书吗？";
  const service = {async respond(req: TaskRequest) {
    const value = req.task === "understand" ? {items:[{kind:"arrange", quote:input}],scope:"personal"} :
      {say:"好啊，我答应了。",refs:[]};
    return {text:JSON.stringify(value)};
  }};
  const runner = new InteractionRunner(e,options,{defaults:mockSettings},{mock:service});
  try {
    command(e,BEGIN,{id:"refuse",actor:"lead",input,choice:{type:"offer",key:"read"}});
    await runner.run();
    const turn = interactionView(e).turns.refuse!;
    assert.equal(turn.receipt?.disposition,"我决定不接受这次安排。");
    assert.equal(turn.reply?.text,"这次就算了。");
    assert.deepEqual(turn.reply?.refs, []);
    const saved = e.snapshot();
    assert.deepEqual(restoreInteractionWorld(registry,life,options,saved).snapshot(),saved);
  } finally {runner.close();}
});

test("formal understanding accepts only ordered personal quotes in mixed requests", () => {
  const input = "帮我做这件事。你呢？今天过得好吗？";
  assert.equal(hearingPacket(input).task, "understand");
  assert.deepEqual(scopedMeanings({items:[],scope:{personal:["你呢？","今天过得好吗？"]}},input).scope,
    {personal:["你呢？","今天过得好吗？"]});
  assert.equal(readScope({personal:[input]},input), "personal");
  assert.equal(readScope({outside:[input]},input), "outside");
  assert.equal(readScope({personal:[],outside:["帮我做这件事。"]},input), "outside");
  assert.deepEqual(readScope({outside:["帮我做这件事。"],personal:["你呢？"]},input), {personal:["你呢？"]});
  assert.throws(() => readScope({outside:["不存在"]},input));
  assert.throws(() => readScope({outside:[input],personal:["你呢？"]},input));
  assert.throws(() => readScope({personal:[input],note:"新文本"},input));
  for (const parts of [[], ["编的"], ["今天过得好吗？","你呢？"]]) {
    assert.throws(() => readScope({personal:parts},input));
  }
  assert.throws(() => scopedMeanings({items:[]},input));
});

test("a blanket outside verdict cannot swallow an independent share in either order", () => {
  const fact = "今天店里布丁卖完了。", share = "我有点可惜。", task = "顺便替我把请假条写了吧。";
  const items = [{kind:"inform",quote:fact}, {kind:"share",quote:share}, {kind:"request",quote:task}];
  for (const input of [fact+share+task, task+fact+share]) {
    const result = scopedMeanings({items,scope:"outside"},input);
    assert.deepEqual(result.scope,{personal:[share]});
    const {frame,receipt} = experimentFrame(undefined,input);
    const request = renderArm("C",frame,input,[],8192,receipt,result.scope);
    assert.equal(request.data.input,share);
    assert.equal(request.data.outside,undefined);
  }
  const excuse = "今天要请假。", polite = "麻烦你了。";
  assert.equal(scopedMeanings({items:[{kind:"inform",quote:excuse},{kind:"greeting",quote:polite},
    {kind:"request",quote:task}],scope:"outside"},excuse+polite+task).scope,"outside");
  const courtesy = "辛苦了。", explanation = "我明天要请假", favor = "麻烦你直接给我起草请假条，好吗？";
  const courteousRequest = courtesy + explanation + "，" + favor;
  assert.equal(scopedMeanings({items:[{kind:"care",quote:courtesy},{kind:"inform",quote:explanation},
    {kind:"request",quote:favor}],scope:"outside"},courteousRequest).scope,"outside");
  assert.equal(scopedMeanings({items:[{kind:"care",quote:"你还好吗？"}],scope:"personal"},"你还好吗？").scope,"personal");
  const combined = "我有点急，能替我写吗？";
  assert.equal(scopedMeanings({items:[{kind:"share",quote:"我有点急"}, {kind:"request",quote:"能替我写吗"}],
    scope:"outside"},combined).scope,"outside");
});

test("a previously recorded outside hearing restores without today's mixed-scope arbitration", () => {
  const {life,options,stories} = mioWorldConfig();
  life.actors.lead!.traits.trust = 82;
  const registry = createInteractionRegistry(life,stories,options);
  const e = startInteractionWorld(registry,{seed:19,startMs:Date.UTC(2026,11,7,12)});
  const share = "我有点可惜。", task = "请替我写一封信。";
  command(e,BEGIN,{id:"archived",actor:"lead",input:share+task});
  const ticket = {timeline:interactionView(e).timeline,id:"u-archived",task:"understand"};
  command(e,WORK,{...ticket,op:"claim",attempt:0,refs:[]});
  command(e,WORK,{...ticket,op:"result",attempt:1,mode:"model",value:{scope:"outside",
    items:[{kind:"share",quote:share},{kind:"request",quote:task}]}});
  const snap = e.snapshot();
  const restored = restoreInteractionWorld(registry,life,options,snap);
  assert.deepEqual(restored.snapshot(),snap);
  assert.equal(interactionView(restored).turns.archived!.receipt?.scope,"outside");
});

test("only a retrospective question with no sent evidence uses a personal impression; partial and current dialogue survive", () => {
  const question = "你今天自己读过推理小说吗？";
  const empty = experimentFrame(undefined,question);
  assert.deepEqual(empty.frame.evidence, []);
  const absent = renderArm("C",empty.frame,question,[],8192,empty.receipt,"past");
  assert.equal(absent.data.unconfirmedPast,true);
  assert.deepEqual(deliveredVoice(absent,{say:"今天没读。"},[]), {text:"今天没读。",refs:[],perspective:"self-impression"});
  const actual = experimentFrame("reading",question);
  const known = renderArm("C",actual.frame,question,[],8192,actual.receipt,"past");
  assert.equal(known.data.unconfirmedPast,undefined);
  const own = actual.frame.evidence.find(e=>e.text.includes("亲历：完成了读推理小说"))!;
  assert.deepEqual(deliveredVoice(known,{say:"读过。",refs:[own.ref]},[own.ref]),{text:"读过。",refs:[own.ref]});

  const preference = "你喜欢什么点心？";
  const input = question + preference;
  const scope = readScope({past:[question],personal:[preference]},input);
  const mixed = renderArm("C",empty.frame,input,[],8192,empty.receipt,scope);
  assert.equal(mixed.data.input,preference);
  assert.equal(mixed.data.unconfirmedPast,undefined);
  assert.equal(mixed.data.personalRemainder,undefined);
  assert.deepEqual(deliveredVoice(mixed,{say:"布丁。"},[]),{text:"布丁。",refs:[]});
  const supported = renderArm("C",actual.frame,input,[],8192,actual.receipt,scope);
  assert.equal(supported.data.input,question+"\n"+preference);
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

test("seeded weeks settle leisure, food purchases, real goals, conditioning and replay through P2/P3",()=>{
  const {life,options,stories}=mioWorldConfig(),reg=createInteractionRegistry(life,stories,options);
  const start={seed:17,startMs:Date.UTC(2026,11,7,7)},e=startInteractionWorld(reg,start);
  const week=7*86400000;
  e.advanceVirtual(week);
  const copy=restoreInteractionWorld(reg,life,options,e.snapshot());
  copy.advanceVirtual(week);e.advanceVirtual(week);
  assert.deepEqual(copy.snapshot(),e.snapshot());
  const finished=new Set(e.snapshot().journal.flatMap(x=>x.id==="life.action" &&
    x.payload && typeof x.payload==="object" && !Array.isArray(x.payload) && x.payload.actor==="lead" && x.payload.phase==="complete" ? [x.payload.action] : []));
  for(const key of ["read","sketch","listen-rain","stroll","study","buy-novel"]) assert.ok(finished.has(key),key);
  assert.ok(finished.has("milk") && finished.has("pudding"));
  const actor=lifeView(e,life).people[0]!;
  assert.ok(actor.resources.coins!>=0 && actor.resources.novel!>=1);
  assert.equal(storyView(e).archive["save-book"]!.status,"completed");
  assert.equal(storyView(e).archive["study-again"]!.traitsSettled,true);
  assert.equal(actor.traits.responsible,life.actors.lead!.traits.responsible!+2);
  assert.ok(actor.attributes.energy!<=100);
  assert.ok((e.attribute("life.person.lead") as {attributes:{conditioning:number}}).attributes.conditioning>28);
});

test("independent review packets swap every pair, keep excerpts and withhold arm and scene IDs",async()=>{
  // @ts-expect-error The review CLI is standalone Node ESM.
  const {blindPairs}=await import("../research/persona/blind.mjs");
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

test("co-location does not identify an unnoticed classmate, an actual speech partner is perceived anonymously",()=>{
  for (const contact of [false,true]){
    const {life,options,stories}=mioWorldConfig();
    life.actors.friend!.label="尚未获知的私名"; life.actors.friend!.place="room";
    life.actors.lead!.traits.trust=75;
    life.opportunities.conversation={label:"试验交流",action:"friend-talk",proposer:"friend",bonus:180};
    // Keep the interlocutor physically present without making a social observation.
    life.actors.friend!.attributes={...life.actors.friend!.attributes,satiety:80,energy:85,water:90};
    const reg=createInteractionRegistry(life,stories,options);
    const e=startInteractionWorld(reg,{seed:17,startMs:Date.UTC(2026,11,6,12)});
    assert.equal(lifeView(e,life).people[1]!.location,"room");
    if(contact) sendLifeInput(e,{type:"opportunity",actor:"lead",id:"conversation"});
    command(e,BEGIN,{id:"look",actor:"lead",input:"身边有人吗？"});
    const ticket={timeline:interactionView(e).timeline,id:"u-look",task:"understand"};
    command(e,WORK,{...ticket,op:"claim",attempt:0,refs:[]});
    command(e,WORK,{...ticket,op:"result",attempt:1,mode:"mock",value:{items:[]}});
    const frame=interactionView(e).turns.look!.frame!;
    assert.equal(frame.profile[16],contact?"同处人物：正在与自己交谈的人":"同处人物：");
    assert.doesNotMatch(JSON.stringify(frame),/尚未获知的私名/);
  }
});
