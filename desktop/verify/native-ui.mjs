import {randomUUID} from "node:crypto";
import {join,basename} from "node:path";
import assert from "node:assert/strict";
import {ps} from "./process.mjs";
import {desktopRendererEvidence} from "../test/native-renderer-diagnostic.mjs";

export async function ownedDialog(app,kind,path,click){
  const before=await desktopRendererEvidence(app.page,{probeIpc:true});
  const name=kind+"-"+randomUUID().slice(0,8),dir=app.options?.out;
  const stem=dir?join(dir,"native-"+name):"";
  try{
    const [result]=await Promise.all([ps("dialog.ps1",[app.cp.pid,kind,path,stem],29_000),click()]);
    return kind==="saveprobe"?JSON.parse(result):result;
  }catch(e){
    e.nativeDiagnostic={...e.nativeDiagnostic,operation:kind,before,after:await desktopRendererEvidence(app.page)};
    if(stem)try{
      const file=stem+"-renderer.png";await app.page.screenshot({path:file,timeout:3000,mask:[app.page.locator('input,textarea')]});
      e.nativeDiagnostic.maskedRendererScreenshot=basename(file);
    }catch{}
    throw e;
  }
}
export async function windowTransitions(app){
  const probe=async op=>JSON.parse(await ps("window-modes.ps1",[app.cp.pid,op],16_000));
  const checks={};try{
    checks.normal=await probe("window");checks.maximized=await probe("max");checks.restored=await probe("window");
    assert.ok(checks.normal.matched&&checks.maximized.matched&&checks.restored.matched,"OS maximize/restore did not match the real window");
    await app.page.bringToFront();await app.page.keyboard.press("F11");checks.fullscreen=await probe("wait-full");
    if(!checks.fullscreen.matched)checks.fullscreen=await probe("key-full");
    assert.ok(checks.fullscreen.matched,"Product F11 accelerator did not produce an owned fullscreen window");
    await app.page.keyboard.press("Escape");checks.exited=await probe("wait-window");
    if(!checks.exited.matched)checks.exited=await probe("key-exit");
    assert.ok(checks.exited.matched,"Escape did not restore the owned game window");
    return {method:"OS window manager maximize/restore; game F11/Escape; HWND style and monitor bounds",checks};
  }catch(e){e.nativeDiagnostic={checks};throw e;}
  finally{await app.page.keyboard.press("Escape").catch(()=>{});await probe("window").catch(()=>{});}
}
