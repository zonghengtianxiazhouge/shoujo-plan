import assert from "node:assert/strict";
import test from "node:test";
import { playerRelayOrigin } from "../src/adapters/player-relay.ts";
import { discoverProviderModels, providerCompletion } from "../src/adapters/provider-api.ts";

test("仅本机 3D 检片页转发列表和对话，其他页面不借用转发通道",async()=>{
  const config={protocol:"chat",baseURL:"https://api.deepseek.com"} as const;
  const orig=Object.getOwnPropertyDescriptor(globalThis,"location");
  try {
    for (const [href,forward] of [
      ["http://127.0.0.1:4176/life.html?meter",true],
      ["http://127.0.0.1:4176/studio.html",false],["http://127.0.0.1:4176/cast.html",false],
      ["file:///tmp/life.html",false],["https://example.com/life.html",false],
      ["http://example.com/life.html",false],["https://127.0.0.1:4176/life.html",false],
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
      const targets=["https://api.deepseek.com/models","https://api.deepseek.com/chat/completions"];
      assert.deepEqual(calls.map(u=>u.href),targets.map(target=>forward?
        location.origin+"/model/provider?"+new URLSearchParams({target}):target));
    }
    assert.equal(playerRelayOrigin(new URL("shoujo://game/index.html")),undefined);
  } finally {
    if (orig) Object.defineProperty(globalThis,"location",orig); else Reflect.deleteProperty(globalThis,"location");
  }
});
