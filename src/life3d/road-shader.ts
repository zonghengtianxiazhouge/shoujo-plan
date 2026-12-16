// Shared shader terms. Applied to the classified vehicle pixels before fog and display.
export const roadFunctions=`uniform sampler2D rrMineralMap;
uniform float rrSaturation;
float rrBox(float x,float l,float h,float a){
  return smoothstep(l-a,l+a,x)*(1.-smoothstep(h-a,h+a,x));
}
float rrPool(vec2 d){return exp2(-dot(d,d));}
float rrFresnel(float x){
  float a=1.-clamp(x,0.,1.);float b=a*a;return .021+.979*b*b*a;
}
// COLOR_0 is normalized linear U8, with authoring material energy restored
// by the material asset as usual. Tight separation from white road markings.
bool rrColor(vec3 c,vec3 lo,vec3 hi){
  return all(greaterThanEqual(c*255.,lo-vec3(1.22)))&&all(lessThanEqual(c*255.,hi+vec3(1.22)));
}
float rrRepair(vec2 p,vec2 centre,vec2 halfSize,float jagged,float aa){
  vec2 v=abs(p-centre)-halfSize;
  return max(v.x,v.y)+jagged*min(.069,.95*aa+.018);
}
// roadInfo = kind, signed lateral coordinate, half width, mask strength.
// Main lane originally proven at the cafe retains its authored repair sites.
vec3 rrSubstrate(vec2 p,vec4 roadInfo,mat2 fp){
  vec2 uv=mat2(.314,.087,-.087,.314)*p;
  mat2 rot=mat2(.314,.087,-.087,.314);
  vec2 dx=rot*fp[0],dy=rot*fp[1];
  vec3 rock=textureGrad(rrMineralMap,uv,dx,dy).rgb;
  float grit=rock.r-.5;
  float stoneFace=dot(rock.gb*2.-1.,vec2(.622,-.782));
  float freqs=.7*grain(p*vec2(7.9,9.8))+.3*grain(p*vec2(3.32,5.91))-.5;
  float mottle=grain(p*vec2(.93,2.05)+vec2(.77,4.1))-.5;
  float binder=grain(p*vec2(.29,.71))-.5;
  float repaired=0.,weld=0.;
  if(roadInfo.x<.5 && p.x>22.45 && p.x<35.2){
    float aa=max(.008,.37*length(abs(fp[0])+abs(fp[1])));
    float rough=grain(p*vec2(20.4,23.1))-.5;
    float r0=rrRepair(p,vec2(24.05,-1.60),vec2(1.18,.244),rough,aa);
    float r1=rrRepair(p,vec2(33.78,1.25),vec2(.70,.39),rough,aa);
    weld=1.-smoothstep(.010,.027+aa,min(abs(r0),abs(r1)));
    repaired=1.-smoothstep(-aa,aa,min(r0,r1));
  }
  float d=roadInfo.y;
  float fade=1.-smoothstep(.066,.30,length(abs(fp[0])+abs(fp[1])));
  float wearOffset=roadInfo.x<.5?p.y+1.37+.12*mottle:abs(d)-.48*roadInfo.z+.09*mottle;
  float wear2=wearOffset*2.31;
  float run=exp2(-wear2*wear2);
  float traffic=run*smoothstep(.28,.65,grain(p*vec2(.43,.82)+13.1));
  float dust=smoothstep(roadInfo.z-.53,roadInfo.z-.05,abs(d))*
             smoothstep(.32,.71,grain(p*vec2(1.48,11.3)));
  if(roadInfo.x==4.)dust=0.; // Older curved river ribbons have no reliable straight kerb.
  float value=.95+.75*grit+.12*stoneFace+.14*freqs+.31*mottle+.16*binder
             -.103*repaired-.067*weld-.055*traffic+.094*dust;
  vec3 result=clamp(vec3(value)*vec3(1.095,1.017,.932)+dust*vec3(.037,.022,-.012),.61,1.35);
  return mix(vec3(.984,1.,.989),result,.67+.33*fade);
}
float rrPond(vec2 p,vec4 roadInfo){
  float local=0.;
  if(roadInfo.x<.5){
    float swale=.84*rrPool(vec2((p.x-25.46)*.94,(p.y+2.44)*5.45));
    float low=rrPool(vec2((p.x-32.89)*.96,(p.y+1.53)*2.85));
    float north=.69*rrPool(vec2((p.x-28.7)*.66,(p.y-1.94)*3.30));
    local=max(max(swale,low),north);
  }
  // One irregular low-frequency catchment only near real road margins.
  // No pretend curb on curved elevated ribbons.
  float edge=exp2(-abs(abs(roadInfo.y)-roadInfo.z+.26)*6.6);
  float breakage=smoothstep(.48,.80,grain(p*vec2(.74,.67)+vec2(9.2,1.7)));
  float streetBank=(roadInfo.x==4.?0.:edge*.62*breakage);
  float noise=.27*grain(p*vec2(2.77,5.47));
  return smoothstep(.25,.81,max(local,streetBank)+noise);
}
`;
export const roadSurface=`#ifdef RR_COLOR
mat2 rrFootprint12=mat2(dFdx(site.xz),dFdy(site.xz));
#endif
vec4 roadInfo12=rrClassify(site,N,diffuseColor.rgb);
if(roadInfo12.w>.001){
  vec2 p=site.xz;
  float sat=clamp(rrSaturation,0.,1.);

  float hollow=rrPond(p,roadInfo12);
#ifdef RR_COLOR
  float fused=mix(.97,.42,sat*hollow);
  outgoingLight*=mix(vec3(1.),rrSubstrate(p,roadInfo12,rrFootprint12),
    roadInfo12.w*fused);
#endif
#ifdef RR_WATER
  if(sat>.003){
    float meniscus=hollow*smoothstep(.28,.82,sat);
    float poreWet=sat*(.42+.58*hollow);
    float gleam=(.13+.72*rrFresnel(V.y))*meniscus;
    vec3 env=mix(horizon,zenith,.22+.48*smoothstep(.02,.74,V.y));
    outgoingLight=mix(outgoingLight*(1.-roadInfo12.w*.38*poreWet),
                      env*.57,gleam*roadInfo12.w);
  }
#endif
}
`;
export const roadOutsideNoise=`// Equivalent to the common scene grain, solely for Outside's bare shader.
float rrOutsideHash(vec2 p){
 vec3 s=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
 s+=dot(s,s.yzx+33.33);return fract((s.x+s.y)*s.z);
}
float grain(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(rrOutsideHash(i),rrOutsideHash(i+vec2(1.,0.)),f.x),
            mix(rrOutsideHash(i+vec2(0.,1.)),rrOutsideHash(i+1.),f.x),f.y);
}
`;
