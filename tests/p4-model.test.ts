import assert from "node:assert/strict";
import test from "node:test";
import { completionPort } from "../src/adapters/chat-completion.ts";
import { diary, meanings, modelJson, storyChoice, voice } from "../src/model/language.ts";
import { flashSettings, mockSettings, readModelConfig, requestFor, settingsFor } from "../src/model/tasks.ts";

test("language boundary requires original quotes, scoped refs and exact fields", () => {
  assert.deepEqual(meanings({ items: [] }, "今天坐一会儿"), []);
  for (const raw of ['{"items":[],"op":"tell"}', '{"items":[{"kind":"money","quote":"你好"}]}',
    '{"items":[{"kind":"care","quote":"很棒"}]}','{"items":[],"__proto__":{}}','```json\n{}\n```'])
    assert.throws(() => meanings(modelJson(raw), "你好"));
  assert.throws(() => voice({ text: "我听到了", refs: ["someone-else"] }, ["e1"]));
  assert.throws(() => diary({ diary: "今天", refs: [], summaries: [{text:"经历",refs:[]}] }, []));
  assert.throws(() => storyChoice({ candidate: "delete-save" }, ["offer"]));
  assert.throws(() => modelJson('{"items":[],"it\\u0065ms":[]}'));
  assert.throws(() => modelJson("[".repeat(25)+"0"+"]".repeat(25)));
  assert.deepEqual(modelJson('{"text":"a \\\"quoted\\\" : b","refs":[]}'),{text:'a "quoted" : b',refs:[]});
});

test("per-task model settings support plain JSON or JSON mode, exact official ID, credential stays inside adapter", async () => {
  const local = { ...mockSettings, provider: "compatible" as const, baseURL: "http://localhost:3001/v1", model: "local-test" };
  const config = { defaults: flashSettings, tasks: { express: local } };
  const seen: string[] = [];
  const port = completionPort(() => undefined, async (url, init) => {
    const body = JSON.parse(String(init?.body));
    seen.push(String(url));
    assert.equal(body.model, "local-test");
    assert.equal(body.response_format, undefined);
    assert.equal(body.thinking, undefined);
    assert.equal(init?.redirect, "error");
    return Response.json({ choices: [{ finish_reason: "stop", message: { content: '{"text":"好","refs":[]}' } }],
      usage: { prompt_tokens: 11, completion_tokens: 6 } });
  });
  const out = await port.respond(requestFor(config, { task: "express", data: {} }));
  assert.deepEqual(out.usage, { input: 11, output: 6 });
  assert.deepEqual(seen, ["http://localhost:3001/v1/chat/completions"]);
  assert.equal(settingsFor(config, "daily").model, "deepseek-flash");
  assert.throws(() => settingsFor({ defaults: { ...flashSettings, model: "deepseek-v4-flash" } }, "daily"));
  assert.throws(() => settingsFor({ defaults: { ...local, baseURL: flashSettings.baseURL } }, "express"));
  assert.throws(() => settingsFor({ defaults: { ...local, baseURL: "https://api.deepseek.com." } }, "express"));
  assert.throws(() => readModelConfig({defaults:{apiKey:"fixture"}}));
  assert.throws(() => readModelConfig({defaults:{},tasks:{other:{}}}));
  const mixed=readModelConfig({defaults:{provider:"mock"},tasks:{daily:local,express:{maxOutput:128}}});
  assert.equal(settingsFor(mixed,"daily").provider,"compatible");
  assert.equal(settingsFor(mixed,"express").maxOutput,128);
  assert.throws(() => requestFor(config, { task: "express", data: { text: "中".repeat(4000) } }));
  const req = requestFor({ defaults: local }, { task: "daily", data: {} });
  await assert.rejects(completionPort(() => undefined, async () => new Response("provider private error", { status: 429 }))
    .respond(req), { message: "模型 HTTP 429" });
  await assert.rejects(completionPort(() => undefined, async () => Response.json({ choices: [{ finish_reason: "length" }] }))
    .respond(req), /被截断/);
  await assert.rejects(completionPort(() => undefined, async () => new Response(" ".repeat(160_000))).respond(req), /响应无效/);
});

test("任务端口与正式连接共用超时、读流释放和答复校验",async()=>{
  const defaults={...mockSettings,provider:"compatible" as const,baseURL:"http://localhost:3001/v1//chat/completions/"};
  const signal=new AbortController().signal;
  const req={...requestFor({defaults},{task:"daily",data:{}}),signal};
  for(const message of [{content:"  "},{content:"text",refusal:"declined"},{content:"text".repeat(35_000)}]){
    const res=Response.json({choices:[{finish_reason:"stop",message}]});
    await assert.rejects(completionPort(()=>undefined,async()=>res).respond(req),/响应无效/);
    assert.equal(res.body?.locked,false);
  }
  let seen:RequestInit|undefined,endpoint="";
  const port=completionPort(()=>undefined,async(url,init)=>{
    seen=init;endpoint=String(url);
    return new Promise<Response>((resolve,reject)=>{
      const timer=setTimeout(()=>resolve(new Response("")),1500);
      init?.signal?.addEventListener("abort",()=>{clearTimeout(timer);reject(Error());},{once:true});
    });
  });
  await assert.rejects(port.respond({...req,settings:{...req.settings,timeoutMs:20}}),/超时/);
  assert.equal(endpoint,"http://localhost:3001/v1/chat/completions");
  assert.equal(seen?.signal?.aborted,true);
  assert.equal(signal.aborted,false);
});
