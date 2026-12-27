import { mountAtlas } from "./paper-map.ts";
import { onChart } from "./atlas-position.ts";
import type { Observation } from "../observation/types.ts";
import type { PlayerRuntime } from "./runtime.ts";
import { element, pageSection } from "./reading-elements.ts";

/** Life and exploration both use the surveyed atlas. This view cannot issue travel commands. */
export function createTownMap(world: Pick<PlayerRuntime,"holdMap"|"town">, view: () => Observation, close: () => void) {
  const node=pageSection("town");
  node.setAttribute("aria-label","小镇地图");
  node.dataset.noSwipe="";
  let atlas:ReturnType<typeof mountAtlas>|undefined;
  let release:(()=>void)|undefined;
  function leave(){
    release?.();release=undefined;
    atlas?.dispose();atlas=undefined;
    node.replaceChildren();node.classList.remove("street-chart");
  }
  function refresh(){
    if(atlas&&release)return;
    const hold=world.holdMap();
    if(atlas&&!hold)return;
    const moment=view().town;
    if(!moment){hold?.();return;}
    if(atlas)leave();
    release=hold;
    node.classList.add("street-chart");
    const holder=element("div","chart-holder");node.append(holder);
    const directory:readonly {label:string;id?:string;status?:string}[]=world.town();
    atlas=mountAtlas(holder,{...onChart(moment),close,status:id=>directory.find(p=>p.id===id)?.status});
  }
  return {node,refresh,leave,back:()=>atlas?.back()??false,
    locateScene(scene:Observation){
      if(scene.town)atlas?.locate(onChart(scene.town,scene.station));
    }};
}
