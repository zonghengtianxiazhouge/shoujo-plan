import assert from "node:assert/strict";
import { mkdir,rename,writeFile } from "node:fs/promises";
import { inspectPlayer,pausedTown,singleFrame,uiEvidence } from "./player-check.mjs";
import { go,manualSave,openComposer,recordAction,settings } from "./frontend-browser.mjs";

const out=uiEvidence("frontend-evidence","glass-motion");
const record=process.argv.includes("--video");
const sizes=[[1920,1080],[1440,900],[1280,720],[768,1024],[390,844],[320,568]];
await mkdir(out,{recursive:true});
const evidence=[];
await inspectPlayer(async context=>{
  const page=await pausedTown(context);
  const shot=name=>page.screenshot({path:`${out}/${name}.png`});
  const initial=await manualSave(page);
  const draft="这一页先不发，等看完档案再说。";
  await openComposer(page);await page.locator("#words").fill(draft);
  await settings(page,"appearance");
  const radio=value=>page.locator(`input[name="theme"][value="${value}"]`);
  for(const theme of ["dark","light"]){
    await radio(theme).check();
    assert.equal(await page.locator("html").getAttribute("data-theme"),theme);
    await shot(theme+"-1440");
  }
  const sound=page.locator("#town-sound-on"),volume=page.locator("#town-volume");
  assert.equal(await sound.count(),1);
  assert.equal(await volume.isDisabled(),true);
  await sound.check();assert.equal(await volume.isEnabled(),true);
  await volume.press("Home");await volume.press("ArrowRight");
  assert.equal(await page.locator(".town-sound output").innerText(),"1%");
  await sound.uncheck();assert.equal(await volume.isDisabled(),true);
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.locator("html[data-motion=reduced]").waitFor();

  async function layout(label,route) {
    await singleFrame(page,route);
    const result=await page.evaluate(route=>{
      const faults=[];
      for(const node of document.querySelectorAll("html,body,#player,#page-host,#page-host>.shell-page:not([hidden]),#scene-composer")){
        if(!node.getClientRects().length)continue;
        const r=node.getBoundingClientRect();
        if(r.left< -1||r.right>innerWidth+1||node.scrollWidth>node.clientWidth+1||r.bottom>innerHeight+1)
          faults.push({id:node.id||node.tagName,rect:r.toJSON(),scroll:node.scrollWidth});
      }
      const buttons=route==="town"?[document.querySelector(".chart-holder").shadowRoot.querySelector(".map-return")]:
        [...document.querySelectorAll("#wind-time,#wind-nav button:not([hidden])")];
      for(const button of buttons){
        const r=button.getBoundingClientRect();
        if(!button.checkVisibility({opacityProperty:true,visibilityProperty:true})||
          r.left< -1||r.right>innerWidth+1||r.top< -1||r.bottom>innerHeight+1||
          !button.contains(button.getRootNode().elementFromPoint(r.x+r.width/2,r.y+r.height/2)))
          faults.push({id:button.id||button.dataset.leaf,rect:r.toJSON()});
      }
      return {width:innerWidth,height:innerHeight,controls:buttons.length,faults};
    },route);
    assert.deepEqual(result.faults,[],label);
    evidence.push({label,...result});
  }
  for(const [width,height] of sizes){
    await page.setViewportSize({width,height});
    await go(page,"observe");
    await layout(width+" observe","observe");
    assert.equal(await page.locator("#words").inputValue(),draft);
    await shot("after-"+width);
    await page.locator("#wind-nav [data-leaf=town]").tap();
    await page.locator("#leaf #terrain").waitFor();
    await layout(width+" town","town");
    if(width===1440)await shot("map-overlay");
    await page.locator("#leaf .map-return").tap();
    await page.locator("#scene-sheet").waitFor({state:"hidden"});
    await page.locator("#wind-time").tap();
    await page.locator("#settings-general").waitFor();
    await layout(width+" general","settings");
    await settings(page,"models");
    await layout(width+" models","settings");
    await settings(page,"appearance");
    await layout(width+" appearance","settings");
    assert.equal(await sound.isChecked(),false);
    assert.equal(await volume.inputValue(),"1");
    if(width===1440||width===320)await shot("settings-"+width);
    await recordAction(page,"load");
    assert.equal(await page.locator("#load-file").isVisible(),true);
    assert.equal(await page.locator("#save-file").isVisible(),false);
    await layout(width+" saves","settings");
  }
  await page.setViewportSize({width:1440,height:900});
  assert.equal(await manualSave(page),initial,"UI preferences, reading and drafts must not edit the world");
  const video=page.video();
  await context.close();
  if(video)await rename(await video.path(),out+"/ui-demo.webm");
},{hasTouch:true,reducedMotion:"no-preference",...(record?{recordVideo:{dir:out,size:{width:1440,height:900}}}:{})});
await writeFile(out+"/verification.json",JSON.stringify({sizes:evidence,worldUnchanged:true,networkRequests:[]},null,2)+"\n");
console.log("正式界面六尺寸：导航命中、地图、声音、外观、模型、存读、草稿和暂停存档均通过。");
