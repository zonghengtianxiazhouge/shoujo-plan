// Decorative coordinates used only for scrapbook crops, not journey data.
type MapPoint = Readonly<{ x: number; y: number }>;
export type TownRoad = Readonly<{ from: string; to: string; path: string; points: readonly MapPoint[] }>;

export const TOWN_SITES: Readonly<Record<string, MapPoint>> = {
  residential: { x:154, y:105 },
  room: { x:204, y:245 },
  "chinatsu-home": { x:366, y:156 },
  "rina-home": { x:526, y:191 },
  "shiori-home": { x:609, y:284 },
  bakery: { x:217, y:418 },
  street: { x:408, y:349 },
  school: { x:1010, y:370 },
  classroom: { x:1085, y:214 },
  rooftop: { x:1048, y:127 },
  canteen: { x:851, y:219 },
  library: { x:1310, y:228 },
  field: { x:1440, y:335 },
  commerce: { x:655, y:584 },
  convenience: { x:479, y:464 },
  supermarket: { x:227, y:566 },
  bookstore: { x:445, y:758 },
  cafe: { x:704, y:743 },
  leisure: { x:930, y:710 },
  park: { x:1227, y:780 },
  river: { x:1300, y:565 },
  cinema: { x:915, y:836 },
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

function draw(drawing:Drawing):TownRoad {
  const { from, to } = drawing;
  let start = TOWN_SITES[from]!;
  let path = `M${start.x} ${start.y}`;
  const samples: DistanceSample[] = [{ point: start, distance: 0 }];
  for (const curve of drawing.curves) {
    const b = { x: curve[0], y: curve[1] };
    const c = { x: curve[2], y: curve[3] };
    const end = curve.length === 6 ? { x: curve[4], y: curve[5] } : TOWN_SITES[to]!;
    path += ` C${b.x} ${b.y} ${c.x} ${c.y} ${end.x} ${end.y}`;
    const steps = Math.max(12, Math.ceil((distance(start, b) + distance(b, c) + distance(c, end)) / 4));
    for (let i = 1; i <= steps; i++) {
      const point = i === steps ? end : bezier(start, b, c, end, i / steps);
      const previous = samples[samples.length - 1]!;
      samples.push({ point, distance: previous.distance + distance(previous.point, point) });
    }
    start = end;
  }
  // Keep the same evenly spaced clearance points for the painted scenery.
  let hi=1;
  const points=Array.from({length:65},(_,i)=>{
    const target=samples.at(-1)!.distance*i/64;
    while(hi<samples.length-1&&samples[hi]!.distance<target)hi++;
    const a=samples[hi-1]!,b=samples[hi]!;
    const t=(target-a.distance)/(b.distance-a.distance);
    return {x:a.point.x+t*(b.point.x-a.point.x),y:a.point.y+t*(b.point.y-a.point.y)};
  });
  return {from,to,path,points};
}

export const TOWN_ROADS: readonly TownRoad[] = drawings.map(draw);
