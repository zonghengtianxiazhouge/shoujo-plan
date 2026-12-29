// Static street triangles use depth-first escape indices. An internal
// node falls through to its first child on a hit. A miss skips the entire
// subtree, so both long reflection rays and short sun rays use bounded loops.
export const streetRays=`
 uniform highp sampler2D rayTree,rayLand;
 uniform int raySize;
 vec4 streetNode(int id){return texelFetch(rayTree,ivec2(id&1023,id>>10),0);}
 bool streetHit(vec3 p,vec3 d,bool stopFirst,inout float farT,out vec3 normalAt,out vec3 pigment,out vec4 leaves){
  normalAt=vec3(0.,1.,0.);
  pigment=vec3(0.);
  leaves=vec4(0.);
  float foliageT=farT;
  vec3 inv=mix(vec3(1.),vec3(-1.),lessThan(d,vec3(0.)))/max(abs(d),vec3(.000001));
  int at=0;
  bool hit=false;
  for(int it=0;it<min(raySize,400);it++){
   if(at>=raySize)break;
   vec4 low=streetNode(at),high=streetNode(at+1);
   vec3 a=(low.xyz-p)*inv,b=(high.xyz-p)*inv;
   vec3 lo=min(a,b),hi=max(a,b);
   float nearT=max(max(lo.x,lo.y),max(lo.z,0.));
   if(nearT>min(min(hi.x,hi.y),min(hi.z,farT))){at=int(low.w);continue;}
   at+=2;
   for(int j=0;j<int(high.w);j++){
    vec4 o=streetNode(at),u=streetNode(at+1),v=streetNode(at+2);
    at+=3;
    // Each cluster of shoots has a measured, permeable envelope. Preserve
    // the background between its leaves instead of reflecting solid facets.
    if(o.w<0.){
     vec3 delta=(p-o.xyz)*u.xyz,dir=d*u.xyz;
     float a2=dot(dir,dir);
     float t=-dot(delta,dir)/a2;
     vec3 h=delta+dir*t;
     float r2=dot(h,h);
     if(t<=.0||t>=min(farT,foliageT)||r2>=1.)continue;
     float s=sqrt((1.-r2)/a2);
     vec3 pos=p+max(0.,t-s)*d;
     vec3 lamina=sin(pos*vec3(25.,34.,29.)+sin(pos.zxy*17.3));
     float air=dot(lamina,vec3(.098,.151,.157));
     float coverage=1.-smoothstep(.37,.979,r2+air);
     if(coverage<=.01)continue;
     if(stopFirst&&coverage>.56)return true;
     if(stopFirst)continue;
     float angle=clamp(dot(normalize((h-dir*s)*u.xyz),normalize(aim)),0.,1.);
     foliageT=t;
     leaves=vec4(vec3(-o.w,u.w,v.w)*(.428+.626*angle+.35*air),.855*coverage);
     continue;
    }
    vec3 r=cross(d,v.xyz);
    float det=dot(r,u.xyz);
    if(abs(det)<.0000003)continue;
    vec3 q=p-o.xyz;
    float s=dot(q,r)/det;
    if(s<0.||s>1.)continue;
    vec3 t=cross(q,u.xyz);
    float h=dot(d,t)/det;
    if(h<0.||s+h>1.)continue;
    float len=dot(v.xyz,t)/det;
    if(len<=.007||len>=farT)continue;
    if(stopFirst)return true;
    farT=len;
    normalAt=normalize(cross(u.xyz,v.xyz))*sign(det);
    pigment=vec3(o.w,u.w,v.w);
    hit=true;
   }
  }
  if(foliageT>=farT)leaves=vec4(0.);
  return hit;
 }
 // Reflect the light at the true first intersection, with an independent
 // ray toward the current sun. A miss sees the district's live sky.
 vec4 streetReturn(vec3 p,vec3 d,vec3 sun,float reach,vec3 sky){
  float floorT=d.y<-.0001?max(.0,(.008-p.y)/d.y):reach;
  float t=min(reach,floorT);
  vec3 n=vec3(0.,1.,0.),base=vec3(.1);
  vec4 leaves=vec4(0.);
  bool found=streetHit(p,d,false,t,n,base,leaves);
  leaves.rgb*=1.-.897*dusk-.08*wet;
  vec3 radiance=sky;
  if(found||floorT<reach){
   if(!found){
    n=vec3(0.,1.,0.);
    vec2 uv=(p.xz+t*d.xz+vec2(252.,192.))/vec2(96.,64.);
    base=textureLod(rayLand,uv,0.).rgb;
    base*=base;
   }
   float end=29.;
   float direct=clamp(dot(n,sun),0.,1.);
   if(direct>.001&&wet<.99){
    vec3 junk,other;
    vec4 unused;
    if(streetHit(p+t*d+n*.024,sun,true,end,junk,other,unused))direct=0.;
   }
   vec3 light=mix(vec3(.225,.184,.147),vec3(.274,.372,.497),.5+.5*n.y);
   light*=mix(vec3(1.),vec3(.114,.169,.24),dusk);
   light+=mix(vec3(.96,.864,.688),vec3(1.,.513,.269),dusk)
       *direct*(1.-.935*wet)*(1.-dusk)*(1.-dusk);
   radiance=base*light;
  }else{
   t=reach*(1.-.58*leaves.a);
  }
  return vec4(mix(radiance,leaves.rgb,leaves.a),t);
 }
`;

// Six cosine-weighted hemispheres at every probe. Alpha measures the fraction
// of the hemisphere replaced by nearby geometry. RGB is its returned radiance.
export const gatherStreet=`
 uniform float dusk,wet;
 uniform vec3 aim;
 ${streetRays}
 void main(){
  ivec2 xy=ivec2(gl_FragCoord.xy);
  int face=xy.x/64;
  vec3 p=vec3(-244.,.29,-186.)+vec3(xy.x%64,xy.y/40,xy.y%40)*vec3(1.38,1.2,1.38);
  vec3 n=(face<2?vec3(1.,0.,0.):face<4?vec3(0.,1.,0.):vec3(0.,0.,1.))*(face%2==0?1.:-1.);
  vec3 a=n.y==0.?vec3(0.,1.,0.):vec3(1.,0.,0.);
  vec3 b=cross(n,a);
  vec2 turn=vec2(.624695,.780869);
  vec3 sun=normalize(aim);
  vec4 sum=vec4(0.);
  for(int j=0;j<24;j++){
   float t=(float(j)+.5)/24.;
   vec3 d=n*sqrt(1.-t)+(turn.x*a+turn.y*b)*sqrt(t);
   vec4 entry=streetReturn(p,d,sun,14.,vec3(0.));
   sum+=vec4(entry.rgb,1.)*(1.-smoothstep(1.5,14.,entry.a));
   turn=mat2(-.737369,-.67549,.67549,-.737369)*turn;
  }
  gl_FragColor=sum/24.;
 }
`;

export const streetIndirect=`
 uniform highp sampler2D rayLight;
 uniform float streetGI;
 vec4 lobe(vec3 p,float face){
  vec2 uv=vec2(p.x+64.*face,p.z+40.*floor(p.y))+.5;
  vec4 a=textureLod(rayLight,uv/vec2(384.,280.),0.);
  vec4 b=textureLod(rayLight,(uv+vec2(0.,40.))/vec2(384.,280.),0.);
  return mix(a,b,fract(p.y));
 }
 vec4 incident(vec3 site,vec3 n){
  vec3 at=(site+n*.56-vec3(-244.,.29,-186.))/vec3(1.38,1.2,1.38);
  vec3 p=clamp(at,vec3(0.),vec3(63.,5.999,39.));
  return n.x*n.x*lobe(p,n.x>0.?0.:1.)
        +n.y*n.y*lobe(p,n.y>0.?2.:3.)
        +n.z*n.z*lobe(p,n.z>0.?4.:5.);
 }
 vec3 streetSky(vec3 ray){
  vec3 sky=mix(horizon,zenith,smoothstep(.03,.82,ray.y));
  return mix(vec3(.084,.102,.092)*(1.-.88*dusk),sky,smoothstep(-.29,.05,ray.y));
 }
 #ifdef STREET_MIRROR
 ${streetRays}
 vec3 streetMirror(vec3 site,vec3 n,vec3 ray,vec3 fallback){
  if(raySize==0)return fallback;
  vec4 entry=streetReturn(site+.021*n,ray,normalize(aim),47.,streetSky(ray));
  return mix(entry.rgb,streetSky(ray),smoothstep(24.,47.,entry.a));
 }
 #endif
`;
