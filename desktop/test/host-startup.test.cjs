'use strict';
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {readFile,readdir,mkdir,writeFile}=require("node:fs/promises");
const {join}=require("node:path");
const {startupJournal,startupNotice}=require("../host-startup.cjs");
const scratch=async()=> (await import("../storage.mjs")).temporary("startup-proof-");
const parse=s=>s.trim().split("\n").map(row=>JSON.parse(row));

test("two launches keep separate bounded diagnostic streams; only enumerated fields survive",async()=>{
  await using dir=await scratch();
  const make=()=>startupJournal(()=>dir.path,{tempRoot:null});
  const a=make(),b=make(),privatePath=join(dir.path,"sample-private.json");
  assert.notEqual(a.id,b.id);assert.notEqual(a.name,b.name);
  a.write("main-enter","packaged");
  b.write("main-enter","dev");
  a.write(privatePath,"shell");
  a.write("main-frame-load-failed","https://private.example/api?key=fixture",-6);
  const statuses=[-1073741819,0xc0000005,0xffffffff,-2147483649,4294967296,1.5];
  for(const n of statuses)a.write("renderer-gone","crashed",n);
  for(let i=0;i<80;i++)a.write("window-shown");
  const load=async log=>{
    const body=await readFile(join(dir.path,"startup-logs",log.name),"utf8");
    assert.doesNotMatch(body,/private|fixture|https|userData/i);assert.ok(!body.includes(dir.path));
    const rows=parse(body);
    for(const row of rows){
      assert.equal(row.v,1);assert.equal(row.id,log.id);
      assert.ok(row.ms>=0&&Number.isFinite(Date.parse(row.at)));
    }
    return rows;
  };
  const rows=await load(a);
  assert.equal(rows.length,64);assert.equal(rows[0].tag,"packaged");
  assert.deepEqual([rows[1].tag,rows[1].code],[undefined,-6]);
  assert.deepEqual(rows.slice(2,8).map(row=>row.code),[...statuses.slice(0,3),undefined,undefined,undefined]);
  assert.deepEqual((await load(b)).map(row=>row.tag),["dev"]);
  for(const [stage,expected] of [["shell","G0-S07"],["deadline","G0-S12"],["recovery","G0-S13"],[privatePath,"G0-S00"]]){
    const {text}=startupNotice(stage,a);
    for(const value of [expected,a.id,a.name])assert.ok(text.includes(value));
    if(stage==="shell")assert.match(text,/完整解压游戏 ZIP/);
    assert.ok(!text.includes(privatePath));
  }
});

test("rotation removes only attributable logs from older sessions",async()=>{
  await using dir=await scratch();
  const root=join(dir.path,"startup-logs");
  await mkdir(root);
  const marker="startup-user.jsonl";
  const names=Array.from({length:26},(_,i)=>"startup-"+(1000000000000+i)+"-00000000-0000-0000-0000-000000000000.jsonl");
  await Promise.all([...names,marker].map(name=>writeFile(join(root,name),"kept")));
  const log=startupJournal(()=>dir.path,{tempRoot:null});
  assert.deepEqual((await readdir(root)).sort(),[...names.slice(3),marker,log.name].sort());
});

test("an unavailable profile falls back to a local log, then sanitized stderr, without replacing anything",async()=>{
  await using dir=await scratch();
  const blocked=join(dir.path,"private-block");
  await writeFile(blocked,"keep");
  let output="";
  const stderr={write:line=>{output+=line;}};
  for(const profile of [()=>blocked,()=>{throw Error("private profile");}]){
    const log=startupJournal(profile,{tempRoot:dir.path,stderr});
    log.write("lock-acquired");
    const [row]=parse(await readFile(join(dir.path,"ShoujoStartup",log.name),"utf8"));
    assert.equal(row.step,"lock-acquired");
  }
  assert.equal(output,"");
  startupJournal(()=>blocked,{tempRoot:blocked,stderr}).write("startup-failed","pre-ready");
  assert.equal(parse(output)[0].step,"startup-failed");
  assert.doesNotMatch(output,/private/);
  assert.equal(await readFile(blocked,"utf8"),"keep");
});

test("a helper's successful status cannot replace native frame, duration and exit evidence",async()=>{
  const {verifiedLaunch}=await import("../verify/ordinary-launch.mjs");
  const good={content:true,responsiveAfter:true,timedOut:false},blank={...good,content:false};
  const exited={exited:true,exitCode:0};
  const proof={status:"pass",phase:"complete",launchMethod:"Windows ShellExecuteEx open verb, no arguments",
    ordinaryGraphics:true,cwdDifferent:true,unicodeSpacePath:true,openedWindow:true,closeDelivered:true,
    startupError:null,screenshot:"game.png",contentEvidence:{captured:true,content:true},
    holdObservedMs:10_001,captures:[blank,good,good],exits:{launcher:exited,owner:exited},processes:[exited],forcedCleanupCount:0};
  assert.equal(verifiedLaunch(proof,10).verifiedSamples,2);
  for(const invalid of [{holdObservedMs:9999},{captures:[good,blank,good]},{captures:[good,{...good,responsiveAfter:false}]},
    {contentEvidence:null},{screenshot:null},{closeDelivered:false},{exits:{launcher:exited,owner:{...exited,exitCode:1}}},
    {processes:[{exited:false}]},{forcedCleanupCount:1}])assert.throws(()=>verifiedLaunch({...proof,...invalid},10));
});
