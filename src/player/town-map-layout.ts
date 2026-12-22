import { edges } from "../content/town/map.ts";

export type MapPoint = Readonly<{ x: number; y: number }>;
export type MapBox = Readonly<{ x: number; y: number; width: number; height: number }>;
type MapSite = Readonly<{ point: MapPoint; label: MapPoint }>;
export type TownRoad = Readonly<{ from: string; to: string; minutes: number; path: string }>;

export const TOWN_BOUNDS: MapBox = { x: 0, y: 0, width: 1600, height: 900 };
export const SCHOOL_BOUNDS: MapBox = { x: 730, y: 48, width: 840, height: 449 };
export const TOWN_REGIONS: Readonly<Record<string, MapBox>> = {
  residential: { x: 95, y: 55, width: 660, height: 423 },
  school: SCHOOL_BOUNDS,
  commerce: { x: 115, y: 344, width: 725, height: 460 },
  leisure: { x: 820, y: 469, width: 655, height: 408 },
};

const site = (x: number, y: number, labelX: number, labelY: number): MapSite =>
  ({ point: { x, y }, label: { x: labelX, y: labelY } });

// Points are the doorway, gate or public meeting place. Labels are separately
// positioned so the lettering can move without rerouting the street beneath it.
export const TOWN_SITES: Readonly<Record<string, MapSite>> = {
  residential: site(154, 105, 154, 105), // The public square in the surveyed edition.
  room: site(204, 245, 195, 270),
  "chinatsu-home": site(366, 156, 357, 180),
  "rina-home": site(526, 191, 527, 216),
  "shiori-home": site(609, 284, 622, 308),
  bakery: site(217, 418, 214, 443),
  street: site(408, 349, 403, 375),
  school: site(1010, 370, 1010, 397),
  classroom: site(1085, 214, 1086, 239),
  rooftop: site(1048, 127, 1000, 146),
  canteen: site(851, 219, 849, 244),
  library: site(1310, 228, 1309, 254),
  field: site(1440, 335, 1450, 362),
  commerce: site(655, 584, 654, 610),
  convenience: site(479, 464, 478, 489),
  supermarket: site(227, 566, 224, 591),
  bookstore: site(445, 758, 439, 783),
  cafe: site(704, 743, 699, 768),
  leisure: site(930, 710, 925, 737),
  park: site(1227, 780, 1226, 806),
  river: site(1300, 565, 1304, 591),
  cinema: site(915, 836, 910, 862),
};

// Each tuple describes one cubic Bézier. Interior tuples include their end
// point. The last segment ends at the destination site's actual anchor.
type Bend = readonly [number, number, number, number, number, number];
type Arrival = readonly [number, number, number, number];
type Drawing = Readonly<{ from: string; to: string; curves: readonly (Bend | Arrival)[] }>;
const lane = (from: string, to: string, ...curves: [...Bend[], Arrival]): Drawing => ({ from, to, curves });

const drawings = [
  lane("room", "street", [236, 251, 231, 290, 275, 304], [324, 320, 365, 309]),
  lane("chinatsu-home", "street", [384, 180, 332, 188, 339, 232], [347, 279, 398, 291]),
  lane("rina-home", "street", [535, 222, 488, 245, 460, 261], [416, 286, 427, 319]),
  lane("shiori-home", "street", [584, 285, 569, 315, 535, 317], [493, 318, 449, 327]),
  lane("street", "convenience", [421, 371, 417, 406, 424, 437], [431, 456, 450, 462]),
  lane("street", "supermarket", [374, 371, 335, 392, 320, 442], [306, 485, 327, 528, 293, 551], [272, 567, 251, 563]),
  lane("street", "school", [479, 342, 536, 351, 596, 345], [693, 332, 728, 381, 805, 374], [902, 365, 933, 344]),
  lane("school", "classroom", [1015, 341, 1029, 316, 1041, 293], [1057, 263, 1074, 242]),
  lane("school", "canteen", [981, 339, 948, 308, 924, 281], [895, 250, 890, 217]),
  lane("school", "library", [1051, 345, 1110, 320, 1160, 295], [1222, 263, 1260, 260]),
  lane("school", "field", [1058, 365, 1097, 350, 1151, 345], [1242, 336, 1279, 328, 1344, 339], [1380, 346, 1413, 350]),
  lane("classroom", "rooftop", [1063, 213, 1032, 217, 1015, 203], [1008, 197, 1004, 183, 1004, 175], [1006, 163, 1026, 144]),
  lane("school", "commerce", [974, 399, 939, 418, 901, 442], [822, 491, 757, 509, 708, 548], [686, 565, 673, 572]),
  lane("school", "river", [1058, 386, 1114, 373, 1141, 400], [1193, 451, 1168, 486, 1224, 518], [1257, 537, 1290, 532]),
  lane("commerce", "leisure", [705, 576, 759, 547, 807, 579], [850, 607, 847, 650, 882, 678], [902, 695, 918, 694]),
  lane("convenience", "commerce", [526, 463, 541, 504, 576, 523], [610, 541, 631, 570]),
  lane("supermarket", "commerce", [286, 572, 325, 609, 381, 623], [457, 643, 494, 649, 556, 627], [599, 612, 620, 592]),
  lane("commerce", "bookstore", [624, 618, 577, 627, 561, 663], [551, 706, 527, 746]),
  lane("commerce", "cafe", [685, 617, 748, 609, 780, 651], [817, 701, 764, 738]),
  lane("leisure", "cinema", [974, 727, 994, 754, 1003, 781], [1016, 817, 964, 835]),
  lane("leisure", "park", [968, 693, 991, 677, 1024, 690], [1080, 712, 1100, 754, 1152, 769], [1180, 779, 1207, 774]),
  lane("leisure", "river", [942, 663, 978, 636, 1030, 618], [1093, 597, 1126, 615, 1189, 593], [1230, 578, 1268, 579]),
  lane("park", "river", [1287, 755, 1310, 718, 1294, 674], [1275, 630, 1268, 597]),
];

type DistanceSample = Readonly<{ point: MapPoint; distance: number }>;

function bezier(a: MapPoint, b: MapPoint, c: MapPoint, d: MapPoint, t: number): MapPoint {
  const u = 1 - t;
  return {
    x: u*u*u*a.x + 3*u*u*t*b.x + 3*u*t*t*c.x + t*t*t*d.x,
    y: u*u*u*a.y + 3*u*u*t*b.y + 3*u*t*t*c.y + t*t*t*d.y,
  };
}

const distance = (a: MapPoint, b: MapPoint) => Math.hypot(b.x - a.x, b.y - a.y);
const key = (a: string, b: string) => a < b ? a + "/" + b : b + "/" + a;
const byPair = new Map<string, { road: TownRoad; samples: DistanceSample[] }>();
const walking = new Map(edges.map(edge => [key(edge.from, edge.to), edge.minutes]));

// Sampling happens once. Both the drawing and the moving character use the
// very same curves, including in environments without SVG geometry APIs.
function draw(drawing:Drawing) {
  const { from, to } = drawing;
  let start = TOWN_SITES[from]!.point;
  let path = `M${start.x} ${start.y}`;
  const samples: DistanceSample[] = [{ point: start, distance: 0 }];
  for (const curve of drawing.curves) {
    const b = { x: curve[0], y: curve[1] };
    const c = { x: curve[2], y: curve[3] };
    const end = curve.length === 6 ? { x: curve[4], y: curve[5] } : TOWN_SITES[to]!.point;
    path += ` C${b.x} ${b.y} ${c.x} ${c.y} ${end.x} ${end.y}`;
    const steps = Math.max(12, Math.ceil((distance(start, b) + distance(b, c) + distance(c, end)) / 4));
    for (let i = 1; i <= steps; i++) {
      const point = i === steps ? end : bezier(start, b, c, end, i / steps);
      const previous = samples[samples.length - 1]!;
      samples.push({ point, distance: previous.distance + distance(previous.point, point) });
    }
    start = end;
  }
  return { road:{from,to,path},samples };
}
for(const drawing of drawings){
  const pair=key(drawing.from,drawing.to);
  const minutes=walking.get(pair);
  if(minutes===undefined)continue;
  const {road,samples}=draw(drawing);
  byPair.set(pair,{road:{...road,minutes},samples});
}

export const TOWN_ROADS: readonly TownRoad[] = Array.from(byPair.values(), entry => entry.road);

/** Unordered lookup. The SVG path retains its drawn orientation. */
export function townRoad(from: string, to: string): TownRoad | undefined {
  return byPair.get(key(from, to))?.road;
}

// These are strokes on the illustrated overview, not simulation edges. In
// particular, the library and the classroom are on the same
// floor. The route between them never touches the gate.
type Stroke = ReturnType<typeof draw>;
const additional = [
  lane("bakery","street",[303,419,310,369]),
  lane("residential","street",[220,129,285,197,302,251],[314,292,366,308]),
  lane("street","commerce",[478,360,546,425,564,481],[585,529,626,565]),
  lane("street","leisure",[508,343,631,382,686,450],[775,531,844,678]),
  lane("school","leisure",[959,427,870,487,865,563],[860,621,878,660]),
  lane("classroom","canteen",[1056,273,1019,274,988,274],[937,274,896,236]),
  lane("classroom","library",[1130,267,1210,285]),
  lane("classroom","field",[1098,261,1182,310,1245,318],[1310,326,1392,353]),
  lane("school","rooftop",[973,330,959,269,968,206],[971,171,1019,158]),
  lane("canteen","rooftop",[933,245,967,179]),
  lane("library","rooftop",[1269,242,1215,181,1168,151],[1133,129,1089,149]),
  lane("field","rooftop",[1398,336,1215,305,1188,264],[1144,202,1149,143]),
  lane("library","canteen",[1291,294,1146,286,1072,288],[988,292,920,260]),
  lane("field","canteen",[1274,342,1126,309,1026,293],[934,279,895,226]),
  lane("field","library",[1368,332,1351,281]),
];
const ink=new Map<string,Stroke>(byPair);
for(const d of additional)ink.set(key(d.from,d.to),draw(d));
const square:Record<string,string>={
  bakery:"street",residential:"street",room:"street","chinatsu-home":"street","rina-home":"street","shiori-home":"street",
  convenience:"commerce",supermarket:"commerce",bookstore:"commerce",cafe:"commerce",
  park:"leisure",river:"leisure",cinema:"leisure",
};
// Reuse the hand-drawn lanes around the district squares. Joining two
// strokes never inserts an intermediate stop into the person's journey.
function stroke(from:string,to:string,surveyed:boolean) {
  const pair=key(from,to);
  if(!surveyed)return byPair.get(pair);
  const direct=ink.get(pair);
  if(direct)return direct;
  if(from===to||!TOWN_SITES[from]||!TOWN_SITES[to])return;
  const marks=[from,square[from]??from,square[to]??to,to].filter((m,i,ms)=>!i||m!==ms[i-1]);
  if(marks.length<3)return;
  const samples:DistanceSample[]=[];
  for(let i=1;i<marks.length;i++){
    const a=marks[i-1]!,b=marks[i]!;
    const part=ink.get(key(a,b));
    if(!part)return;
    const forward=part.road.from===a;
    const base=samples.at(-1)?.distance??0,length=part.samples.at(-1)!.distance;
    for(let j=samples.length?1:0;j<part.samples.length;j++){
      const s=part.samples[forward?j:part.samples.length-1-j]!;
      samples.push({point:s.point,distance:base+(forward?s.distance:length-s.distance)});
    }
  }
  // One uninterrupted SVG path in travel order, including reversed lanes.
  const path="M"+samples.map(({point:p})=>p.x.toFixed(2)+" "+p.y.toFixed(2)).join(" L");
  const entry={road:{from,to,path},samples};
  ink.set(pair,entry);
  return entry;
}
export function townInk(from:string,to:string,surveyed=false){
  return stroke(from,to,surveyed)?.road.path;
}

/** Travel in the requested direction by fraction of the street's arc length. */
export function pointOnTownRoad(from: string, to: string, progress: number, surveyed=false): MapPoint | undefined {
  const entry = stroke(from,to,surveyed);
  if (!entry) return undefined;
  const fraction = Number.isNaN(progress) ? 0 : Math.min(1, Math.max(0, progress));
  if (fraction === 0) return TOWN_SITES[from]!.point;
  if (fraction === 1) return TOWN_SITES[to]!.point;
  const { samples } = entry;
  let low = 0, high = samples.length - 1;
  const target = samples[high]!.distance * (from === entry.road.from ? fraction : 1 - fraction);
  while (high - low > 1) {
    const mid = (low + high) >>> 1;
    if (samples[mid]!.distance <= target) low = mid;
    else high = mid;
  }
  const a = samples[low]!, b = samples[high]!;
  const t = (target - a.distance) / (b.distance - a.distance);
  return { x: a.point.x + t * (b.point.x - a.point.x), y: a.point.y + t * (b.point.y - a.point.y) };
}
