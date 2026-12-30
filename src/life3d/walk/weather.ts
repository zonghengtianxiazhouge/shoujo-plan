import * as T from 'three';
import type {Daylight} from './daylight.ts';

// Metric, roof-aware drops. The roof map used for skylight is also a rain
// shadow: drops outside the windows remain visible from inside the shop.
export function shower(tick:{value:number},day:Daylight){
 const count=9860,xyz=new Float32Array(6*count);
 const random=(n:number)=>T.MathUtils.euclideanModulo(Math.sin(30.121*n+12.151)*89715.9972,1);
 for(let j=0;j<count;j++){
  const x=34*random(3*j),y=19*random(3*j+1),z=34*random(3*j+2);
  xyz.set([x,y,z,x,y,z],j*6);
 }
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.BufferAttribute(xyz,3));
 const m=new T.ShaderMaterial({
  transparent:true,depthWrite:false,
  uniforms:{tick,shade:day.uniforms.shade,roofLine:day.uniforms.roofLine,roofCenter:day.uniforms.roofCenter,dusk:day.uniforms.dusk},
  vertexShader:`
   uniform float tick,dusk;
   uniform vec4 shade;
   uniform vec2 roofCenter;
   uniform sampler2D roofLine;
   varying float alpha;
   void main(){
    float head=float(gl_VertexID%2);
    vec3 p=position;
    float speed=5.36+.23*position.y;
    p.y=mod(p.y-tick*speed+2.,19.)-2.+head*.127;
    p.x-=.123*p.y;
    p.xz=mod(p.xz-cameraPosition.xz+17.,34.)-17.+cameraPosition.xz;
    vec2 uv=vec2(.5)+(p.xz-roofCenter)*vec2(1.,-1.)/112.;
    float top=26.-36.*textureLod(roofLine,uv,0.).r;
    vec2 delta=p.xz-shade.xz;
    if(dot(delta,delta)<shade.w*shade.w)top=max(top,shade.y);
    vec3 ray=p-cameraPosition;
    float d=length(ray);
    float near=smoothstep(.81,2.,d);
    alpha=(.226-.126*head)*near*(1.-smoothstep(9.,17.,d))*
         smoothstep(.027,.183,p.y-top)*(1.-dusk*.61);
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
   }`,
  fragmentShader:`
   varying float alpha;
   void main(){
    gl_FragColor=vec4(.669,.813,.938,alpha);
    #include <colorspace_fragment>
   }`
 });
 const drops=new T.LineSegments(geo,m);
 drops.frustumCulled=false;drops.visible=false;
 return drops;
}

const {smoothstep}=T.MathUtils;
const palette={
 horizon:new T.Color(0xc4deec),high:new T.Color(0x3688d1),
 twilight:new T.Color(0xb5bfce),blue:new T.Color(0x39577e),
 ink:new T.Color(0x293d5e),deep:new T.Color(0x0f1d37),
 rainy:new T.Color(0xabbec8),clouds:new T.Color(0x7b94a9),
 fog:new T.Color(0xbdd2df),fogNight:new T.Color(0x243752),
 sunlight:new T.Color(0xfff2d9),early:new T.Color(0xffdbae),lunar:new T.Color(0x9db6dc),
 sky:new T.Color(0xc5dcff),overcast:new T.Color(0xc2d0dc),
 shade:new T.Color(0xf6e0d4),ground:new T.Color(0x8499bf),
};
export function season(day:Daylight,axis:T.Vector3,light:T.DirectionalLight,hemi:T.HemisphereLight,fog:T.FogExp2){
 const u=day.uniforms;
 let old=-1,wet=false,lastQuality=-1;
 return (hour:number,rain:boolean)=>{
  const quality=u.streetQuality.value;
  if(Math.abs(hour-old)<.002&&wet===rain&&lastQuality===quality)return;
  old=hour;wet=rain;lastQuality=quality;
  const night=1-smoothstep(hour,4.45,7.06)*(1-smoothstep(hour,16.52,19.32));
  const blueHour=smoothstep(night,.04,.64);
  const dark=smoothstep(night,.536,1.);
  const lightness=1-night;
  u.dusk.value=night;u.wet.value=rain?1:0;
  const zenith=u.zenith.value,horizon=u.horizon.value;
  zenith.copy(palette.high).lerp(palette.blue,blueHour);
  horizon.copy(palette.horizon).lerp(palette.twilight,blueHour);
  if(rain){zenith.lerp(palette.clouds,.817);horizon.lerp(palette.rainy,.803);}
  zenith.lerp(palette.deep,dark);horizon.lerp(palette.ink,dark);
  fog.color.copy(horizon).lerp(palette.fog,.17*(1-night)).lerp(palette.fogNight,.187*night);
  fog.density=(.00384+.00197*night)*(rain?1.641:1);
  const a=(hour-12)*Math.PI/14;
  axis.set(-Math.sin(a)*41,Math.max(.31,Math.cos(a))*38.4,-21);
  light.color.copy(palette.sunlight).lerp(palette.early,blueHour).lerp(palette.lunar,dark);
  light.intensity=(.24+2.591*lightness*lightness)*(rain?.139:1.);
  hemi.color.copy(palette.sky).lerp(palette.overcast,rain?.873:0).lerp(palette.lunar,night);
  hemi.groundColor.copy(palette.shade).lerp(palette.ground,night);
  hemi.intensity=(.367+1.563*lightness)*(rain?.936:1);
  if(quality>.5){
   // Clear sun, skylight and light from the ground have separate colours.
   // The same sources reach the DXR scene and the moving cast.
   const clear=lightness*lightness*(rain?.08:1);
   light.intensity*=1.+.45*clear;
   light.color.g+=.019*clear;
   light.color.b+=.041*clear;
   hemi.color.r*=1.-.151*clear;
   hemi.color.g*=1.-.061*clear;
   hemi.groundColor.r*=1.-.047*clear;
   hemi.groundColor.b*=1.+.139*clear;
   hemi.intensity*=1.+.109*clear;
   fog.density+=.000391*clear;
  }
 };
}
