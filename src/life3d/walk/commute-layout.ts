import type {Plan} from './path.ts';
// The town owns its routes, entrances and lights. Exterior buildings
// share one physical footprint across every grade and the native tracer.
export const commuteRays='commute-rays.bin';
// The small exterior mesh carries the solid survey for all grades. Never
// install an invisible wall when its matching model cannot be read.
export function validSurvey(rows:unknown):rows is Plan['walls']{
 return Array.isArray(rows)&&rows.length>=3&&rows.length<1024&&rows.every(b=>{
  if(!Array.isArray(b)||b.length!==7||!b.every(Number.isFinite))return false;
  const [x,z,w,d,low,high,yaw]=b;
  return x> -245&&x< -175&&z> -186&&z< -131&&w>0&&w<18&&d>0&&d<18
   &&low> -2&&low<high&&high<18&&Math.abs(yaw)<7;
 });
}

export const homes=1,trees=2,roadside=4;
export const courtBase='commute-block.glb';
export const commuteFiles=[
 {slot:homes,file:'commute-homes.glb',required:['Home1','Home3','Home5','Home7','Home10','Home11','Home1East','Home1Bend','ParkedVan']},
 {slot:trees,file:'commute.glb',required:['Soil','StreetTrunks','StreetLeaves0','StreetTrunksTransition','Hydrangea','HydrangeaHedge']},
 {slot:roadside,file:'commute-roads.glb',required:['LaneAsphalt','GardenGravel','GardenMasonry','LampOpal']},
 {slot:homes,file:'commute-infill.glb',required:['InfillA','InfillB','InfillC']},
 {slot:roadside,file:'commute-courts.glb',required:['YardPaving','YardMasonry','YardPolycarbonate']},
 {slot:roadside,file:'commute-cycle.glb',required:['CourtPath','CourtRoof','CourtNotices']},
 {slot:trees,file:'commute-gardens.glb',required:['GardenTrunks','LawnBlades0']},
] as const;

const slots=new Map<string,number>();
function register(slot:number,key:string,x:number,z:number){
 slots.set(key+':'+x+':'+z,slot);
}
function home(id:number,x:number,z:number,approach=false){
 register(homes,'house'+id,x,z);
 register(homes,'distantHome'+id,x,z);
 if(approach)register(roadside,'flagstones',x,z);
}
function tree(id:number,x:number,z:number){
 register(trees,'tree'+id,x,z);
 register(trees,'leafCrown'+id,x,z);
 register(trees,'distantTree'+id,x,z);
}
home(1,-234.75862,-152.00049,true);
home(7,-201.18017,-152.04057,true);
home(10,-201.1101,-164.27299,true);
// The three elevations closing the view at the junction retain their paths.
home(5,-221.14172,-181.60984);
home(3,-206.53952,-184.39086);
home(11,-186.81452,-162.29233);
home(1,-187.53607,-146.88312);
home(1,-166.61129,-155.91253);
register(homes,'car3',-189.93318,-160.57004);
register(homes,'terraceHerbs',-189.43989,-148.15071);
register(homes,'terraceHerbs',-186.50144,-139.85089);
register(homes,'terraceHerbs',-193.94035,-143.79963);
register(homes,'wallAc',-189.54585,-148.40621);
register(homes,'wallAc',-184.9288,-145.92595);
register(homes,'climber',-190.10221,-138.9537);
register(homes,'airCabinet',-190.56577,-148.71891);
register(homes,'rainTank',-194.6753,-140.994);
register(homes,'terraceHerbs',-165.88051,-158.07985);
register(homes,'terraceHerbs',-173.13498,-153.09044);
register(homes,'terraceHerbs',-171.24944,-161.29866);
register(homes,'wallAc',-165.66121,-158.24842);
register(homes,'wallAc',-166.85992,-153.14627);
register(homes,'climber',-174.93486,-156.33559);
register(homes,'airCabinet',-165.62357,-159.31453);
register(homes,'rainTank',-174.14968,-161.28124);
register(homes,'towels',-165.7583,-156.4143);
// Retain the planters of the lived-in houses and the unrelated neighbours.
register(homes,'terraceHerbs',-223.71568,-181.16);
register(homes,'terraceHerbs',-215.06582,-177.36722);
register(homes,'terraceHerbs',-225.23199,-178.38823);
register(homes,'terraceHerbs',-204.11362,-185.15815);
register(homes,'terraceHerbs',-206.78281,-185.49436);
register(homes,'terraceHerbs',-201.57135,-183.50534);
register(homes,'wallAc',-206.69295,-176.47416);
register(homes,'terraceHerbs',-198.90616,-163.8057);
register(homes,'terraceHerbs',-203.36298,-164.28892);
register(homes,'terraceHerbs',-205.01384,-166.77797);
register(homes,'terraceHerbs',-189.1424,-162.67184);
register(homes,'terraceHerbs',-187.10284,-161.19973);
register(homes,'terraceHerbs',-189.65709,-168.51427);
register(homes,'terraceHerbs',-181.27212,-166.30164);
register(homes,'terraceHerbs',-237.04303,-152.11346);
register(homes,'terraceHerbs',-230.26669,-146.49183);
register(homes,'terraceHerbs',-238.67816,-146.0709);
register(homes,'terraceHerbs',-198.95322,-152.00515);
register(homes,'terraceHerbs',-205.89897,-147.11402);
register(homes,'wallAc',-198.47558,-152.09958);
register(homes,'airCabinet',-238.30102,-152.02447);
register(homes,'airCabinet',-204.57569,-152.64552);
register(homes,'airCabinet',-197.6688,-163.6977);
register(homes,'airCabinet',-225.10266,-180.76413);
register(homes,'airCabinet',-210.42862,-183.73925);
register(homes,'airCabinet',-183.33828,-161.16713);
register(homes,'towels',-207.35837,-184.94659);
register(homes,'towels',-186.34048,-161.42362);
register(homes,'rainTank',-222.8851,-172.39286);
register(homes,'rainTank',-181.25347,-169.03563);
register(homes,'rainTank',-237.87163,-143.28501);
tree(0,-239.19853,-161.02086);
tree(0,-219.69849,-164.48585);
tree(0,-211.33574,-154.78939);
tree(3,-211.80732,-147.75819);
tree(0,-211.1762,-140.78061);
tree(3,-203.7771,-137.08065);
tree(0,-196.77634,-137.0111);
tree(0,-181.59639,-146.82903);
tree(3,-166.02766,-149.4907);
tree(0,-164.44935,-163.70263);
register(roadside,'wirepole',-235.75365,-161.31172);
register(roadside,'wirepole',-206.20375,-161.64146);
register(roadside,'wirepole',-213.15442,-153.69978);
register(roadside,'wirepole',-177.51056,-153.06272);
register(roadside,'lamp',-189.6645,-152.72268);
register(roadside,'lamp',-211.26599,-162.20922);
register(roadside,'lamp',-213.04731,-151.70263);
register(roadside,'drive',-198.47187,-153.19979);
register(roadside,'herbBed',-232.28228,-153.59625);
register(roadside,'herbBed',-203.80668,-163.08674);
register(roadside,'fernFence',-237.56853,-154.92971);
// These eight tufts were suspended on the old elevated planter rims.
register(roadside,'meadow0',-204.99058,-162.86406);
register(roadside,'meadow1',-204.52133,-162.81318);
register(roadside,'meadow0',-203.16727,-162.66637);
register(roadside,'meadow1',-202.69802,-162.61549);
register(roadside,'meadow0',-231.14816,-154.00244);
register(roadside,'meadow1',-231.61957,-153.97885);
register(roadside,'meadow0',-232.97987,-153.91078);
register(roadside,'meadow1',-233.45128,-153.88719);

export function commuteSlot(key:string,x:number,z:number){
 if(x< -241||x> -163||z< -186||z> -137)return 0;
 // The two beds along the gate belong to Shiori's house. Only the
 // existing flowers and hedges change there; leave the gate and box.
 if(/^(hedge[01]|hydrangea[013])$/.test(key)&&(
  x>=-238.6&&x<=-230.4&&z>=-155.7&&z<=-152.3||
  x>=-205.65&&x<=-199.5&&z>=-164&&z<=-162.4||
  x>=-238.3&&x<=-234.92&&z>=-159.77&&z<=-158.96||
  x>=-231.89&&x<=-228.51&&z>=-160.32&&z<=-159.51
 ))return trees;
 return slots.get(key+':'+x+':'+z)??0;
}

// Centre of curvature of the cap inside the new road mirror housing.
export const laneMirror:[string,number,number,number,number]=
 ['junctionLens',-212.621024878,2.977155786,-154.677654461,-1.095];
