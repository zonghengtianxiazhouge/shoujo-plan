import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { playerRuntime } from "../src/player/runtime.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { readRuntimeCache, writeRuntimeCache } from "../src/storage/schemas.ts";

test("玩家世界不写补算字段；注入补算请求会阻止启动，正常继续也不追赶现实时间",async t=>{
  const network = t.mock.method(globalThis,"fetch",()=>{throw Error("不可补发");});
  const initial = officialTown().start(19,"aoniwa");
  initial.setRate("offline",30);
  for (const mode of ["model","program"] as const) {
    const offline = {mode,targetMs:initial.nowMs+DAY_MS};
    let raw=writeRuntimeCache({snapshot:initial.snapshot(),checkpointWallMs:10,offline});
    const payload = JSON.parse(raw);
    assert.equal(payload.data.offline,undefined);
    assert.equal(payload.data.snapshot.clock.offlineRateUnits,undefined);
    const {data}=payload;
    for(const changed of [
      {...data,offline},
      {...data,snapshot:{...data.snapshot,clock:{...data.snapshot.clock,offlineRateUnits:30000}}}
    ]){
      const damaged=JSON.stringify({...payload,data:changed});
      let writes=0;
      assert.throws(()=>playerRuntime(new Date(30*DAY_MS),()=>0,{read:()=>damaged,write:()=>{writes++;}},false,true));
      assert.equal(writes,0);
    }
    const store = {read:()=>raw,write:(s:string)=>{raw=s;}};
    for (const date of [30*DAY_MS,60*DAY_MS]) {
      const player = playerRuntime(new Date(date),()=>0,store,false,true);
      try {
        player.tick();
        await player.settled();
        assert.equal(player.observe().time,initial.nowMs);
        assert.equal(player.returnReview,undefined);
        assert.equal(player.busy,false);
        assert.equal(player.game!.journal().diaryEntries.length,0);
      } finally {player.close();}
      const decoded = readRuntimeCache(raw,true);
      assert.equal(decoded.offline,undefined);
      assert.equal(decoded.snapshot.clock.offlineRateUnits,0);
    }
  }
  assert.equal(network.mock.callCount(),0);
});
