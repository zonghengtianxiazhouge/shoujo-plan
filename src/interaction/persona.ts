import { shortText } from "../model/language.ts";
import type { LifeConfig, Metrics } from "../life/types.ts";

export const groups = ["兴趣","习惯","价值","性格"] as const;
type Group = typeof groups[number];
export type Tendency = { key: string; group: Group; label: string; inclination: string; initial: number;
  speech?: { ordinary: string; familiarAtEase?: string } };
export type Goal = { id: string; label: string };
export type CharacterCard = {
  version: 1; id: string; name: string; reading: string; age: number | null; schoolYear: string;
  heightCm: number | null; birthday: [number, number] | null; appearance: string[]; background: string[];
  opening: string[]; constitution: string[]; unresolved: string[]; tendencies: Tendency[]; goals: Goal[];
};
export const cardIdentity = (c: CharacterCard) => c.name + "，" + c.schoolYear;
// Practice may reinforce a registered habit or interest, never turn a
// motivation for picking an action (e.g. responsibility) into one.
export function practiceTrait(card: CharacterCard, key: string | undefined) {
  return key === undefined ? undefined : card.tendencies.find(t => t.key === key && (t.group === "兴趣" || t.group === "习惯"));
}
const levels = ["略有","较为","明显"] as const;
const separator = "；";
function exact(value: object, fields: string) {
  if (!value || Array.isArray(value) || Object.keys(value).sort().join(" ") !== fields.split(" ").sort().join(" "))
    throw Error("人物配置字段不符");
}
function phrase(value: string, max = 100) {
  if (shortText(value,max) !== value || /[；\r\n]/u.test(value)) throw Error("人物配置短语无效");
}
function distinct(ids: string[]) {
  if (new Set(ids).size !== ids.length) throw Error("人物配置重复");
}
export function validateCard(c: CharacterCard, life: LifeConfig, actor: string) {
  exact(c,"version id name reading age schoolYear heightCm birthday appearance background opening constitution unresolved tendencies goals");
  const id = (s: string) => { if (!/^[a-z][a-z0-9-]{0,47}$/.test(s)) throw Error("人物配置编号无效"); };
  id(c.id);
  if (c.version !== 1 || c.age !== null && (!Number.isSafeInteger(c.age) || c.age<0 || c.age>130) ||
    c.heightCm !== null && (!Number.isFinite(c.heightCm) || c.heightCm<=0 || c.heightCm>300)) throw Error("人物档案版本或身体资料无效");
  if (c.birthday !== null) {
    if (!Array.isArray(c.birthday) || c.birthday.length!==2) throw Error("生日无效");
    const [month,day] = c.birthday;
    if(!Number.isInteger(month) || month<1 || month>12 ||
      !Number.isInteger(day) || day<1 || day>new Date(Date.UTC(2000,month,0)).getUTCDate()) throw Error("生日无效");
  }
  for(const v of [c.name,c.reading,c.schoolYear]) phrase(v,48);
  for(const list of [c.appearance,c.background,c.opening,c.constitution,c.unresolved]){
    if(!Array.isArray(list) || list.length>32) throw Error("人物档案过长");
    list.forEach(v=>phrase(v,200));
  }
  if(c.tendencies.length>32 || c.goals.length>6) throw Error("人物卡超出槽位");
  for(const t of c.tendencies){
    exact(t,"key group label inclination initial"+(Object.hasOwn(t,"speech") ? " speech" : ""));
    if (t.speech !== undefined) {
      exact(t.speech, "ordinary"+(Object.hasOwn(t.speech,"familiarAtEase") ? " familiarAtEase" : ""));
      phrase(t.speech.ordinary, 64);
      if (t.speech.familiarAtEase !== undefined) phrase(t.speech.familiarAtEase, 64);
    } id(t.key); phrase(t.label,24); phrase(t.inclination,60);
    if(!groups.includes(t.group) || !Number.isFinite(t.initial) || t.initial<0 || t.initial>100 ||
      !Object.hasOwn(life.actors[actor]!.traits,t.key)) throw Error("未注册的人格特质");
  }
  for(const g of c.goals){ exact(g,"id label"); id(g.id); phrase(g.label,48); }
  distinct(c.tendencies.map(t=>t.key)); distinct(c.tendencies.map(t=>t.label)); distinct(c.goals.map(g=>g.id)); distinct(c.goals.map(g=>g.label));
}
function token(t: Tendency, level: number) {
  return levels[level]! + t.label + (level > 0 ? "（"+t.inclination+"）" : "");
}
// Order is defined by the card revision, independent of insertion order in a restored Person.
export function tendencyLines(c: CharacterCard, current: Metrics, bands: [number,number]) {
  return groups.map(group=>c.tendencies.filter(t=>t.group===group && (current[t.key]??0)>0).map(t=>{
    const n=current[t.key]!;
    return token(t,n<bands[0]?0:n<bands[1]?1:2);
  }).join(separator));
}
// Only registered, currently expressed tendencies may acquire a delivery cue.
export function speechLines(card: CharacterCard, frozen: string[], familiarAtEase: boolean) {
  return groups.map((group, index) => {
    const replacements = new Map<string,string>();
    for (const t of card.tendencies) {
      if (t.group !== group || !t.speech) continue;
      const cue = (familiarAtEase && t.speech.familiarAtEase) || t.speech.ordinary;
      for (const level of [1, 2]) replacements.set(token(t, level), levels[level]! + t.label + "（" + cue + "）");
    }
    return frozen[index]!.split(separator).map(part => replacements.get(part) ?? part).join(separator);
  });
}
export function orderedSubset(line: string, alternatives: string[][]) {
  if(!line) return true;
  let last=-1;
  return line.split(separator).every(part=>{
    const i=alternatives.findIndex(choices=>choices.includes(part));
    if(i<=last) return false;
    last=i; return true;
  });
}
export function validTendencies(c: CharacterCard, lines: string[]) {
  return groups.every((group,i)=>orderedSubset(lines[i]!,c.tendencies.filter(t=>t.group===group).map(t=>levels.map((_,j)=>token(t,j)))));
}
