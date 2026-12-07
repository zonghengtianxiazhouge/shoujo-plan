// Node --expose-gc. Generate a real 90-day supported town trajectory, not 90 re-labelled copies of a day.
// node --expose-gc tools/performance/long-checkpoint.mjs build|measure WORKTREE OUTSIDE_FIXTURE_DIR
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync,writeFileSync,statSync } from 'node:fs';
import { join,resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const [mode,tree,out]=process.argv.slice(2),load=p=>import(pathToFileURL(resolve(tree,p)));
const {officialTown}=await load('src/app/town-session.ts'), {townAfterGoodEnd}=await load('tests/fixtures/town-save-cases.ts');
const {readRuntimeCache,writeRuntimeCache,writeLiveRuntimeCache}=await load('src/storage/schemas.ts');
const day=86400000,meta={checkpointWallMs:1800000000000,timeline:{id:'life-'+'c'.repeat(32),parent:null,forkAt:null},offline:{mode:'program'}};
const file=join(out,'formal-90.json'),def=officialTown(),digest=t=>createHash('sha256').update(t).digest('hex');
if(mode==='build'){
 const start=def.start(19).nowMs,w=townAfterGoodEnd(def);
 w.advanceVirtual(start+90*day-w.nowMs);assert.equal(w.nowMs-start,90*day);assert.equal(w.ended,false);
 writeFileSync(file,writeRuntimeCache({checkpointWallMs:meta.checkpointWallMs,snapshot:w.snapshot(),timeline:meta.timeline,offline:meta.offline}));
 console.log(JSON.stringify({day:90,actualDays:(w.nowMs-start)/day,entries:w.historySize,bytes:statSync(file).size,sha:digest(readFileSync(file))}));
}else if(mode==='measure'){
 assert.equal(typeof global.gc,'function','Use --expose-gc for repeatable retained-heap measurements');
 // Keep the loaded document out of the measured heap after restore.
 const restore=()=>def.restore(readRuntimeCache(readFileSync(file,'utf8')).snapshot);
 const w=restore(),heap=()=>{global.gc();global.gc();return process.memoryUsage().heapUsed;};
 const encode=()=>writeLiveRuntimeCache ? writeLiveRuntimeCache(w,meta) :
  writeRuntimeCache({checkpointWallMs:meta.checkpointWallMs,snapshot:w.snapshot(),timeline:meta.timeline,offline:meta.offline});
 const before=heap(), samples=[];let sum='';
 for(let i=0;i<6;i++){
   const t=performance.now();let text=encode();samples.push(performance.now()-t);
   // Consume the actual full cache, not the unmaterialized length of a JS rope.
   sum=digest(text);
   assert.equal(sum,digest(writeRuntimeCache({checkpointWallMs:meta.checkpointWallMs,snapshot:w.snapshot(),timeline:meta.timeline,offline:meta.offline})));
   text=undefined;
   if(i<5)w.advanceVirtual(60000);
 }
 const after=heap();console.log(JSON.stringify({version:1,mode:writeLiveRuntimeCache?'incremental':'baseline',day:90,bytes:statSync(file).size,
   entries:w.historySize,firstEncodingMs:samples[0],nextEncodingMs:samples.slice(1),heapBefore:before,heapAfter:after,
   retainedHeapDeltaBytes:after-before,finalSHA:sum,lastEntryAt:w.historyTail(1)[0].atMs}));
}else throw Error('Use build or measure');
