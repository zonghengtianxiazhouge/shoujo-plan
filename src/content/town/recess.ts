import type { ActionWorld } from "../../life/actions.ts";
import type { Aim } from "../../life/horizon.ts";
import { location, weatherAt } from "../../life/places.ts";
import { MINUTE } from "../../life/types.ts";

const diversions=["window-break","shelf-break","change-books"];
const pieces=(n:number)=>Math.round(n*16)/16;

// Short, uncredited alternatives. Flipping through a spine isn't a
// finished novel and changing textbooks doesn't finish any homework.
export function intermission(w:ActionWorld,until:number,company:number,byWindow:boolean,
  since:(...ids:string[])=>number,offers:Map<string,Aim|null>){
  const p=w.person,{focus,tempo,outward}=p.rhythm!;
  const t=p.traits,here=location(p),left=(until-w.now)/MINUTE;
  if(!here||left<=0)return;
  if(here==="classroom"&&left>=3&&p.attributes.water!<62&&since("drink")>70)
    offers.set("drink",{score:44,source:"break:thirst"});
  if(since(...diversions)<32||p.active.some(r=>diversions.includes(r.id)))return;
  const interest=t.detective??15,energy=p.attributes.energy!,order=t.responsible??50;
  const ease=p.mood.immediate.ease!,quiet=(t.social??33)-40;
  const offer=(id:string,score:number,minutes:number)=>{
    if(score>=17)offers.set(id,{score,minutes:pieces(minutes),source:"break:"+id});
  };
  const pages=interest*.47+focus*12+tempo*6-2-quiet*.16;
  // The round trip, opening hours and next bell are checked by the
  // same horizon as a longer outing. No off-site attendance check.
  if((here==="library"||here==="classroom")&&energy>27&&since("library-read","shelf-break")>270&&
      (interest>38||focus>.82))
    offer("shelf-break",pages,4.74+focus*.84+outward*.76-tempo*.51);
  if(here!=="classroom")return;
  if(!byWindow&&energy>18&&since("window-break","field-stroll","rooftop")>109){
    const rain=weatherAt(w.config,w.env,here)==="rain"?(t.rainy??15)*.24:0;
    const air=17+11*outward-8*focus+rain+Math.max(0,52-ease)*.22+quiet*.13-4*company;
    offer("window-break",air,3.86+outward*.88-tempo*.51+Math.min(1.48,left*.11));
  }
  if(since("change-books")>86)
    offer("change-books",.385*order+focus*9+company*4-2,2.85-tempo*.41+focus*.26);
}
