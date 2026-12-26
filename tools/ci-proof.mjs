// Reuse only a successful ready-PR unit-test result for the identical merge tree.
// A missing/expired/inaccessible proof is never a green shortcut.
import {execFileSync} from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

const sha = value => typeof value==="string" && /^[a-f0-9]{40}$/.test(value);
const id = value => /^\d+$/.test(String(value));
export function normalMerge(parents, before, tree) {
  if (parents.length !== 2 || !parents.every(sha) || parents[0]!==before || !sha(tree)) return null;
  return {base:parents[0],head:parents[1],tree};
}
export function acceptedRun(run, merge, repositoryId) {
  return Boolean(merge && repositoryId && run.event==="pull_request" &&
    run.status==="completed" && run.conclusion==="success" &&
    run.head_sha===merge.head && String(run.head_repository?.id)===String(repositoryId) &&
    id(run.id) && id(run.run_attempt));
}
export function matchesProof(proof, merge, run) {
  return proof?.version===1 && proof?.ready===true && ["tests","full"].includes(proof?.level) &&
    proof.base===merge.base && proof.head===merge.head && proof.tree===merge.tree &&
    proof.runId===String(run.id) && proof.attempt===String(run.run_attempt);
}

const git = (...args) => execFileSync("git",args,{encoding:"utf8"}).trim();
const headInfo = () => ({parents:git("rev-list","--parents","-n","1","HEAD").split(" ").slice(1),tree:git("rev-parse","HEAD^{tree}")});
const event = () => JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH,"utf8"));
const gh = (...args) => execFileSync("gh",args,{encoding:"utf8",timeout:30_000,maxBuffer:8*1024*1024});
const artifactName = attempt => "simulation-verified-attempt-"+attempt;
function writeProof(dest, level) {
  const pr=event().pull_request;
  const {parents,tree}=headInfo();
  const merge=normalMerge(parents,pr?.base?.sha,tree);
  if (!merge || !pr || pr.draft || pr.head.sha!==merge.head || String(pr.head.repo?.id)!==process.env.GITHUB_REPOSITORY_ID ||
      !["tests","full"].includes(level)) return;
  fs.writeFileSync(dest, JSON.stringify({version:1,ready:true,level,...merge,runId:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT})+"\n");
}
function reuse() {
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
      if (matchesProof(proof,merge,run)) {
        console.log("Same tested merge tree; reused successful ready PR run "+run.id);
        return true;
      }
    } catch { /* older run, missing proof or mismatched tree: keep looking */ }
  }
  return false;
}
if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  if (process.argv[2]==="stamp") writeProof(process.argv[3],process.argv[4]);
  else if (process.argv[2]==="reuse") {
    let reused=false;
    try { reused=reuse(); } catch(e) { console.log("No reusable result: "+e.message.split("\n")[0]); }
    fs.appendFileSync(process.env.GITHUB_OUTPUT,"reused="+reused+"\n");
    if (reused && process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,"Simulation checks: **reused exact tested ready-PR tree**\n");
  } else throw new Error("Expected stamp or reuse");
}

