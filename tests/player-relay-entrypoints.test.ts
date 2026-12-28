import test from "node:test";
import assert from "node:assert/strict";
import { playerRelayOrigin } from "../src/adapters/player-relay.ts";
import { discoverProviderModels,providerCompletion,providerPresets } from "../src/adapters/provider-api.ts";
import { chat,environment } from "./fixtures/model-wire.ts";

const page="http://127.0.0.1:4176/life.html";
test("仅 IPv4 回环上的独立检片文档有转发权限，不接受同名文件或路径前缀",()=>{
  assert.equal(playerRelayOrigin(new URL(page+"?inspect#camera")),new URL(page).origin);
  for(const invalid of [page+"/sub",page+"x",page.replace("life","other"),page.replace("127.0.0.1","localhost"),
    "shoujo://game/index.html","https://127.0.0.1/life.html","http://127.0.0.1.example/life.html",
    "https://example.test/life.html","file:///tmp/life.html"])
    assert.equal(playerRelayOrigin(new URL(invalid)),undefined,invalid);
});

for(const relay of [true,false])test(relay?"列表和对话转发只携带目标地址":"普通页面不会把请求送回同源网站",async t=>{
  const observed:URL[]=[];
  environment(t,async(url,init)=>{
    observed.push(new URL(String(url)));
    return Response.json(init?.method==="GET"?{data:[{id:"deepseek-flash"}]}:chat("听到了"));
  },undefined,relay?page+"?inspect":"https://elsewhere.test/life.html");
  const p=providerPresets.deepseek;
  const [model]=await discoverProviderModels(p,"fixture-key");
  assert.equal(model,"deepseek-flash");
  const reply=await providerCompletion(p,model,"fixture-key","仅据来话作答","你好",64);
  assert.equal(reply.text,"听到了");
  assert.equal(observed.length,2);
  for(const [i,url] of observed.entries()){
    const target="https://api.deepseek.com/"+(i?"chat/completions":"models");
    assert.doesNotMatch(url.href,/fixture-key/);
    if(!relay)assert.equal(url.href,target);
    else{
      assert.equal(url.origin,new URL(page).origin);
      assert.equal(url.pathname,"/model/provider");
      assert.deepEqual([...url.searchParams],[["target",target]]);
    }
  }
});
