import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { build } from "esbuild";
import { chromium } from "playwright-core";

const dir = new URL("../../dist/r-integrated/", import.meta.url);
await mkdir(dir, { recursive:true });
await build({ stdin:{ resolveDir:process.cwd(), contents:`
  import { openTownCache } from "./src/adapters/town-cache.ts";
  import { commitRSeries, registerRSeriesReceipts } from "./src/adapters/r-series-commit.ts";
  import { officialTown } from "./src/app/town-session.ts";
  import { readRuntimeCache, writeRuntimeCache } from "./src/storage/schemas.ts";
  const town = officialTown();
  registerRSeriesReceipts(town.registry);
  town.registry.registerBehavior({id:"test.effect",run(ctx, value){ctx.note("test.appointment",value);}});
  const start = town.start(19);
  const id = "life-00000000000000000000000000000002";
  const otherId = "life-00000000000000000000000000000003";
  const ticket = {identity:{branchId:id,actorId:"lead",sourceId:"root-1",effect:"outbound"},
    attemptId:"initial",expiresAt:start.nowMs+1,basedOn:{virtualTime:start.nowMs,journalCursor:start.historySize}};
  window.work = (async ()=>{
    const store = await openTownCache("candidate-r-series-cas");
    return {
      seed:()=>store.write(writeRuntimeCache({checkpointWallMs:0,snapshot:start.snapshot(),timeline:{id,parent:null,forkAt:null}})),
      replace(sibling) {
        return store.write(writeRuntimeCache({checkpointWallMs:2,snapshot:town.start(20).snapshot(),
          timeline:{id:sibling?otherId:id,parent:null,forkAt:null}}));
      },
      async run(place,attemptId) {
        try {
          const done = await commitRSeries(store,town.restore,{...ticket,attemptId},{place},1,(staged,command)=>{
            staged.runBehavior("test.effect",command);
            return {text:"好，我有空就去。"};
          });
          if(done.status==="committed"||done.status==="replayed")document.body.textContent=done.receipt.result.text;
          return done.status;
        } catch(error) { return error.constructor.name; }
      },
      counts() {
        const records = readRuntimeCache(store.read()).snapshot.journal;
        return ["test.appointment","r-series.committed"].map(id=>records.filter(e=>e.id===id).length);
      }
    };
  })();` }, bundle:true, outfile:new URL("commit-fixture.js",dir).pathname.replace(/^\/(?=[A-Za-z]:)/u,"") });
const fixture = new URL("commit-fixture.html",dir);
await writeFile(fixture,'<!doctype html><meta charset="utf-8"><body><script src="commit-fixture.js"></script>');
const executablePath = process.env.BROWSER_EXECUTABLE;
const browser = await chromium.launch(executablePath ? { executablePath } : {});
try {
  const context = await browser.newContext({ offline:true });
  const open = async () => {
    const page = await context.newPage();
    await page.goto(fixture.href);
    await page.evaluate(async () => { await window.work; });
    return page;
  };
  const a = await open();
  await a.evaluate(async () => (await window.work).seed());
  const b = await open();
  const [local, other] = await Promise.all([
    a.evaluate(async () => {
      const work = await window.work;
      return Promise.all([work.run("library","A1"),work.run("library","A2")]);
    }),
    b.evaluate(async () => (await window.work).run("bookstore","B")),
  ]);
  assert.deepEqual([...local,other].sort(),["TownCacheConflict","TownCacheConflict","committed"]);
  const winner = local.includes("committed") ? a : b;
  const loser = winner === a ? b : a;
  assert.match(await winner.locator("body").innerText(), /有空就去/u);
  assert.equal(await loser.locator("body").innerText(), "");
  await winner.close(); // Only the persisted checkpoint remains authoritative.
  const restart = await open();
  assert.deepEqual(await restart.evaluate(async () => (await window.work).counts()),[1,1]);
  assert.equal(await restart.evaluate(async (place) => (await window.work).run(place,"retry"),
    winner === a ? "library" : "bookstore"),"replayed");
  assert.equal(await restart.evaluate(async (place) => (await window.work).run(place,"conflict"),
    winner === a ? "bookstore" : "library"),"idempotency_conflict");
  const place = winner === a ? "library" : "bookstore";
  for (const [sibling, outcome] of [[true,"wrong_branch"],[false,"stale"]]) {
    const stale = sibling ? restart : await open();
    if (!sibling) {
      await stale.evaluate(async () => (await window.work).seed());
      assert.equal(await stale.evaluate(async (place) => (await window.work).run(place,"fresh"),place),"committed");
    }
    const writer = await open();
    await writer.evaluate(async (sibling) => (await window.work).replace(sibling),sibling);
    const current = await open();
    assert.deepEqual(await current.evaluate(async () => (await window.work).counts()),[0,0]);
    await stale.evaluate(() => { document.body.textContent=""; });
    assert.equal(await stale.evaluate(async (place) => (await window.work).run(place,"stale-retry"),place),outcome);
    assert.equal(await stale.locator("body").innerText(), "");
    const reopened = await open();
    assert.deepEqual(await reopened.evaluate(async () => (await window.work).counts()),[0,0]);
  }
  console.log(JSON.stringify({ cache:"IndexedDB", requests:3, commits:1, staleWrites:2, restoredReceipts:1,
    restoredAppointments:1, losingTabDisplayed:"", replacedCheckpointReplays:{ sibling:"wrong_branch", sameId:"stale",
      appointments:0, receipts:0, newText:"" }, networkModelRequests:0 }));
} finally {
  await browser.close();
}
