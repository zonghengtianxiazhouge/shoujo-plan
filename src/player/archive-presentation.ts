import { places } from "../content/town/map.ts";
import { publicPassage } from "../content/town/power-rules.ts";
import type { ArchiveEntry } from "../core/world.ts";

// Filters are player projections, not codecs: never remove or edit records in the shelf or manual save.
export const publicArchiveKinds = {
  "life.experience":"经历","life.conversation":"对话","life.diary":"日记","life.intervention":"你的干预","life.ending":"结局",
} as const;
export const fullArchiveKinds = {...publicArchiveKinds,"life.change":"数值变化","life.portrait":"人物状态"} as const;
export const endingHeading = (kind:"good"|"bad") => kind==="good"?"GOOD END · 柳暗花明又一村":"BAD END · 当时只道是寻常";

// Read-only timelines contain text, not operation objects. Keep player words and files intact,
// but never pass unrecognized receipt text (extension IDs, private metrics or quantities) into ordinary reading.
const neutralReceipts=new Set(["完成了一次干预","登记了一次机会","调整了已登记的机会","撤回了一次机会","创建了地点","增设了设施","增设了活动","安排了新人物","调整了日程"]);
const publicPlaces=new Set(Object.values(places).map(p=>p.label));
const publicPeople = new Set(["澪","藤原千夏","水野莉奈","小林诗织","当事人"]);
function publicReceipt(text:string) {
  const [,prefix="",body=""]=/^(你的神谕：|你的愿望|你)([\s\S]*)。$/u.exec(text)??[];
  const who=prefix||"你";
  const receipt=(s:string)=>who+s+"。";
  const adjust=/^为(.+?)(增加了|减少了)\d+(?:\.\d+)?(?:e[+-]?\d+)?(元|份.+)$/u.exec(body);
  if(adjust) {
    const name=adjust[1]==="朝仓澪"?"澪":adjust[1]!, person=publicPeople.has(name)?name:"当事人", item=adjust[3]==="元"?"钱":"物品";
    return receipt((adjust[2]==="增加了"?"给"+person+"送去了":"从"+person+"那里取走了")+"一些"+item);
  }
  // Public-only exports can be fed into this projection again after re-opening.
  if (/^(?:给(?:澪|藤原千夏|水野莉奈|小林诗织|当事人)送去了|从(?:澪|藤原千夏|水野莉奈|小林诗织|当事人)那里取走了)一些(?:钱|物品)$/u.test(body)
    || neutralReceipts.has(body))return receipt(body);
  const weather=/^把(.+)的天气改为(阵雨|晴天)$/u.exec(body);
  if(weather) return publicPlaces.has(weather[1]!)?receipt(body):receipt("改变了一处地点的天气");
  const release=/^在(.+)解除了人工天气$/u.exec(body);
  if(release)return receipt(publicPlaces.has(release[1]!)?body:"在一处地点解除了人工天气");
  const door=/^(临时关闭了|临时开放了)(.+?)（(\d+) 分钟）$/u.exec(body);
  if(door&&publicPassage.durations.some(minutes=>String(minutes)===door[3]))
    return receipt(door[1]!+(publicPlaces.has(door[2]!)?door[2]!:"一处地点")+"（"+door[3]+" 分钟）");
  if(body==="改变了一处地点的天气")return receipt(body);
  return receipt("完成了一次干预");
}

export function playerEntries(entries: readonly ArchiveEntry[], full: boolean): ArchiveEntry[] {
  const allowed=full ? fullArchiveKinds : publicArchiveKinds;
  return entries.flatMap(e=>{
    if (!Object.hasOwn(allowed,e.id) || !full && e.visibility==="transparent") return [];
    if (!full && e.id==="life.intervention" && typeof e.payload==="string") return [{...e,payload:publicReceipt(e.payload)}];
    return [e];
  });
}
