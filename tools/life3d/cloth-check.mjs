import assert from "node:assert/strict";

// Measure the extra deformation before GPU skinning: bone motion on its own
// would leave all these numbers at zero.
export function checkClothing(m,clips,{uniform:[body,drape],pajamas}){
  const {position,normal,_mio_panel:panel}=body.geometry.attributes;
  const skirt=drape.children.find(o=>o.geometry.attributes._mio_panel.getX(0)===4);
  const hem=skirt.geometry.attributes.position,rest=hem.array.slice();
  const base=position.array.slice(),normals=normal.array.slice();
  const {stride,seconds,posture}=clips.jog__drive,dt=1/60;
  const frame=(t,step,cut=false,enabled=true)=>{
    m.root.position.z=t*stride/seconds;
    m.pose("jog__drive",t,step,cut);
    m.drape.apply(step,t,posture,.046,"jog__drive",cut);
    m.clothing.update(step,t,posture,.046,cut,enabled);
  };
  const peaks={knit:0,sleeve:0,wing:0,tail:0,skirt:0};
  let knot=0,belt=0;
  for(let j=0;j<36;j++){
    frame(j*dt,dt,!j);
    for(let i=0;i<position.count;i++){
      const k=i*3,ax=Math.abs(base[k]-.00335),y=base[k+1],id=panel.getX(i);
      const d=Math.hypot(position.array[k]-base[k],position.array[k+1]-y,position.array[k+2]-base[k+2]);
      assert.ok(Number.isFinite(d)&&d<.03,"衣料偏移异常 "+i+" : "+d);
      if(id===1)peaks.knit=Math.max(peaks.knit,d);
      else if(id===2){
        if(ax>.2)peaks.sleeve=Math.max(peaks.sleeve,d);
      }else if(id===3){
        if(ax<.012&&y>1.062){assert.equal(d,0,"结心移动 "+i);knot++;}
        if(y<1.038)peaks.tail=Math.max(peaks.tail,d);
        if(y>=1.041&&ax>.025)peaks.wing=Math.max(peaks.wing,d);
      }else assert.equal(d,0,"非衣料或未绘制的旧裙顶点移动 "+i);
    }
    for(let i=0;i<hem.count;i++){
      const k=i*3,d=Math.hypot(hem.getX(i)-rest[k],hem.getY(i)-rest[k+1],hem.getZ(i)-rest[k+2]);
      assert.ok(Number.isFinite(d)&&d<.03,"百褶裙偏移异常 "+i+" : "+d);
      if(rest[k+1]>=.740){assert.equal(d,0,"裙腰移动 "+i);belt++;}
      peaks.skirt=Math.max(peaks.skirt,d);
    }
  }
  for(const [name,d] of Object.entries(peaks))assert.ok(d>.0005,name+" 没有活动 "+d);
  assert.ok(knot>0&&belt>0&&normal.array.every(Number.isFinite));
  assert.notDeepEqual(normal.array,normals);
  const held=position.array.slice(),heldHem=hem.array.slice();
  frame(35*dt,0);assert.deepEqual(position.array,held);assert.deepEqual(hem.array,heldHem);
  frame(35*dt,0,false,false);
  assert.deepEqual(hem.array,rest);assert.deepEqual(position.array,base);assert.deepEqual(normal.array,normals);
  frame(36*dt,dt);assert.notDeepEqual(position.array,base);
  const top=pajamas.find(p=>p.name==="pajama_top").geometry.attributes;
  const shirt=top.position.array.slice(),shirtNormals=top.normal.array.slice();
  body.visible=false;for(const p of pajamas)p.visible=true;
  frame(37*dt,dt);
  assert.deepEqual(hem.array,rest);assert.deepEqual(position.array,base);assert.deepEqual(normal.array,normals);
  assert.notDeepEqual(top.position.array,shirt);
  assert.ok(top.normal.array.every(Number.isFinite));
  m.reset();
  assert.deepEqual(top.position.array,shirt);assert.deepEqual(top.normal.array,shirtNormals);
  body.visible=true;for(const p of pajamas)p.visible=false;
  m.root.position.z=0;
  console.log("澪・小跑网格附加偏移峰值 (mm)："+Object.entries(peaks)
    .map(([key,d])=>key+" "+(d*1000).toFixed(1)).join("，")+"；暂停、关物理和两套衣服还原通过");
}
