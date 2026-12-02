import test from "node:test";
import assert from "node:assert/strict";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { command, restoreInteractionWorld } from "../src/interaction/runtime.ts";
import { BEGIN, STATE, interactionView } from "../src/interaction/state.ts";
import { storyView, sendStoryInput } from "../src/story/runtime.ts";
import { interactionMock } from "../src/model/interaction-mock.ts";
import { mockSettings } from "../src/model/tasks.ts";
import type { TaskPort, TaskRequest } from "../src/model/tasks.ts";
import { acceptsImpression } from "../src/model/self-impression.ts";
import { decodeExpression } from "../src/model/persona-expression.ts";
import { question, subjectiveWorld } from "../research/persona/subjective-world.ts";
import type { Scenario } from "../research/persona/subjective-world.ts";

test("unseen, forgotten and absent events give identical outgoing packets; later notification permits correction", async () => {
  const emptyPrompts: string[] = [];
  for (const scenario of ["remembered","absent","unseen","forgotten"] as Scenario[]) {
    const {engine,registry,life,options} = subjectiveWorld(scenario);
    const calls: TaskRequest[] = [];
    const service: TaskPort = {async respond(req) {
      calls.push(req);
      if (req.task === "understand") return {text:JSON.stringify({items:[{kind:"ask",quote:question}],scope:"past"})};
      if (req.task !== "express" || req.data.input !== question) return interactionMock.respond(req);
      const evidence = req.data.evidence as {ref:string;text:string}[];
      if (!evidence.length) return {text:'{"impression":"没有啊。"}'};
      const item = evidence.find(x=>x.text.includes("蓝色的信号旗升起来了"))!;
      return {text:JSON.stringify({say:item.text.includes("转述") ? "原来升过。是同学告诉我的。" : "看见了。",refs:[item.ref]})};
    }};
    const runner = new InteractionRunner(engine,options,{defaults:mockSettings},{mock:service});
    const ask = async (id:string) => {
      command(engine,BEGIN,{actor:"lead",id,input:question});
      await runner.run();
      return interactionView(engine).turns[id]!;
    };
    try {
      const before = structuredClone(storyView(engine));
      assert.equal(before.facts.some(f=>f.tag==="flag-raised"),scenario!=="absent");
      const first = await ask("first");
      assert.deepEqual(storyView(engine),before);
      assert.equal(calls.length,2);
      const request = calls[1]!;
      if (scenario === "remembered") {
        assert.equal(first.reply?.text,"看见了。");
        assert.equal(first.reply?.perspective,undefined);
        assert.match(JSON.stringify(request.data.evidence),/目击：蓝色的信号旗升起来了/);
        continue;
      }
      emptyPrompts.push(request.system + request.prompt);
      assert.deepEqual(request.data.evidence,[]);
      assert.equal(first.reply?.text,"没有啊。");
      assert.equal(first.reply.perspective,"self-impression");
      if (scenario === "forgotten") assert.ok(first.rolls.some(r=>r.draw>=r.chance));
      assert.ok(!interactionView(engine).memories.lead!.some(m=>m.source==="reply" && m.original==="first"));
      const save = engine.snapshot();
      assert.deepEqual(restoreInteractionWorld(registry,life,options,save).snapshot(),save);
      const forged = structuredClone(save);
      const state = forged.world.attributes[STATE] as unknown as ReturnType<typeof interactionView>;
      delete state.turns.first!.reply!.perspective;
      assert.throws(()=>restoreInteractionWorld(registry,life,options,forged));

      if (scenario === "unseen") {
        sendStoryInput(engine,{op:"tell",request:"learn",actor:"friend",to:"lead",observation:"k-0"});
        const next = await ask("again");
        assert.match(next.reply!.text,/同学/);
        assert.match(JSON.stringify(next.frame!.evidence),/转述：蓝色的信号旗升起来了/);
        assert.deepEqual(next.frame!.recent,[]);
        assert.deepEqual(interactionView(engine).turns.first,first);
        const heard = interactionView(engine).memories.lead!.find(m=>m.source==="heard" && m.original==="first")!;
        assert.equal(heard.lastRecall,null);
        assert.ok(!next.rolls.some(r=>r.ref===heard.ref));
        engine.advanceVirtual(86_400_000);
        await runner.run();
        const pages = Object.values(interactionView(engine).pages).filter(p=>p.actor==="lead");
        assert.ok(pages.length);
        for (const page of pages) {
          assert.ok(!page.frame.evidence.some(item=>item.ref===heard.ref));
          assert.doesNotMatch(JSON.stringify(page),/没有啊/);
        }
      }
    } finally {runner.close();}
  }
  assert.equal(new Set(emptyPrompts).size,1);
});

test("an actual roll stays frozen when the transport cannot fit its evidence", async () => {
  const {engine,registry,life,options} = subjectiveWorld("remembered");
  let outgoing: TaskRequest | undefined;
  const service:TaskPort = {async respond(req) {
    if (req.task === "understand") return {text:JSON.stringify({items:[],scope:"past"})};
    outgoing = req;
    return {text:"没有吧。"};
  }};
  const config = {defaults:mockSettings,tasks:{express:{inputBudget:1350}}};
  const runner = new InteractionRunner(engine,options,config,{mock:service});
  try {
    command(engine,BEGIN,{id:"limited",actor:"lead",input:question});
    await runner.run();
    const state = interactionView(engine), turn = state.turns.limited!;
    assert.match(JSON.stringify(turn.frame!.evidence),/目击：蓝色的信号旗升起来了/);
    assert.ok(turn.rolls.some(roll=>roll.draw<roll.chance));
    assert.ok(outgoing);
    assert.equal(outgoing.data.unconfirmedPast,true);
    assert.deepEqual(outgoing.data.evidence,[]);
    assert.deepEqual(state.jobs["v-limited"]!.refs,[]);
    assert.equal(turn.reply?.text,"没有吧。");
    assert.equal(turn.reply.perspective,"self-impression");
    const snap = engine.snapshot();
    assert.deepEqual(restoreInteractionWorld(registry,life,options,snap).snapshot(),snap);
  } finally {runner.close();}
});

test("impression preserves independently worded denials and rejects ungrounded narratives and global claims", () => {
  const input = {task:"express" as const,data:{profile:["人物投影 v1","time"],input:question,unconfirmedPast:true,evidence:[]}};
  for (const line of ["没有啊。","我没印象。","嗯，没有吧。","我不太记得啦。","没看见。"]) {
    assert.ok(acceptsImpression(line,question));
    for (const raw of [line,JSON.stringify({say:line}),JSON.stringify({impression:line}),JSON.stringify({text:line,refs:[]})]) {
      assert.deepEqual(decodeExpression(input,raw,[]), {text:line,refs:[],perspective:"self-impression"});
    }
  }
  for (const [input,line] of [
    ["昨晚你听见警笛了吗？","昨晚我没听见什么警笛。"],
    ["你读完那本书了吗？","那本我还没读完。"]
  ] as const) {
    assert.ok(acceptsImpression(line,input));
  }
  assert.ok(!acceptsImpression("昨晚我没听见什么汽笛。","昨晚你听见警笛了吗？"));
  for (const [asked,raw,expected] of [
    ["昨晚你听见信号声了吗？","没听见，昨晚在家没留意到信号声。","没听见。"],
    ["上周你见过那个人吗？","没有，上周一直在家。","没有。"],
    ["那本书你读完了吗？","还没读完，今天翻了几页就放下了。","还没读完。"],
    ["你昨天有没有买布丁？","不记得昨天买过布丁，这会儿想不起来。","不记得昨天买过布丁，这会儿想不起来。"],
    ["你昨天有没有买布丁？","不记得昨天买过蛋糕。","我没印象。"],
    [question,"全街什么也没有，我没印象。","我没印象。"]
  ] as const) {
    const req = {...input,data:{...input.data,input:asked}};
    assert.equal(decodeExpression(req,JSON.stringify({impression:raw}),[]).text,expected);
  }
  for (const raw of ['{"say":"全城都没有发生。"}',
    '{"impression":"有，我亲眼看见了。"}','{"impression":"没有啊。","refs":["m-9"]}','{broken']) {
    const value=decodeExpression(input,raw,[]);
    assert.deepEqual(value,{text:"我没印象。",refs:[],perspective:"self-impression"});
  }
});
