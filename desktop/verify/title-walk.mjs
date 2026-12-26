import assert from "node:assert/strict";
import {checkpoint} from "../../tools/frontend-browser.mjs";
import {enterTestTown} from "../../tools/model-entry-fixture.mjs";

// Check actual movement and the saved bytes, not just the loading screen.
export async function walkTitle(p,{counts,shot}={}){
  const title=p.locator("#town-start:enabled"),walk=p.locator(".town-walk-link");
  await title.waitFor();
  const state=async()=>({
    progress:await checkpoint(p),
    tokens:await p.evaluate(()=>localStorage.getItem("shoujo.model.tokens.v1")),
    requests:counts&&{...counts},start:await title.innerText()
  });
  const before=await state();
  const url=await p.evaluate(()=>{
    const u=new URL(location.href),original=u.href;
    u.searchParams.set("meter","");history.replaceState(null,"",u.href);
    return original;
  });
  assert.equal(await walk.getAttribute("data-model-action"),null);
  await enterTestTown(p,{walk:true});
  await p.locator("#town-walk main canvas[data-frame]").waitFor({timeout:55_000});
  await p.keyboard.down("w");
  try{
    await p.waitForFunction(()=>{
      const canvas=document.querySelector("#town-walk > div").shadowRoot.querySelector("main canvas");
      return JSON.parse(canvas.dataset.frame).travelled>.35;
    });
  }finally{await p.keyboard.up("w");}
  if(shot)await shot("walk");
  await p.locator("#town-walk #back").click();
  await p.locator("#town-walk").waitFor({state:"detached"});
  await title.waitFor();
  assert.ok(await walk.evaluate(el=>document.activeElement===el));
  assert.equal(await p.locator("#page-heading,#life-canvas,.evening-page,.entry-sheet:visible").count(),0);
  assert.deepEqual(await state(),before);
  await p.evaluate(href=>history.replaceState(null,"",href),url);
}
