import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import type { DesktopBridge } from "../../src/adapters/desktop-client.ts";
import { policyKey, type TaskName } from "../../src/app/model-policy.ts";

export function replaceGlobal(t:TestContext,key:string,value:unknown) {
  const prior=Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{configurable:true,value});
  t.after(()=>{
    if(prior)Object.defineProperty(globalThis,key,prior);
    else Reflect.deleteProperty(globalThis,key);
  });
}
export const noNetwork:typeof fetch=async()=>assert.fail("本案例不应发出网络请求");
export const local={protocol:"chat",baseURL:"http://127.0.0.1:18019/v1"} as const;
export const approved={lane:"ordinary",profile:"00000000-0000-4000-8000-000000000006",slot:"root"} as const;
export const voice={mind:"听见了。",say:"嗯，在这里。",do:null,mood:null};
export function chat(content:string,usage?:object,finish_reason="stop"){
  return {choices:[{finish_reason,message:{content}}],usage};
}
export function environment(t:TestContext,transport=noNetwork,bridge?:Partial<DesktopBridge>,location?:string) {
  const data=new Map<string,string>();
  const storage={
    getItem:(k:string)=>data.get(k)??null,
    setItem:(k:string,v:string)=>{data.set(k,v);},
    removeItem:(k:string)=>{data.delete(k);},
  };
  replaceGlobal(t,"localStorage",storage);
  replaceGlobal(t,"window",bridge?{localStorage:storage,shoujoDesktop:{version:1,...bridge}}:{localStorage:storage});
  replaceGlobal(t,"location",location?new URL(location):undefined);
  replaceGlobal(t,"fetch",transport);
  return {data,storage,disable(...names:TaskName[]){
    const rules=Object.fromEntries(names.map(name=>[name,{enabled:false}]));
    storage.setItem(policyKey,JSON.stringify({version:2,rules}));
  }};
}
export function desktop(t:TestContext,bridge:Partial<DesktopBridge>,location="shoujo://game/index.html"){
  return environment(t,noNetwork,bridge,location);
}

export type Wire={model:string;system:string;prompt:string;probe:boolean;endpoint:string;headers:Headers};
export function chatService(t:TestContext,answer:(call:Wire)=>unknown=()=>voice){
  const calls:Wire[]=[];
  const env=environment(t,async(url,init)=>{
    assert.equal(init?.method,"POST");
    const body=JSON.parse(String(init!.body));
    const system:string=body.messages[0].content,prompt:string=body.messages.at(-1).content;
    const call:Wire={system,prompt,probe:prompt==='返回 {"ok":true}',model:body.model,
      headers:new Headers(init!.headers),endpoint:String(url)};
    calls.push(call);
    const result=await answer(call);
    if(result instanceof Response)return result;
    return Response.json(chat(JSON.stringify(call.probe?{ok:true}:result),{prompt_tokens:7,completion_tokens:3}));
  });
  return {...env,calls,probes:()=>calls.filter(c=>c.probe),jobs:()=>calls.filter(c=>!c.probe)};
}
