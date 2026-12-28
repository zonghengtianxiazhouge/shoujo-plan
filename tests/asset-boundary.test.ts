import assert from "node:assert/strict";
import test from "node:test";
import {fetchGameAsset,illustrationURL} from "../src/adapters/game-assets.ts";
import * as preview from "../tools/inspection-assets.ts";
import {replaceGlobal} from "./fixtures/model-wire.ts";

const image="content/cg/summer print.png",plan="life3d/plan.json";
test("游戏资源只走受限地址；同名页面元素不能覆盖画片，缺失、取消均不回退",async t=>{
  const seen:string[]=[];
  replaceGlobal(t,"location",new URL("shoujo://game/index.html"));
  replaceGlobal(t,"document",{getElementById:()=>assert.fail("游戏资源不能取自页面")});
  const controller=new AbortController();
  replaceGlobal(t,"fetch",async (url:string,init?:RequestInit)=>{
    seen.push(url);
    if(url==="./"+plan)return Response.json({id:"published"});
    if(url==="./life3d/wait.glb"){
      assert.equal(init?.signal,controller.signal);
      controller.abort();
      return new Response("too late");
    }
    return new Response(null,{status:404});
  });
  assert.equal(illustrationURL(image),"./content/cg/summer%20print.png");
  assert.equal(illustrationURL("diary-mio.png"),"./diary-mio.png");
  assert.deepEqual(await (await fetchGameAsset(plan)).json(),{id:"published"});
  await assert.rejects(fetchGameAsset("life3d/missing.glb"),/404/);
  await assert.rejects(fetchGameAsset("life3d/wait.glb",controller.signal),{name:"AbortError"});
  await assert.rejects(fetchGameAsset(plan,controller.signal),{name:"AbortError"});
  for(const bad of ["../content/item","life3d/../settings","content/%2e/a","life3d/a?draft","desktop/key"]){
    await assert.rejects(fetchGameAsset(bad),/资源编号/);
    assert.throws(()=>illustrationURL(bad),/资源编号/);
  }
  assert.deepEqual(seen,["./"+plan,"./life3d/missing.glb","./life3d/wait.glb"]);
});

test("独立检片页用自己的画片和模型字节；缺页不尝试磁盘或网络，取消时不解码",async t=>{
  const fragments=new Map([["life3d:plan.json",btoa('{"id":"local"}')],["content:"+image,btoa("plate")]]);
  const reads:string[]=[];
  replaceGlobal(t,"location",new URL("file:///inspect.html"));
  replaceGlobal(t,"fetch",()=>assert.fail("无外部资源请求"));
  replaceGlobal(t,"document",{getElementById:(name:string)=>{
    reads.push(name);
    return fragments.has(name)?{textContent:fragments.get(name)}:null;
  }});
  assert.deepEqual(await (await preview.fetchGameAsset(plan)).json(),{id:"local"});
  assert.equal(preview.illustrationURL(image),"data:image/png;base64,"+btoa("plate"));
  await assert.rejects(preview.fetchGameAsset("life3d/missing.glb"),/检片资料缺失/);
  await assert.rejects(preview.fetchGameAsset("life3d/../secret"),/资源编号/);
  await assert.rejects(preview.fetchGameAsset(plan,AbortSignal.abort()),{name:"AbortError"});
  assert.deepEqual(reads,["life3d:plan.json","content:"+image,"life3d:missing.glb"]);
});
