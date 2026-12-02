import type { SimulationEngine } from "../core/engine.ts";
import { explicitWeatherAt } from "../life/places.ts";
import { lifeView } from "../life/runtime.ts";
import type { LifeConfig } from "../life/types.ts";
import { activities, lightNames, sceneKeys } from "./catalog.ts";
import type { Light, Observation, VisiblePerson } from "./types.ts";
import { primaryRun, townMoment } from "./town.ts";

type Person = ReturnType<typeof lifeView>["people"][number];
export function currentActivity(person: Person, life: LifeConfig) {
  const active = person.active;
  const primary = primaryRun(person, life);
  const asset = !life.economy && primary ? activities[primary.id] : undefined;
  const label = asset?.label ?? (primary ? life.actions[primary.id]!.label : "静静待着");
  const extra = active.filter(r => r !== primary).map(r => (!life.economy ? activities[r.id]?.label : undefined) ?? life.actions[r.id]!.label);
  return { label: [label, ...extra].join(" · "), primary: label, pose: asset?.pose ?? "stand" as const,
    line: asset?.line ?? (primary?.route ? `她正往${life.places[primary.route.nodes.at(-1)!]!.label}走。`
      : primary ? (label.startsWith("在") ? `她${label}。` : `她正在${label}。`) : "她安静地待在这里。"),
    speaking: active.some(r => life.actions[r.id]!.channels.includes("speech")),
    progress: primary?.route ? primary.progress : 0, also: extra };
}

export function observeWorld(engine: SimulationEngine, life: LifeConfig): Observation {
  const view = lifeView(engine, life);
  const { now, people, ordinary, environment } = view;
  const girl = people.find(p => p.role === "protagonist")!;
  const hour = new Date(now).getUTCHours();
  const light: Light = hour < 6 || hour >= 19 ? "night" : hour < 10 ? "morning" : hour < 17 ? "day" : "evening";
  const rain = girl.statuses.rain;
  const weather = explicitWeatherAt(life, environment, girl.place);
  const wet = weather === undefined ? !!rain && (rain.until === null || now < rain.until) : weather === "rain";
  const activity = currentActivity(girl, life);
  const visible = (p: Person): VisiblePerson => {
    const a = p === girl ? activity : currentActivity(p, life);
    const to=p.active.find(r=>r.counterpart && life.actions[r.id]!.channels.includes("speech"))?.counterpart;
    const partner=to && p.location!==null && people.find(other=>other.id===to && other.location===p.location);
    return { appearance: p === girl ? "girl" : "student", name: p.label,
      activity: partner ? `和${partner.label}说话` : a.label, pose: a.pose,
      speaking: a.speaking, ...(partner ? { talkingTo:partner.label } : {}), travelProgress: a.progress };
  };
  const peers = girl.location === null ? [] : people.filter(p => p !== girl && p.location === girl.location).map(visible);
  if (girl.location !== null) for (const p of ordinary.filter(p => p.place === girl.location)) {
    peers.push({ appearance: "clerk", name: p.label, activity: "值班", pose: "stand", speaking: false, travelProgress: 0 });
  }
  const place = girl.location ? life.places[girl.location]!.label : "小镇路上";
  const scene = girl.location ? sceneKeys[girl.location] ?? "unpictured" : "street";
  const indoors = life.economy && girl.location ? ["home","school","shop"].includes(life.places[girl.location]!.category ?? "") :
    ["classroom", "room", "shop"].includes(scene);
  const classroomLight={morning:"晨光从窗帘的缝隙落进来，照亮了靠窗的几张课桌。",
    day:"窗格的影子斜落在课桌上，桌沿镶着一道细细的亮边。",
    evening:"窗外天色渐晚，桌沿还留着一线暖光。",night:"窗外已经黑了，教室里的灯照着一排排课桌。"};
  const setting = wet ? (indoors ? "窗外下起了阵雨，雨线斜斜地掠过玻璃。" : "细密的雨丝落在路面上。") :
    scene === "classroom" ? classroomLight[light] :
    scene === "room" ? (light === "night" ? "窗外夜色渐深，屋里的一盏灯照亮了书页和床沿。" : `${lightNames[light]}落在窗边，映亮了屋里的一角。`) :
    scene === "shop" ? "柜台和书架之间，留着一条窄窄的过道。" : scene === "street" ? `小路浸在${lightNames[light]}里。` : `这里是${place}。`;
  return { time: now, paused: engine.paused || engine.ended, rate: engine.rate("online"), offlineRate: engine.rate("offline"),
    ...(life.id === "asakura-town.v1" ? { town:townMoment(life, view, girl) } : {}),
    weather: wet ? "rain" : "dry", light, scene, place, people: [visible(girl), ...peers],
    paragraphs: [setting + peers.map(p=>p.talkingTo===girl.label ? `${p.name}正在和她说话。` : `${p.name}也在这里。`).join(""),
      activity.line + (activity.also.length ? `她也在${activity.also.join("、")}。` : "")] };
}
