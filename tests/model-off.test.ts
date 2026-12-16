import {test,type TestContext} from "node:test";
import assert from "node:assert/strict";
import {officialTown} from "../src/app/town-session.ts";
import {bindMioSession} from "../src/app/mio-session.ts";
import {connectOfficial} from "../src/app/mio-connection.ts";
import {parsePolicy,policyKey,resolve,type Policy} from "../src/app/model-policy.ts";
import {townInteractionMock} from "../src/model/town-mock.ts";
import {interactionView,WORK} from "../src/interaction/state.ts";
import {records} from "../src/interaction/school-days.ts";
import {command} from "../src/interaction/runtime.ts";
import {readManualSave,writeManualSave} from "../src/storage/schemas.ts";
import {MINUTE} from "../src/life/types.ts";

const town=officialTown(),growth="只在不同日期有独立依据时才提议长期修订。",memory="优先保留改变判断的亲历。";
function fixture(t:TestContext){
  const store=new Map<string,string>();
  const localStorage={getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>store.set(k,v)};
  const systems:string[]=[];
  const fetch:typeof globalThis.fetch=async (url,init)=>{
    assert.equal(String(url),"http://127.0.0.1:18019/v1/chat/completions");
    const body=JSON.parse(String(init?.body)),system=body.messages[0].content,prompt=body.messages.at(-1).content;
    let content='{"ok":true}';
    if(!prompt.startsWith("返回 {")){
      systems.push(system);
      const d=JSON.parse(prompt);
      if(d.peers){
        content=JSON.stringify(records(active!).length===1?
          {mind:"我想说句话。",choice:"talk",peer:"rina",say:"去散步吗？",floor:"ask"}:{mind:"嗯。",choice:"pass"});
      }else if(d.revisions)content="{}";
      else if(d.director)content='{"candidate":null,"reason":"留白"}';
      else content=(await townInteractionMock.respond({task:"daily",data:d} as Parameters<typeof townInteractionMock.respond>[0])).text;
    }
    return Response.json({choices:[{finish_reason:"stop",message:{content}}]});
  };
  for(const [name,value] of Object.entries({localStorage,window:{localStorage},fetch})){
    const before=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{configurable:true,value});
    t.after(()=>{if(before)Object.defineProperty(globalThis,name,before);else Reflect.deleteProperty(globalThis,name);});
  }
  let active:ReturnType<typeof town.start>;
  return {systems,async start(p:Policy){
    systems.length=0;
    localStorage.setItem(policyKey,JSON.stringify(parsePolicy(JSON.stringify(p))));
    const e=active=town.start(undefined,"school"),s=bindMioSession(e,town);
    await connectOfficial(s,"ordinary","local","",reason=>assert.fail(reason),{story:"director"},
      {protocol:"chat",baseURL:"http://127.0.0.1:18019/v1"});
    s.enablePairs();
    return {e,s};
  }};
}
test("关闭方式逐层继承；固定任务不接受跳过",()=>{
  const p:Policy={version:1,rules:{all:{fallback:"skip"},initiative:{fallback:"local"},"initiative:lead":{fallback:"skip"}}};
  assert.equal(resolve(p,"director").value.fallback,"skip");
  assert.equal(resolve(p,"initiative","lead").value.fallback,"skip");
  delete p.rules["initiative:lead"]!.fallback;
  assert.equal(resolve(p,"initiative","lead").value.fallback,"local");
  assert.equal(resolve(p,"verify").value.fallback,undefined);
  assert.throws(()=>parsePolicy(JSON.stringify({version:1,rules:{understand:{fallback:"skip"}}})));
});
test("相同学校局两种关闭策略均不发该任务；保留日结，读回不补发",async t=>{
  const f=fixture(t);
  for(const fallback of ["local","skip"] as const){
    const {s,e}=await f.start({version:1,rules:{all:{fallback},initiative:{enabled:false},
      daily:{enabled:false},director:{enabled:false},story:{enabled:false},autonomy:{enabled:false}}});
    await s.advance(25*60*MINUTE);s.close();
    const state=interactionView(town.restore(readManualSave(writeManualSave(e.snapshot()))));
    assert.equal(f.systems.length,0);
    const pages=Object.values(state.pages);
    assert.equal(pages.length,4);assert.ok(pages.every(p=>p.result?.diary));
    const opened=Object.values(state.turns).filter(x=>x.input===null&&x.reply);
    const summaries=pages.flatMap(p=>p.result!.summaries);
    assert.equal(opened.length>0,fallback==="local");
    assert.equal(summaries.length>0,fallback==="local");
    assert.throws(()=>command(e,WORK,{op:"omit-contact",actor:"lead",timeline:state.timeline}));
  }
});
test("实际出站工作要求按目的分开，恢复后不带自定义要求",async t=>{
  const f=fixture(t);
  for(const custom of [true,false]){
    const {s}=await f.start({version:1,rules:{initiative:{enabled:false},growth:{merge:false,prompt:custom?growth:""},daily:{prompt:custom?memory:""}}});
    await s.advance(7*60*MINUTE);s.close();
    const revisions=f.systems.filter(x=>x.includes("只复核本人"));
    assert.ok(revisions.length>0);
    assert.equal(revisions.some(x=>x.includes(growth)),custom);
    assert.equal(f.systems.some(x=>x.includes(memory)),custom);
    assert.ok(f.systems.every(x=>!x.includes(growth)||x.includes("只复核本人")&&!x.includes(memory)));
    assert.ok(f.systems.every(x=>!x.includes("仅限语气与侧重")));
  }
});
