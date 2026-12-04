import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
export const pin="68bccf0a19fbb942a8787ae5068b1187d2c3f6e5";
export const allowed={model:"gpt-6-luna",effort:"xhigh"};
export async function load(root){
  const r=resolve(root),git=(...a)=>execFileSync("git",["-c","safe.directory="+r.replaceAll("\\","/"),"-C",r,...a],
    {encoding:"utf8"}).trim();
  assert.equal(git("rev-parse","HEAD"),pin);assert.equal(git("status","--porcelain","--untracked-files=no","--","research/r2-final"),"");
  const use=n=>import(pathToFileURL(resolve(r,"research/r2-final",n+".mjs")).href);
  const [context,audit,{client},player]=await Promise.all(["context","audit","transport","player"].map(use));
  return {context,audit,client,player,b:await context.pinned(resolve(r,"../r26"),resolve(r,"../r25b"),resolve(r,"../r25-frozen-r24"),
    resolve(r,"../r25-reconstruction"))};
}
export const voice=Object.freeze({heard:true,canSeeSpeaker:false,canSharePlace:false,canExchangeObjects:false,canReceivePlayerImages:false});
