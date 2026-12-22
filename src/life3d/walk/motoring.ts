import {Vector4} from 'three';
import type {Vehicle} from './traffic.ts';

// Lamp and wheel tags in motor.py and rollingStock.py. One material per car,
// but the same shader program. Parked examples never get a running motor.
export function driveControls(car:Vehicle){
 const value=new Vector4();
 let speed=car.speed,brake=0;
 return {value,update(dt:number,clock:number){
  brake=speed-car.speed>.37*dt||car.speed<.11?.35:Math.max(0,brake-dt);
  speed=car.speed;
  const turn=Math.sin(car.at(12).angle-car.angle);
  const pulse=Math.sin(8.12*clock)>.0;
  value.set(car.distance,1,brake>0?1:0,pulse&&Math.abs(turn)>.04?Math.sign(turn):0);
 }};
}

export const rotateWheel=`
 // Subtle, out-of-phase head motion around the base of the neck.
 if(finish>=34.&&finish<34.19){
  float phase=fract(finish)*106.;
  float a=.031*sin(1.93*tick+phase)+.032*sin(.714*tick-phase*.3);
  vec2 p=vec2(.651,.011);
  transformed.yz=p+mat2(cos(a),sin(a),-sin(a),cos(a))*(transformed.yz-p);
 }
 if(finish>18.21&&finish<18.4){
  float r=finish-18.;
  float a=motor.x/r;
  vec2 pivot=vec2(r-.011,sign(transformed.z)*1.112);
  transformed.yz=pivot+mat2(cos(a),sin(a),-sin(a),cos(a))*(transformed.yz-pivot);
 }
`;

export const lenses=`
 // The car turns with the track. Test cabin depth in coach space,
 // not in a strip across world Z=0 on the old straight railway.
 if(motor.y>1.5&&site.y>1.106&&site.y<3.61&&abs(cabinZ)<1.319){
  outgoingLight+=D*vec3(1.114,1.024,.877)*(.324+dusk*.526);
  outgoingLight+=vec3(.014,.028,.036);
 }
 if(kind==19){
  outgoingLight+=vec3(1.,.911,.724)*min(1.,motor.y)*(.212+dusk*2.14+wet*.613);
 }else if(kind==20){
  outgoingLight+=vec3(1.,.043,.017)*min(1.,motor.y)*(.093+.54*dusk+.991*motor.z);
 }else if((kind==21&&motor.w>.5)||(kind==22&&motor.w<-.5)){
  outgoingLight+=vec3(1.82,.459,.018);
 }
`;

// A pair of low beams, not screen-space flares. The horizontal and vertical
// spreads are independent; the cutoff stays below windows and tree crowns.
export const headlights=`
 uniform vec4 drivers[13];
 uniform int oncoming;
 vec3 lowBeams(vec3 p,vec3 n,float dim,float wet){
  vec3 add=vec3(0.);
  if(oncoming==0||p.y>1.84||p.y<-.176)return add;
  for(int j=0;j<oncoming;j++){
   vec4 pose=drivers[j];
   vec2 delta=p.xz-pose.xy;
   float along=dot(delta,pose.zw);
   if(along<0.||along>17.)continue;
   float lateral=abs(dot(delta,vec2(-pose.w,pose.z)));
   float width=.239+along*.306;
   if(lateral>width+.91)continue;
   float h=.795-.103*along;
   float spread=.093+.246*along;
   vec2 uv=vec2((lateral-.548)/width,(p.y-h)/spread);
   float fade=(1.-smoothstep(.223,1.06,dot(uv,uv)))*(1.-smoothstep(5.5,17.,along));
   float incidence=.178+.816*max(0.,dot(n,normalize(vec3(-delta.x,.73-p.y,-delta.y))));
   add+=vec3(1.115,.994,.886)*fade*incidence*(dim*2.73+wet*.42);
  }
  return add;
 }
`;
