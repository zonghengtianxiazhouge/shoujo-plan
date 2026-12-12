import {CanvasTexture, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, type Object3D} from "three";
import type {Vec3} from "./catalog.ts";
import { mioPart } from "../content/town/moments.ts";

// Replaceable classroom lettering. Coordinates are in metres at the board face.
// Rasterise only when opening the scene. All graphics are drawn here.
function sheet(root:Object3D,p:Vec3,yaw:number,w:number,h:number,bg:string,density=352) {
  const c=document.createElement("canvas");
  c.width=Math.ceil(w*density);c.height=Math.ceil(h*density);
  const g=c.getContext("2d")!;
  g.scale(c.width/w,c.height/h);
  const box=(x:number,y:number,b:number,a:number,color:string)=>{
    g.fillStyle=color;g.fillRect(x,y,b,a);
  };
  box(0,0,w,h,bg);
  const ink=(s:string,x:number,y:number,size:number,color="#fef8df")=>{
    g.fillStyle=color;g.font=size+"px Georgia, KaiTi, serif";
    g.fillText(s,x,y);
  };
  const map=new CanvasTexture(c);map.colorSpace=SRGBColorSpace;map.anisotropy=4;
  const m=new Mesh(new PlaneGeometry(w,h),new MeshStandardMaterial({map}));
  m.position.fromArray(p);m.rotation.y=yaw;root.add(m);
  return {g,box,ink,m};
}

// Same local desktop and page centre as the existing pen animation.
export function workTable(root:Object3D){
  const {m,ink,box}=sheet(root,[0,.7386,.456],Math.PI,.25,.18,"#fffdf2",1600);
  m.rotation.x=Math.PI/2;
  ink("小组分工",.086,.035,.019,"#454b56");
  for(const y of [.053,.102,.151])box(.016,y,.218,.003,"#8799a1");
  box(.071,.053,.003,.1,"#8799a1");
  ink("澪",.03,.086,.019,"#2d4155");
  ink("莉奈",.021,.137,.019,"#2d4155");
  let filled=false;
  return (visible:boolean,showing:boolean)=>{
    m.visible=visible;
    if(!visible||filled===showing)return;
    filled=showing;
    // The returned page lies next to the lesson notebook, toward her classmate.
    m.position.x=showing?-.246:0;
    m.rotation.z=showing?-.15:0;
    box(.075,.058,.156,.039,"#fffdf2");
    if(showing)ink(mioPart,.077,.085,.017,"#634050");
    m.material.map!.needsUpdate=true;
  };
}

// Two open copies at the actual library table. When the rig lifts one,
// leave only the other on the wood. The markings are decorative, not text
// the player can read out of another character's private notebook.
export function readingPair(root:Object3D){
  function notebook(x:number,z:number,rotation:number,cover:string,mark:string){
    const {m,box}=sheet(root,[x,.722,z],Math.PI,.316,.216,cover,1400);
    m.rotation.x=Math.PI/2;m.rotation.z=rotation;
    box(.005,.004,.306,.206,"#fcf7e6");
    box(.155,.004,.006,.206,"#d1c5ad");
    for(const offset of [.017,.171]){
      box(offset,.027,.052,.004,cover);
      for(let k=0;k<9;k++){
        const y=.05+k*.017;
        box(offset,y,.125,.0012,"#bdc8c4");
        if(k===3)box(offset+.014,y-.008,.078,.01,mark);
        let u=0;
        for(let j=0;j<(k%3===2?6:11);j++){
          const width=.005+(7*j+3*k)%5*.001;
          box(offset+u,y-.006,width,.0025,cover);u+=width+.0031;
        }
      }
    }
    box(.27,0,.021,.036,mark);box(.022,.194,.012,.022,cover);
    return m;
  }
  const near=notebook(.065,.538,.09,"#744856","#ea9b90");
  const far=notebook(-.025,1.016,Math.PI-.14,"#2d5d66","#d9b962");
  return (together:boolean,holding:boolean)=>{
    near.visible=together&&!holding;
    far.visible=together;
  };
}

function blackboard(root:Object3D) {
  const {g,ink,box}=sheet(root,[4.471,1.779,0],-Math.PI/2,4.55,1.13,"#355454");
  for(let i=0;i<1600;i++)box(i*.753%4.55,i*.2987%1.13,.23,.024,"#f5f5fc03");
  ink("二次函数的图像",.23,.21,.107);
  box(.22,.252,.75,.006,"#fac589");
  ink("例    y = x² − 2x − 1",.24,.49,.088);
  ink("= (x − 1)² − 2",.55,.65,.082);
  ink("顶点   (1, −2)",.42,.908,.076,"#fac589");
  ink("平移：先向右 1 单位",2.75,.37,.086);
  ink("再向下 2 单位",3,.55,.086);
  ink("对称轴  x = 1",2.85,.86,.085,"#fac589");
  const x=1.86,y=.632,u=.16;
  box(x-.45,y,1.11,.006,"#cfd8ca");
  box(x,.14,.006,.91,"#cfd8ca");
  for(let i=-2;i<=3;i++)box(x+i*u,y-.014,.006,.029,"#cfd8ca");
  ink("x",x+.67,y,.064);ink("y",x-.01,.11,.064);ink("O",x-.066,y+.063,.05);
  g.strokeStyle="#ffce8a";g.lineWidth=.009;
  g.beginPath();
  for(let t=-2.2;t<=2.21;t+=.02)g.lineTo(x+(t+1)*u,y+(2-t*t)*u);
  g.stroke();g.setLineDash([.025,.015]);g.lineWidth=.005;
  g.beginPath();g.moveTo(x+u,.16);g.lineTo(x+u,.96);g.stroke();
  box(4.04,.1,.005,.91,"#bfd1ca");
  ink("练习",4.17,.51,.065);ink("①  ②",4.17,.65,.065);
}

function notices(root:Object3D) {
  const {ink,box,g}=sheet(root,[-4.528,1.65,-1.5],Math.PI/2,4.38,1,"#4d7167");
  const papers=["#e6d4b0","#e9e5d3","#94bdcf","#f7ebe0","#e1b9a3"];
  const titles=["卫生值日","图书借阅","合唱","教室守则","校园风景","运动与健康","失物招领","校内通讯"];
  titles.forEach((s,i)=>{
    const w=.38+(i%2)*.062,h=w*1.39;
    g.save();g.translate(.1+i*.529,.12+(.15*i)%.21);g.rotate(.017*Math.cos(i));
    box(.01,.014,w,h,"#11323870");box(0,0,w,h,papers[i%5]!);
    ink(s,.042,.118,.052,"#334456");
    box(.044,.145,w-.088,.009,"#933944");
    if(i===2||i===4){
      box(.03,.18,w-.06,.26,"#516883");
      ink(i===2?"♫":"☾",.11,.372,.157);
    }else for(let k=0;k<9;k++)box(.046,.18+k*.033,w-.097-(k%3)*.043,.006,"#937d70");
    box(w*.47,.009,.02,.02,"#913d48");g.restore();
  });
  const t=sheet(root,[4.457,1.78,-3.29],-Math.PI/2,.97,.66,"#e7dfc4");
  t.ink("课程安排",.326,.1,.07,"#334660");
  ["早读","上午课程","午间休息","下午课程"].forEach((n,i)=>{
    t.box(.04,.146+i*.115,.89,.11,i%2?"#f3eee3":"#bed4cd");
    t.ink(n,.41,.222+i*.115,.046,"#445757");
    t.ink(String(i+1),.11,.222+i*.115,.051,"#596b6b");
  });
}

export function schoolPrint(root:Object3D,id:string) {
  if(id==="classroom"){blackboard(root);notices(root);}
  if(id==="canteen")["今日套餐","米饭 · 汤","小菜"].forEach((label,i)=>{
    const front=sheet(root,[[-4.2,-.51,2.75][i]!,2.44,-2.61],0,2.03,.35,"#2d545c");
    front.ink("0"+(i+1),.1,.263,.244,"#ffd181");front.ink(label,.53,.237,.147);
    const panel=sheet(root,[-2.08+1.39*i,2.231,-5.872],0,1.21,.50,"#f1ddb3");
    panel.box(.03,.04,.027,.42,"#be6446");panel.ink(label,.18,.305,.137,"#473941");
  });
}
