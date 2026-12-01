import type { Observation, Renderer } from "../../observation/types.ts";
import { character, writingHand } from "./character.ts";
import { defs } from "./environment.ts";
import { ellipse, project, sprite } from "./iso.ts";
import { layouts } from "./layouts.ts";

export function sceneRenderer(stage: HTMLElement): Renderer {
  let key="", minute=-1;
  return { render(o) {
    const layout=layouts[o.scene];
    const next=[o.scene,o.weather,o.light,...o.people.map(p=>[p.appearance,p.pose,p.speaking,p.talkingTo].join(":"))].join("|");
    stage.dataset.light=o.light; stage.dataset.weather=o.weather; stage.dataset.scene=o.scene;
    stage.classList.toggle("still",o.paused||o.rate===0);
    if(next!==key) {
      key=next; minute=-1;
      const items=layout.furnish();
      for(const [i,p] of o.people.entries()) {
        const [x,y,z,scale]=layout.anchor(p,i);
        const other=o.people.findIndex(v=>p.talkingTo===v.name);
        const [ox,oy]=other<0 ? [x,y] : layout.anchor(o.people[other]!,other);
        const facing=ox-oy<x-y ? -1 : 1;
        items.push({depth:x+y,markup:`<g data-actor="${i}"><g transform="scale(${scale*facing} ${scale})">${ellipse(0,0,0,14,4,"#485f6428")}${character(p)}</g></g>`});
        // Furniture and all actors use the same floor depth, including co-present NPCs.
        if(p.pose==="write") items.push({depth:x+y+49,markup:sprite(x,y,z,writingHand(p),scale)});
      }
      stage.innerHTML=`<svg id="diorama" viewBox="-308 -169 745 504" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        ${defs()}<g class="set-light">${layout.base(o)}${items.sort((a,b)=>a.depth-b.depth).map(i=>i.markup).join("")}</g>
        ${o.weather==="rain"&&o.scene==="street"?'<path d="M0 0 404 165.6 122 281.3-282 115.6Z" fill="url(#rain-glass)"/>':""}</svg>`;
    }
    for(const [i,p] of o.people.entries()) {
      const [x,y,z]=layout.anchor(p,i), [sx,sy]=project(x,y,z);
      stage.querySelector(`[data-actor="${i}"]`)!.setAttribute("transform",`translate(${sx.toFixed(2)} ${sy.toFixed(2)})`);
    }
    const value=Math.floor(o.time/60000);
    if(value!==minute) {
      minute=value;
      stage.querySelector("#hour-hand")?.setAttribute("transform",`rotate(${(value%720)/2})`);
      stage.querySelector("#minute-hand")?.setAttribute("transform",`rotate(${(value%60)*6})`);
    }
    stage.setAttribute("aria-label",`${o.place}，${o.people[0].name}正在${o.people[0].activity}。`);
  }};
}
