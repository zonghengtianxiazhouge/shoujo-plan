// These are studio poses for checking scale; the game uses shotFor, never this table.
export const main:Record<string,string>={
  room:"desk","chinatsu-home":"living-room","rina-home":"vanity","shiori-home":"reading-chair",
  classroom:"desk",canteen:"table",library:"desk",field:"track",rooftop:"bench",
  park:"bench",river:"walkway",street:"walkway",bookstore:"shelves",convenience:"counter",
  bakery:"counter",supermarket:"shelves",cafe:"table",cinema:"screen",
  school:"walkway",commerce:"walkway",leisure:"walkway",residential:"walkway",
};
const pose:Record<string,string>={
  desk:"write",kitchen:"cook",prep:"cook_prep",sink:"dishes",bath:"wash",bed:"sleep",bedding:"make_bed",table:"eat",water:"drink",
  cabinet:"take",tidy:"tidy",window:"window",lookout:"window",balcony:"window",laundry:"laundry",
  "living-room":"music","reading-chair":"read",counter:"buy",track:"jog",walkway:"walk",bench:"bench",
  "notice-board":"gaze",shelves:"browse",produce:"choose",sundries:"choose",screen:"movie","screen-view":"movie",
};
const variants:Record<string,string>={
  "library.desk":"read","library.table":"write","classroom.desk":"lesson","cafe.table":"sip",
  "supermarket.shelves":"choose","convenience.shelves":"choose","convenience.drinks":"choose",
};
export function previewPose(id:string,a:string){return variants[id+"."+a]??pose[a]??"stand";}
