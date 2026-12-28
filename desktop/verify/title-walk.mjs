import assert from "node:assert/strict";
import {checkpoint} from "../../tools/frontend-browser.mjs";
import {enterTestTown} from "../../tools/model-entry-fixture.mjs";

// Title exploration is independent of any active timeline, model authorization
// or pending settings. Check it with both empty and already populated profiles.
export async function walkTitle(p,{counts,shot}={}){
  const title=p.locator("#town-start:enabled"),link=p.locator(".town-walk-link");
  const walk=p.locator("#town-walk"),canvas=walk.locator("main canvas[data-frame]");
  await title.waitFor();
  async function state(){
    return {
      start:await title.innerText(),ready:await title.getAttribute("data-ready"),
      progress:await checkpoint(p),
      tokens:await p.evaluate(()=>localStorage.getItem("shoujo.model.tokens.v1")),
      requests:counts&&{...counts}
    };
  }
  const original=await state();
  assert.equal(await link.getAttribute("data-model-action"),null);
  const url=p.url();
  await p.evaluate(()=>history.replaceState(null,"",location.pathname+"?meter"));
  try{
    await enterTestTown(p,{walk:true});
    await canvas.waitFor({timeout:55_000});
    const actor=await canvas.elementHandle();
    const start=await actor.evaluate(el=>JSON.parse(el.dataset.frame).travelled);
    assert.ok(Number.isFinite(start));
    await p.keyboard.down("w");
    try{
      await p.waitForFunction(({actor,start})=>JSON.parse(actor.dataset.frame).travelled>start+.35,{actor,start});
    }finally{await p.keyboard.up("w");}
    if(shot)await shot("walk");
    await walk.locator("#back").click();
    await walk.waitFor({state:"detached"});await title.waitFor();
    assert.ok(await link.evaluate(el=>document.activeElement===el));
    assert.equal(await p.locator("#page-heading,#life-canvas,.evening-page,.entry-sheet:visible").count(),0);
    assert.deepEqual(await state(),original);
  }finally{await p.evaluate(href=>history.replaceState(null,"",href),url);}
}
