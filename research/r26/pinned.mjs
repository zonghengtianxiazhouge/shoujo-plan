import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";

export const commit="4bfb7da27ce8ed6472784d8c4b84d5fee546bc5c";
export async function frozen(r25b,r24,r25){
  const root=resolve(r25b);
  const git=(...args)=>execFileSync("git",["-c","safe.directory="+root.replaceAll("\\","/"),"-C",root,...args],{encoding:"utf8"}).trim();
  assert.equal(git("rev-parse","HEAD"),commit);
  assert.equal(git("status","--porcelain","--untracked-files=no"),"");
  const use=n=>import(pathToFileURL(resolve(root,"research/r25b",n+".mjs")).href);
  const [{pins},actor,service,audit,history,scenes,game]=await Promise.all(
    ["pins","actor","service","audit","history","scenes","game"].map(use));
  return {...await pins(r24,r25),actor,service,audit,history,scenes,game};
}
