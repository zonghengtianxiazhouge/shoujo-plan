import type { PlayerRuntime } from "./runtime.ts";
import { element, setText, timeLabel } from "./reading-elements.ts";

export function watchControl(root:HTMLElement,world:PlayerRuntime,select:(id:string)=>void){
  const button=element("button","scene-hud"),menu=element("section","watch-menu");
  button.type="button";button.id="watch-target";button.hidden=true;
  menu.popover="auto";menu.id="watch-menu";menu.setAttribute("aria-label","切换观察对象");
  button.popoverTargetElement=menu;button.setAttribute("aria-controls",menu.id);
  button.title="切换跟随与地点";
  const cast=element("div"),places=element("div");
  menu.append(element("h3","","跟随同学"),cast,element("h3","","留在这里"),places,
    element("p","","只记下你在场时的见闻。神明的声音，仍然只有澪能听见。"));
  const lines=element("aside","scene-hud");lines.id="watch-caption";lines.hidden=true;
  lines.setAttribute("aria-live","polite");lines.setAttribute("aria-label","现场");
  root.append(button,menu,lines);
  let bound:PlayerRuntime["watch"],previous="",last=0;
  function close(){
    if(menu.matches(":popover-open"))menu.hidePopover();
    lines.hidden=true;lines.replaceChildren();
  }
  function refresh(site:string|null|undefined,caption:boolean,projection:boolean|"transition"){
    const w=world.watch;
    if(bound!==w){
      close();bound=w;previous="";cast.replaceChildren();places.replaceChildren();
      button.hidden=!w;
      for(const {id,name} of w?.options??[]){
        const b=element("button","",name);b.type="button";b.dataset.watch=id;
        b.onclick=()=>{close();select(id);button.focus({preventScroll:true});};
        (id.startsWith("@")?places:cast).append(b);
      }
    }
    if(!w)return;
    const {target}=w.sight;
    if(previous!==target){
      close();previous=target;
      const atPlace=target.startsWith("@"),name=w.options.find(x=>x.id===target)!.name;
      const shortName=target==="lead"?"澪":name.slice(-2);
      button.dataset.short=atPlace?"驻点":shortName;
      setText(button,atPlace?"驻留 · "+name:"跟随 · "+shortName);
      button.setAttribute("aria-label","切换观察对象，当前"+name);
      for(const b of menu.querySelectorAll<HTMLButtonElement>("button"))
        b.setAttribute("aria-pressed",String(b.dataset.watch===target));
    }
    const added=w.sample(!!site&&projection,site??undefined);
    const now=performance.now();
    if(!site||now-last>16000)lines.replaceChildren();
    if(added.length){
      last=now;
      for(const row of added){
        const p=element("p",row.speech?"said":"");
        p.append(element("time","",timeLabel(row.at)),document.createTextNode(row.text));
        lines.append(p);
      }
      while(lines.childElementCount>3)lines.firstChild!.remove();
    }
    lines.hidden=!caption||!lines.childElementCount;
  }
  return {refresh,close};
}
