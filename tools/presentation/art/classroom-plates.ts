// Offline authoring only: photograph our own classroom GLB, never a captured player scene.
import { ACESFilmicToneMapping, BoxGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DirectionalLight, Group, HemisphereLight, Mesh, MeshStandardMaterial, PerspectiveCamera, PCFSoftShadowMap, PlaneGeometry, Scene, SRGBColorSpace, WebGLRenderer } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { LightRig } from "../../../src/life3d/lighting.ts";
import { schoolPrint } from "../../../src/life3d/school-print.ts";

async function produce(){
  const canvas=document.createElement("canvas");
  const render=new WebGLRenderer({canvas,antialias:true,alpha:false,preserveDrawingBuffer:true});
  render.setSize(1440,810);render.shadowMap.enabled=true;render.shadowMap.type=PCFSoftShadowMap; render.outputColorSpace=SRGBColorSpace; render.toneMapping=ACESFilmicToneMapping; render.toneMappingExposure=1.1;
  const scene=new Scene(), camera=new PerspectiveCamera(57,16/9,.015,140);
  const place=(await(await fetch("/places.json")).json()).places.classroom;
  const classroom=(await new GLTFLoader().parseAsync(await(await fetch("/classroom.glb")).arrayBuffer(),"./")).scene;
  const rig=new LightRig(scene);schoolPrint(classroom,"classroom");rig.paint(classroom,false,true);scene.add(classroom);
  rig.set(Date.UTC(2025,4,16,17,2),false,place,"default");
  camera.position.set(2.1,1.43,1.94);camera.lookAt(-2.6,1.18,-2.6);rig.tick(1,camera.position);
  render.render(scene,camera);
  const save=(v:number)=>{const out=document.createElement("canvas");out.width=canvas.width;out.height=canvas.height;const art=out.getContext("2d")!;art.drawImage(canvas,0,0);const shade=art.createRadialGradient(750,330,300,700,350,890);shade.addColorStop(0,"transparent");shade.addColorStop(1,"rgba(32,25,47,.28)");art.fillStyle=shade;art.fillRect(0,0,out.width,out.height);return out.toDataURL("image/webp",v);};
  const background=save(.86);
  // A handwritten-duty-table insert, fabricated as a prop only for the authored shot.
  // Blank name boxes intentionally do not introduce grade/class/student facts.
  const cg=new Scene();cg.background=new Color("#93774e");const light=new HemisphereLight(0xfff1d8,0x8586a0,1.85);cg.add(light);
  const sun=new DirectionalLight(0xffe4c5,2);sun.position.set(-1.3,1.9,-1.2);sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-2,right:2,top:2,bottom:-2,near:.01,far:8});sun.shadow.camera.updateProjectionMatrix();sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.0009;cg.add(sun);
  // Off-camera window bars interrupt the light; no overlay is baked onto the actors.
  for(const x of [-1.42,-.97]){const bar=new Mesh(new BoxGeometry(.044,.04,2.8),new MeshStandardMaterial());bar.position.set(x,.86,-.6);bar.castShadow=true;bar.material.colorWrite=false;bar.material.depthWrite=false;cg.add(bar);}
  const card=document.createElement("canvas");card.width=960;card.height=1356;const c=card.getContext("2d")!;
  c.fillStyle="#f7f2e7";c.fillRect(0,0,960,1356);c.fillStyle="#565968";c.font="28px sans-serif";c.fillText("AFTER SCHOOL    /    NOTES",90,115);c.font="bold 74px serif";c.fillText("分 工 表",82,240);
  c.fillStyle="#91877d";c.fillRect(85,280,790,2);c.fillStyle="#696875";c.font="30px serif";c.fillText("项目",100,398);c.fillText("担当",570,398);
  c.strokeStyle="#b0a79c";c.lineWidth=2;for(let row=0;row<5;row++){const y=466+row*150;c.beginPath();c.moveTo(86,y);c.lineTo(870,y);c.stroke();if(row<4){c.strokeRect(564,y+42,227,60);c.fillStyle="#aaa294";c.font="26px serif";c.fillText("0"+(row+1),112,y+86);}}
  const tex=new CanvasTexture(card);tex.colorSpace=SRGBColorSpace;
  const plane=(x:number,y:number,col:number)=>new Mesh(new BoxGeometry(x,.02,y),new MeshStandardMaterial({color:col,roughness:.86}));
  const grain=document.createElement("canvas");grain.width=1600;grain.height=1200;const g=grain.getContext("2d")!;
  g.fillStyle="#ad8667";g.fillRect(0,0,1600,1200);
  let seed=2703;const random=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
  for(let n=0;n<11000;n++){const y=random()*1200,x=random()*1600,len=random()*480+6;g.beginPath();g.strokeStyle=n%5?"rgba(67,43,36,.11)":"rgba(250,207,151,.22)";g.lineWidth=.3+random()*1.4;g.moveTo(x,y);g.bezierCurveTo(x+len*.3,y-3,x+len*.7,y+4,x+len,y+Math.sin(y*.08)*2);g.stroke();}
  const wood=new CanvasTexture(grain);wood.colorSpace=SRGBColorSpace;
  const desk=plane(5,4,0xffffff);desk.material.map=wood;desk.receiveShadow=true;cg.add(desk);
  const pad=new Group();pad.rotation.y=-.23;cg.add(pad);
  for(let i=0;i<3;i++){const p=plane(.85,1.19,0xe5dac8);p.position.set((i-1)*.016,.016+i*.007,(2-i)*.008);p.rotation.y=(i-2)*.007;p.castShadow=true;p.receiveShadow=true;pad.add(p);}
  const paper=new Mesh(new PlaneGeometry(.85,1.19),new MeshStandardMaterial({map:tex,roughness:.96}));paper.rotation.x=-Math.PI/2;paper.position.y=.045;paper.receiveShadow=true;pad.add(paper);
  const pen=new Group();pen.rotation.x=Math.PI/2;pen.rotation.z=.12;pen.position.set(.46,.024,-.1);pad.add(pen);
  const barrel=new Mesh(new CylinderGeometry(.009,.009,.65,12),new MeshStandardMaterial({color:0x33434d,roughness:.4}));barrel.castShadow=true;pen.add(barrel);
  const tip=new Mesh(new ConeGeometry(.009,.042,12),new MeshStandardMaterial({color:0xc1a17e}));tip.position.y=.346;tip.castShadow=true;pen.add(tip);
  const lead=new Mesh(new ConeGeometry(.0017,.009,10),new MeshStandardMaterial({color:0x353135}));lead.position.y=.365;pen.add(lead);
  camera.fov=35;camera.updateProjectionMatrix();camera.position.set(-.48,1.14,.92);camera.lookAt(-.02,0,-.04);
  render.render(cg,camera);const insert=save(.88);
  render.dispose();rig.release();return {background,insert};
}
Object.assign(window,{produce});
