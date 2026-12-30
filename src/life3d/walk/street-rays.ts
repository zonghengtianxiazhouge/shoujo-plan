import {hardwareLight} from './hardware-light.ts';

// Each placement references the full local triangle tree of the drawn mesh.
// The transforms include nonuniform scale. Never normalize a transformed ray
// before the hit test: its parameter is measured in world metres.
export const streetRays=`
 uniform highp usampler2D rayTree;
 uniform highp sampler2D rayPaint;
 uniform int raySize,rayTop;
 uniform vec3 beam,skyUpper,skyLower;
 uvec4 streetNode(int id){return texelFetch(rayTree,ivec2(id&4095,id>>12),0);}
 vec3 inverseRay(vec3 d){return mix(vec3(1.),vec3(-1.),lessThan(d,vec3(0.)))/max(abs(d),vec3(1.e-12));}
 vec3 unpackAxis(uint bits){
  vec2 xy=unpackSnorm2x16(bits);
  vec3 n=vec3(xy,1.-abs(xy.x)-abs(xy.y));
  n.xy+=mix(vec2(-1.),vec2(1.),lessThan(n.xy,vec2(0.)))*max(0.,-n.z);
  return n;
 }
 vec4 dyes(uint v){return vec4(uvec4(v,v>>8,v>>16,v>>24)&255u)/255.;}
 bool missBox(vec3 p,vec3 inv,uvec4 low,uvec4 high,float limit){
  vec3 a=(uintBitsToFloat(low.xyz)-p)*inv,b=(uintBitsToFloat(high.xyz)-p)*inv;
  vec3 l=min(a,b),h=max(a,b);
  return max(max(l.x,l.y),max(l.z,0.))>min(min(h.x,h.y),min(h.z,limit));
 }
 struct StreetHit{vec3 n;vec3 albedo;float metal;float rough;int kind;};
 bool streetHit(vec3 site,vec3 ray,bool shadow,inout float farT,float level,out StreetHit hit){
  hit=StreetHit(vec3(0.,1.,0.),vec3(0.),0.,1.,0);
  vec3 reciprocal=inverseRay(ray);
  bool found=false;
  int top=rayTop;
  while(top<raySize){
   uvec4 low=streetNode(top),high=streetNode(top+1);
   if(missBox(site,reciprocal,low,high,farT)){top=int(low.w);continue;}
   top+=2;
   if(high.w==0u)continue;
   vec4 row0=uintBitsToFloat(streetNode(top)),row1=uintBitsToFloat(streetNode(top+1)),row2=uintBitsToFloat(streetNode(top+2));
   top+=3;
   mat3 basis=mat3(row0.xyz,row1.xyz,row2.xyz);
   vec3 p=(site-vec3(row0.w,row1.w,row2.w))*basis;
   vec3 d=ray*basis,inv=inverseRay(d);
   int local=int(high.w),end=int(streetNode(local).w);
   while(local<end){
    uvec4 a=streetNode(local),b=streetNode(local+1);
    if(missBox(p,inv,a,b,farT)){local=int(a.w);continue;}
    local+=2;
    for(int j=0;j<int(b.w);j++){
     uvec4 o=streetNode(local),u=streetNode(local+1),v=streetNode(local+2);
     local+=3;
     vec3 edge0=uintBitsToFloat(u.xyz),edge1=uintBitsToFloat(v.xyz);
     vec3 h=cross(d,edge1);
     float det=dot(h,edge0);
     if(abs(det)<1.e-11)continue;
     vec3 s=p-uintBitsToFloat(o.xyz);
     float f=dot(h,s)/det;
     if(f<0.||f>1.)continue;
     vec3 g=cross(s,edge0);
     float k=dot(d,g)/det;
     if(k<0.||f+k>1.)continue;
     float t=dot(g,edge1)/det;
     if(t<=.00067||t>=farT)continue;
     uvec4 va=streetNode(int(o.w));
     int slot=int(va.w&255u),flags=int(va.w>>24);
     if(shadow&&(flags&4)!=0)continue;
     if(shadow&&(flags&34)==0)return true;
     uvec4 vb=streetNode(int(u.w)),vc=streetNode(int(v.w));
     vec3 w=vec3(1.-f-k,f,k);
     vec4 col=w.x*dyes(va.x)+w.y*dyes(vb.x)+w.z*dyes(vc.x);
     if((flags&32)!=0&&col.a<.5)continue;
     if(slot!=0){
      vec4 tile=vec4(streetNode(slot));
      vec2 mapUV=w.x*unpackHalf2x16(va.y)+w.y*unpackHalf2x16(vb.y)+w.z*unpackHalf2x16(vc.y);
      vec2 st=(tile.xy+fract(mapUV)*tile.zw)/vec2(textureSize(rayPaint,0));
      vec4 texel=textureLod(rayPaint,st,(flags&2)!=0?min(1.,level):level);
      if((flags&2)!=0&&texel.a*col.a<.32)continue;
      col*=texel;
     }
     if(shadow)return true;
     vec3 normal=cross(edge0,edge1);
     if((flags&1)!=0){
      vec3 shade=w.x*unpackAxis(va.z)+w.y*unpackAxis(vb.z)+w.z*unpackAxis(vc.z);
      if(dot(shade,shade)>.01)normal=shade;
     }
     normal=normalize(basis*normal);
     hit.n=dot(normal,ray)<0.?normal:-normal;
     hit.albedo=col.rgb*col.rgb;
     hit.rough=float((va.w>>8)&255u)/255.;
     hit.metal=float((va.w>>16)&255u)/255.;
     hit.kind=flags;
     farT=t;
     found=true;
    }
   }
  }
  return found;
 }
 vec3 sunReturn(vec3 p,vec3 view,StreetHit m,vec3 sun){
  vec3 lit=vec3(0.);
  float nl=dot(m.n,sun);
  if(nl>.0||((m.kind&16)!=0&&nl<0.)){
   StreetHit dummy;
   float dist=82.;
   if(!streetHit(p+m.n*(nl>0.?.0016:-.0016),sun,true,dist,.35,dummy)){
    vec3 lambert=m.albedo*(1.-m.metal);
    if(nl<.0)lit=lambert*vec3(.43,.53,.24)*abs(nl);
    else{
     vec3 h=normalize(sun+view);
     float a2=pow(max(.18,m.rough),4.);
     float nh=max(dot(m.n,h),0.);
     float denom=1.-nh*nh*(1.-a2);
     vec3 f=mix(vec3(.04),m.albedo,m.metal);
     vec3 spec=f*(a2/(denom*denom+.000001))*.25;
     lit=(lambert+spec)*nl;
    }
    lit*=beam;
   }
  }
  if((m.kind&8)!=0)lit+=vec3(.93,.59,.29)*(.057+1.64*dusk);
  return lit;
 }
 vec3 environment(vec3 n){return mix(skyLower,skyUpper,.5+.5*n.y);}
`;

// Primary daylight uses Three's shadow and actual PBR materials. Reflections
// trace beyond the frame, including surfaces hidden by the camera or avatar.
export const streetIndirect=`
 uniform float streetGI;
 vec3 streetSky(vec3 ray){
  vec3 sky=mix(horizon,zenith,smoothstep(.03,.82,ray.y));
  return mix(vec3(.084,.102,.092)*(1.-.88*dusk),sky,smoothstep(-.29,.05,ray.y));
 }
 #ifdef STREET_DXR
 ${hardwareLight}
 vec3 streetMirror(vec3 site,vec3 n,vec3 ray,vec3 fallback){
  if(raySize==0)return fallback;
  vec4 bounce=projectedLight(rayReflection,site);
  // Newly visible glass can still see the live town while DXR catches up.
  if(bounce.a>=1.)return bounce.rgb;
  return mix(reflected(site,ray,fallback,1.12),bounce.rgb,bounce.a);
 }
 #elif defined(STREET_MIRROR)
 ${streetRays}
 vec3 streetMirror(vec3 site,vec3 n,vec3 ray,vec3 fallback){
  if(raySize==0)return fallback;
  vec3 p=site+.0021*n,weight=vec3(1.),sum=vec3(0.);
  vec3 sun=normalize(aim);
  for(int layer=0;layer<4;layer++){
   float d=110.;
   StreetHit m;
   if(!streetHit(p,ray,false,d,.51+.45*float(layer),m)){
    sum+=weight*streetSky(ray);break;
   }
   p+=ray*d;
   float ndv=clamp(-dot(m.n,ray),0.,1.);
   float rim=pow(1.-ndv,5.);
   if((m.kind&4)!=0){
    vec3 f=vec3(.048+.923*rim);
    sum+=weight*f*streetSky(reflect(ray,m.n));
    weight*=(1.-f)*vec3(.81,.88,.94);
    p+=ray*.0013;continue;
   }
   vec3 f0=mix(vec3(.04),m.albedo,m.metal);
   float clarity=1.-smoothstep(.19,.76,m.rough);
   vec3 F=(f0+(1.-f0)*rim)*clarity;
   vec3 warm=sunReturn(p,-ray,m,sun);
   vec3 indirect=m.albedo*(1.-m.metal)*environment(m.n);
   sum+=weight*(warm+indirect*(1.-F));
   if(clarity<.06)break;
   weight*=F;
   ray=reflect(ray,m.n);p+=m.n*.0019;
  }
  return sum;
 }
 #endif
`;
