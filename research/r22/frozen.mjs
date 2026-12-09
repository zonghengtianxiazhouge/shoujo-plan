import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const pin = "656825124791fe4ecd4170e2d78a6623569e6752";
export const original = "738017cf679fdd5f4981699afda38522db490b87";
export const oral = "9d3f335f2d1cf739180f85a9f58d51cd8effdca5";
export const git = (...args) => execFileSync("git",args,{encoding:"utf8",maxBuffer:16*1024*1024});
export const lines = s => s.trim().split("\n").filter(Boolean).map(l=>JSON.parse(l));
export const fromGit = (ref,path) => lines(git("show",`${ref}:${path}`));

// Use immutable blobs, not somebody else's active checkout or a merge of #57.
export function freeze() {
  const root=mkdtempSync(join(tmpdir(),"shoujo-r22-"));
  const archive=join(root,"source.tar");
  const close=()=>rmSync(root,{recursive:true,force:true});
  try {
    git("archive","-o",archive,pin,"src","package.json","research/r21/fixtures.mjs","research/r2/spoken-v01.mjs");
    execFileSync("tar",["-xf",archive,"-C",root]);
    return {load:path=>import(pathToFileURL(join(root,path)).href),close};
  } catch(e) { close(); throw e; }
}
