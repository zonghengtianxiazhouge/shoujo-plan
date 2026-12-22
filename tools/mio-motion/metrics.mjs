// Sampling the exported skinned geometry catches changes between authorship
// and playback (quaternion sign jumps, resampling, missing prop channels, etc).
export function measure(T,model,clips){
  const {scene,animations}=model;
  const mixer=new T.AnimationMixer(scene),V=T.Vector3;
  const bones=[],nodes=new Map(),edges=new Map();
  scene.traverse(o=>{
    nodes.set(o.name,o);
    if(o.isBone&&!o.name.startsWith("mount"))bones.push(o);
  });
  const actor=bones.filter(o=>!/^(leaf|stroke|sheet)/.test(o.name));
  const find=n=>nodes.get(n.replaceAll(".",""));
  function at(n){return new V().setFromMatrixPosition(find(n).matrixWorld);}
  const feet={L:[],R:[]},body=[],hands={L:[],R:[]};
  const sleeves={L:[],R:[]},heels={L:[],R:[]},tips={L:[],R:[]},lowerJaw={L:[],R:[]};
  const cheeks=[],jaw=[],hair=[],midX=.00335;
  scene.traverse(o=>{
    if(!o.isSkinnedMesh||o.name.startsWith("prop_"))return;
    const attr=o.geometry.attributes.position;
    // The addressable pattern also holds the unindexed trouser panels for
    // a costume change. Measure the actual triangles worn in this take.
    const drawn=o.geometry.index && new Set(o.geometry.index.array);
    for(let i=0;i<attr.count;i++){
      if(drawn&&!drawn.has(i))continue;
      const x=attr.getX(i),y=attr.getY(i);
      const side=x>.003?"L":"R";
      if(y<.052)feet[side].push([o,i]);
      if(Math.abs(x)>.329&&y<.757)hands[side].push([o,i]);
      const bone=o.skeleton.bones[o.geometry.attributes.skinIndex.getX(i)].name;
      if(/forearm|upper_arm|^cuff/.test(bone))sleeves[side].push([o,i]);
      if(/^(hand|palm)/.test(bone)){
        const joint=o.skeleton.boneInverses[o.skeleton.bones.indexOf(find("hand"+side))];
        if(new V().fromBufferAttribute(attr,i).applyMatrix4(joint).length()<.043)
          heels[side].push([o,i]);
      }
      if(/^(thumb|index|middle|ring|little)03[LR]$/.test(bone))tips[side].push([o,i,bone]);
      if(o.morphTargetDictionary?.BlinkL!==undefined){
        if(y<1.28)cheeks.push([o,i]);
        // Distinguish weight on one half of the lower jaw from a light
        // fingertip touch at the centre of the chin.
        const lateral=Math.abs(x-midX);
        if(y<1.245&&lateral>=.024&&lateral<=.052&&attr.getZ(i)>.078)lowerJaw[side].push([o,i]);
        if(y<1.23&&lateral<.03)jaw.push([o,i]);
      }else if(/^(head|hair|tip|fall)/.test(bone))hair.push([o,i]);
      body.push([o,i]);
    }
  });
  function vertex([mesh,i],out){mesh.getVertexPosition(i,out);out.applyMatrix4(mesh.matrixWorld);}
  // Closest pair of skinned vertices in two anatomical regions: an
  // upper bound on separation of the two continuous mesh surfaces.
  function separation(region,limb){
    const points=limb.map(pt=>{const p=new V();vertex(pt,p);return p;});
    let dist=Infinity;
    const p=new V();
    for(const pt of region){
      vertex(pt,p);
      for(const a of points)dist=Math.min(dist,p.distanceToSquared(a));
    }
    return 1e3*Math.sqrt(dist);
  }
  // Face triangles are several millimetres wide. For weight-bearing palm
  // contact, measure to their surface rather than their three corners.
  function jawFaces(points){
    const index=points[0][0].geometry.index.array;
    const region=new Map(points.map(pt=>[pt[1],pt]));
    const faces=[];
    for(let j=0;j<index.length;j+=3){
      const a=region.get(index[j]),b=region.get(index[j+1]),c=region.get(index[j+2]);
      if(a&&b&&c)faces.push([a,b,c]);
    }
    return faces;
  }
  const facets={L:jawFaces(lowerJaw.L),R:jawFaces(lowerJaw.R),cheeks:jawFaces(cheeks)};
  function contact(region,limb){
    const points=limb.map(v=>{const p=new V();vertex(v,p);return p;});
    const tri=new T.Triangle(),q=new V(),box=new T.Box3();
    let d=Infinity;
    for(const [a,b,c] of region){
      vertex(a,tri.a);vertex(b,tri.b);vertex(c,tri.c);
      box.makeEmpty().expandByPoint(tri.a).expandByPoint(tri.b).expandByPoint(tri.c);
      for(const p of points){
        if(p.distanceToSquared(box.clampPoint(p,q))>=d)continue;
        d=Math.min(d,p.distanceToSquared(tri.closestPointToPoint(p,q)));
      }
    }
    return 1e3*Math.sqrt(d);
  }
  const summary={};
  for(const clip of animations){
    const n=clip.name,c=clips[n];
    const family=n.split("__")[0], writing=family==="write"||family==="draw";
    const read=family==="read"||n==="flip";
    const desk=/^(arrive|leave)_(notes|sketch)$/.test(n);
    const arriving=n.startsWith("arrive_");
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
    const last=new Map(),first=new Map(),p=new V(),q=new T.Quaternion();
    for(let f=0;f<=frames;f++){
      mixer.setTime(f*c.seconds/frames);
      scene.updateMatrixWorld(true);
      if(f===(n==="put"||n==="take"||arriving?frames:0)){
        edges.set(n,actor.map(o=>[at(o.name),o.quaternion.clone().normalize()]));
      }
      for(const o of bones){
        q.copy(o.quaternion).normalize();
        if(!f){
          last.set(o,q.clone());first.set(o,[q.clone(),o.position.clone()]);
        }
        max("rotationStep",q.angleTo(last.get(o))*180/Math.PI,f,o.name);
        last.get(o).copy(q);
        if(f===frames && c.loop){
          max("endpointAngle",q.angleTo(first.get(o)[0])*180/Math.PI,f,o.name);
          max("endpointPos",o.position.distanceTo(first.get(o)[1])*1000,f,o.name);
        }
      }
      if(desk){
        const t=(arriving?frames-f:f)/48;
        const tool=find(n.endsWith("notes")?"prop_pen":"prop_pencil");
        const nib=at(tool.name);
        const end=new V(0,.145,0);
        // The nib is the object origin. Local +Z along the Blender barrel
        // becomes +Y in the exported mesh (including the mount transform).
        end.applyMatrix4(tool.matrixWorld);
        max("penDepth",(.738-Math.min(nib.y,end.y))*1000,f);
        if(t>=1.34){
          max("barrelRest",1000*Math.max(Math.abs(nib.y-.7428),Math.abs(end.y-.7428)),f);
          max("barrelSlide",1000*nib.distanceTo(new V(-.089,.7428,.516)),f);
        }
        if(f%2===0)for(const pt of body){
          vertex(pt,p);
          // Actual slant and thickness of the home desktop, not a
          // horizontal half-space that would also count legs underneath.
          const lip=.3506+.1405*p.x;
          if(p.z>=lip && p.y>=.692)max("edgeDepth",Math.min(p.z-lip,.72-p.y)*1e3,f);
          if(p.y>=.72&&Math.abs(p.x)<.138&&p.z>.366&&p.z<.545)
            max("paperDepth",(.738-p.y)*1e3,f);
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
          const cycles=c.stride ? c.seconds/(family==="jog"?.75:1):1;
          const phase=(cycles*f/frames+(side==="R"?.5:0))%1;
          if(!c.sofaOnly&&!c.facilities.includes("bed")&&phase<(family==="walk"?.6:family==="jog"?.36:1))
            max("groundError",Math.abs(low)*1e3,f,side);
          if(c.stride&&phase<(family==="walk"?.6:.36)){
            const foot=find("foot."+side);
            const contact=family==="walk"?.60:.36;
            const heel=phase/contact<.5;
            const rest=new V(0,-.084,heel?-.031:.145);
            const [mesh]=feet[side][0];
            // Keep tracking the same bind-space points as before. On toe-off
            // the tip now flexes independently, so apply its own matrix.
            const inv=o=>mesh.skeleton.boneInverses[mesh.skeleton.bones.indexOf(o)];
            const bone=heel?foot:find("toe."+side);
            const point=new V().setFromMatrixPosition(inv(foot).clone().invert()).add(rest);
            point.applyMatrix4(inv(bone)).applyMatrix4(bone.matrixWorld);
            const plantedZ=point.z-rest.z+c.stride/cycles*(phase-.47*contact);
            max("slide",Math.abs(plantedZ+.014)*1e3,f,side);
          }
        }
        if((n==="sit__arch"||n==="sit__lean"&&side==="L")&&f%4===0&&f/frames>=.35&&f/frames<=.70){
          let low=1;
          for(const pt of tips[side]){vertex(pt,p);low=Math.min(low,p.y);}
          max("sofaPadError",Math.abs(low-.42)*1e3,f,side);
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
        if(writing||family==="lesson"){
          if(writing&&side==="R"){
            const nib=at(family==="write"?"prop_pen":"prop_pencil");
            max("nibBelow",(0.73846-nib.y)*1e3,f);
            max("lift",(nib.y-0.73846)*1e3,f);
            for(const [i,[[x,y],[u,v]]] of (c.strokes??[]).entries()){
              const stroke=find("stroke0"+i);
              const progress=stroke.scale.y*10/Math.hypot(x-u,y-v);
              if(progress>.05&&progress<.95){
                p.set(0,.010,0).applyMatrix4(stroke.matrixWorld);
                max("traceError",p.distanceTo(nib)*1e3,f);
              }
            }
          }
          const turning=n.endsWith("__page");
          if(turning&&side==="L"&&f/frames>=.28&&f/frames<=.565){
            const panel=find(family==="write"?"sheetnotes4":"sheetsketch4");
            const mid=new V(.0276,.0895,0).applyMatrix4(panel.matrixWorld);
            let distance=1;
            for(const pt of hands[side]){vertex(pt,p);distance=Math.min(distance,p.distanceTo(mid));}
            max("pageGap",distance*1e3,f);
          }
          if(f%6===0&&!c.classroomOnly){
            let contact=1;
            for(const pt of hands[side]){
              vertex(pt,p);
              if(Math.abs(p.x)<.138&&p.z>.366)contact=Math.min(contact,p.y);
            }
            max("fingerBelow"+side,(.738-contact)*1e3,f);
            const lifted=/__(page|shift|count|gesture|rest|support|stretch)$/.test(n);
            if(side==="L"&&(!lifted||f/frames<=.05||f/frames>=.90))
              max("pressGap",(contact-.738)*1e3,f);
            if((n==="lesson__recall"&&side==="R"||n==="write__rest"&&side==="L")&&
                f/frames>=.245&&f/frames<=.678)
              max("jawTouch",separation(jaw,hands[side]),f,side);
          }
        }
        if((c.classroomOnly||n==="write__support"||n==="write__stretch")&&f%4===0){
          const t=f/frames, paper=at("prop_notes").z;
          const nap=n==="lesson__doze"&&t>=.271&&t<=.8;
          const propped=side==="L"?(n==="lesson__prop_left"||n==="write__support")&&t>=.234&&t<=.737:
            n==="lesson__prop"&&t>=.224&&t<=.806;
          let gap=1,press=1;
          for(const points of [hands[side],sleeves[side],...(side==="L"?[hair]:[])]){
            for(const pt of points){
              vertex(pt,p);
              if(p.z<.349)continue;
              const onPage=Math.abs(p.z-paper)<.089&&Math.abs(p.x)<.138;
              const d=p.y-(onPage?.738:.72);
              if(points===hair){max("hairBelow",-d*1e3,f);continue;}
              max("deskDepth",-d*1e3,f,side);
              if(!onPage&&points===sleeves[side])gap=Math.min(gap,Math.abs(d));
              if(onPage&&points===hands[side])press=Math.min(press,Math.abs(d));
            }
          }
          if(propped||nap)max("supportGap",gap*1e3,f,side);
          if(side==="L"&&n==="lesson__doze"&&((t>=.097&&t<=.167)||(t>=.882&&t<=.946)))
            max("slidingPageGap",press*1e3,f);
          if(propped){
            max("sameJawGap",contact(facets[side],heels[side]),f,side);
            const shaft=wrist.clone().sub(at("forearm."+side));
            max("forearmTilt",shaft.angleTo(new V(0,1,0))*180/Math.PI,f,side);
            // Undo head translation, roll and turn before testing sidedness.
            // Negative = still on the same side; positive = crossed over.
            const head=find("head"),skeleton=lowerJaw[side][0][0].skeleton;
            const bind=skeleton.boneInverses[skeleton.bones.indexOf(head)];
            const undo=new T.Matrix4().multiplyMatrices(head.matrixWorld,bind).invert();
            for(const pt of tips[side]){
              vertex(pt,p);
              p.applyMatrix4(undo);
              max("tipAcrossMidline",(side==="L"?-1:1)*(p.x-midX)*1e3,f,pt[2]);
              max("tipRise",(p.y-1.2142)*1e3,f,pt[2]);
            }
          }
          if(nap&&side==="R"){
            max("cheekGap",separation(cheeks,sleeves.R),f,side);
            max("sleeveToCheek",contact(facets.cheeks,sleeves.R),f,side);
          }
        }
        if(read&&f%2===0){
          const sign=side==="L"?1:-1;
          const inv=find("mount_novel").matrixWorld.clone().invert();
          inv.premultiply(new T.Matrix4().makeRotationY(sign*12*Math.PI/180));
          let above=1,below=1;
          const bookTurn=n==="flip"||n==="read__turn";
          const progress=n==="read__turn"?(f/frames-.24)/.42:f/frames;
          const turning=bookTurn && side==="R" && progress>=.26 && progress<.615;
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
          if(!(bookTurn||n==="read__margin")||side==="L"){
            max("thumbGap",above*1e3,f,side);
            max("holdGap",below*1e3,f,side);
          }
          if(corner)max("pageGap",touch*1e3,f);
          if(n==="read__margin"&&side==="R"&&((progress>.31&&progress<.45)||(progress>.54&&progress<.71)))
            max("marginGap",above*1e3,f);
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
  // The same-family splice should be invisible. put/take start the next
  // phrase from the END of their one-time exchange, not the start.
  for(const [n,entries] of edges){
    const desk=/^(arrive|leave)_(notes|sketch)$/.test(n);
    const base=edges.get(desk?(n.endsWith("notes")?"write":"draw"):n.split("__")[0]);
    if(!base||base===entries)continue;
    const stats=summary[n];
    entries.forEach(([p,q],i)=>{
      const gap=p.distanceTo(base[i][0])*1e3;
      const angle=q.angleTo(base[i][1])*180/Math.PI;
      if(!stats.entryGap||gap>stats.entryGap[0])stats.entryGap=[gap,0,actor[i].name];
      if(!stats.entryAngle||angle>stats.entryAngle[0])stats.entryAngle=[angle,0,actor[i].name];
    });
  }
  if(Object.keys(clips).length!==animations.length)throw Error("missing action");
  return JSON.parse(JSON.stringify(summary,(_,v)=>typeof v==="number"?Number(v.toFixed(4)):v));
}
