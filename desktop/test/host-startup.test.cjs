'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {startupJournal,startupNotice} = require('../host-startup.cjs');

function temp(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'shoujo-startup-proof-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
test('startup logs are bounded, per-launch and never contain arbitrary errors or user paths',t=>{
  const root=temp(t),io={tempRoot:null,stderr:{write(){throw Error('do not fall back');}}};
  const a=startupJournal(()=>root,io),b=startupJournal(()=>root,io);
  assert.notEqual(a.id,b.id);assert.notEqual(a.name,b.name);
  a.write('main-enter','packaged');
  a.write('renderer-gone','crashed',-9);
  a.write('main-frame-load-failed','https://private.example/api/path?apiKey=fixture',-6);
  a.write('C:\\private\\payload','packaged');
  for(let i=0;i<100;i++)a.write('window-shown');
  const text=fs.readFileSync(path.join(root,'startup-logs',a.name),'utf8');
  assert.doesNotMatch(text,/private|payload|fixture|http|userData/i);
  assert.ok(!text.includes(root));
  const records=text.trim().split('\n').map(JSON.parse);
  assert.equal(records.length,64);
  assert.equal(records[0].tag,'packaged');
  assert.equal(records[1].code,-9);
  assert.equal(records[2].tag,undefined);
  assert.equal(records[2].code,-6);
  assert.ok(records.every(x=>x.id===a.id&&x.v===1));
  assert.match(startupNotice('shell',a).text,/G0-S07/);
  assert.match(startupNotice('shell',a).text,/完整解压游戏 ZIP/);
  assert.match(startupNotice('https://private.example',a).text,/G0-S00/);
});
test('startup logs fall back outside an unwritable configured location, or report a sanitized line to stderr',t=>{
  const root=temp(t),blocked=path.join(root,'not a directory');
  fs.writeFileSync(blocked,'keep');
  const a=startupJournal(()=>blocked,{tempRoot:root});
  a.write('lock-acquired');
  assert.match(fs.readFileSync(path.join(root,'ShoujoStartup',a.name),'utf8'),/lock-acquired/);
  let stderr='';
  const b=startupJournal(()=>blocked,{tempRoot:blocked,stderr:{write(s){stderr+=s;}}});
  b.write('startup-failed','pre-ready');
  assert.match(stderr,/startup-failed/);
  assert.ok(!stderr.includes(blocked));
  assert.equal(fs.readFileSync(blocked,'utf8'),'keep');
});
test('renderer exit diagnostics preserve signed and unsigned Windows status values only',t=>{
  const root=temp(t),log=startupJournal(()=>root,{tempRoot:null});
  for(const value of [-1073741819,0xc0000005,0xffffffff,-2147483649,4294967296,1.5])
    log.write('renderer-gone','crashed',value);
  const rows=fs.readFileSync(path.join(root,'startup-logs',log.name),'utf8').trim().split('\n').map(JSON.parse);
  assert.deepEqual(rows.map(r=>r.code),[-1073741819,0xc0000005,0xffffffff,undefined,undefined,undefined]);
});
