// Pose strips sampled by the same Three.js AnimationMixer used at runtime.
import {build} from "esbuild";
import {chromium} from "playwright-core";
import {readFile,writeFile,mkdir} from "node:fs/promises";
const dir=process.env.MODEL || "assets/life3d";
const count=+(process.env.SAMPLES||6),size=+(process.env.SIZE||280);
const clips=JSON.parse(await readFile(dir+"/motions.json")).clips;
const names=process.argv.slice(2);
const path=process.env.REVIEW_DIR || "dist/motion/review";
await mkdir(path,{recursive:true});
const {outputFiles}=await build({stdin:{contents:`
  import * as T from "three";
  import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
  import {measure} from "./tools/mio-motion/metrics.mjs";
  window.measure=measure;
  window.T=T;window.GLTFLoader=GLTFLoader;`,resolveDir:"."},bundle:true,write:false});
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE, args:["--enable-unsafe-swiftshader"]});
try {
  const page=await browser.newPage();
  page.on("pageerror",e=>console.error(e.message));
  await page.addScriptTag({content:outputFiles[0].text});
  // Read the local binary directly. Serialising a large rig as one base64
  // protocol message can close Chromium before GLTFLoader even sees it.
  await page.setContent('<input type="file" id="asset" hidden>');
  await page.setInputFiles("#asset",dir+"/mio.glb");
  await page.evaluate(async ({clips,count,size,angles,zoom,phase,focus})=>{
    const file=document.querySelector("#asset").files[0];
    const model=await new GLTFLoader().parseAsync(await file.arrayBuffer(),"");
    window.metrics=()=>measure(T,model,clips);
    const scene=new T.Scene(),mixer=new T.AnimationMixer(model.scene);
    scene.background=new T.Color("#d1dae6");
    scene.add(model.scene,new T.HemisphereLight(0xfffbf9,0xffebf2,2.45));
    const light=new T.DirectionalLight(0xfff6e9,1.05);
    light.position.set(3,6,4);
    scene.add(light);
    const ground=new T.GridHelper(4,40,0x879db3,0xb1bed2);
    ground.position.y=-.003;
    scene.add(ground);
    const furniture=new T.Group();scene.add(furniture);
    function slab(w,h,d,x,y,z,hex=0xbc946d){
      const s=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color:hex}));
      s.position.set(x,y-h/2,z);furniture.add(s);
    }
    const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
    renderer.setSize(size,size);
    window.render=name=>{
      const family=name.split("__")[0];
      const clip=model.animations.find(a=>a.name===name),cfg=clips[name];
      if(Math.abs(clip.duration-cfg.seconds)>.0001)throw Error(name+" duration");
      mixer.stopAllAction();
      const track=mixer.clipAction(clip);
      track.setLoop(T.LoopOnce,1);
      track.clampWhenFinished=true;
      track.reset().play();
      model.scene.traverse(o=>{
        if(o.name.startsWith("prop_"))o.visible=cfg.props.includes(o.name);
        o.frustumCulled=false;
      });
      for(const prop of cfg.props)if(!model.scene.getObjectByName(prop))throw Error(prop);
      furniture.clear();
      const seat=cfg.posture==="sit",bed=cfg.facilities.includes("bed");
      if(seat||["sit_down","rise"].includes(name)){
        slab(.4,.04,.36,0,.42,0);
        slab(.4,.36,.03,0,.78,-.21);
      }
      if(family==="make_bed"){
        slab(1.95,.16,.88,.08,.42,.82,0xada0b4);
        slab(.32,.07,.60,.74,.49,.82,0xf4e7ed);
      }else if(bed){
        slab(1.95,.16,.88,0,.42,-.35,0xada0b4);
        slab(.32,.07,.6,-.66,.49,-.35,0xf4e7ed);
      }
      if(seat&&cfg.facilities.some(f=>["desk","table"].includes(f)))slab(.64,.04,.43,0,.72,.565);
      if(["cook","dishes"].includes(family))slab(.7,.04,.48,0,.89,.49);
      if(family==="cook_prep")slab(.28,.016,.18,0,.865,.427);
      if(family==="tidy")slab(.72,.04,.45,0,.72,.455);
      const h=focus?.[3]||(bed?1.08:zoom?.40:seat?.72:.83);
      const camera=new T.OrthographicCamera(-h,h,h,-h,.01,20);
      const preview=document.createElement("canvas");
      preview.width=size*count;preview.height=size*angles.length;
      const ctx=preview.getContext("2d");
      const y=bed?.7:zoom?(seat?.95:1.14):seat?.655:.76;
      for(let j=0;j<angles.length;j++){
        const [az,elev]=angles[j].map(v=>v*Math.PI/180);
        const target=new T.Vector3(...(focus?focus.slice(0,3):[0,y,zoom?.16:0]));
        camera.position.setFromSphericalCoords(5,Math.PI/2-elev,az).add(target);
        camera.lookAt(target);
        for(let i=0;i<count;i++){
          const t=(Array.isArray(phase)?phase[i]:phase)??i/(cfg.loop?count:Math.max(1,count-1));
          track.paused=false;
          mixer.setTime(t*clip.duration);
          renderer.render(scene,camera);
          ctx.drawImage(renderer.domElement,size*i,size*j);
          ctx.fillStyle="#344662";ctx.font="13px sans-serif";
          ctx.fillText(name+" "+(track.time).toFixed(2),size*i+5,size*j+18);
        }
      }
      return preview.toDataURL("image/jpeg",.91).split(",")[1];
    };
  },{clips,count,size,
    angles:JSON.parse(process.env.ANGLES||"[[25,10],[-87,6]]"),zoom:+process.env.ZOOM,
    phase:process.env.PHASE==null?null:JSON.parse(process.env.PHASE),
    focus:process.env.FOCUS?JSON.parse(process.env.FOCUS):null});
  if(process.env.METRICS){
    const measured=await page.evaluate(()=>window.metrics());
    await writeFile(path+"/metrics.json",JSON.stringify(measured,null,2));
    for(const [id,values] of Object.entries(measured)){
      for(const [metric,limit] of Object.entries({
        traceError:.55,pressGap:.5,deskDepth:1,groundError:.4,slide:1,
        entryGap:.1,endpointPos:.1,sofaPadError:3,
        penDepth:.5,barrelRest:.5,barrelSlide:.5,edgeDepth:1,paperDepth:.6,sleeveToCheek:1.2,
      })){
        if(metric in values && !(values[metric][0]<limit))
          throw Error(id+" "+metric+" (mm, frame): "+JSON.stringify(values[metric]));
      }
      if(values.sofaPadError && !(values.wristBend[0]<87))
        throw Error(id+" 撑坐时手腕弯折过大 (deg, frame): "+JSON.stringify(values.wristBend));
    }
    // A hand can touch the chin yet reach across to the wrong cheek.
    // Check the supporting elbow, same-side jaw and all five tips together.
    for(const id of ["lesson__prop","lesson__prop_left","write__support"]){
      if(!clips[id])continue;
      const {supportGap,sameJawGap,tipAcrossMidline}=measured[id];
      if(!(supportGap[0]<3 && sameJawGap[0]<3 && tipAcrossMidline[0]<0))
        throw Error(id+" 托腮接触或左右侧错误 (mm, frame): "+JSON.stringify({supportGap,sameJawGap,tipAcrossMidline}));
    }
  }
  for(const name of process.env.METRICS?[]:names.length?names:Object.keys(clips)){
    const image=await page.evaluate(name=>window.render(name),name);
    await writeFile(path+"/"+name+".jpg",Buffer.from(image,"base64"));
  }
} finally {
  await browser.close();
}
