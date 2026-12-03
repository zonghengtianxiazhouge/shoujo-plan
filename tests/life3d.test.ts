import test from "node:test";
import assert from "node:assert/strict";
import {bindings,shotFor,familyOf} from "../src/life3d/catalog.ts";
import {compose,period,sample,transfer} from "../src/life3d/routine.ts";
import {along,Playback,type Frame} from "../src/life3d/playback.ts";
import {main,previewPose} from "../src/life3d/preview.ts";
import {clips,places,config,moment,coverage} from "../tools/life3d/coverage.ts";

test("正式小镇各行动、两段选购、继承设施、入口和全部有向路段，都有尺度与可用动作",()=>{
  assert.deepEqual(Object.keys(bindings).sort(),Object.keys(config.actions).sort());
  assert.deepEqual(Object.keys(places).sort(),Object.keys(config.places).sort());
  assert.equal(new Set(Object.values(places).map(p=>p.file)).size,17);
  for(const [id,p] of Object.entries(places)){
    const a=main[id]!;
    assert.ok(p.anchors[a]&&clips[previewPose(id,a)],id);
    for(const [,a] of Object.entries(p.anchors)){
      assert.ok([a.yaw,a.fov,...a.position,...a.target,...a.camera].every(Number.isFinite));
      if(a.path)for(let k=1;k<a.path.length;k++){
        const [x,,z]=a.path[k]!, [u,,v]=a.path[k-1]!;
        assert.ok(Math.hypot(x-u,z-v)>.01);
      }
    }
  }
  for(const item of coverage()){
    assert.ok(item.cases.length);
    for(const row of item.cases)assert.notEqual(row.status,"验证失败",item.id+" "+row.from+"/"+row.anchor);
  }
  assert.equal(shotFor(moment("unknown","room")).generic,"通用站姿");
  const lane=places.street!.anchors.walkway!;
  assert.deepEqual(along(lane,0,false).position,lane.path![0]);
  const end=along(lane,0,true).position;
  assert.ok(end.every((x,i)=>Math.abs(x-lane.path!.at(-1)![i]!)<.001));
});

test("进入、打断、恢复、读档和加速只播放当前行动，不积压过时动作",()=>{
  const p=new Playback(clips,places);
  function send(id:string,time:number,rate=1,paused=false,progress=0,segmentStart=0){
    const base=moment(id,"room",progress);
    const town={...base,action:{...base.action!,segmentStart}};
    const v:Frame={town,shot:shotFor(town),time,rate,paused,weather:"dry"};
    p.update(v);
  }
  send("prepare",0);assert.equal(p.advance(1).clip,"write__alt_base");
  send("sleep",1000);assert.equal(p.advance(.2).clip,"rise");
  assert.equal(p.advance(1.5).clip,"lie_down");
  send("shower",1300);
  assert.ok(p.advance(.08).shot.private);
  send("read",1700);assert.equal(p.advance(.4).clip,"sit_down");
  send("read",1800,120);assert.equal(familyOf(p.advance(.1).clip),"read");
  send("drink",2900,120);assert.equal(p.advance(.4).clip,"drink");
  send("read",4700,120,false,.9,4600);
  assert.equal(p.advance(.1).elapsed,.2); // same serial resumes the interrupted page
  send("read",4700,120,true,.9,4600);assert.deepEqual(p.advance(1),p.advance(4));
  send("sleep",100,1);assert.equal(familyOf(p.advance(.1).clip),"sleep");
  p.reset();send("store-note",0);
  assert.equal(p.advance(.1).clip,"put");
  assert.ok(p.advance(6).clip.startsWith("put__"));
});

test("每种持续编排：两分钟，首分钟无重复，跨轮不连抽；步态沿路径保持整步",()=>{
  const combinations=new Set(coverage().flatMap(r=>r.cases.map(c=>c.sequence.join())));
  combinations.add("drink_sit");
  for(const list of combinations){
    const seq=list.split(","),base=seq[0]!,m=clips[base];
    if(!m)continue; // closed bathroom door
    assert.ok(m.loop||transfer(base));
    const orders=new Set<string>();
    for(let s=0;s<24;s++){
      const key=list+s;
      let last="";
      for(let round=0;round<3;round++){
        const plan=compose(clips,seq,key,round,s%2),seen=new Set<string>();
        if(!s)assert.deepEqual(compose(clips,seq,key,round),plan);
        orders.add(plan.map(b=>b.clip).join());
        let t=0;
        for(const b of plan){
          const c=clips[b.clip]!;
          assert.ok(seq.includes(familyOf(b.clip)));
          assert.equal(c.posture,m.posture);
          assert.equal(b.start,t);assert.ok(b.end>t);t=b.end;
          assert.notEqual(b.clip,last);last=b.clip;
          if(b.start<=60)assert.ok(!seen.has(b.clip),key+" "+b.clip+" at "+b.start);
          seen.add(b.clip);
          if(m.stride){
            assert.equal((b.end-b.start)%c.seconds,0);
            assert.ok(Math.abs(m.stride/m.seconds-c.stride/c.seconds)<1e-5);
          }
        }
        assert.equal(t,period);
        const sourceSeconds=[...seen].reduce((n,id)=>n+clips[id]!.seconds,0);
        assert.ok(sourceSeconds>60,key+" unique clip time "+sourceSeconds);
        if(seq.includes("read"))assert.ok(seen.has("read__turn")||seen.has("flip"));
        if(transfer(base))assert.equal(plan.filter(b=>b.clip===base).length,round?0:1);
      }
    }
    assert.ok(orders.size>=12,"抽取顺序缺少变化："+list);
  }
});

test("备课和速写逐笔累计，换页才擦掉，下一页内容不同；任意跳转可重建",()=>{
  for(const id of ["write","draw"]){
    const a=compose(clips,[id],"lead",0),b=compose(clips,[id],"lead",1);
    const marks=a.filter(x=>clips[x.clip]!.strokes).map(x=>x.clip);
    assert.equal(marks.length,4);
    assert.equal(new Set(a.map(x=>x.clip)).size,a.length);
    assert.deepEqual(sample(clips,a,119).ink,marks);
    assert.equal(b[0]!.clip,id+"__page");
    assert.deepEqual([...sample(clips,b,1).ink].sort(),marks.sort());
    assert.equal(sample(clips,b,b[0]!.end).ink.length,0);
    const next=sample(clips,b,119).ink;
    assert.equal(next.length,4);
    for(const name of next)assert.ok(name.startsWith(id+"__alt_"));
  }
});
