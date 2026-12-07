// Usage (Node 24+). Keep fixtures outside the repository; always prepare them from the baseline.
// node tools/performance/runtime.mjs fixture /path/to/baseline /tmp/shoujo-ab
// node tools/performance/runtime.mjs measure /path/to/either-worktree /tmp/shoujo-ab
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, statSync, openSync, fsyncSync, closeSync } from 'node:fs';
import { join,resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const [mode, tree, dir] = process.argv.slice(2);
if (!['fixture','measure'].includes(mode)||!tree||!dir) throw Error('Usage: runtime.mjs fixture|measure WORKTREE FIXTURE_DIRECTORY');
const load = p=>import(pathToFileURL(resolve(tree,p)));
const {officialTown}=await load('src/app/town-session.ts');
const {readRuntimeCache,writeRuntimeCache}=await load('src/storage/schemas.ts');
const {playerRuntime}=await load('src/player/runtime.ts');
const DAY=86400000, seed=19, wallBase=1800000000000;
const digest=x=>createHash('sha256').update(x).digest('hex');
const f=d=>join(dir,'day-'+d+'.json');
const days=[7,14];
const game=officialTown();
if(mode==='fixture'){
  mkdirSync(dir,{recursive:true});
  for(const day of days){
    const e=game.start(seed,true), start=e.nowMs;e.setRate('online',120);e.setRate('offline',30);e.advanceVirtual(day*DAY);
    assert.equal(e.nowMs,start+day*DAY,'Do not mislabel an early ending as a mature fixture');
    writeFileSync(f(day),writeRuntimeCache({checkpointWallMs:wallBase,snapshot:e.snapshot(),timeline:{id:'life-'+('0'.repeat(32)),parent:null,forkAt:null},offline:{mode:'program'}}));
  }
}else{
  const e=game.start(seed,true);let t=performance.now();e.advanceVirtual(7*DAY);
  const result={version:1,node:process.version,seed,simulation7d:performance.now()-t,simulationSHA:digest(JSON.stringify(e.snapshot())),fixtures:[]};
  for(const day of days){
    let wall=wallBase, mono=0, value=readFileSync(f(day),'utf8'), ioMs=0, utf8Ms=0, writes=0;
    const file=join(dir,'checkpoint-'+process.pid+'.tmp');
    const store={read:()=>value,write(text){
      const ts=performance.now(), bytes=Buffer.from(text,'utf8');utf8Ms=performance.now()-ts;
      const fd=openSync(file,'w');
      try{writeFileSync(fd,bytes);fsyncSync(fd);} finally {closeSync(fd);}
      ioMs=performance.now()-ts; writes++; value=text;
    }};
    const world=playerRuntime(new Date(wall),()=>mono,store,false,true,undefined,()=>wall);
    assert.ok(!world.notice,world.notice);
    const seen=[],frames=[],whole=[],io=[],encode=[],materialized=[];
    assert.equal(writes,0,'unexpected checkpoint before cold measurement');
    const coldStart=performance.now();world.checkpoint(true);const firstCheckpoint=performance.now()-coldStart;assert.equal(writes,1);
    const openBook=performance.now();const book=world.notebook(), notebookStartupMs=performance.now()-openBook;
    for(let i=0;i<11;i++){
      mono+=5000;wall+=5000;world.tick();await world.settled();
      let ts=performance.now();
      const v=world.observe(),p=world.game.powers(),j=world.game.journal(),b=world.notebook();
      frames.push(performance.now()-ts);
      seen.push([v.paragraphs,v.town?.action?.id,p.rain,j.diaryEntries.length,b.history[0],v.time]);
      const before=writes;ts=performance.now();world.checkpoint(true);
      const ms=performance.now()-ts;assert.equal(writes,before+1,'real player progress write did not happen');
      // io includes materializing UTF-8, a real file write and fsync. Not the Electron IPC backend.
      whole.push(ms);io.push(ioMs);encode.push(ms-ioMs);materialized.push(ms-ioMs+utf8Ms);
    }
    const bytes=statSync(file).size, disk=readFileSync(file,'utf8');assert.equal(disk,value);
    assert.deepEqual(readRuntimeCache(disk),readRuntimeCache(value));
    // Actually leave and return: 48 minutes of wall time at the same offline rate = one virtual day.
    const from=world.observe().time;world.suspend();mono+=DAY/30;wall+=DAY/30;
    const ts=performance.now();await world.resume();await world.settled();const backMs=performance.now()-ts;
    const through=world.observe().time;assert.equal(through-from,DAY,'offline path stopped early');
    world.checkpoint(true);const after=readFileSync(file,'utf8');assert.equal(after,value);
    const back=readRuntimeCache(after);
    result.fixtures.push({day,notebookStartupMs,notebookSHA:digest(JSON.stringify(book)),initialSHA:digest(readFileSync(f(day))),observeDataSHA:digest(JSON.stringify(seen)),
      checkpointSHA:digest(disk),bytes,history:readRuntimeCache(disk).snapshot.journal.length,firstCheckpoint,
      checkpointMs:whole.slice(1),encodingMs:encode.slice(1),materializedUtf8Ms:materialized.slice(1),utf8WriteFsyncMs:io.slice(1),observationDataMs:frames,
      returnOneDayMs:backMs,returnHistory:back.snapshot.journal.length,returnStateSHA:digest(JSON.stringify(back.snapshot)),returnNow:through});
    world.close();
  }
  console.log(JSON.stringify(result));
}
