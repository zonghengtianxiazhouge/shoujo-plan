import assert from 'node:assert/strict';
import test from 'node:test';
import {arms,cases,build,routeTurn,programSettlement} from './run.mjs';
import {parseIntent,validateExpression,interpretationPrompt} from './contracts.mjs';

test('all four arms use identical model instructions, static persona, user input and recent messages',()=>{
 for(const c of cases)for(const a of arms){
  const x=build(c.id,a), x0=build(c.id,'A');
  assert.equal(x.metrics.exactPrefixSha256,x0.metrics.exactPrefixSha256);
  assert.deepEqual(x.bundle.recent,x0.bundle.recent);
  assert.equal(JSON.parse(x.prompt.split('\n')[1]).player,c.user);
  assert.equal(x.metrics.future,0);
 }
});
test('14 independent paired worlds produce identical D prompts and role-only refs; deliberately unsafe C is distinguishable',()=>{
 for(const c of cases){
   const a=build(c.id,'D'), b=build(c.id,'D',{world:'alternate'});
   assert.equal(a.prompt,b.prompt,c.id);
   assert.deepEqual(a.metrics.exposed,[]);
   assert.deepEqual(a.metrics.requiredPresent,c.required);
   for(const m of a.bundle.memory) assert.match(m.ref,/^k-\d+$/);
 }
 const c=build('closed-why','C');
 assert.ok(c.metrics.exposed.includes('building-inspection'));
 assert.notEqual(c.prompt,build('closed-why','C',{world:'alternate'}).prompt);
});
test('links refer only to selected role observations and never state the hidden school closure cause',()=>{
 const c=build('teacher','D'), b=build('closed-why','D');
 assert.ok(c.bundle.knownLinks.length>0);
 const valid=new Set(c.bundle.memory.map(r=>r.ref));
 for(const {from,to} of c.bundle.knownLinks)assert.ok(valid.has(from)&&valid.has(to));
 assert.deepEqual(b.bundle.knownLinks,[]);
 assert.equal(b.bundle.scope,'停课通知没有说起因。');
});
test('retained prompt stays below cap by discarding optional memories, without truncating user',()=>{
 const full=build('teacher','D');
 const cut=build('teacher','D',{maxBytes:full.metrics.utf8Bytes-12});
 assert.ok(cut.bundle.memory.length<full.bundle.memory.length);
 assert.ok(cut.metrics.utf8Bytes<=full.metrics.utf8Bytes-12);
 assert.equal(JSON.parse(cut.prompt.split('\n')[1]).player,JSON.parse(full.prompt.split('\n')[1]).player);
 const refs=new Set(cut.bundle.memory.map(m=>m.ref));
 assert.ok(cut.bundle.knownLinks.every(e=>refs.has(e.from)&&refs.has(e.to)));
 assert.throws(()=>build('teacher','D',{maxBytes:10}),/exceeds budget/);
});
test('route: ordinary one call, explicit UI one after settlement, free-text ambiguous candidate two',()=>{
 assert.equal(routeTurn({source:'conversation'}).calls,1);
 const ui=routeTurn({source:'ui',action:'hello'});
 assert.equal(ui.calls,1);
 assert.equal(programSettlement(ui.intent).status,'accepted');
 assert.equal(routeTurn({source:'conversation',actionCandidate:true}).calls,2);
 assert.equal(programSettlement({kind:'opportunity',id:'demand'}).status,'declined');
 assert.equal(programSettlement({kind:'opportunity',id:'demand',actor:'friend'}),null);
 assert.equal(programSettlement({kind:'environment',id:'demand'}),null);
});
test('intent parser accepts only the closed enum and invalid guesses cannot change simulator state',()=>{
 assert.deepEqual(parseIntent('{"kind":"talk"}'),{kind:'talk'});
 assert.ok(interpretationPrompt('别停下').includes('别停下'));
 assert.equal(parseIntent('{"kind":"opportunity","id":"free-gift"}'),null);
 assert.equal(parseIntent('{"kind":"talk","tool":"changeTime"}'),null);
 assert.equal(parseIntent('not JSON'),null);
});
test('expression contract rejects unsupported citations, invented operations, malformed output and duplicate citations',()=>{
 const d=build('closed-why','D');
 const ref=d.bundle.memory[0].ref;
 assert.deepEqual(validateExpression(JSON.stringify({reply:'通知没说，我也不知道。',evidence:[ref]}),d.bundle)?.evidence,[ref]);
 for(const val of [{reply:'知道',evidence:['f-4']},{reply:'知道',evidence:[ref,ref]},{reply:'知道',evidence:[],action:'close-school'}])
  assert.equal(validateExpression(JSON.stringify(val),d.bundle),null);
 assert.equal(validateExpression('oops',d.bundle),null);
});
