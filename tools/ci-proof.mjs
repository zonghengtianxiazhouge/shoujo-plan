// Reuse only the verified ready-PR scope for the identical merge tree.
// A missing/expired/inaccessible proof is never a green shortcut.
import {simulationLevel} from "./ci-scope.mjs";
import {execFileSync} from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

const sha = value => typeof value==="string" && /^[a-f0-9]{40}$/.test(value);
const id = value => /^[1-9]\d*$/.test(String(value));
export function normalMerge(parents, before, tree) {
  if (parents.length !== 2 || !parents.every(sha) || parents[0]===parents[1] || parents[0]!==before || !sha(tree)) return null;
  return {base:parents[0],head:parents[1],tree};
}
export function acceptedRun(run, merge, repositoryId) {
  return Boolean(merge && repositoryId && run.event==="pull_request" &&
    run.status==="completed" && run.conclusion==="success" &&
    run.head_sha===merge.head && String(run.head_repository?.id)===String(repositoryId) &&
    id(run.id) && id(run.run_attempt));
}
export function matchesProof(proof, merge, run) {
  return proof?.version===1 && proof?.ready===true && ["focused","tests","full"].includes(proof?.level) &&
    proof.base===merge.base && proof.head===merge.head && proof.tree===merge.tree &&
    proof.runId===String(run.id) && proof.attempt===String(run.run_attempt);
}

const git = (...args) => execFileSync("git",args,{encoding:"utf8"}).trim();
const headInfo = () => ({parents:git("rev-list","--parents","-n","1","HEAD").split(" ").slice(1),tree:git("rev-parse","HEAD^{tree}")});
const event = () => JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH,"utf8"));
const gh = (...args) => execFileSync("gh",args,{encoding:"utf8",timeout:30_000,maxBuffer:8*1024*1024});
const artifactName = attempt => "simulation-verified-attempt-"+attempt;
// A queued PR run can check out a newer merge than event.base.sha.
// Scope and proof must describe the SAME checked-out tree, not a stale base.
export function checkedPullMerge(payload, env, read=git) {
  const pr=payload.pull_request, repo=env.GITHUB_REPOSITORY_ID;
  if(env.GITHUB_EVENT_NAME!=="pull_request" || !pr || !id(pr.number) ||
     env.GITHUB_REF!=="refs/pull/"+pr.number+"/merge" || !id(repo) ||
     String(pr.base?.repo?.id)!==repo || String(pr.head?.repo?.id)!==repo ||
     !sha(env.GITHUB_SHA) || !sha(pr.head.sha))return null;
  try {
    const [checkout,...parents]=read("rev-list","--parents","-n","1","HEAD").split(" ");
    if(checkout!==env.GITHUB_SHA || parents.length!==2 || !parents.every(sha) ||
       parents[1]!==pr.head.sha || parents[0]===parents[1])return null;
    read("cat-file","-e",parents[0]+"^{commit}");
    const tree=read("rev-parse","HEAD^{tree}");
    if(!sha(tree))return null;
    read("cat-file","-e",tree+"^{tree}");
    return {base:parents[0],head:parents[1],tree};
  }catch{return null;}
}
// This is checkout provenance, not a reusable Simulation acceptance proof.
export function windowsCheckout(payload, env, read=git) {
  const {GITHUB_SHA:checkout,GITHUB_EVENT_NAME:event,GITHUB_RUN_ID:runId,GITHUB_RUN_ATTEMPT:attempt}=env;
  if(!sha(checkout)||!id(runId)||!id(attempt))throw Error("Invalid Windows run metadata");
  if(event==="pull_request"){
    const merge=checkedPullMerge(payload,env,read);
    if(!merge||payload.pull_request.draft!==false)throw Error("Expected a verified ready-PR merge checkout");
    return {event,checkout,...merge,pr:payload.pull_request.number,runId,attempt};
  }
  if(event!=="workflow_dispatch"||read("rev-parse","HEAD")!==checkout)throw Error("Unexpected Windows checkout");
  const tree=read("rev-parse","HEAD^{tree}");
  if(!sha(tree))throw Error("Missing checkout tree");
  return {event,checkout,tree,runId,attempt};
}
// A focused result must never be used for a broader change, even on the same tree.
function eligibleLevel(level,merge) {
  if(level!=="focused")return level==="tests"||level==="full";
  const files=execFileSync("git",["diff","--no-renames","--name-only","-z",merge.base,"HEAD","--"],
    {encoding:"utf8",maxBuffer:16*1024*1024});
  return simulationLevel(files.split("\0"),"pull_request",false)==="focused";
}
function writeProof(dest, level) {
  const payload=event();
  const merge=checkedPullMerge(payload,process.env);
  if(!merge || payload.pull_request.draft!==false || !eligibleLevel(level,merge) ||
     !id(process.env.GITHUB_RUN_ID)||!id(process.env.GITHUB_RUN_ATTEMPT)) return;
  fs.writeFileSync(dest, JSON.stringify({version:1,ready:true,level,...merge,runId:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT})+"\n");
}
function reuse() {
  if(process.env.GITHUB_EVENT_NAME!=="push"||git("rev-parse","HEAD")!==process.env.GITHUB_SHA)return false;
  const {parents,tree}=headInfo();
  const merge=normalMerge(parents,event().before,tree);
  if (!merge) return false;
  const repo=process.env.GITHUB_REPOSITORY;
  const repositoryId=process.env.GITHUB_REPOSITORY_ID;
  const runs=JSON.parse(gh("api","-X","GET","repos/"+repo+"/actions/workflows/ci.yml/runs","-f","head_sha="+merge.head,"-f","event=pull_request","-f","status=success","-f","per_page=20")).workflow_runs;
  for (const run of runs.filter(r=>acceptedRun(r,merge,repositoryId))) {
    const directory=fs.mkdtempSync(path.join(os.tmpdir(),"shoujo-ci-proof-"));
    try {
      gh("run","download",String(run.id),"--repo",repo,"--name",artifactName(run.run_attempt),"--dir",directory);
      const proof=JSON.parse(fs.readFileSync(path.join(directory,"simulation-proof.json"),"utf8"));
      if (matchesProof(proof,merge,run)&&eligibleLevel(proof.level,merge)) {
        console.log("Same merge tree; reused "+proof.level+" checks from ready PR run "+run.id);
        return true;
      }
    } catch { /* missing or invalid proof: keep looking */ }
    finally { fs.rmSync(directory,{recursive:true,force:true}); }
  }
  return false;
}
if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  if (process.argv[2]==="base") console.log(checkedPullMerge(event(),process.env)?.base??"");
  else if (process.argv[2]==="windows") {
    const provenance=windowsCheckout(event(),process.env);
    const dest=process.argv[3];
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest,JSON.stringify(provenance,null,2)+"\n");
    console.log(provenance);
  }
  else if (process.argv[2]==="stamp") writeProof(process.argv[3],process.argv[4]);
  else if (process.argv[2]==="reuse") {
    let reused=false;
    try { reused=reuse(); } catch(e) { console.log("No reusable result: "+e.message.split("\n")[0]); }
    fs.appendFileSync(process.env.GITHUB_OUTPUT,"reused="+reused+"\n");
    if (reused && process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,"Simulation checks: **reused exact tested ready-PR tree**\n");
  } else throw new Error("Expected base, windows, stamp or reuse");
}
