import { firstEvening } from "../content/town/first-contact.ts";
import { paymentSeconds, shoppingMinutes } from "../content/town/shop-counter.ts";
import type { Journey, TownMoment } from "../observation/town.ts";

export type Vec3 = [number, number, number];
export interface Anchor {
  position: Vec3;
  yaw: number;
  camera: Vec3;
  target: Vec3;
  fov: number;
  path?: Vec3[];
  peer?: Vec3;
  peerYaw?: number;
  together?: Anchor;
}
export interface Location {
  file: string;
  indoors: boolean;
  anchors: Record<string,Anchor>;
  peers?: Vec3[];
  seating?: Record<string,Anchor>;
  peerSeats?: {position:Vec3; yaw:number}[];
  attendant?:Vec3;
  attendantYaw?:number;
  sun?: Vec3;
  lamps?: Vec3[];
  kettle?:Vec3;
}
// Use a fixed mark for a short stop; there is no second indoor route
// to simulate, store or ask the character to plan.
export function breakSpot(place:Location,id:string,action?:string|null){
  if(action==="window-break")return place.anchors.window;
  if(action==="shelf-break")return place.anchors["shelves:"+id];
}
const opposite=new WeakMap<Anchor,Anchor>();
// Follow a person, not a chair: switching focus cannot re-seat a whole room.
export function fixture(place:Location,key:string,town:TownMoment):Anchor{
  const spot=breakSpot(place,town.id,town.action?.id);
  if(spot)return spot;
  const person=key==="desk"?town.id:key==="table"||key==="bench"?town.action?.seat:undefined;
  const anchor=(person&&place.seating?.[person])||place.anchors[key]!;
  if(town.surveyed&&!person&&(key==="table"||key==="bench")&&town.action?.partners.length===1&&
     anchor.peer&&anchor.peerYaw!==undefined){
    // Both sides of the same invitation use the same pair of chairs.
    const shot=anchor.together??anchor;
    if(town.id<town.action.partners[0]!)return shot;
    let other=opposite.get(shot);
    if(!other){
      other={...shot,position:anchor.peer,yaw:anchor.peerYaw,peer:anchor.position,peerYaw:anchor.yaw};
      opposite.set(shot,other);
    }
    return other;
  }
  if(anchor.together&&anchor.peer&&town.present.some(p=>
    p.seat&&place.seating?.[p.seat]?.position.join()===anchor.peer!.join()))return anchor.together;
  return anchor;
}
export type Locations = Record<string,Location>;
export type Posture = "stand" | "sit" | "lie" | "transition";
export interface Clip {
  label: string;
  posture: Posture;
  loop: boolean;
  seconds: number;
  stride: number;
  bones: string[];
  props: string[];
  facilities: string[];
  lookDown?: [number,number][];
  lookAcross?: [number,number][];
  eyesClosed?: [number,number][];
  mouthContact?: [number,number][];
  lockHead?: boolean;
  classroomOnly?: boolean;
  sofaOnly?: boolean;
  strokes?: [number,number][][];
}
export type Clips = Record<string,Clip>;
export const familyOf=(name:string)=>name.split("__",1)[0]!;

export interface Binding {
  anchor: string;
  sequence: readonly string[];
  generic?: string;
  checkoutStart?: number;
}
const use = (anchor:string,...sequence:string[]): Binding => ({anchor, sequence});
const notes = use("desk","write");
const lesson = use("desk","lesson","write");
const reading = use("desk","read","flip");
const purchase = use("counter","buy");
const regularCheckout = {...purchase,checkoutStart:.45};
const meal = use("table","eat");
const discussion = ["listen_sit","talk_sit","gaze_sit"];
const neutral = use("default","breathe");
// A real clip is not necessarily a complete illustration of a compound task.
export const partial:Record<string,string>={
  "shop-display":"用一本书示意摆放",
  "compare-roles":"以交谈与记笔记示意核对",
};

// IDs, never localized strings. The logical facility stays in the public frame;
// the anchor names a specific, reachable camera/prop composition at that venue.
export const bindings: Readonly<Record<string,Binding>> = {
  walk:use("walkway","walk"), idle:neutral, drink:use("water","drink"),
  sleep:use("bed","sleep"), rest:use("living-room","sit"),
  "field-stroll":use("track","walk"),
  "warm-up":use("default","breathe","gaze"), "cool-down":use("default","breathe"),
  "school-kit":use("desk","lesson","write"),"run-notes":notes,
  "phone-time":use("living-room","scroll"),
  "change-books":use("desk","lesson","flip"),"window-break":use("default","gaze"),
  "shelf-break":use("shelves","browse","choose"),
  "sort-notes":use("desk","lesson","write"),
  "desk-rest":use("desk","listen_sit"),
  prepare:notes, homework:notes, "library-study":notes, "team-project":notes,
  "compare-roles":use("desk","lesson","talk_sit","listen_sit","write"),
  "lunch-seat":use("table",...discussion),
  "make-budget":notes, "school-exam":use("desk","write"),
  "morning-reading":reading, "morning-class":lesson, "afternoon-class":lesson,
  "school-board":use("notice-board","gaze"), "library-read":use("desk","read","flip","write"),
  "browse-books":use("shelves","browse","choose"), "buy-novel":purchase, read:reading,
  sketch:use("desk","draw"), "listen-music":use("living-room","music"),
  "listen-rain":use("window","window"), "balcony-view":use("balcony","window"),
  tidy:use("tidy","tidy"),
  // An empty sequence is intentional. No character or reflections in this shot.
  wash:use("privacy"), shower:use("privacy"), laundry:use("laundry","laundry"), cups:use("sink","dishes"),
  cook:use("kitchen","cook"), "cook-fresh":use("kitchen","cook"),
  "eat-home":meal, "eat-lunch":meal, "eat-bento":meal,
  "eat-bread":use("table","toast"),loaf:purchase,
  "buy-lunch":purchase, "buy-bento":purchase, staples:purchase, pantry:purchase, fresh:purchase,
  "restock-soap":purchase, milk:purchase, pudding:purchase, "buy-coffee":purchase,
  "drink-milk":use("default","drink_milk"), "eat-pudding":use("default","pudding"),
  "sit-cafe":use("table","sip"), "buy-ticket":purchase, movie:use("screen","movie"),
  "street-walk":use("walkway","walk"), "park-run":use("track","jog"), track:use("track","jog"),
  riverside:use("walkway","walk"), rooftop:use("lookout","window"),
  "park-bench":use("bench","bench"), "store-note":use("cabinet","put"), "read-note":use("cabinet","take"),
  "teacher-talk":use("table",...discussion), tutoring:use("table","listen_sit","write"),
  "family-call":use("living-room","call"), "talk-old-friend":use("bench",...discussion),
  "shared-reading":use("table","read","talk_sit","listen_sit"), "shop-display":use("shelves","sort"),
};

const campus = new Set(["classroom","library","field","canteen","rooftop","school"]);
const outdoor = new Set(["street","school","commerce","leisure","park","river"]);
// Use the adjacent outdoor section on the ACTUAL edge. No invented visits.
// Both school interiors on the classroom ↔ rooftop edge share the school entrance.
function road(j: Journey) {
  const from=j.nodes[j.leg]!, to=j.nodes[j.leg+1]!;
  const place = outdoor.has(from) ? from : outdoor.has(to) ? to :
    j.metres===undefined||campus.has(from)&&campus.has(to)?"school":"street";
  return {place, reverse:from==="school" && to==="street" || to==="room" || from==="classroom"};
}

export function shotFor(town: TownMoment) {
  const action=town.action;
  const {place,reverse}=town.journey ? road(town.journey) : {place:town.location!,reverse:false};
  let binding:Binding=action && Object.hasOwn(bindings,action.id) ? bindings[action.id]! :
    action ? {...neutral,generic:"通用站姿"} : neutral;
  const firstDesk=place==="room"&&town.id==="lead"&&action?.id==="idle"&&action.serial===0&&action.started===firstEvening;
  if (action?.id==="idle"||!action&&town.surveyed&&place==="classroom") {
    if (place==="room"||place.endsWith("-home")) binding=use("living-room","sit");
    if (firstDesk||place==="classroom"||place==="library") binding=use("desk","sit");
    if (place==="park") binding=use("bench","bench");
  }
  const checkout=town.surveyed&&action&&Object.hasOwn(shoppingMinutes,action.id)?
    {...purchase,checkoutStart:1-paymentSeconds*1000/(action.due-action.started)}:regularCheckout;
  if(action?.id==="loaf")binding=action.progress>=checkout.checkoutStart?checkout:use("counter","gaze");
  if (action && ["staples","pantry","fresh","restock-soap"].includes(action.id))
    binding=action.progress>=checkout.checkoutStart ? checkout : use(place==="supermarket" && action.id==="fresh" ? "produce" :
      place==="supermarket" && action.id==="restock-soap" ? "sundries" : "shelves","choose");
  if(action && place==="convenience" && ["buy-bento","milk","pudding"].includes(action.id))
    binding=action.progress>=checkout.checkoutStart ? checkout : use(action.id==="buy-bento"?"shelves":"drinks","choose");
  if(action && (action.id==="cook" || action.id==="cook-fresh") && action.progress<.35)
    binding=use("prep","cook_prep");
  if(action?.id==="tidy" && action.progress>=.58)
    binding=use("bedding","make_bed");
  if(place==="classroom"&&(action?.id==="eat-home"||action?.id==="eat-bento"))
    binding=use("desk","eat");
  if(place==="bakery"&&action?.id==="eat-bread")binding=use("bench","toast");
  if(place==="rooftop"&&(action?.id==="eat-home"||action?.id==="eat-bento"))
    binding=use("bench","eat");
  // Water can use the hands independently of classwork. Keep the seat.
  const drinking=town.concurrent.some(r=>r.id==="drink");
  if (drinking && ["desk","table","living-room","bench"].includes(binding.anchor))
    binding=use(binding.anchor,"drink_sit");
  const hint=action && partial[action.id];
  return {...binding,...firstDesk?{firstDesk:true as const}:{},...(hint?{generic:hint}:{}),place,reverse,leg:town.journey?.leg ?? -1,
    private:binding.anchor==="privacy", layered:drinking && binding.sequence[0]!=="drink_sit"};
}
export type Shot = ReturnType<typeof shotFor>;
