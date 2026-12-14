// The standard package never looks for an SDK or private art. Assemble only on explicit author builds.
import {mkdtemp,cp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
export async function attachElectronAuthor({root,app,stage,input,fixtures,sdk,archive}){
  const temp=await mkdtemp(join(tmpdir(),"shoujo-author-build-")),standalone=join(temp,"app");
  try{
    const args=fixtures?["--fixtures"]:["--input",input];
    if(sdk)args.push("--sdk",sdk);
    if(archive)args.push("--archive",archive);
    execFileSync(process.execPath,[join(root,"tools/presentation/stage-electron-author-preview.mjs"),...args,"--out",standalone],{stdio:"inherit"});
    const code=join(app,"g1-author");
    for(const name of ["renderer","main.cjs","cleanup.cjs","author-host.cjs","author-shaders.cjs","host-assets.cjs","package.json"])
      await cp(join(standalone,name),join(code,name),{recursive:true,errorOnExist:true,force:false});
    await cp(join(standalone,"assets"),join(stage,"g1-author-assets"),{recursive:true,errorOnExist:true,force:false});
  }finally{await rm(temp,{recursive:true,force:true});}
}
