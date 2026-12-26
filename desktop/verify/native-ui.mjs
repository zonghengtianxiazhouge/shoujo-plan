import {randomUUID} from "node:crypto";
import {readFile} from "node:fs/promises";
import {join,basename} from "node:path";
import assert from "node:assert/strict";
import {ps,windowModeHelper} from "./process.mjs";
import {desktopRendererEvidence} from "../test/native-renderer-diagnostic.mjs";

export async function activateGameLoad(p){
  // This 1px clipped input is the product's actual keyboard-accessible load
  // control. The same settings page also has a wallpaper file label.
  const input=p.locator("input#load-file[type=file]");
  const label=p.locator("label.settings-file").filter({has:input});
  assert.equal(await label.count(),1);assert.equal((await label.innerText()).trim(),await p.locator("#wind-frame").count()?"选择存档文件":"读取存档");
  assert.ok(await label.isVisible()&&await input.isEnabled());
  await input.focus();assert.ok(await input.evaluate(el=>el===document.activeElement));
  await input.press("Enter",{noWaitAfter:true,timeout:12_000});
}
export async function ownedDialog(app,kind,path,click){
  const before=await desktopRendererEvidence(app.page,{probeIpc:true});
  const name=kind+"-"+randomUUID().slice(0,8),dir=app.options?.out;
  const stem=dir?join(dir,"native-"+name):"";
  try{
    // A synchronous native shell dialog can suspend the renderer/automation action.
    // Observe BOTH tasks; don't discard the native failure if the JS click times out.
    const [helper,action]=await Promise.allSettled([ps("dialog.ps1",[app.cp.pid,kind,path,stem],36_000),Promise.resolve().then(kind==="open"?()=>activateGameLoad(app.page):click)]);
    if(helper.status==="rejected"||action.status==="rejected"){
      const e=helper.status==="rejected"?helper.reason:action.reason;
      e.nativeDiagnostic={...e.nativeDiagnostic,helper:helper.status,rendererAction:action.status,
        ...(action.status==="rejected"?{rendererActionError:String(action.reason?.message??"action error").split("\n").slice(0,2).join(" ").slice(0,230)}:{})};
      throw e;
    }
    return kind==="saveprobe"?JSON.parse(helper.value):helper.value;
  }catch(e){
    e.nativeDiagnostic={...e.nativeDiagnostic,operation:kind,before,after:await desktopRendererEvidence(app.page)};
    if(stem)try{e.nativeDiagnostic.helperStages=(await readFile(stem+"-stages.txt","utf8")).trim().split(/\r?\n/).slice(-28);}catch{}
    if(stem)try{
      const file=stem+"-renderer.png";await app.page.screenshot({path:file,timeout:3000,mask:[app.page.locator('input,textarea')]});
      e.nativeDiagnostic.maskedRendererScreenshot=basename(file);
    }catch{}
    throw e;
  }
}
export async function windowTransitions(app,runHelper=windowModeHelper()){
  const run=async op=>JSON.parse(await runHelper("window-modes.ps1",[app.cp.pid,op],16_000));
  const checks={},attempts=[];let operation,started;
  const step=async(name,fn)=>{
    operation=name;started=performance.now();
    const attempt={operation};attempts.push(attempt);
    try{const value=await fn();if(value?.matched!==undefined)attempt.state=value;return value;}
    finally{attempt.elapsedMs=Math.round(performance.now()-started);}
  };
  const probe=(name,op)=>step(name+":"+op,()=>run(op));
  try{
    checks.normal=await probe("normalize","window");checks.maximized=await probe("maximize","max");checks.restored=await probe("restore","window");
    assert.ok(checks.normal.matched&&checks.maximized.matched&&checks.restored.matched,"OS maximize/restore did not match the real window");
    await step("focus-window",()=>app.page.bringToFront());
    await step("F11",()=>app.page.keyboard.press("F11"));checks.fullscreen=await probe("fullscreen","wait-full");
    if(!checks.fullscreen.matched)checks.fullscreen=await probe("fullscreen-key-fallback","key-full");
    assert.ok(checks.fullscreen.matched,"Product F11 accelerator did not produce an owned fullscreen window");
    await step("Escape",()=>app.page.keyboard.press("Escape"));checks.exited=await probe("exit-fullscreen","wait-window");
    if(!checks.exited.matched)checks.exited=await probe("exit-key-fallback","key-exit");
    assert.ok(checks.exited.matched,"Escape did not restore the owned game window");
    return {method:"OS window manager maximize/restore; game F11/Escape; HWND style and monitor bounds",checks,attempts};
  }catch(e){
    e.nativeDiagnostic={...e.nativeDiagnostic,checks,attempts,operation,operationElapsedMs:Math.round(performance.now()-started),helperTimedOut:e.timedOut===true};
    throw e;
  }finally{
    // No repeated probe if initial normalization never returned or already restored.
    if(checks.normal&&!checks.exited?.matched){
      await app.page.keyboard.press("Escape").catch(()=>{});await run("window").catch(()=>{});
    }
    runHelper.close?.();
  }
}
