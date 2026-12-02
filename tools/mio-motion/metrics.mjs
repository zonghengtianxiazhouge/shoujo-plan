// Sampling the exported skinned geometry catches changes between authorship
// and playback (quaternion sign jumps, resampling, missing prop channels, etc).
export function measure(T,model,clips){
  const {scene,animations}=model;
  const mixer=new T.AnimationMixer(scene),V=T.Vector3;
  const bones=[];
  scene.traverse(o=>{if(o.isBone&&!o.name.startsWith("mount"))bones.push(o)});
  const find=n=>scene.getObjectByName(n.replaceAll(".",""));
  function at(n){return find(n).getWorldPosition(new V());}
  const feet={L:[],R:[]},body=[],hands={L:[],R:[]};
  scene.traverse(o=>{
    if(!o.isSkinnedMesh||o.name.startsWith("prop_"))return;
    const attr=o.geometry.attributes.position;
    for(let i=0;i<attr.count;i++){
      const x=attr.getX(i),y=attr.getY(i);
      const side=x>.003?"L":"R";
      if(y<.052)feet[side].push([o,i]);
      if(Math.abs(x)>.329&&y<.757)hands[side].push([o,i]);
      body.push([o,i]);
    }
  });
  function vertex([mesh,i],out){mesh.getVertexPosition(i,out);out.applyMatrix4(mesh.matrixWorld);}
  const summary={};
  for(const clip of animations){
    const n=clip.name,c=clips[n];
    if(!c || Math.abs(clip.duration-c.seconds)>1e-5)throw Error(n+" mismatch");
    for(const name of c.props.concat(c.bones))if(!find(name))throw Error(name);
    if(clip.tracks.some(t=>t.name.includes("morphTarget")))throw Error(n+" baked expression");
    mixer.stopAllAction();
    const a=mixer.clipAction(clip).setLoop(T.LoopOnce,1);
    a.clampWhenFinished=true;
    a.reset().play();
    const frames=Math.round(c.seconds*48);
    const stats={};
    function max(key,v,f,obj=null){
      if(!(key in stats)||v>stats[key][0])stats[key]=[v,f,obj];
    }
    const last=new Map(),first=new Map(),p=new V();
    for(let f=0;f<=frames;f++){
      mixer.setTime(f*c.seconds/frames);
      scene.updateMatrixWorld(true);
      for(const o of bones){
        if(!f){
          last.set(o,o.quaternion.clone());first.set(o,[o.quaternion.clone(),o.position.clone()]);
        }
        max("rotationStep",o.quaternion.angleTo(last.get(o))*180/Math.PI,f,o.name);
        last.get(o).copy(o.quaternion);
        if(f===frames && c.loop){
          max("endpointAngle",o.quaternion.angleTo(first.get(o)[0])*180/Math.PI,f,o.name);
          max("endpointPos",o.position.distanceTo(first.get(o)[1])*1000,f,o.name);
        }
      }
      for(const side of ["L","R"]){
        const wrist=at("hand."+side);
        const angle=wrist.clone().sub(at("forearm."+side)).angleTo(at("middle.01."+side).sub(wrist));
        max("wristBend",angle*180/Math.PI,f,side);
        if(f%8===0||c.stride||c.posture==="transition"){
          let low=1;
          for(const pt of feet[side]){vertex(pt,p);low=Math.min(low,p.y);}
          max("underground",-low*1e3,f,side);
          const phase=(f/frames+(side==="R"?.5:0))%1;
          if(!c.facilities.includes("bed")&&phase<(n==="walk"?.6:n==="jog"?.36:1))
            max("groundError",Math.abs(low)*1e3,f,side);
          if(c.stride&&phase<(n==="walk"?.6:.36)){
            const bone=find("foot."+side);
            const foot=at("foot."+side);
            const contact=n==="walk"?.60:.36;
            const heel=phase/contact<.5;
            const rest=new V(0,-.084,heel?-.031:.145);
            const [mesh]=feet[side][0];
            const d=mesh.skeleton.boneInverses[mesh.skeleton.bones.indexOf(bone)];
            const q=new T.Matrix4().multiplyMatrices(bone.matrixWorld,d);
            const motion=rest.clone().applyMatrix3(new T.Matrix3().setFromMatrix4(q)).sub(rest);
            const plantedZ=foot.z+motion.z+c.stride*(phase-.47*contact);
            max("slide",Math.abs(plantedZ+.014)*1e3,f,side);
          }
        }
        if(n==="cook_prep"){
          const edge=at("prop_chopper");
          max("bladeBelow",(.865-edge.y)*1e3,f);
          max("bladeLift",(edge.y-.865)*1e3,f);
          if(side==="L"&&f%3===0){
            let closest=1;
            for(const pt of hands.L){
              vertex(pt,p);
              if(p.x<-.019||p.x>.102)continue;
              closest=Math.min(closest,Math.hypot(p.z-.427,p.y-.881)-.016);
            }
            max("vegetableGap",closest*1e3,f);
            max("vegetableDepth",-closest*1e3,f);
          }
        }
        if(n==="make_bed"&&f%3===0&&f/frames>=.26&&f/frames<=.78){
          const s=T.MathUtils.smoothstep,t=f/frames;
          const lift=.094*(s(t,.26,.40)-s(t,.40,.56));
          let gap=1;
          for(const pt of hands[side]){
            vertex(pt,p);
            if(p.z>=.445)gap=Math.min(gap,p.y-.430-lift);
          }
          max("coverGap",gap*1e3,f,side);
          max("coverDepth",-gap*1e3,f,side);
        }
        if(n==="write"||n==="draw"){
          if(side==="R"){
            const nib=at(n==="write"?"prop_pen":"prop_pencil");
            max("nibBelow",(0.73846-nib.y)*1e3,f);
            max("lift",(nib.y-0.73846)*1e3,f);
            const u=f/frames*12.5, i=Math.floor(u);
            if(i<10&&u-i>.45&&u-i<.97){
              const stroke=find("stroke0"+i);
              p.set(0,.010,0).applyMatrix4(stroke.matrixWorld);
              max("traceError",p.distanceTo(nib)*1e3,f);
            }
          }
          if(f%6===0){
            let contact=1;
            for(const pt of hands[side]){
              vertex(pt,p);
              if(Math.abs(p.x)<.138&&p.z>.366)contact=Math.min(contact,p.y);
            }
            max("fingerBelow"+side,(.738-contact)*1e3,f);
            if(side==="L")max("pressGap",(contact-.738)*1e3,f);
          }
        }
        if((n==="read"||n==="flip")&&f%2===0){
          const sign=side==="L"?1:-1;
          const inv=find("mount_novel").matrixWorld.clone().invert();
          inv.premultiply(new T.Matrix4().makeRotationY(sign*12*Math.PI/180));
          let above=1,below=1;
          const turning=n==="flip" && side==="R" && f/frames>=.26 && f/frames<.615;
          const corner=turning ? new V(-.0222,.072,0).applyMatrix4(find("leaf4").matrixWorld) : null;
          let touch=1;
          for(const pt of hands[side]){
            vertex(pt,p);
            if(corner)touch=Math.min(touch,corner.distanceTo(p));
            p.applyMatrix4(inv);
            if(p.x*sign<.012||p.x*sign>.112||Math.abs(p.y)>.073)continue;
            const gap=Math.abs(p.z)-.007;
            if(p.z>=0)above=Math.min(above,gap);else below=Math.min(below,gap);
            max("bookDepth",-gap*1e3,f,side);
          }
          if(n==="read"||side==="L"){
            max("thumbGap",above*1e3,f,side);
            max("holdGap",below*1e3,f,side);
          }
          if(corner)max("pageGap",touch*1e3,f);
        }
      }
      if(f%4===0&&["sit_down","lie_down","write","read","sleep"].includes(n)){
        const bed=c.facilities.includes("bed");
        let bottom=2;
        for(const pt of body){
          vertex(pt,p);
          if(bed?p.z<.089:p.z<.179&&Math.abs(p.x)<.20&&p.y>.36){
            bottom=Math.min(bottom,p.y);
            max("seatDepth",(.42-p.y)*1e3,f,[p.x,p.z]);
          }
          if(bed&&p.x<-.50&&p.z<-.05)max("pillowDepth",(.49-p.y)*1e3,f,[p.x,p.z]);
        }
        if(n==="write"||n==="read"||n==="sleep")max("seatGap",(bottom-.42)*1e3,f);
      }
    }
    summary[n]=stats;
  }
  if(Object.keys(clips).length!==animations.length)throw Error("missing action");
  return JSON.parse(JSON.stringify(summary,(_,v)=>typeof v==="number"?Number(v.toFixed(4)):v));
}
