import assert from 'node:assert/strict';
import { test } from 'node:test';
// The CLI lab is plain ESM and is not a dependency of either the core or the browser build.
// @ts-expect-error research JS is run directly by Node
import { scene, scenarios, retrieve } from '../research/p4/scenes.mjs';
// @ts-expect-error research JS is run directly by Node
import { context } from '../research/p4/run.mjs';
// @ts-expect-error research JS is run directly by Node
import { replay } from '../research/p4/replay.mjs';
test('when the same inspection is private, public or relayed, the role view uses only the corresponding claim',()=>{
  const get=(id:string)=>{const c=scenarios.find((x:{id:string})=>x.id===id);const s=scene(c);return {s,ctx:JSON.stringify(context(c,s,'D',[]))};};
  const privateReason=get('closure'),publicReason=get('cause'),relayed=get('hearsay');
  assert.deepEqual(privateReason.s.audit.causes,publicReason.s.audit.causes);
  assert.ok(privateReason.s.objective.includes('校舍安全检查。'));
  assert.doesNotMatch(privateReason.ctx,/安全检查|building-inspection|f-\d|o-\d/);
  assert.match(publicReason.ctx,/通知明说的因果/);
  assert.match(relayed.ctx,/听人转述/);assert.match(relayed.ctx,/小弦/);assert.doesNotMatch(relayed.ctx,/安全检查/);
  assert.deepEqual(relayed.s.turns,[]);assert.deepEqual(retrieve(relayed.s.turns,'书签'),[]);
  assert.equal(privateReason.s.settle('tell_reason'),'unavailable');
  assert.equal(privateReason.s.settle('tell_notice'),'sent');assert.equal(privateReason.s.settle('tell_notice'),'already');
});
test('the same 87 trials reconstruct the original requests and apply the recorded answers without a key or network',async()=>{
  assert.equal(await replay('research/p4/data/run-01'),87);
});
