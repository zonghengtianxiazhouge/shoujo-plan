// Exercise the shipped LFS mesh. npm test can run without 3D assets, so this
// accompanies the asset-dependent cast/wardrobe check, not the core suite.
import {Vector3,MeshBasicMaterial} from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {Mio} from "../../src/life3d/mio.ts";
import {mioOutfits} from "../../src/life3d/wardrobe.ts";
import assert from "node:assert/strict";

export async function checkHair(bytes,clips){
  // Same GLTF skeleton, weights and animation tracks as the WebGL pass.
  // Omit texture decoding, which needs a DOM; render that in the browser.
  const loader=new GLTFLoader();
  loader.register(()=>({name:"geometry-only",loadMaterial:async()=>new MeshBasicMaterial()}));
  const data=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),"");
  const m=new Mio(data,clips),{uniform:body,pajamas}=mioOutfits(m.root);
  const {position,normal,_mio_panel:panel}=body.geometry.attributes;
  const saved=position.array.slice(),savedNormals=normal.array.slice();
  let clock=14.27;
  const pose=(dt=0,cut=false,on=true)=>{
    clock+=dt;
    m.pose("lesson__doze",clock,dt,cut);
    m.drape.apply(dt,clock,"sit",.003,"lesson__doze",cut);
    m.strands.update(dt,clock,"sit",.003,"lesson__doze",cut,on);
    m.root.updateMatrixWorld(true);
  };
  pose(0,true,false);
  const bone=name=>body.skeleton.getBoneByName(name).getWorldPosition(new Vector3());
  const neck=bone("neck"),up=neck.clone().sub(bone("hips")).normalize();
  const back=up.clone().cross(bone("upper_armL").sub(bone("upper_armR"))).normalize();
  const across=back.clone().cross(up),v=new Vector3();
  // Independent narrow cross-section through the middle of the skinned
  // back, 12 to 16 cm below the neck. Measure the gap to the actual knit.
  const gap=()=>{
    let shirt=-Infinity,hair=Infinity;
    for(let i=0;i<position.count;i++){
      const zone=panel.getX(i);
      if(zone!==1&&zone!==5)continue;
      body.applyBoneTransform(i,v.fromBufferAttribute(position,i)).applyMatrix4(body.matrixWorld).sub(neck);
      if(Math.abs(v.dot(across))>.05||Math.abs(v.dot(up)+.14)>.020||v.dot(back)<0)continue;
      if(zone===1)shirt=Math.max(shirt,v.dot(back));
      if(zone===5)hair=Math.min(hair,v.dot(back));
    }
    assert.ok(Number.isFinite(hair-shirt));
    return hair-shirt;
  };
  const before=gap();
  pose(0,true);
  const after=gap(),once=position.array.slice();
  const report=m.strands.status();
  assert.equal(report.locks,17);
  assert.equal(report.total,35);
  assert.ok(report.contacts>0&&report.pairs>0);
  assert.ok(before>.05&&after>=-.002&&after<.018,"背部间隙 "+before+" → "+after);
  assert.ok(position.array.every(Number.isFinite)&&normal.array.every(Number.isFinite));
  pose();assert.deepEqual(position.array,once);
  pose(1/30);assert.notDeepEqual(position.array,once);
  for(let i=0;i<position.count;i++)if(saved[i*3+1]>1.32||saved[i*3+1]<.78||[1,2,3,4].includes(panel.getX(i))){
    for(let k=0;k<3;k++)assert.equal(position.array[i*3+k],saved[i*3+k]);
  }
  body.visible=false;for(const p of pajamas)p.visible=true;
  pose(1/60);
  assert.equal(m.strands.status().mesh,"pajama_preserved_head_hair");
  assert.deepEqual(position.array,saved);
  assert.deepEqual(normal.array,savedNormals);
  pose(0,false,false);
  assert.deepEqual(pajamas[0].geometry.attributes.position.array,saved);
  assert.equal(m.root.getObjectByName("Mio_Overlocks").visible,false);
  // Contact on a backward lean used to crush the two sides of a lock
  // onto a single depth. Check a patch, not one hand-picked vertex.
  body.visible=true;for(const p of pajamas)p.visible=false;
  const sample=(id,at,t,dt,cut)=>{
    m.pose(id,at,dt,cut);
    m.drape.apply(dt,t,clips[id].posture,.046,id,cut);
    m.strands.update(dt,t,clips[id].posture,.046,id,cut,true);
    m.root.updateMatrixWorld(true);
  };
  const world=i=>body.applyBoneTransform(i,new Vector3().fromBufferAttribute(position,i)).applyMatrix4(body.matrixWorld);
  const edge=body.geometry.index;
  const patch=i=>panel.getX(i)===5&&saved[3*i+2]<0&&saved[3*i+1]>.87&&saved[3*i+1]<1.16;
  sample("sit__arch",3.78,3.78,0,true);
  const a=new Vector3(),b=new Vector3();
  let count=0,min=Infinity,max=0;
  for(let k=0;k<edge.count;k+=3)for(let j=0;j<3;j++){
    const i=edge.getX(k+j),n=edge.getX(k+(j+1)%3);
    if(i>=n||!patch(i)||!patch(n))continue;
    const length=a.fromArray(saved,3*i).distanceTo(b.fromArray(saved,3*n));
    if(length<.006)continue;
    const ratio=world(i).distanceTo(world(n))/length;
    min=Math.min(min,ratio);max=Math.max(max,ratio);count++;
  }
  assert.ok(count>500&&min>.45&&max<1.6,"后仰发束边长比 "+min+"–"+max+" / "+count);
  // One continuous hand-off. Measure a change of velocity in world
  // space, including the last step of the run and the first standing frame.
  const {stride,seconds}=clips.jog__drive,dt=1/60,tips=[];
  for(let i=0;i<position.count;i++)if(panel.getX(i)===5&&saved[3*i+2]<0&&saved[3*i+1]<.845)tips.push(i);
  const frames=[];
  for(let k=-34;k<=0;k++){
    m.root.position.z=k*dt*stride/seconds;
    sample(k?"jog__drive":"stand",k?seconds+k*dt:0,seconds+k*dt,dt,k===-34);
    if(k>=-2)frames.push(tips.map(world));
  }
  const abrupt=Math.max(...frames[2].map((v,i)=>v.add(frames[0][i]).addScaledVector(frames[1][i],-2).length()));
  assert.ok(tips.length>10&&abrupt<.012,"停步时后发跳动 "+abrupt);
  console.log("澪・后仰发片边长比 "+min.toFixed(2)+"–"+max.toFixed(2)+"；停步发梢相邻帧位移差上限 "+(abrupt*1000).toFixed(1)+" mm");
  m.dispose();
  console.log("澪・趴睡 14.27 s，后发中段到衣面的间隙："+(before*1000).toFixed(1)+" → "+(after*1000).toFixed(1)+" mm；暂停、换装与还原通过");
}
