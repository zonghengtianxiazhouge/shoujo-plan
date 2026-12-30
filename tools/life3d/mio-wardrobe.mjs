// Exercise the actual LifeStage, including the walker's shared GLB, at fixed
// public observation frames. Never open a save or contact a model service.
import assert from "node:assert/strict";
import {writeFile} from "node:fs/promises";
import {build} from "esbuild";
import {browserRun,out,report} from "./harness.mjs";

const {outputFiles}=await build({stdin:{contents:`
import {createStage} from "./src/life3d/stage.ts";
import {loadWorld} from "./src/life3d/walk/world.ts";
const canvas=document.querySelector("canvas");
window.ready=createStage(canvas).then(s=>{window.stage=s;s.quality("high");});
window.explore=async()=>{
  const loan=stage.walkAssets();
  const names=["Mio_OriginalGeometry","Mio05_Head","M02_Hair"];
  const positions=root=>names.map(name=>root.getObjectByName(name).geometry.attributes.position.array);
  const active=positions(stage.mio.root),saved=active.map(a=>a.slice());
  const walker=await loadWorld(canvas,loan.plan,undefined,loan);
  try{
    if(positions(loan.actor.scene).some((p,i)=>p===active[i]))throw Error("shared mutable geometry");
    walker.reverse();
    for(let i=0;i<12;i++)walker.frame(1/60,i<5?0:1);
    if(active.some((p,i)=>p.some((v,j)=>v!==saved[i][j])))throw Error("walker changed active outfit");
    return {clip:walker.state.clip,image:canvas.toDataURL().split(",")[1]};
  }finally{walker.dispose()}
};`,resolveDir:process.cwd()},bundle:true,write:false});

await browserRun(async (page,base)=>{
  await page.route("**/wardrobe?meter",r=>r.fulfill({contentType:"text/html",body:
    '<!doctype html><style>body{margin:0}canvas{width:100vw;height:100vh;display:block}</style><canvas></canvas>'}));
  const files=[];
  page.on("request",r=>{if(r.url().endsWith(".glb"))files.push(r.url().split("/").pop());});
  await page.goto(base+"wardrobe?meter");
  await page.addScriptTag({content:outputFiles[0].text});
  await page.evaluate(()=>window.ready);
  const results=[];
  for(const [name,place,anchor,clip,hour,mode,activity,started] of [
    ["uniform","room","default","stand",19,"uniform"],
    ["turn","room","desk","read__turn",15,"uniform"],
    ["home","room","default","stand",20,"home"],
    ["lap","room","living-room","sit__curl",21,"home"],
    ["track","field","track","jog",16,"pe","track",15.8],
    ["walk","field","track","walk",16,"uniform","field-stroll",15.9],
    ["night","room","bed","sleep",5.5,"home"],
    ["early","room","default","stand",5.75,"uniform"],
    ["behind-door","room","privacy","",7,"uniform"],
    ["return","room","default","stand",19,"uniform"],
  ]){
    const {data,image}=await page.evaluate(async row=>{
      const {place,anchor,clip,hour,activity,started}=row;
      const s=window.stage,privacy=anchor==="privacy";
      s.reset();
      const action=activity?{id:activity,serial:54,started:started*36e5,segmentStart:started*36e5,
        due:(started+.5)*36e5,progress:.3,partners:[],facility:null}:null;
      await s.update({
        town:{id:"lead",location:place,action,concurrent:[],present:[],expression:"Calm",journey:null,surveyed:true},
        shot:{place,anchor,sequence:privacy?[]:[clip],reverse:false,leg:-1,private:privacy,layered:false},
        time:hour*36e5,rate:1,paused:true,weather:"dry",
      });
      if(!privacy)s.seek(s.clips[clip].seconds*.445);
      s.frame(.016);
      const {visible,camera,sceneModel,position,triangles,clip:sampled}=window.current;
      const {wardrobe:w,root}=s.mio;
      const drawn=[];
      root.traverseVisible(n=>{if(n.isSkinnedMesh)drawn.push(n.name)});
      return {data:{visible,sceneModel,position,eye:camera.eye,triangles,sampled,mode:w.mode,drawn},
        image:document.querySelector("canvas").toDataURL().split(",")[1]};
    },{place,anchor,clip,hour,activity,started});
    results.push({name,...data});
    console.log(name,data.mode,data.sampled,data.drawn.length);
    assert.equal(data.mode,mode,name);
    assert.equal(data.sceneModel,"town");
    assert.ok(data.eye.every(Number.isFinite));
    assert.equal(data.visible,anchor!=="privacy");
    if(!data.visible){
      assert.deepEqual(data.drawn,[]);assert.equal(data.position,null);
    }else{
      for(const id of ["Mio_Face","Mio05_Head","M02_Hair","Mio_OriginalGeometry_1"])
        assert.ok(data.drawn.includes(id),name+" lost "+id);
      for(const [kind,piece] of [["uniform","Mio05_Shirt"],["uniform","Mio09_Form"],["home","Mio10_Top"],
        ["home","Mio10_SlipperMoon"],["pe","Training_Top"],["pe","Runners"]])
        assert.equal(data.drawn.includes(piece),kind===mode,name+" / "+piece);
    }
    await writeFile(out+"/"+name+".png",Buffer.from(image,"base64"));
  }
  const walk=await page.evaluate(()=>window.explore());
  await writeFile(out+"/explore.png",Buffer.from(walk.image,"base64"));
  assert.ok(walk.clip);
  await page.evaluate(()=>{window.stage.frame(.016);window.stage.dispose();});
  for(const file of ["mio.glb","mio-home.glb","training.glb"])
    assert.equal(files.filter(name=>name===file).length,1,file);
  await report("outfits",{results,walk:walk.clip,files});
},{width:1536,height:864});
