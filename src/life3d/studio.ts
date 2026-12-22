import { places } from "../content/town/map.ts";
import type { Expression } from "../observation/town.ts";
import { canInspect, type Framing } from "./camera.ts";
import { createStage } from "./stage.ts";
import { familyOf, bindings } from "./catalog.ts";
import { period, transfer } from "./routine.ts";
import { main, previewPose } from "./preview.ts";

const select=(id:string)=>document.getElementById(id) as HTMLSelectElement;
const clip=select("clip"), place=select("place"), anchor=select("anchor"), mood=select("emotion"), lens=select("lens");
const mode=select("mode"),roll=document.querySelector<HTMLButtonElement>("#roll")!;
const play=document.querySelector<HTMLButtonElement>("#play")!,canvas=document.querySelector("canvas")!,info=document.getElementById("info")!;
const compound:Record<string,[string,string]>={
  "library-read":["阅读与摘记","library/desk"],"shared-reading":["交流阅读笔记","library/table"],
  tutoring:["补课","library/table"],"compare-roles":["讨论与记录","classroom/desk"],
  "lunch-seat":["一起过午休","canteen/table"],
  "talk-old-friend":["公园谈心","park/bench"],"browse-books":["在书店挑书","bookstore/shelves"],
};
const seek=document.querySelector<HTMLInputElement>("#seek")!,rain=document.querySelector<HTMLInputElement>("#rain")!;
const output=document.querySelector("output")!,hour=select("hour");
const shots:Record<string,string>={
  walk:"street/walkway",jog:"park/track",sit_down:"park/bench",rise:"park/bench",bench:"park/bench",
  sleep:"room/bed",lie_down:"room/bed",get_up:"room/bed",
  arrive_notes:"room/desk",leave_notes:"room/desk",arrive_sketch:"room/desk",leave_sketch:"room/desk",
  cook_prep:"room/prep",make_bed:"room/bedding",
  lesson:"classroom/desk",write:"room/desk",draw:"room/desk",read:"library/desk",flip:"library/desk",
  eat:"canteen/table",sip:"cafe/table",drink:"room/water",cook:"room/kitchen",dishes:"room/sink",tidy:"room/tidy",
  laundry:"room/laundry",wash:"room/bath",window:"room/window",movie:"cinema/screen",
  choose:"supermarket/shelves",buy:"convenience/counter",sort:"bookstore/shelves",browse:"bookstore/shelves",
  put:"room/cabinet",take:"room/cabinet",
};
const names:Record<string,string>={
  default:"站立",walkway:"步道",desk:"书桌",bed:"床边",kitchen:"厨房",sink:"水槽",bath:"洗手台",privacy:"关门",
  prep:"备菜",bedding:"铺床",
  table:"桌前",water:"饮水处",balcony:"阳台",laundry:"晾衣处",cabinet:"柜子",window:"窗边",tidy:"整理桌面",
  "living-room":"沙发",track:"跑道",bench:"长椅",lookout:"远眺","notice-board":"公告栏",shelves:"货架",drinks:"冷藏柜",
  screen:"放映厅","screen-view":"银幕",produce:"果蔬区",sundries:"日用品",counter:"柜台","reading-chair":"阅读椅",vanity:"整理台",
};
const expressions:Record<Expression,string>={Calm:"平静",Smile:"微笑",Tired:"疲倦",Sad:"悲伤",Surprise:"惊讶",Upset:"不满"};
for(const [id,name] of Object.entries(expressions))mood.add(new Option(name,id));
const fail=(e:unknown)=>{info.textContent=String(e);console.error(e);};

async function open(){
  const stage=await createStage(canvas);
  for(const id in stage.locations)place.add(new Option(places[id]!.label,id));
  const inspectCast=new URLSearchParams(location.search).has("cast");
  stage.castView=inspectCast;
  const present=inspectCast ? [
    {id:"chinatsu",name:"藤原千夏",action:"idle"},
    {id:"shiori",name:"新朋友",action:"idle"},
    {id:"rina",name:"水野莉奈",action:"idle"},
  ] : [];
  let playing=true, elapsed=0, prev=0,edition=1;
  const long=()=>mode.value==="life";
  const duration=()=>long()?period:stage.clips[clip.value]!.seconds;
  function sequence(){
    if(!long())return [clip.value];
    const id=clip.value==="lesson"?"morning-class":clip.value;
    return compound[id]||id==="read"||id==="morning-class"?bindings[id]!.sequence:[clip.value];
  }
  function menu(id:string){
    roll.hidden=!long();
    clip.replaceChildren();
    for(const [key,m] of Object.entries(stage.clips)){
      if(key.includes("__")||long()&&!m.loop&&!transfer(key))continue;
      if(long()){
        clip.add(new Option(key==="write"?"书桌前备课":m.label,key));
      }else{
        const group=document.createElement("optgroup");group.label=m.label;
        for(const [n,v] of Object.entries(stage.clips))
          if(familyOf(n)===key)group.append(new Option(v.label,n));
        clip.append(group);
      }
    }
    if(long())for(const [id,[name]] of Object.entries(compound))clip.add(new Option(name,id));
    clip.value=id;
    if(!clip.value)clip.value="write";
  }
  function frame(){
    const privateShot=anchor.value==="privacy";
    const action=long()?{id:clip.value,serial:edition-1,started:0,segmentStart:0,due:86400000,progress:0,partners:[],facility:null}:null;
    const job=stage.update({
      town:{id:"lead",location:place.value,action,concurrent:[],present,expression:mood.value as Expression,journey:null},
      shot:{place:place.value,anchor:anchor.value,sequence:privateShot?[]:sequence(),reverse:false,leg:-1,private:privateShot,layered:false},
      time:Number(hour.value)*3600000,rate:1,paused:!playing,weather:rain.checked?"rain":"dry",
    });
    void job?.catch(fail);
  }
  function reset(){
    elapsed=prev=0;stage.reset();stage.lens.orbit=0;stage.lens.zoom=1;
    lens.options[2]!.disabled=anchor.value==="privacy"||!canInspect(sequence().map(familyOf));
    if(lens.selectedOptions[0]?.disabled)lens.value="life";
    stage.lens.framing=lens.value as Framing;
    info.textContent="正在加载…";
    frame();
  }
  function selectPlace(id?:string){
    anchor.replaceChildren(...Object.keys(stage.locations[place.value]!.anchors).map(id=>new Option(names[id]??id,id)));
    if(id)anchor.value=id;
    reset();
  }
  function preset(){
    const first=familyOf(sequence()[0]!);
    const home=stage.clips[first]!.posture==="sit"?"room/living-room":"room/default";
    const [id,key]=(compound[clip.value]?.[1]??shots[first]??home).split("/");
    place.value=id!;selectPlace(key);
  }
  const params=new URLSearchParams(location.search),focus=params.get("clip");
  if(focus&&!Object.hasOwn(stage.clips,focus))throw Error("没有这个动作："+focus);
  if(focus||params.has("single"))mode.value="single";
  if(params.get("lens")==="close")lens.value="close";
  menu(focus??"write");preset();
  if(inspectCast){place.value="classroom";selectPlace("default");}
  mode.onchange=()=>{
    const id=familyOf(compound[clip.value]?bindings[clip.value]!.sequence[0]!:clip.value);
    menu(id);
    if(clip.value===id)reset();else preset();
  };
  roll.onclick=()=>{edition++;reset();};
  clip.onchange=preset;
  function suggested(a:string){
    const id=previewPose(place.value,a);
    if(long()&&!stage.clips[id]!.loop&&!transfer(id)){mode.value="single";menu(id);}
    else clip.value=id;
  }
  place.onchange=()=>{
    const a=main[place.value]!;
    suggested(a);selectPlace(a);
  };
  anchor.onchange=()=>{suggested(anchor.value);reset();};
  const quality=select("quality");
  quality.onchange=()=>stage.quality(quality.value!=="low",quality.value==="enhanced");
  mood.onchange=rain.onchange=frame;
  hour.onchange=()=>{frame();stage.seek(elapsed);};
  const physics=document.querySelector<HTMLInputElement>("#physics")!;
  physics.onchange=()=>{stage.physics=physics.checked;};
  lens.onchange=()=>{stage.lens.framing=lens.value as Framing;stage.lens.orbit=0;stage.lens.zoom=1;};
  play.onclick=()=>{playing=!playing;play.textContent=playing?"暂停":"播放";frame();};
  seek.oninput=()=>{
    const d=duration(),start=long()?Math.floor(elapsed/d)*d:0;
    elapsed=start+Math.min(Number(seek.value),.99999)*d;
    stage.seek(elapsed);
  };
  canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId);
  canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId))stage.lens.orbit-=e.movementX*.008;};
  canvas.onwheel=e=>{stage.lens.zoom=Math.max(.38,Math.min(2,stage.lens.zoom+Math.sign(e.deltaY)*.095));};
  function render(now:number){
    if(stage.ready && stage.due(now)){
      const dt=prev?Math.min(.09,(now-prev)*.001):0;prev=now;
      const step=dt*Number(select("rate").value), d=duration();
      if(playing)elapsed+=step;
      stage.frame(step);
      const label=(place.value.endsWith("-home")?"澪仅作尺度参照 · ":"")+
        (long()?"第 "+edition+" 组 · 第 "+(1+Math.floor(elapsed/d))+" 段　":"")+stage.caption;
      if(info.textContent!==label)info.textContent=label;
      seek.value=String(elapsed%d/d);
      output.value=(elapsed%d).toFixed(1)+" / "+d+" 秒";
    }
    requestAnimationFrame(render);
  }
  requestAnimationFrame(render);
}
void open().catch(fail);
