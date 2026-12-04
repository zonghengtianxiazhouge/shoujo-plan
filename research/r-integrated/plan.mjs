import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const read = (url) => JSON.parse(readFileSync(url,"utf8"));
const originals = new URL("../reference/r-series-plan-v1/",import.meta.url);
const amendment = new URL("../../docs/plans/r-series-2026-12-05/long-chat-amendment.json",import.meta.url);

export function executionPlan() {
  const backlog = read(new URL("backlog.json", originals));
  const acceptance = read(new URL("acceptance-cases.json", originals));
  const extra = read(amendment);
  const tasks = new Map(backlog.tasks.map(t=>[t.id,t]));
  const cases = new Map(acceptance.cases.map(c=>[c.id,c]));
  assert.equal(tasks.size,backlog.task_count);
  assert.equal(cases.size,acceptance.case_count);
  const completed = new Set();
  function visit(id, path) {
    assert.ok(tasks.has(id),`不存在的依赖任务：${id}`);
    assert.ok(!path.has(id),`任务循环依赖：${id}`);
    if(completed.has(id))return;
    for(const dep of tasks.get(id).depends_on) visit(dep,new Set([...path,id]));
    completed.add(id);
  }
  visit("R6-05",new Set());
  assert.equal(completed.size,tasks.size,"R6-05 的依赖未覆盖全部任务");
  for(const t of tasks.values()) {
    for(const ac of t.acceptance_ids) assert.ok(cases.get(ac)?.task_ids.includes(t.id),`${t.id} 的 ${ac} 无反向连接`);
  }
  for(const c of cases.values()) {
    for(const id of c.task_ids) assert.ok(tasks.get(id)?.acceptance_ids.includes(c.id),`${c.id} 的 ${id} 无反向连接`);
  }
  for(const [id, requirement] of Object.entries(extra.taskRequirements)) {
    assert.ok(tasks.has(id),`补充不应新开任务：${id}`);
    tasks.get(id).owner_addition = requirement;
  }
  for(const ac of extra.acceptanceAdditions) for(const id of ac.parents) {
    assert.ok(cases.has(id),`补充用例的原编号不存在：${id}`);
    (cases.get(id).owner_acceptance_additions ??= []).push(ac.id);
  }
  return { backlog, acceptance, ownerAcceptanceAdditions:extra.acceptanceAdditions, recentDialoguePolicy:extra.configuration };
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const plan=executionPlan();
  if(process.argv[2]) {
    const id=process.argv[2];
    const entry=plan.backlog.tasks.find(t=>t.id===id) ?? plan.acceptance.cases.find(c=>c.id===id)
      ?? plan.ownerAcceptanceAdditions.find(c=>c.id===id);
    assert.ok(entry,`未知任务或验收：${id}`);
    console.log(JSON.stringify(entry,null,2));
  } else {
    console.log(JSON.stringify({ tasks:plan.backlog.tasks.length, cases:plan.acceptance.cases.length,
      originalLinks:plan.backlog.tasks.reduce((n,t)=>n+t.acceptance_ids.length,0),
      ownerAdditions:plan.ownerAcceptanceAdditions.map(c=>c.id) },null,2));
  }
}
