import { places } from "../content/town/map.ts";
import type { Expression } from "../observation/town.ts";
import { canInspect, type Framing } from "./camera.ts";
import { createStage } from "./stage.ts";
import { main, previewPose } from "./preview.ts";

const select=(id:string)=>document.getElementById(id) as HTMLSelectElement;
const clip=select("clip"), place=select("place"), anchor=select("anchor"), mood=select("emotion"), lens=select("lens");
const play=document.querySelector("button")!,canvas=document.querySelector("canvas")!,info=document.getElementById("info")!;
const seek=document.querySelector<HTMLInputElement>("#seek")!,rain=document.querySelector<HTMLInputElement>("#rain")!;
const output=document.querySelector("output")!,hour=select("hour");
const shots:Record<string,string>={
  walk:"street/walkway",jog:"park/track",sit_down:"park/bench",rise:"park/bench",bench:"park/bench",
  sleep:"room/bed",lie_down:"room/bed",get_up:"room/bed",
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
  for(const [id,m] of Object.entries(stage.clips))clip.add(new Option(m.label+" · "+id,id));
  for(const id in stage.locations)place.add(new Option(places[id]!.label,id));
  let playing=true, elapsed=0, prev=0;
  function frame(){
    const privateShot=anchor.value==="privacy";
    const job=stage.update({
      town:{id:"lead",location:place.value,action:null,concurrent:[],present:[],expression:mood.value as Expression,journey:null},
      shot:{place:place.value,anchor:anchor.value,sequence:privateShot?[]:[clip.value],reverse:false,leg:-1,private:privateShot,layered:false},
      time:Number(hour.value)*3600000,rate:1,paused:!playing,weather:rain.checked?"rain":"dry",
    });
    stage.seek(elapsed);
    void job?.catch(fail);
  }
  function reset(){
    elapsed=prev=0;stage.reset();stage.lens.orbit=0;stage.lens.zoom=1;
    lens.options[2]!.disabled=!canInspect([clip.value]);
    if(lens.selectedOptions[0]?.disabled)lens.value="life";
    stage.lens.framing=lens.value as Framing;
    info.textContent=(place.value.endsWith("-home")?"澪仅作尺度参照 · ":"")+"拖动画面转动视角 · 滚轮缩放";
    frame();
  }
  function selectPlace(id?:string){
    anchor.replaceChildren(...Object.keys(stage.locations[place.value]!.anchors).map(id=>new Option(names[id]??id,id)));
    if(id)anchor.value=id;
    reset();
  }
  function preset(){
    const home=stage.clips[clip.value]!.posture==="sit"?"room/living-room":"room/default";
    const [id,key]=(shots[clip.value]??home).split("/");
    place.value=id!;selectPlace(key);
  }
  clip.value="write";preset();
  clip.onchange=preset;
  place.onchange=()=>{
    const a=main[place.value]!;
    clip.value=previewPose(place.value,a);selectPlace(a);
  };
  anchor.onchange=()=>{clip.value=previewPose(place.value,anchor.value);reset();};
  select("quality").onchange=()=>stage.quality(select("quality").value==="high");
  mood.onchange=hour.onchange=rain.onchange=frame;
  lens.onchange=()=>{stage.lens.framing=lens.value as Framing;stage.lens.orbit=0;stage.lens.zoom=1;};
  play.onclick=()=>{playing=!playing;play.textContent=playing?"暂停":"播放";frame();};
  seek.oninput=()=>{elapsed=Number(seek.value)*stage.clips[clip.value]!.seconds;stage.seek(elapsed);};
  canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId);
  canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId))stage.lens.orbit-=e.movementX*.008;};
  canvas.onwheel=e=>{stage.lens.zoom=Math.max(.38,Math.min(2,stage.lens.zoom+Math.sign(e.deltaY)*.095));};
  function render(now:number){
    if(stage.ready && stage.due(now)){
      const dt=prev?Math.min(.09,(now-prev)*.001):0;prev=now;
      const step=dt*Number(select("rate").value), d=stage.clips[clip.value]!.seconds;
      if(playing)elapsed+=step;
      stage.frame(step);
      seek.value=String(elapsed%d/d);
      output.value=(elapsed%d).toFixed(1)+" / "+d+" 秒";
    }
    requestAnimationFrame(render);
  }
  requestAnimationFrame(render);
}
void open().catch(fail);
