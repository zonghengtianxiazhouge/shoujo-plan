// The street keeps the town's sky palette, clock and directional-light axis.
// This section is shared by the visible sky, planar reflections and DXR.
// All colours are linear. Scatter before the output colour-space conversion.
export const skyGrain=/* glsl */`
 float valueAt(vec2 p){
  vec3 a=fract(p.xyx*vec3(.1031,.11369,.13787));
  a+=dot(a,a.yzx+19.19);return fract((a.x+a.y)*a.z);
 }
 float grain(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(valueAt(i),valueAt(i+vec2(1.,0.)),f.x),
    mix(valueAt(i+vec2(0.,1.)),valueAt(i+1.),f.x),f.y);
 }
`;

export const atmosphere=/* glsl */`

 // Cloud centres in world space, from the distant banks to the high wisps.
 // Azimuth from north, horizontal range (km), lateral radius (km), updraft.
 // The same volumes are seen in windows, mirrors and on the wet pavement.
 const int bankCount=14;
 const vec4 banks[bankCount]=vec4[bankCount](
  vec4( 2.618,6.18,1.65,.72),vec4(-1.428,5.82,1.53,.53),
  vec4( 1.523,5.38,.941,.614),vec4(-.431,5.12,.87,.61),
  vec4( 2.902,4.98,.98,1.02),vec4( .673,4.76,1.34,.73),
  vec4(-2.519,4.59,1.57,.89),vec4(.063,4.25,.812,1.02),
  vec4( 1.985,4.09,.91,1.065),vec4(-1.971,3.88,.78,.72),
  vec4( 1.072,3.44,.94,.59),vec4(-.908,3.05,.84,.97),
  vec4( 2.448,2.21,.548,.77),vec4(-2.994,1.46,.61,.55)
 );

 // A smooth, stationary three-dimensional field. The low frequency carrier
 // and its folds move with the air, never with a screen pixel or a frame id.
 vec4 cloudLattice(vec4 p){
  p=fract(p*.1031);
  p*=p+33.33;
  return fract(2.*p*p);
 }
 float cloudNoise(vec3 p){
  vec3 f=fract(p);
  f*=f*(3.-2.*f);
  vec4 q=dot(floor(p),vec3(1.,57.,113.))+vec4(0.,1.,57.,58.);
  vec4 v=mix(cloudLattice(q),cloudLattice(q+113.),f.z);
  vec2 a=mix(v.xz,v.yw,f.x);
  return mix(a.x,a.y,f.y)-.5;
 }
 float mergeCrests(float a,float b){
  float k=max(.087-abs(a-b),0.);
  return max(a,b)+2.874*k*k;
 }
 // Signed distance inside a bank, normalized by its lateral radius.
 // The base follows one condensation level. Unequal rising cells merge
 // above it. Larger updrafts carry a second, wind-sheared turret.
 float cloudBody(vec3 cell,float height,float shape){
  vec3 p=cell;
  p.y/=height;
  p.x*=shape<.5?-1.:1.;
  float phase=fract(shape*3.73);
  p.z+=.082*p.x-.041;
  p.x+=p.y*(.26-.42*phase);
  float bed=.144-length((p-vec3(0.,.036,0.))*vec3(.152,1.,.59));
  float a=.244-length(p-vec3(-.48,.102+.14*phase,-.032));
  float b=.292-length(p-vec3(-.115,.245+.182*shape,.035));
  float c=.246-length(p-vec3(.254,.156+.146*(1.-phase),-.068));
  float d=.172-length(p-vec3(.594,.094+.096*shape,.059));
  float e=.159-length(p-vec3(.034+.19*phase,.391+.166*shape,-.023));
  // A lower, nearer tier catches its own highlights and casts onto the
  // updraft. Space between these rounded turrets is as important as mass.
  float f=.158-length(p-vec3(-.266,.204+.113*phase,-.164));
  float g=.139-length(p-vec3(.056,.129+.143*shape,-.199));
  float i=.122-length(p-vec3(.405,.179+.143*phase,-.106));
  float tower=mergeCrests(mergeCrests(a,b),mergeCrests(mergeCrests(c,d),e));
  return mergeCrests(mergeCrests(bed,tower),mergeCrests(mergeCrests(f,g),i));
 }
 float waterContent(vec3 p,float h,float seed,float fine,float fringe){
  float body=cloudBody(p,h,seed);
  if(body<-.161||p.y<-.09)return 0.;
  vec3 q=p*4.48+vec3(seed*17.,seed*31.,seed*7.);
  float roll=cloudNoise(q);
  float fold=cloudNoise(q.yzx*2.27+roll*.71);
  float tuft=cloudNoise(q.zxy*5.48+fold*.92)*fine;
  // Broken curls at a different scale than the broad cast-shadow field.
  float ripple=cloudNoise(q.yxz*10.53+tuft*1.05)*fine*fine;
  float detail=cloudNoise(q.zxy*19.7+ripple*1.7)*fine*fine;
  float surface=body+.139*roll+.079*fold+.049*tuft+.021*ripple+.012*detail;
  surface=min(surface,p.y+.032+.039*roll+.016*fold+.009*tuft);
  // Fade density inside the integration bounds, including at a grazing
  // angle, so no rotated bank can expose a straight clipped side.
  float envelope=(1.-smoothstep(1.,1.21,abs(p.x)))*(1.-smoothstep(.397,.52,abs(p.z)));
  return smoothstep(.01-fringe,.01+fringe,surface)*smoothstep(-.161,-.09,body)*envelope;
 }

 // A narrow forward lobe for haze and a broad sky lobe away from the sun.
 // Retain the town's twilight, rain palette and stars at full dark.
 vec3 cloudscape(vec3 v,vec3 original,vec3 sun,vec3 observer,vec2 wind,
                 vec3 zenithColour,vec3 horizonColour,float wet,float dusk,float pixel){
  float mu=clamp(dot(sun,v),-1.,1.);
  float forward=max(0.,mu);
  float daylight=1.-smoothstep(.429,.996,dusk);
  float evening=smoothstep(.012,.604,dusk)*daylight;
  float dry=1.-wet;
  float clear=daylight*dry;
  float altitude=max(0.,v.y);
  float column=exp(-5.18*altitude);
  float mie=.0116*inversesqrt(max(.026,1.037-mu));
  vec3 warm=mix(vec3(1.,.948,.846),vec3(1.,.615,.343),evening);
  vec3 high=zenithColour*vec3(.86,.986,1.055);
  vec3 air=mix(high,horizonColour,column);
  air*=1.+.067*(mu*mu-.43)*(1.-column);
  air+=warm*(mie+.103*pow(forward,7.6))*(.52+.48*column);
  air+=vec3(.294,.09,.015)*evening*column*(.34+.66*forward);
  vec3 background=mix(original,air,clear*smoothstep(-.084,.078,v.y));

  if(v.y<=0.)return background;
  // 0.53 degree solar disc, softened at its actual angular footprint.
  // The sun is behind the vapour, so a passing cloud still attenuates it.
  float angle=length(v-sun);
  float edgeWidth=clamp(pixel*.62,.00016,.007);
  float disc=1.-smoothstep(.00465-edgeWidth,.00465+edgeWidth,angle);
  float aureole=.89*exp(-81.*angle)+.271*exp(-13.4*angle);
  background+=warm*(2.41*disc+aureole)*clear;
  // High feathered streaks leave the gaps between cumulus mostly blue.
  vec2 silk=v.xz/(.32+v.y)+wind*.27;
  float curl=grain(silk*2.74)+.3*grain(silk*6.41);
  vec2 q=vec2(silk.x-.32*silk.y,silk.y+.32*silk.x+.047*curl);
  float fibre=grain(q*vec2(3.31,16.5))+.37*grain(q*vec2(7.1,33.));
  float veil=smoothstep(.79,1.17,fibre)*smoothstep(.51,.97,curl);
  background=mix(background,vec3(.938,.963,1.),veil*.231*clear*smoothstep(.076,.52,v.y));
  if(v.y>.892)return background;
  vec3 eyeKm=.001*observer-vec3(wind.x,0.,wind.y);
  vec3 shade=mix(horizonColour,zenithColour,.517)*vec3(.729,.775,.885)+vec3(.049,.043,.032);
  vec3 paper=mix(vec3(1.045,1.024,.985),vec3(1.094,.759,.524),evening);
  vec3 nightInk=mix(horizonColour,zenithColour,.38);
  for(int b=0;b<bankCount;b++){
   vec4 bank=banks[b];
   vec3 axis=vec3(sin(bank.x),0.,-cos(bank.x));
   float facing=dot(v,axis);
   if(facing<.35)continue;
   vec3 along=vec3(-axis.z,0.,axis.x);
   float seed=fract(.618034*float(b)+.197);
   float bottom=.463+seed*.136+.041*wet;
   vec3 ray=vec3(dot(v,along),v.y,facing)/facing;
   vec3 origin=vec3(dot(eyeKm,along),eyeKm.y-bottom,dot(eyeKm,axis)-bank.y);
   vec3 centre=(origin-ray*origin.z)/bank.z;
   if(abs(centre.x)>1.233+abs(ray.x)*.52||centre.y<-.098-ray.y*.52||
      centre.y>.99*bank.w+.155+ray.y*.52)continue;

   vec3 light=vec3(dot(sun,along),sun.y,dot(sun,axis));
   float span=pixel*bank.y/bank.z;
   float fine=1.-smoothstep(.009,.027,span);
   float fringe=clamp(.003+span*1.23,.005,.037)+wet*.023;
   vec3 radiance=vec3(0.,0.,0.);
   float transmission=1.;
   const int layers=64;
   float dz=1.04/float(layers);
   // Deterministic midpoints on world-space planes rather than a new
   // stochastic offset on each frame. Integrate front to back in linear light.
   for(int j=0;j<layers;j++){
    vec3 p=centre+ray*((float(j)+.5)*dz-.52);
    float density=waterContent(p,bank.w,seed,fine,fringe);
    if(density<=.0001)continue;
    float opacity=1.-exp(-22.6*density*dz/facing);
    // Separate the crisp outer interface from the wider scattering kernel.
    // Short paths describe the curled lip, broad taps retain the neighbouring
    // cell's penumbra. Extinction is evaluated along the real incident ray.
    float lip=waterContent(p+.039*light,bank.w,seed,.53*fine,.037);
    float nearCell=waterContent(p+.119*light,bank.w,seed,0.,.059);
    float farCell=waterContent(p+.282*light,bank.w,seed,0.,.087);
    float midCell=waterContent(p+.067*light,bank.w,seed,.38*fine,.042);
    float beam=exp(-.117*density-.53*lip-.568*midCell-1.035*nearCell-1.373*farCell);
    float lift=smoothstep(.009,.628,p.y/bank.w);
    float lit=smoothstep(.062,.764,beam);
    float edge=.118*(1.-density)*lit*(.37+.63*forward);
    float bounce=.021+.266*lift+.063*(1.-lip);
    vec3 cloud=mix(shade,paper,min(1.,bounce+(.722-.073*lift)*lit));
    cloud+=warm*(edge+.117*lit*pow(forward,5.));
    cloud=mix(cloud,mix(zenithColour,horizonColour,.55+.41*lift)+.035*beam,wet*.977);
    cloud=mix(nightInk*(.764+.427*lift)+vec3(.003,.005,.009)*lit,cloud,daylight);
    radiance+=transmission*opacity*cloud;
    transmission*=1.-opacity;
    if(transmission<.005)break;
   }
   float distanceVeil=.054+.184*smoothstep(3.7,6.31,bank.y)+.264*wet;
   float visibility=(1.-distanceVeil)*smoothstep(.029,.088,v.y);
   background=mix(background,radiance+transmission*background,visibility);
  }
  return background;
 }
`;

export const streetSky=/* glsl */`
 uniform float streetQuality,tick;
 uniform vec3 aim;
 ${atmosphere}
 vec3 streetDome(vec3 v,vec3 original){
  float pixel=max(length(dFdx(v)),length(dFdy(v)));
  vec2 wind=vec2(.16*sin(.0041*tick),.073*sin(.0062*tick));
  return cloudscape(v,original,normalize(aim),cameraPosition,wind,zenith,horizon,wet,dusk,pixel);
 }
`;

// Use the actual three overlapping terrain meshes and their copse normals.
// The same integral covers each exposed fold and the intervening valley.
// Inputs broad, leaves and tip come from the existing filtered relief field.
export const streetRanges=/* glsl */`
 uniform float streetQuality;
 vec3 streetRidge(vec3 p,vec3 n,vec3 pigment,float broad,float leaves,float tip,float density){
  vec3 sight=p-cameraPosition;
  float distanceKm=length(sight)*.001;
  vec3 ray=sight/max(.001,distanceKm*1000.);
  vec3 sun=normalize(aim);
  float mu=clamp(dot(ray,sun),0.,1.);
  float east=dot(n,sun);
  float daylight=1.-smoothstep(.42,1.,dusk);
  float evening=daylight*smoothstep(.064,.731,dusk);
  float altitude=smoothstep(9.,92.,p.y);
  float low=1.-smoothstep(0.,49.,p.y);
  float slope=1.-clamp(n.y,0.,1.);
  float rock=smoothstep(.43,.919,slope+.23*broad)*(.27+.69*altitude);
  float footprints=length(fwidth(p));
  float close=1.-smoothstep(.846,2.73,footprints);
  float newGrowth=smoothstep(-.143,.206,leaves+.644*broad);
  float aspect=smoothstep(-.327,.781,east+.175*broad+tip*.209*close);
  float glint=clamp(tip,-.36,.36)*close;
  vec3 evergreens=pigment*mix(vec3(.658,.816,1.117),vec3(1.264,1.16,.893),newGrowth);
  vec3 stone=mix(vec3(.061,.103,.126),vec3(.233,.286,.287),aspect);
  vec3 forest=mix(evergreens,stone,rock);
  vec3 fill=vec3(.672,.792,.945)+.082*n.y;
  vec3 light=mix(vec3(.713,.697,.528),vec3(.96,.544,.363),evening);
  vec3 land=forest*(fill+light*aspect*(1.-.777*wet));
  land*=clamp(1.+.548*broad+.641*leaves+.849*glint,.62,1.28);
  land+=mix(vec3(.017,.043,.067),vec3(.048,.083,.106),altitude);
  land*=mix(.072,1.,daylight)*(1.-.23*wet);

  // Beer-Lambert extinction. The cool upper slopes retain more contrast
  // than the foot of the nearest ridge under suspended valley moisture.
  float path=distanceKm*density*1000.;
  float depth=path*(.263+.426*low+.164*(1.-altitude));
  depth*=.51+.49*smoothstep(.038,.29,distanceKm);
  float tau=depth*(1.+.092*depth);
  vec3 through=exp(-tau*vec3(.953,.995,1.067));
  vec3 haze=mix(horizon,zenith,(.069+.242*altitude)*(1.-.45*wet));
  haze+=vec3(.075,.056,.023)*pow(mu,6.)*daylight*(1.-wet);
  haze+=vec3(.078,.021,.009)*evening*mu;
  return mix(haze,land,through);
 }
`;
