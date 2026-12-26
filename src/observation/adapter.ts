import type { SimulationEngine } from "../core/engine.ts";
import { explicitWeatherAt } from "../life/places.ts";
import { lifeView } from "../life/runtime.ts";
import type { LifeConfig } from "../life/types.ts";
import { activities, lightNames, sceneKeys } from "./catalog.ts";
import type { Light, Observation, VisiblePerson } from "./types.ts";
import { lunchService } from "../content/town/lunch-wave.ts";
import { isTownLife, passage, primaryRun, townMoment } from "./town.ts";
import { shortActivity } from "./activity-labels.ts";
import { publicTransition } from "./prose-transition.ts";
import { townParagraphs } from "./town-prose.ts";

// The shared observation DTO keeps its shape. The desktop build drops the
// standalone page's prose generator, including its extra history reads.
declare const __SHOUJO_DESKTOP__:boolean;

type Person = ReturnType<typeof lifeView>["people"][number];
export function currentActivity(person: Person, life: LifeConfig) {
  const active = person.active;
  const official = isTownLife(life);
  const primary = primaryRun(person, life);
  const asset = !life.economy && primary ? activities[primary.id] : undefined;
  const destination = primary?.route && life.places[primary.route.nodes.at(-1)!]?.label;
  const label = official
    ? destination ? `前往${destination}` : primary ? shortActivity(primary.id,life.actions[primary.id]!.label) : "暂歇"
    : asset?.label ?? (primary ? life.actions[primary.id]!.label : "静静待着");
  const extra = active.filter(r => r !== primary).map(r => (!life.economy ? activities[r.id]?.label : undefined) ?? life.actions[r.id]!.label);
  return { label: official ? label : [label, ...extra].join(" · "), primary: label, pose: asset?.pose ?? "stand" as const,
    line: typeof __SHOUJO_DESKTOP__!=="undefined" && __SHOUJO_DESKTOP__ ? "" : asset?.line ?? (primary?.route ? `她正往${life.places[primary.route.nodes.at(-1)!]!.label}走。`
      : primary ? (label.startsWith("在") ? `她${label}。` : `她正在${label}。`) : "她安静地待在这里。"),
    speaking: active.some(r => life.actions[r.id]!.channels.includes("speech")),
    progress: primary?.route ? primary.progress : 0, also: extra };
}

export function observeWorld(engine: SimulationEngine, life: LifeConfig, target="lead"): Observation {
  const view = lifeView(engine, life);
  const { now, people, ordinary, environment } = view;
  const lead=people.find(p=>p.role==="protagonist")!;
  const site=target.startsWith("@")?target.slice(1):undefined;
  const girl=people.find(p=>site?p.location===site:p.id===target)??lead;
  const hour = new Date(now).getUTCHours();
  const light: Light = hour < 6 || hour >= 19 ? "night" : hour < 10 ? "morning" : hour < 17 ? "day" : "evening";
  // A place has no protagonist. Do not follow the first person to leave it.
  if(site&&girl.location!==site){
    const place=life.places[site]!.label,weather=explicitWeatherAt(life,environment,site);
    const activity="暂时没有同学在这里";
    return {time:now,paused:engine.paused||engine.ended,rate:engine.rate("online"),offlineRate:engine.rate("offline"),
      light,place,scene:sceneKeys[site]??"unpictured",weather:weather==="rain"?"rain":"dry",
      ...(weather?{weatherLabel:weather==="rain"?"雨":weather==="clear"?"晴":"阴"}:{}),
      station:site,town:{...(environment.circulation?{surveyed:true}:{}),id:target,location:site,action:null,concurrent:[],journey:null,expression:"Calm",present:[]},
      people:[{appearance:"student",name:place,activity,pose:"stand",speaking:false,travelProgress:0}],
      paragraphs:typeof __SHOUJO_DESKTOP__!=="undefined" && __SHOUJO_DESKTOP__?[]:[place+"。"+activity+"。"]};
  }
  const rain = girl.statuses.rain;
  const town = isTownLife(life) ? townMoment(life, view, girl) : undefined;
  const weatherAt = (place:string)=>explicitWeatherAt(life,environment,place);
  const journey = town?.journey;
  const legStart = journey && weatherAt(journey.nodes[journey.leg]!);
  const legEnd = journey && weatherAt(journey.nodes[journey.leg+1]!);
  // A route crosses places; the origin's weather alone is not weather along the leg.
  const weather = journey ? (legStart === legEnd ? legStart : undefined) : weatherAt(girl.place);
  const wet = weather === undefined ? !journey && !!rain && (rain.until === null || now < rain.until) : weather === "rain";
  const weatherLabel = wet ? "雨" : weather === "clear" ? "晴" : weather === "cloudy" ? "阴" : undefined;
  const activity = currentActivity(girl, life);
  const waiting=journey&&passage(journey).waiting;
  if(waiting)activity.primary=activity.label="在道口等电车";
  if(town?.action?.queue&&town.action.due-now>lunchService*60_000)
    activity.primary=activity.label="排队等午饭";
  const visible = (p: Person): VisiblePerson => {
    const a = p === girl ? activity : currentActivity(p, life);
    const to=p.active.find(r=>r.counterpart && life.actions[r.id]!.channels.includes("speech"))?.counterpart;
    const partner=to && p.location!==null && people.find(other=>other.id===to && other.location===p.location);
    return { appearance: p === girl ? "girl" : "student", name: town && p === lead ? "澪" : p.label,
      activity: partner ? (town ? `与${partner === lead ? "澪" : partner.label}交谈` : `和${partner.label}说话`) : a.label, pose: a.pose,
      speaking: a.speaking, ...(partner ? { talkingTo:town && partner === lead ? "澪" : partner.label } : {}), travelProgress: a.progress };
  };
  const peers = girl.location === null ? [] : people.filter(p => p !== girl && p.location === girl.location).map(visible);
  for(const other of town?.passers??[])peers.push({
    appearance:"student",name:other.id==="lead"?"澪":other.name,activity:other.waiting?"在等电车":"也在这段路上",
    pose:other.waiting?"stand":"walk",speaking:false,travelProgress:0,
  });
  if (girl.location !== null) for (const p of ordinary.filter(p => p.place === girl.location)) {
    peers.push({ appearance: "clerk", name: town && p === girl ? "澪" : p.label, activity: "值班", pose: "stand", speaking: false, travelProgress: 0 });
  }
  const onCampus=town?.surveyed&&journey&&[journey.nodes[journey.leg]!,journey.nodes[journey.leg+1]!]
    .every(k=>life.places[k]?.parent==="school"||k==="school");
  const place = girl.location ? life.places[girl.location]!.label : waiting?"铁路道口":onCampus?"校园里":"小镇路上";
  const scene = girl.location ? sceneKeys[girl.location] ?? "unpictured" : "street";
  const frame:Observation = { time: now, paused: engine.paused || engine.ended, rate: engine.rate("online"), offlineRate: engine.rate("offline"),
    ...(town ? { town,...site?{station:site}:{} } : {}),
    weather: wet ? "rain" : "dry", ...(weatherLabel ? { weatherLabel } : {}), light, scene, place, people: [visible(girl), ...peers],
    paragraphs:[] };
  if(typeof __SHOUJO_DESKTOP__==="undefined" || !__SHOUJO_DESKTOP__){
    const indoors = life.economy && girl.location ? ["home","school","shop"].includes(life.places[girl.location]!.category ?? "") :
      ["classroom", "room", "shop"].includes(scene);
    const classroomLight={morning:"晨光从窗帘的缝隙落进来，照亮了靠窗的几张课桌。",
      day:"窗格的影子斜落在课桌上，桌沿镶着一道细细的亮边。",
      evening:"窗外天色渐晚，桌沿还留着一线暖光。",night:"窗外已经黑了，教室里的灯照着一排排课桌。"};
    const setting = wet ? (indoors ? "窗外下起了阵雨，雨线斜斜地掠过玻璃。" : "细密的雨丝落在路面上。") :
      scene === "classroom" ? classroomLight[light] :
      scene === "room" ? (light === "night" ? "窗外夜色渐深，屋里的一盏灯照亮了书页和床沿。" : `${lightNames[light]}落在窗边，映亮了屋里的一角。`) :
      scene === "shop" ? "柜台和书架之间，留着一条窄窄的过道。" : scene === "street" ? `小路浸在${lightNames[light]}里。` : `这里是${place}。`;
    const paragraphs=town
      ? site||girl!==lead ? [
          waiting?girl.label+"正在道口等电车通过。":
          journey?girl.label+"正从"+journey.labels[journey.leg]+"走向"+journey.labels[journey.leg+1]+"。":
            activity.primary==="浴室门关着"?"浴室门关着。":girl.label+"在"+place+"。"+activity.primary+"。",
          ...peers.filter(p=>p.appearance==="student").map(p=>p.name+(journey?"":"也在这里，")+p.activity+"。")
        ]:townParagraphs(town,"澪",place,girl.location===null ? [] : life.places[girl.location]?.facilities??[],now,weatherLabel,publicTransition(engine,life,town,"澪"))
      : [setting + peers.map(p=>p.talkingTo===girl.label ? `${p.name}正在和她说话。` : `${p.name}也在这里。`).join(""),
        activity.line + (activity.also.length ? `她也在${activity.also.join("、")}。` : "")];
    return { ...frame, paragraphs };
  }
  return frame;
}
