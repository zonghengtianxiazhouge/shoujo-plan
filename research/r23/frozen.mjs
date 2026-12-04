import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

export const source58="9e4b9567152324135b5c81ced9b0a29fef5fe249";
export const source57="656825124791fe4ecd4170e2d78a6623569e6752";
const git=(...args)=>execFileSync("git",args,{encoding:"utf8",maxBuffer:16*1024*1024});
export async function freeze() {
  const file="research/r22/";
  const parent=realpathSync(tmpdir());
  const root=mkdtempSync(join(parent,"shoujo-r23-control-"));
  const close=()=>{
    assert.equal(dirname(realpathSync(root)),parent,"冻结副本必须位于本机临时目录");
    rmSync(root,{recursive:true});
  };
  const load=path=>import(pathToFileURL(join(root,path)).href);
  try {
    const archive=join(root,"source.tar");
    assert.ok(git("show",source58+":"+file+"frozen.mjs").includes('const pin = "'+source57+'"'));
    git("archive","-o",archive,source57,"src","package.json","research/r21/fixtures.mjs","research/r2/spoken-v01.mjs");
    execFileSync("tar",["-xf",archive,"-C",root]);
    writeFileSync(join(root,"treatments.mjs"),git("show",source58+":"+file+"treatments.mjs"));
    return {load,close};
  } catch(e) {close();throw e;}
}
