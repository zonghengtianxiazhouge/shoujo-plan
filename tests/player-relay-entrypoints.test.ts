import assert from "node:assert/strict";
import test from "node:test";
import { playerRelayOrigin } from "../src/adapters/player-relay.ts";
import { discoverProviderModels, providerCompletion } from "../src/adapters/provider-api.ts";

test("文字和3D启动器使用相同本机转发，未授权页面仍直连",async()=>{
  const config={protocol:"chat",baseURL:"https://api.deepseek.com"} as const;
  const orig=Object.getOwnPropertyDescriptor(globalThis,"location");
  try {
    for (const [href,forward] of [
      ["http://127.0.0.1:4176/town",true],["http://127.0.0.1:4176/life.html",true],
      ["http://127.0.0.1:4176/studio.html",false],["file:///tmp/life.html",false],["https://example.com/life.html",false],
    ] as const) {
      const location=new URL(href);
      Object.defineProperty(globalThis,"location",{value:location,configurable:true});
      assert.equal(playerRelayOrigin(),forward?location.origin:undefined);
      const calls:URL[]=[];
      const stub:typeof fetch=async (input,init)=>{
        calls.push(new URL(String(input)));
        return Response.json(init!.method==="GET"?{data:[{id:"deepseek-flash"}]}:
          {choices:[{finish_reason:"stop",message:{content:"ok"}}]});
      };
      assert.deepEqual(await discoverProviderModels(config,"",undefined,stub),["deepseek-flash"]);
      assert.equal((await providerCompletion(config,"deepseek-flash","","system","user",123,undefined,stub)).text,"ok");
      assert.deepEqual(calls.map(u=>forward?u.pathname:u.hostname),forward?["/model/provider","/model/provider"]:["api.deepseek.com","api.deepseek.com"]);
      if(forward) assert.deepEqual(calls.map(u=>u.searchParams.get("target")),
        ["https://api.deepseek.com/models","https://api.deepseek.com/chat/completions"]);
    }
  } finally {
    if (orig) Object.defineProperty(globalThis,"location",orig); else Reflect.deleteProperty(globalThis,"location");
  }
});
