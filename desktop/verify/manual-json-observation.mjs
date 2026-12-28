import {mkdtemp,readFile,lstat} from "node:fs/promises";
import {join} from "node:path";
import {setTimeout as sleep} from "node:timers/promises";
import {readManualSave} from "../../src/storage/schemas.ts";
import {recordAction} from "../../tools/frontend-browser.mjs";
import {ownedDialog} from "./native-ui.mjs";
export async function exportedNative(app,tmp){
  const p=app.page;await recordAction(p,"save");
  return observeNativeExport(p,tmp,path=>ownedDialog(app,"save",path,()=>p.locator("#save-file").click()));
}
export async function observeNativeExport(p,tmp,save){
  // Each real export has a private empty folder. Preserve the product's own
  // suggested name instead of relying on WM_SETTEXT updating the shell's model.
  const dir=await mkdtemp(join(tmp,"native-save-")),suggestion="少女计划-朝仓澪存档.json",path=join(dir,suggestion);
  const inspect=async file=>{try{const f=await lstat(file);return {exists:true,bytes:f.size,regular:f.isFile()&&f.nlink===1};}
    catch(e){if(e.code==="ENOENT")return {exists:false};return {exists:null,error:e.code??e.name};}};
  const official=()=>Promise.race([p.evaluate(()=>{
    const s=document.querySelector("#settings-note")?.textContent?.trim()??"";
    return s.includes("已导出")?"saved":s.includes("已取消")?"cancelled":s.includes("未能")?"error":s?"other":"empty";
  }).catch(()=>"unavailable"),sleep(900).then(()=>"unavailable")]);
  let outcome,parseType=null;
  try{
    await save(path);
    const deadline=Date.now()+10_000;
    do{
      outcome=await inspect(path);
      if(outcome.error||(outcome.exists&&!outcome.regular))break;
      if(outcome.regular&&outcome.bytes>0){
        try{const v=await readFile(path,"utf8");readManualSave(v);return v;}
        catch(e){parseType=e.code??e.name;break;}
      }
      await sleep(160);
    }while(Date.now()<deadline);
    throw Error("The exact private native export did not yield a valid manual save");
  }catch(e){
    e.nativeDiagnostic={...e.nativeDiagnostic,expectedFile:outcome??await inspect(path),parseErrorType:parseType,
      possibleDoubleExtension:await inspect(path+".json"),rendererSaveStatus:await official()};
    throw e;
  }
}
