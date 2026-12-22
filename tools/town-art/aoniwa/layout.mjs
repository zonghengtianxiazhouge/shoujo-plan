// 窗风 07：唯一的城镇平面。印刷地图、Blender 和导航从这里取街巷、河岸、地块和铁路。
// 米制、北向上，向东 x 递增、向南 z 递增。主数据是路、岸、地块与建筑，不是贴图坐标。
 function rng(seed){return ()=>((seed=seed*16807%2147483647)-1)/2147483646}
 const pt=(x,z)=>[+x.toFixed(2),+z.toFixed(2)];
 const dist=([x,y],[a,b])=>Math.hypot(a-x,b-y);
 const angle=(p,q)=>Math.atan2(q[1]-p[1],q[0]-p[0]);
 const add=([x,y],a,u,v=0)=>pt(x+Math.cos(a)*u-Math.sin(a)*v,y+Math.sin(a)*u+Math.cos(a)*v);
 function curve(knots,smooth=.83,step=3){
   const out=[knots[0]],n=knots.length;
   for(let i=1;i<n;i++){
     const b=knots[i-1],c=knots[i],len=dist(b,c);
     if(!len)continue;
     const a=knots[i-2]||b,d=knots[i+1]||c,N=Math.ceil(len/step);
     const u=smooth*len/(dist(a,b)+len),v=smooth*len/(dist(c,d)+len);
     for(let j=1;j<=N;j++){
       const t=j/N,e=1-t,W=t*t*(3-2*t);
       out.push(pt(...[0,1].map(k=>b[k]+(c[k]-b[k])*W+u*(c[k]-a[k])*t*e*e-v*(d[k]-b[k])*t*t*e)));
     }
   }
   return out;
 }
 function beside(path,delta){
   return path.map((p,i)=>add(p,angle(path[Math.max(0,i-1)],path[Math.min(path.length-1,i+1)]),0,typeof delta==='function'?delta(p,i):delta));
 }
 function polyAt(line,x){
   let i=1;while(i<line.length-1&&line[i][0]<x)i++;
   const [[l,y],[r,k]]=[line[i-1],line[i]];
   return y+(k-y)*Math.max(0,Math.min(1,(x-l)/(r-l||1)));
 }
 function inside(p,poly){
  const [x,y]=p;let hit=false;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
   const [a,b]=poly[i],[c,d]=poly[j];if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)hit=!hit;
  }
  return hit;
 }
 function roundBox(p,w,d,t=0){return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>add(p,t,x*w/2,y*d/2))}
 function pointBox(p,b){
   const dx=p[0]-b.p[0],dy=p[1]-b.p[1],c=Math.cos(b.t),s=Math.sin(b.t);
   return Math.hypot(Math.max(0,Math.abs(c*dx+s*dy)-b.w/2),Math.max(0,Math.abs(-s*dx+c*dy)-b.d/2));
 }
// A candidate is a real tree on the survey. Both renderers sample the same
// woodland edges; the GLB build also clears real doors, paths and bridges.
function valleyLand(river){
 const clamp=(n,l=0,h=1)=>Math.max(l,Math.min(h,n)),lerp=(a,b,f)=>a+(b-a)*f,n2=(x,y)=>Math.exp(-x*x-y*y);
 const seeds=rng(243767),hash=new Float32Array(1024*1024);
 for(let i=0;i<hash.length;i++)hash[i]=seeds()*2-1;
 function noise(x,y){
   const ix=Math.floor(x),iy=Math.floor(y),pos=(iy*1024+ix+563)*4+1;
   let u=x-ix,v=y-iy;u=u*u*(3-2*u);v=v*v*(3-2*v);
   return lerp(lerp(hash[pos&1048575],hash[(pos+4)&1048575],u),lerp(hash[(pos+4096)&1048575],hash[(pos+4100)&1048575],u),v);
 }
 const wide=Array.from({length:3520},(_,i)=>polyAt(river,i-1000));
 function altitude(x,y){
  const v=wide[clamp(Math.round(x)+1000,0,3519)],q=Math.abs(y-v),ground=clamp((q-20)/130);
  const rise=clamp(.12+(.7-.75*noise(x/156,y/148))*.16-(y-120)/405);
  const hill=1.07*n2((x-36)/243,(y-67)/144)+.81*n2((x-300)/96,(y-88)/76)+.74*n2((x-615)/182,(y-5)/141)+.9*n2((x-1000)/245,(y+26)/127)+.65*n2((x-1243)/165,(y-142)/243)+1.22*n2((x-45)/137,(y-708)/225)+.87*n2((x-291)/184,(y-824)/117)+.8*n2((x-1043)/210,(y-832)/117)+.61*n2((x-1300)/141,(y-403)/106);
  let m=rise*.23+hill+clamp((y-732)/255)*.93+clamp((-y-28)/190)*.62+clamp((Math.abs(x-629)-584)/323)*.82;
  m+=.12*noise((x+y*.37)/82,y/96)+.072*noise((x-y*.2)/42,y/50)+.036*noise(x/20,y/21)+.012*noise(x/9,y/8)+.006*noise(x/4,y/3.6);
  return ground*clamp(m+.11,0,2.1);
 }
 function populate(visible,open,tree){
  const env=rng(47317);
  for(let y=-1050;y<1900;y+=5)for(let x=-908;x<2100;x+=5){
   const a=x+env()*5,b=y+env()*5,possibility=env(),grow=env(),type=env(),mix=env();
   if(!visible([a,b],16)||!open([a,b]))continue;
   const h=altitude(a,b),n=noise(a/22,b/19)+noise(a/8,b/11)*.34;
   const forest=clamp((h-.245)*1.54+.096+n*.45+.38*n2((a-379)/142,(b-607)/41)+.43*n2((a-991)/171,(b-566)/44)+.44*n2((a-528)/152,(b-787)/68)+.43*n2((a-110)/133,(b-388)/59),0,.82);
   if(possibility>forest||h>1.37&&possibility>.41)continue;
   const bush=type<.18,stone=6*grow+2.7;
   tree([a,b],bush?1.4+grow*2.1:Math.min(9.2,(.87+clamp(h-.3)*.18)*stone),-1,h>.4&&mix<.34);
  }
 }
 return {noise,altitude,populate};
}
export function makeTown({plant=false}={}){
const r=rng(4521);
 // 河的三处转向由山脚、站前台地和南岸河滩限定，弯内侧留出滩地。
 const river=curve([[-950,-440],[-480,-200],[-209,120],[-40,241],[89,280],[170,334],[211,400],[249,470],[333,538],[433,565],[555,544],[651,528],[749,550],[839,622],[932,654],[1016,647],[1093,633],[1250,542],[1510,521],[1780,636],[2390,540]],1,3);
 const width=([x])=>polyAt([[-950,12],[0,16],[120,15],[230,19],[339,24],[415,16],[555,18],[651,25],[736,20],[851,27],[942,36],[1040,19],[1185,36],[1384,29],[1960,55]],x)+.86*Math.sin(.043*x)+.39*Math.cos(x*.102);
 const bank=(p,side)=>side*(width(p)+1.28*Math.cos(p[0]*.084+side)+.73*Math.sin(p[0]*.134+side*.85)+.44*Math.sin(p[0]*.218+side)+.31*Math.cos(p[0]*.59));
 const north=beside(river,p=>bank(p,-1)),south=beside(river,p=>bank(p,1));
 const railway=curve([[-610,773],[-150,645],[60,583],[165,520],[249,470],[335,419],[408,398],[517,384],[629,370],[718,374],[810,406],[917,444],[1012,449],[1118,418],[1270,314],[1480,207],[2030,80]],1,2);
 const roads=[],bridges=[],lots=[],special=[],places={};
 function road(name,w,nodes,type='lane',smooth=.75,front=0){
  const path=curve(nodes,smooth,1.8);roads.push({name,w,type,path,front});return path;
 }
 function walk(name,w,nodes,smooth=.85){return road(name,w,nodes,'foot',smooth)}
 function bridge(name,w,start,end,type='stone'){bridges.push({name,w,start,end,type})}
 function lot(type,poly){lots.push({type,poly});return poly}
 function block(p,w,d,t=0,type='house',id=null,style=0){
  const b={p,w,d,t,type,style,id};special.push(b);return b;
 }
 const poi=(id,zone,p,symbol,min=2,floor=null)=>places[id]={zone,p,symbol,min,floor};
 const districts=[
   {id:'ridge',name:'稻穗山麓',symbol:'shrine',p:[286,157],focus:[272,166],span:[328,222]},
   {id:'homes',name:'风铃坂',symbol:'home',p:[561,244],focus:[514,267],span:[342,192]},
   {id:'campus',name:'青庭校园',symbol:'school',p:[926,222],focus:[914,239],span:[357,238]},
   {id:'mill',name:'水车河湾',symbol:'wheel',p:[151,437],focus:[161,427],span:[230,185]},
   {id:'market',name:'站前商店街',symbol:'train',p:[505,451],focus:[543,440],span:[405,180]},
   {id:'park',name:'南岸公园',symbol:'park',p:[712,645],focus:[655,644],span:[333,199]}
 ];
 // 三处过河节点各有去处：水车与稻田，老商店街与公园，学校东侧与城外。
 bridge('水车桥',4.4,[167,379],[213,349],'wood');
 bridge('潮见桥',8.4,[545,506],[575,582],'vermillion');
 bridge('东桥',9.6,[892,595],[868,676]);
 bridge('青庭川铁桥',6.9,[211.5,492.5],[286,448],'rail');
 // 旧道沿北岸连接各处；车站及新校区随后在旧道的北侧生长。
 road('北麓旧道',7.6,[[-490,-325],[-262,6],[-134,120],[-86,157],[68,208],[131,224],[204,253],[261,272],[310,272],[358,258],[393,264],[426,292],[485,311],[552,319],[613,313],[668,304],[726,318],[773,350],[811,364],[864,365],[948,354],[1019,346],[1090,325],[1176,230],[1450,180]],'main',.95,2);
 road('桥通',7.2,[[230,-203],[316,-44],[380,2],[406,48],[395,75],[420,145],[432,184],[439,213],[459,266],[485,311],[493,350],[499,386.3],[505,418],[532,446],[537,478],[545,506],[575,582],[588,612],[598,641],[609,675],[631,733],[634,773],[620,905],[544,1175]],'main',.64,1);
 road('沿河旧街',6.4,[[213,349],[249,388],[286,448],[340,464],[395,468],[456,457],[532,446],[598,435],[672,428],[717,441],[771,473],[835,502],[923,515],[1001,496],[1085,463],[1165,419],[1344,374]],'main',.75,3);
 road('南岸道',6.8,[[-260,535],[2,478],[74,455],[136,428],[167,479],[199,541],[255,602],[341,643],[424,653],[494,639],[542,618],[588,612],[647,601],[707,606],[753,635],[808,661],[868,676],[969,717],[1084,718],[1204,680],[1481,616]],'main',.86,1);
 road('水车坂',4.2,[[136,428],[150,408],[167,379]],'street',.75,2);
 road('东麓道',7.8,[[1242,-90],[1140,124],[1085,207],[1090,325],[1065,355],[1011,416],[1012,449],[1012,464],[976,479],[923,515],[906,551],[892,595],[868,676],[845,788],[798,1001]],'main',.91,2);
 road('通学坂',5.4,[[613,313],[642,345],[654,371],[672,428],[683,461],[663,495]],'street',.69,3);
 road('后山支路',4.7,[[204,253],[234,220],[273,184],[331,177],[386,191],[439,213],[520,196],[603,173],[664,179],[727,219],[753,253],[777,275]],'street',.89,1);
 road('城北小径',3.6,[[108,214],[119,155],[144,132],[208,104],[264,82],[284,60],[321,59],[356,89],[391,121],[420,145],[465,165],[520,196]],'lane',.72);
 road('山社参道',3.3,[[310,272],[307,236],[305,206],[309,178],[307,145],[307.81,138.63]],'foot',.49);
 road('青庭台地',5.3,[[726,318],[759,281],[777,275],[764,202],[775,158],[799,127],[891,107],[983,97],[1049,111],[1085,207]],'street',.77,1);
 road('东郊小路',4.6,[[1019,334],[1040,381],[1065,355],[1110,341],[1143,315],[1176,230]],'street',.86,2);
 road('校东归途',5.6,[[811,364],[799,403],[788,434],[771,473],[764,500],[745,515]],'street',.58,2);
// 山坡老宅沿等高线布置，连接路由院墙、坡道和后巷切成不同长度。
 const lane=(name,nodes,w=3.8,front=2,t=.64)=>road(name,w,nodes,'lane',t,front);
 const azalea=lane('绣球小径',[[358,258],[369,225],[386,191],[414,172],[432,184]],3.5,1);
 const plum=lane('梅木坂',[[439,213],[483,229],[527,240],[563,238],[620,216],[657,218],[696,244],[753,253]],4.9);
 const east=lane('坂上路',[[552,319],[561,293],[558,264],[563,238],[573,213],[603,173],[625,136],[660,112],[620,92],[573,101],[520,108]],4.7);
 lane('竹篱路',[[668,304],[654,270],[657,218],[664,179]],4.1);
 const laneMio=lane('公寓前巷',[[459,266],[484,273],[522,269],[558,264],[598,256],[628,257],[654,270]],4.1);
 lane('风铃坂',[[520,196],[527,240],[522,269],[520,288],[526,316]],3.7);
 lane('邮局横巷',[[426,292],[465,246],[483,229]],3.4,1);
 lane('林端路',[[393,264],[386,240],[404,222],[422,204]],3.2,2);
 lane('北坡支路',[[459,266],[425,248],[411,244],[386,240]],3.1,1);
 lane('旧围墙',[[620,216],[614,189],[603,173]],3.4,1);
 lane('坡上二番',[[598,256],[603,283],[613,313]],3.6,1);
 lane('南坡后街',[[613,313],[597,338],[557,353],[535,349],[493,350],[449,345],[409,322],[397,299],[393,264]],3.9);
 lane('松风路',[[753,253],[730,279],[703,286],[668,304]],4.2);
 lane('榉树路',[[485,311],[443,317],[409,322],[376,328],[344,316],[310,272]],4.4);
 lane('榉树支巷',[[376,328],[367,290],[358,258]],3.5);
 lane('朝颜巷',[[249,388],[296,359],[349,358],[402,369],[449,345]],4.1);
 lane('溪畔横巷',[[261,272],[265,313],[281,339],[296,359],[316,392],[335,419],[340,464]],4.6);
 lane('旧井',[[281,339],[298,323],[344,316]],3.4,1);
 lane('站北坡',[[449,345],[455,392],[456,421],[456,457]],4.4,1);
 lane('西麓道',[[131,224],[137,265],[163,288],[213,349]],4.2,1);
 walk('田间步道',2.4,[[144,132],[178,159],[234,220],[215,226],[183,244]]);
 walk('上山道',2.3,[[465,165],[481,140],[520,108],[510,75],[494,85],[541,27],[510,-8],[459,16],[406,48]]);
 walk('山间参拜道',2.5,[[208,104],[225,67],[261,58],[279,78],[270,102],[277,128],[291,143],[307,145],[328,142],[353,150],[386,191]]);
 walk('校园西坂',2.8,[[696,244],[691,280],[703,286],[720,304],[726,318]]);
 walk('通学近路',2.5,[[561,293],[603,283],[635,278],[654,270],[697,263],[730,279]]);
 // 站前沿旧道布店；站台保持平直，站房开口朝南的小广场。
 lane('站前广场',[[505,418],[527,418],[560,409],[596,402],[631,402],[661,403]],5.4,1);
 lane('商店街里巷',[[340,464],[359,439],[399,430],[429,427],[456,421],[476,419],[505,418]],4.2,1);
 const shopBack=lane('桥头横丁',[[395,468],[405,488],[440,492],[488,489],[537,478],[599,471],[636,460],[672,428]],3.7,1);
 lane('南口通',[[560,409],[590,420],[598,435],[599,471],[606,495]],4.3,1);
 lane('书店夹巷',[[429,427],[436,461],[440,492],[432,516]],3.4,1);
 lane('水堤小街',[[771,473],[731,480],[706,467],[683,461],[636,460]],4.1,1);
 lane('放学街',[[788,434],[750,426],[711,411],[661,403]],3.8,1);
 lane('操场东路',[[948,354],[955,389],[976,416],[1011,416]],4.7);
 lane('东坂南侧',[[811,364],[859,392],[924,397],[955,389],[985,376],[1037,407]],4.2);
 lane('野地横路',[[1049,111],[1085,104],[1129,148],[1140,124]],4,1);
 lane('洗石路',[[835,502],[870,475],[919,483],[976,479]],5.6);
 lane('镇东路',[[906,551],[957,556],[1003,554],[1050,524],[1118,505],[1187,521],[1221,486],[1216,425],[1254,395]],5.2);
 lane('木材行支路',[[74,455],[75,502],[113,524],[152,517],[167,479]],5.3,1);
 lane('河湾道',[[2,478],[21,407],[102,378],[150,408]],4.1,1);
 lane('旧戏院道',[[494,639],[501,672],[539,687],[576,685],[609,675]],4.1);
 lane('松堤西路',[[341,643],[377,677],[423,693],[467,694],[501,672]],4.4);
 lane('林道南段',[[423,693],[453,720],[454,770],[512,789],[579,751],[631,733]],5);
 lane('南岸小路',[[707,606],[710,650],[753,671],[808,661]],3.2,0);
 lane('南岸文艺路',[[631,733],[683,747],[735,742],[791,718],[808,661]],4.3,1);
 lane('放映路',[[576,685],[587,715],[631,733]],4.1);
 const shorePath=(bank,sign,l,h)=>beside(bank,sign).filter(p=>p[0]>=l&&p[0]<=h);
 walk('北堤',2.8,shorePath(north,-7,150,1085),.93);
 walk('南堤',3.3,shorePath(south,8,104,1005),.93);
 for(const [i,p] of [[343,[340,464]],[432,[432,516]],[606,[606,495]],[663,[663,495]],[745,[745,515]],[835,[835,502]],[957,[957,556]]]){
   const q=[i,polyAt(north,i)-6];walk('北堤入口',2.2,[p,q]);
 }
 for(const p of [[341,643],[424,653],[542,618],[647,601],[707,606],[753,635],[808,661]]){
   const q=[p[0],polyAt(south,p[0])+6];walk('南堤入口',2.7,[p,q]);
 }
 walk('铁路花径',2.2,beside(railway,11).filter(p=>p[0]>661&&p[0]<826),.9);
 walk('堤西落道',2.5,[[150.92,289.31],[159,284],[163,288]]);
 walk('堤东落道',2.5,[[1085,polyAt(north,1085)-7],[1103,571],[1118,505]]);
 walk('水车古道',2.6,[[106.51,314.24],[74,344],[102,378]]);
 walk('堤南落道',2.5,[[1004,polyAt(south,1004)+8],[1005,719]]);
 walk('花径东口',2.2,[[825,polyAt(railway,825)+12],[821,437],[788,434]]);
 walk('花径西口',2.2,[[662,polyAt(railway,662)+11],[657,380]]);
 walk('站前连廊',4.1,[[551,398.2],[554,411],[543,426],[532,446]],.41);
 lane('站北横町',[[316,392],[348,391],[373,397],[402,385],[455,374],[493,367],[556,365],[610,357],[650,362]],3.4,1);
 lane('松原街',[[811,364],[836,376],[893,381],[948,354]],3.7,1);
 lane('磨坊仓巷',[[21,407],[61,418],[80,435],[74,455]],3.5,1);
 walk('山社西阶前',2.6,[[277,128],[277,119],[282.42,119.68]]);
 walk('小町口',2.8,[[373,397],[368,413],[359,439]]);
 // 上町学校：长边贴合台地，不顺全镇坐标轴。室内共址由楼层区分。
 const A=-.125,sc=(u,v)=>add([914,235],A,u,v);
 const campus=lot('campus',[sc(-127,-98),sc(-50,-106),sc(126,-102),sc(136,-85),sc(136,81),sc(122,103),sc(-82,108),sc(-134,88),sc(-137,-28)]);
 function schoolBlock(id,p,w,d,type,style=0){block(sc(...p),w,d,A,type,id,style)}
 schoolBlock('field',[75,-25],113,137,'track');
 schoolBlock('tennis',[-101,-42],50,66,'court');
 schoolBlock('gymnasium',[-27,-54],64,44,'gym');
 schoolBlock('greenhouse',[-99,-86],27,9,'glass');
 schoolBlock('pool',[79,75],54,31,'pool');
 schoolBlock('building',[-43,19],131,19,'school');
 schoolBlock('westwing',[-101,40],15,26,'school',1);
 schoolBlock('eastwing',[14,39],16,25,'school',1);
 schoolBlock('shoes',[-43,34],33,10,'school',2);
 walk('东门',3,[sc(123,66),sc(136,67),[1079,285]]);
 walk('校门外坂',6,[sc(-44,104),[889,363]]);
 for(const q of [[[-44,107],[-44,80],[-44,41]],[[-134,0],[-51,0],[-51,-30]],[[9,0],[-51,0]],[[-134,0],[-132,66],[-44,80],[28,80],[50,75]],[[28,80],[28,49],[72,49],[123,49],[123,66]],[[-68,0],[-68,-85],[6,-85],[7,-44],[7,0]],[[-99,-79],[-99,-80],[-68,-80]]]){
  walk('校内通路',3.4,q.map(p=>sc(...p)),.2);
 }
 poi('school','campus',sc(-44,106),'gate',1);
 poi('field','campus',sc(75,-25),'field',1);
 poi('gymnasium','campus',sc(-27,-54),'gym',1);
 poi('tennis','campus',sc(-101,-43),'tennis',2);
 poi('pool','campus',sc(79,75),'pool',2);
 poi('greenhouse','campus',sc(-99,-86),'leaf',2);
 for(const [id,x,floor,icon] of [['library',-88,2,'book'],['canteen',-88,1,'food'],['classroom',-49,2,'school'],['rooftop',-25,3,'sky'],['art',4,1,'art'],['photoClub',4,2,'camera']]){
   poi(id,'campus',sc(x,19),icon,3,floor);
 }
// 河滩留绿地，公园和旧电影院在南侧桥头，水车沿旧堰布置。
 const park=lot('park',[[605,627],[644,610],[687,614],[718,656],[763,681],[782,703],[704,734],[646,725],[625,684]]);
 const grove=lot('grove',[[277,135],[280,87],[312,62],[361,99],[365,152],[325,174],[286,161]]);
 const millPond=lot('millpond',[[173,405],[179,409],[183,418],[190,427],[192,436],[185,439],[174,428],[170,422]]);
 const millHub=[163,433];
 const millRace=curve([[180,381],[174,388],[172,395],[173,405],[179,418],[166,425],[163,430.3],millHub,[163,435.7],[166,442],[176,446],[187,452],[205,455],[220,450]],.78,1.25);

 const lake=lot('lake',[[665,643],[683,642],[700,657],[701,673],[730,694],[707,708],[679,694],[676,677],[660,665]]);
 walk('公园西口',3,[[598,641],[622,650]]);
 const border=[[622,650],[633,681],[653,708],[690,720],[735,718],[753,691],[726,666],[691,637],[647,628]];
 // Use the same incoming and outgoing tangents at the seam of the running path.
 const ring=curve([border.at(-1),...border,border[0],border[1]],.95,1.8);
 roads.push({name:'公园散步道',w:3,type:'foot',front:0,path:ring.slice(ring.findIndex(p=>!dist(p,border[0])),ring.findLastIndex(p=>!dist(p,border[0]))+1)});
 walk('喷泉小径',2.6,[[647,601],[647,628],[646,654],[633,681],[609,675]],.7);
 walk('紫藤步道',2.4,[[653,708],[664,688],[677,700],[704,713],[735,718],[791,718]]);
 walk('旧水渠路',2.5,[[150,408],[157,417],[164,424],[167,426]]);
 walk('水车小路',2.4,[[170,439],[166,447],[167,453],[167,479]]);
 walk('画室坂',2.6,[[358,258],[348,228],[318,213],[305,206],[274,194],[273,184]]);
 lot('yard',[[85,463],[117,445],[142,472],[139,499],[102,508],[82,493]]);
 block([311,114.2],27,9,.13,'temple','inaho');
 block([313,98],24,12,.13,'temple');block([336,111],8,17,.13,'temple');
 block(add(millHub,0,-4.88,-.55),7.2,10.35,0,'mill','mill');
 block([108,474],38,14,-.31,'store','lumber',3);
 block([554,663],36,24,-.13,'theater','cinema');
 block([648,653],7,7,.2,'gazebo');
 poi('inaho','ridge',[311,115],'shrine',1);poi('paddies','ridge',[209,193],'fieldrice',1);
 poi('mill','mill',[167,435],'wheel',1);poi('lumber','mill',[108,474],'wood',2);
 poi('leisure','park',[598,641],'gate',2);poi('cinema','park',[554,663],'cinema',1);
 poi('park','park',[647,650],'park',1);poi('wisteria','park',[685,699],'flower',2);
 poi('river','park',[700,polyAt(south,700)+8],'waves',1);
 // 平台与两条股道使用同一条轴线。朝南广场通向商业街口。
 const B=Math.atan2(-14,109),st=pt(550,polyAt(railway,550));
 block(add(st,B,0,6),79,6,B,'platform','station');
 block(add(st,B,0,12.3),42,9,B,'station','station-house');
 lot('square',[[514,404],[526,399],[577,390],[586,403],[566,411],[533,416],[513,414]]);
 poi('station','market',add(st,B,0,6),'train',1);
 poi('railpath','market',[716,polyAt(railway,716)+11],'flower',2);
 poi('commerce','market',[532,446],'shop',1);
 function frontLot(id,zone,street,near,side,w,d,type,symbol,min,gap=2.5,style=0){
   const {path,w:ww}=roads.find(o=>o.name===street);
   let j=path.reduce((best,p,i)=>dist(near,p)<dist(near,path[best])?i:best,0);
   const theta=angle(path[Math.max(0,j-1)],path[Math.min(path.length-1,j+1)]),p=add(path[j],theta,0,side*(ww/2+gap+d/2));
   Object.assign(block(p,w,d,theta,type,id,style),{door:path[j],side});poi(id,zone,p,symbol,min);
 }
 frontLot('room','homes','公寓前巷',[541,267],-1,18,10,'apartment','home',1);
 frontLot('chinatsu-home','homes','公寓前巷',[496,272],1,11,9,'house','home',2);
 frontLot('shiori-home','homes','公寓前巷',[581,260],-1,10,8,'house','home',2);
 frontLot('rina-home','homes','梅木坂',[504,235],-1,10,8,'house','home',2);
 frontLot('bakery','homes','北麓旧道',[571,318],-1,17,11,'shop','bread',1,3.4,1);
 frontLot('farmstand','homes','风铃坂',[521,297],1,7,5,'stall','leaf',2,1.2);
 poi('residential','homes',[464,286],'home',2);poi('street','homes',[612,312],'sign',1);
 poi('ajisai','homes',[370,225],'flower',1);
 frontLot('supermarket','market','沿河旧街',[370,466],1,29,20,'store','cart',1,3,2);
 frontLot('flower','market','商店街里巷',[404,429],1,12,9,'shop','flower',2,3.67,4);
 frontLot('convenience','market','商店街里巷',[479,418],1,17,10,'store','cart',2,4.08,1);
 frontLot('bookstore','market','沿河旧街',[465,456],1,15,11,'shop','book',1,3.61,2);
 frontLot('cafe','market','沿河旧街',[505,450],1,14,10,'shop','coffee',2,6.15,3);
 frontLot('studio','market','沿河旧街',[557,441],1,15,12,'studio','camera',1,3.86,1);
 frontLot('tea','market','沿河旧街',[626,432],1,13,9,'shop','food',2,4.33,4);
 // 零散宅地按实际临街面、进深和退界生成；不能跨河、压路、越过铁轨。
 const cell=16,grid=new Map(),boxes=[...special];
 function occupy(p,rad){
  const [x,y]=p,ix=Math.floor(x/cell),iy=Math.floor(y/cell),n=Math.ceil((rad+14)/cell);
  for(let a=ix-n;a<=ix+n;a++)for(let b=iy-n;b<=iy+n;b++){
    const k=a+4096*b;if(!grid.has(k))grid.set(k,[]);grid.get(k).push([x,y,rad]);
  }
 }
 for(const s of roads)for(let i=0;i<s.path.length;i+=2)occupy(s.path[i],s.w/2+1.5);
 for(const q of railway)occupy(q,8.5);
 for(const q of millRace)occupy(q,3);
 for(const q of river)occupy(q,width(q)+11);
 for(const b of special)occupy(b.p,Math.hypot(b.w,b.d)/2+2.6);
 function free(p,rad){
  if(lots.some(v=>inside(p,v.poly)))return false;
  const key=Math.floor(p[0]/cell)+4096*Math.floor(p[1]/cell);
  for(const [x,y,sz] of grid.get(key)||[]){
   if((p[0]-x)**2+(p[1]-y)**2<(rad+sz)**2)return false;
  }
  return true;
 }
 for(const path of roads.filter(s=>s.front>0)){
   const points=path.path;
   for(const side of [-1,1]){
    for(let i=13;i<points.length-8;){
     const at=points[i],a=angle(points[i-6],points[i+6]);
     const [x,y]=at,shops=path.front===3&&x>332&&x<710&&y>397&&y<489;
     const w=shops?9+Math.floor(5*r()):7+Math.floor(r()*6),d=shops?10:6+Math.floor(r()*4);
     const rad=Math.hypot(w,d)/2+.35,frontage=rad+path.w/2+1.9+r()*1.75;
     const p=add(at,a,0,side*frontage),chance=(x<63||x>1117||y<105||y>750)?.07:x<220||x>1000||y>610||y<185?.48:path.front===1?.78:.99;
     if(x>-24&&x<1170&&y>95&&y<818&&r()<=chance&&free(p,rad)){
       const b={p,w,d,t:+(a+(r()-.5)*.12).toFixed(3),type:shops?'shop':'house',style:Math.floor(r()*7),door:at,side};
       boxes.push(b);occupy(p,rad);i+=Math.round((2*rad+.35+r()*1.3)/1.82);
     }else i+=Math.ceil(r()*3+1);
    }
   }
 }

 // 临站小店比住宅更窄，沿商业街补齐店面，用有向矩形核对临街空隙。
 const inner=roads.filter(s=>['沿河旧街','商店街里巷','桥头横丁','站前广场','南口通','站北横町','桥通','站北坡','书店夹巷','通学坂'].includes(s.name));
 const relevant=roads.concat({path:railway,w:12}).map(s=>({w:s.w,path:s.path.filter(([x,y])=>x>271&&x<799&&y>329&&y<528)})).filter(s=>s.path.length);
 const shopRand=rng(752);
 const locals=boxes.filter(({p:[x,y]})=>x>255&&x<811&&y>326&&y<547);
 for(const s of inner){
  for(const side of [-1,1])for(let j=4;j<s.path.length-4;j+=2){
    const door=s.path[j],[x,y]=door;
    if(x<333||x>716||y<351||y>486)continue;
    const t=angle(s.path[j-3],s.path[j+3]),w=6.1+shopRand()*3.5,d=6.5+shopRand()*3.4;
    const p=add(door,t,0,side*(s.w/2+d/2+2.1)),corners=roundBox(p,w+1.7,d+1.7,t);
    const b={p,w:+w.toFixed(2),d:+d.toFixed(2),t:+t.toFixed(3),door,side,type:y>396?'shop':'house',style:Math.floor(shopRand()*7)};
    if(lots.some(l=>inside(p,l.poly))||Math.abs(p[1]-polyAt(north,p[0]))<15)continue;
    if(relevant.some(road=>road.path.some(q=>Math.abs(q[0]-p[0])<16&&Math.abs(q[1]-p[1])<16&&pointBox(q,b)<road.w/2+1.17)))continue;
    if(locals.some(o=>dist(p,o.p)<Math.hypot(o.w,o.d)/2+10&&(pointBox(p,o)<4||corners.some(c=>pointBox(c,o)<.6)||roundBox(o.p,o.w,o.d,o.t).some(c=>pointBox(c,b)<1.35))))continue;
    boxes.push(b);locals.push(b);j+=4;
  }
 }
 // 远景只续画离镇公路，不在镇外填住宅，也不把这些末端当作可选地点。
 for(const [name,nodes] of [
   ['北麓延线',[[-490,-325],[-648,-561],[-725,-790],[-872,-890]]],
   ['山道北段',[[230,-203],[161,-365],[180,-440],[90,-630],[-137,-1040]]],
   ['东郊延线',[[1450,180],[1690,65],[1830,77],[2170,-210]]],
   ['东麓北段',[[1242,-90],[1335,-225],[1433,-409],[1582,-646],[1770,-1040]]],
   ['东麓南段',[[798,1001],[764,1195],[837,1337],[842,1502],[978,1825]]],
   ['桥通南段',[[544,1175],[405,1407],[426,1560],[385,1820]]],
   ['旧街东段',[[1344,374],[1753,357],[2080,236]]],
   ['南岸道西段',[[-260,535],[-510,653],[-731,640],[-893,573]]],
   ['南岸道东段',[[1481,616],[1724,715],[1973,698],[2070,711]]]
  ])road(name,6.5,nodes,'main',.99);
 // A 400 m running track needs almost 180 m of ground. Register the detailed
 // school survey on the slope using its gate and azimuth. Exterior roads stay
 // put. The indoor stops are read back from the placed building, not guessed.
 const frame={origin:[914,235],anchor:[100,-141],angle:A};
 const school=(x,z)=>sc(x-frame.anchor[0],z-frame.anchor[1]);
 const survey={
   field:[177,-128,94,178],gymnasium:[77.25,-141.5,45,36],tennis:[26.42,-142.42,40,38],
   pool:[104,-59.2,20,34],greenhouse:[32,-185,41,14],building:[56,-91,80,14],
   westwing:[-12,-104,15,57],eastwing:[-12,-157,15,39],shoes:[56,-82.2,11,4],
 };
 for(const [id,[x,z,w,d]] of Object.entries(survey)){
   const b=boxes.find(b=>b.id===id);Object.assign(b,{p:school(x,z),w,d});
   if(places[id])places[id].p=b.p;
 }
 for(const [id,x] of Object.entries({classroom:48,library:28,canteen:28,art:76,photoClub:76,rooftop:60}))
   places[id].p=school(x,-89);
 campus.splice(0,campus.length,...[[-27,-225],[11,-239],[219,-243],[237,-221],[237,-59],[232,-35],[56,-35],[-25,-48],[-31,-150]].map(v=>school(...v)));
 for(let i=roads.length-1;i>=0;i--)if(['校内通路','东门'].includes(roads[i].name))roads.splice(i,1);
 for(const line of [[[56,-37],[56,-79],[56,-84]],[[10,-79],[56,-79],[106,-79],[109,-104],[109,-128],[117,-129.91],[129,-129.91]],
    [[10,-53],[10,-109],[10,-117],[4,-117],[4,-165],[8,-165],[8,-203],[96,-203],[109,-203],[109,-173],[109,-128]],
    [[10,-109],[47.5,-109],[86,-109],[109,-109]],[[47.5,-109],[47.5,-168],[47.5,-203]],
    [[8,-167.3],[47.5,-167.3],[109,-167.3]],[[86,-98],[86,-123]],[[56,-60],[91,-60]],
    [[10,-77],[1,-77],[1,-165],[4,-165]],[[109,-128],[109,-85],[116,-80],[116,-54],[120,-49],[122,-43.8],[128,-43.8],[128,-36]]]){
   walk('校内通路',3.4,line.map(v=>school(...v)),0);
 }
 // The carriageway ends at the timber deck. The ends of the two paths
 // meet at the abutments; adding a drawing of a bridge alone is not enough.
 const timber=bridges.find(b=>b.type==='wood');
 walk(timber.name,timber.w,[timber.start,timber.end]);
 // Platform centre and the island are actual construction dimensions.
 const platform=boxes.find(b=>b.id==='station');
 Object.assign(platform,{w:39.64,d:4.62,p:add(st,B,0,3.89)});
 Object.assign(boxes.find(b=>b.id==='station-house'),{w:19.46,d:9.47,p:add(st,B,0,10.64)});
 places.station.p=platform.p;
 // Curve into the aqueduct: keep a straight length over the stopping marks.
 for(const p of railway)if(Math.abs(p[0]-550)<=24)p[1]=pt(0,st[1]+(p[0]-550)*Math.tan(B))[1];
 // The original illustration put the pavilion and fountain in the same patch.
 const gazebo=boxes.find(b=>b.type==='gazebo');
 gazebo.p=[633,660];gazebo.w=5;gazebo.d=5;
 places.park.p=[646,654];
 walk('水车门前',2.7,[[164,424],[166,431],[170,439]]);
 walk('田埂入口',2.15,[[209,193],[207,190],[204,185]]);
 walk('影院前路',3,[[554,676],[554,686]]);
 walk('南岸入口',3.4,[[613,647],[624,653],[637,654],[646,654]]);
 // The berms follow the contours. Both the ground tiles and the atlas
 // read these boundaries; a map-only rice field should never hide a lawn.
 const farms=[];
 function paddies(nodes,direction,width,count,shade='rice'){
   const base=curve(nodes,.83,3.5);
   const ridges=Array.from({length:count+1},(_,row)=>
     beside(base,(_p,i)=>direction*width*row+.34*Math.sin(i/5+row)));
   farms.push({base,ridges,shade});
 }
 paddies([[126,159],[151,149],[177,136],[208,128],[241,108],[262,102]],1,13.6,5);
 paddies([[153,214],[181,194],[209,184],[239,170],[263,168]],1,9.4,3);
 paddies([[229,249],[251,231],[268,226],[286,223]],1,9,2,'wheat');
 paddies([[50,359],[85,352],[118,365],[146,375]],1,8.4,3);
 paddies([[176,521],[201,554],[230,584],[271,619]],1,13,3,'wheat');
 paddies([[247,676],[279,687],[305,708],[351,722],[411,720]],1,10.5,4);
 paddies([[1072,552],[1107,533],[1162,509],[1218,483],[1247,454]],-1,13,4,'wheat');
 paddies([[1068,693],[1115,677],[1151,653],[1185,632]],1,15,3);
 paddies([[526,146],[551,137],[584,128]],1,8,3,'wheat');
 paddies([[665,117],[692,131],[720,153],[739,175]],1,10,3);
 const woods=[];
 if(plant){
  valleyLand(river).populate(([x,y])=>x>-118&&x<1305&&y>-57&&y<913,()=>true,([x,y],size,_,pine)=>{
   woods.push([+x.toFixed(2),+y.toFixed(2),+size.toFixed(2),pine]);
  });
 }
 return {unit:'m',frame,woods,farms,center:[608,389],extent:[-128,-100,1536,1024],river,north,south,millRace,millHub,railway,roads,bridges,lots,buildings:boxes,places,districts};
}
