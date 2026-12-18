import {BufferGeometry, Float32BufferAttribute, Mesh, ShaderMaterial, type Scene} from "three";
import {shopDrains,roofImpact} from "./shop-rain-sites.ts";

// Effects only. Positions and collision proxies are extracted from the original GLB.
type Phase={time:number; seconds:number; raining:boolean; visible:boolean; night:number};
export class ShopRain {
  readonly uniforms={
    rinClock:{value:0},rinSky:{value:0},rinAir:{value:0},
    rinRun:{value:0},rinDamp:{value:0},
  };
  private last:number|undefined;
  private water=0;
  private damp=0;
  private readonly mesh: Mesh<BufferGeometry,ShaderMaterial>;
  active=false;
  constructor(scene:Scene){
    const vert:number[]=[], seed:number[]=[], kind:number[]=[], floorY:number[]=[], indices:number[]=[];
    let state=0x19b6172d;
    const rnd=()=>{state^=state<<13;state^=state>>>17;state^=state<<5;return (state>>>0)/4294967296;};
    const quad=(x:number,y:number,z:number,mode:number,a:number,b:number,c:number,floor=0)=> {
      const n=vert.length/3;
      for(let j=0;j<4;j++){vert.push(x,y,z);seed.push(a,b,c);kind.push(mode);floorY.push(floor);}
      indices.push(n,n+1,n+2,n+2,n+1,n+3);
    };
    // Two world-space densities: near the walk and away from it. Not assigned to the camera.
    for(let i=0;i<1980;i++){
      const cluster=i>=1370;
      const x=cluster?27.4+rnd()*11.7:19.2+rnd()*28.6;
      const z=cluster?-4.62+rnd()*7.7:-3.75+rnd()*20.2;
      quad(x,rnd(),z,0,rnd(),rnd(),rnd());
    }
    // A frame-consistent ballistics solver for the lip and an impact for the same droplets.
    for(const [x,y,z,floor]of shopDrains){
      const s=rnd(),v=rnd();
      for(let j=0;j<3;j++){
        const dx=(rnd()-.5)*.038, p=(s+j/3)%1, q=rnd();
        quad(x+dx,y,z,1,p,v,q,floor);
        quad(x+dx,y,z,2,p,v,q,floor);
      }
    }
    // Subtle impact sheetlets separate from the short fast rain trails.
    for(let i=0;i<42;i++){
      const x=28.15+rnd()*10.2,z=-3.73+rnd()*5.3;
      const floor=z<-2.88?.136:z<-2.735?.187:.012;
      quad(x,floor,z,3,rnd(),rnd(),rnd());
    }
    for(const [x,y,z]of roofImpact)quad(x,y,z,4,rnd(),rnd(),rnd());
    const geo=new BufferGeometry()
      .setAttribute("position",new Float32BufferAttribute(vert,3))
      .setAttribute("rSeed",new Float32BufferAttribute(seed,3))
      .setAttribute("rMode",new Float32BufferAttribute(kind,1))
      .setAttribute("rFloor",new Float32BufferAttribute(floorY,1));
    geo.setIndex(indices);
    const material=new ShaderMaterial({
      uniforms:this.uniforms,vertexShader:rainVS,fragmentShader:rainFS,
      transparent:true,depthTest:true,depthWrite:false,toneMapped:false,
    });
    this.mesh=new Mesh(geo,material);
    this.mesh.name="shop-volume-and-runoff";
    this.mesh.frustumCulled=false;this.mesh.renderOrder=7;
    this.mesh.visible=false;scene.add(this.mesh);
  }
  step({time,seconds,raining,visible,night}:Phase){
    if(this.last===undefined||time<this.last){
      // A directly imported wet save represents rain that is already established.
      this.water=raining?.87:0;this.damp=raining?.91:0;
      this.last=time;
    }
    const sec=Math.max(0,(time-this.last)*.001);this.last=time;
    const target=raining?1:0;
    this.water=target+(this.water-target)*Math.exp(-sec/(raining?3.4:4.7));
    this.damp=target+(this.damp-target)*Math.exp(-sec/(raining?2.75:22));
    this.active=visible;
    this.uniforms.rinClock.value=seconds;
    this.uniforms.rinSky.value=night;
    this.uniforms.rinAir.value=raining?1:0;
    this.uniforms.rinRun.value=this.water;
    this.uniforms.rinDamp.value=this.damp;
    this.mesh.visible=visible&&(raining||this.water>.048);
  }
  release(){this.mesh.removeFromParent();this.mesh.geometry.dispose();this.mesh.material.dispose();}
}
const rainVS=`
  attribute vec3 rSeed;
  attribute float rMode,rFloor;
  uniform float rinClock,rinSky,rinAir,rinRun,rinDamp;
  varying vec2 coord;
  varying vec3 colour;
  varying float coverage,mode,age;
  vec3 lamp(vec3 p,vec3 source,vec3 tint,float power){
    vec3 d=p-source;
    float roofBlock=step(p.y,2.29)*step(p.z,-3.735)*step(-4.76,p.z)
      *smoothstep(29.19,29.3,p.x)*(1.-smoothstep(36.70,36.81,p.x));
    return tint*(min(1.,power/(.35+dot(d,d)))*(.96-.35*roofBlock));
  }
  void main(){
    vec3 s=rSeed, p=position;mode=rMode;
    float tail=float(gl_VertexID%4/2), across=float(gl_VertexID%2)*2.-1.;
    coord=vec2(across,tail);
    vec3 trail=vec3(.0,1.,.0);
    float width=.003,opacity=0.;
    age=0.;
    if(rMode<.5){
      float speed=mix(4.65,9.05,s.y);
      vec2 wind=vec2(mix(-.24,-.055,s.z),mix(.03,.092,s.x));
      float orbit=8.75;
      float phase=mod(p.y*orbit-rinClock*speed,orbit);
      // This actual awning is a steep continuous shed. Take the falling ray's
      // intersection with that slope, not just a height above a screen region.
      float hRoof=(2.847-.569*(p.z+4.61))/(1.+.569*wind.y);
      vec2 at=p.xz+wind*hRoof;
      bool blocked=at.x>=29.20&&at.x<=36.80&&at.y<=-3.744&&at.y>=-4.615;
      float floor=p.z<-2.875?.131:p.z<-2.747?.184:.006;
      float stop=blocked?hRoof:floor;
      float y=stop+phase;
      p.xz+=wind*y;p.y=y;
      trail=vec3(wind.x,1.,wind.y);
      float streak=mix(.045,.203,smoothstep(.09,1.,s.x));
      p+=trail*min(streak,orbit-phase)*tail;
      width=mix(.0011,.0042,s.y);
      float contact=smoothstep(.005,.095,phase);
      float mist=1.-smoothstep(5.9,8.5,phase);
      float windowLight=exp2(-dot((p-vec3(33.4,1.75,-2.80))*vec3(.22,.55,.65),(p-vec3(33.4,1.75,-2.80))*vec3(.22,.55,.65)));
      opacity=rinAir*contact*mist*mix(.43,.90,s.z)*(.94+.36*windowLight);
    }else if(rMode<2.5){
      float fall=max(.6,position.y-rFloor);
      float kick=.52+s.y*.48;
      float hit=(sqrt(kick*kick+19.62*fall)-kick)/9.81;
      // Stable period; reducing flow fades/thins droplets without shifting their
      // clocks backward or moving their impact away from the roof edge.
      float cycle=fract(rinClock*mix(.64,1.09,s.y)+s.x)*1.16/mix(.64,1.09,s.y);
      float a=rinRun*smoothstep(.08,.58,rinRun+.22*s.z)*(.48+.52*smoothstep(.19,.79,s.y));
      float airflow=.043*(.4+s.z);
      if(rMode<1.5){
        float t=min(cycle,hit);
        p.y-=kick*t+4.905*t*t;
        p.z+=airflow*t;p.x+=.026*(s.z-.45)*t;
        trail=vec3(-.012,1.,-.039);
        float size=mix(.032,.092,smoothstep(.36,.94,s.y));
        p+=trail*size*tail;
        width=mix(.0022,.0045,s.z);
        opacity=a*step(cycle,hit)*smoothstep(.02,.10,cycle);
      }else{
        float t=cycle-hit;p.y=rFloor;
        p.z+=airflow*hit;p.x+=.026*(s.z-.45)*hit;
        opacity=a*step(0.,t)*(1.-smoothstep(.16,.32,t));
        age=clamp(t/.32,0.,1.);
      }
    }else{
      float t=fract(rinClock*(.64+s.z*.6)+s.x);
      opacity=rinAir*step(s.z,.91)*(1.-smoothstep(.30,.54,t));
      age=t;
    }
    vec3 pLight=p;
    float eyeZ=-(viewMatrix*vec4(p,1.)).z;
    if(rMode<1.5){
      vec3 side=cross(trail,cameraPosition-p);
      p+=side*inversesqrt(max(1.e-4,dot(side,side)))*width*across;
      opacity*=smoothstep(.36,1.96,eyeZ)*(1.-smoothstep(16.,24.,eyeZ));
    }else{
      float radius=mix(.018,rMode<2.5?.084:.114,age);
      p.xz+=vec2(across,1.-tail*2.)*radius;
      if(rMode>3.5){p.z-=.70*radius*(1.-tail*2.);p.y-=.55*(p.z-position.z);opacity*=.81;}
      // Quad on the surface: resist z-fighting without punching through props.
      p.y+=.0025;
      opacity*=smoothstep(.35,1.,eyeZ)*(1.-smoothstep(9.6,18.,eyeZ));
    }
    vec3 cool=mix(vec3(.38,.45,.50),vec3(.108,.154,.214),rinSky);
    vec3 b=lamp(pLight,vec3(32.76,2.24,-3.63),vec3(1.,.58,.27),1.55)
      +lamp(pLight,vec3(36.94,2.34,-3.99),vec3(1.,.65,.32),1.20)
      +lamp(pLight,vec3(28.15,3.66,-3.31),vec3(.87,.85,.61),1.85);
    colour=cool+b*rinSky;
    coverage=opacity*clamp(.19+dot(colour,vec3(.34,.43,.23))*.72,.0,1.);
    // Reject dead droplets before raster: not a blended zero-alpha full box.
    gl_Position=visibility(p,coverage);
  }`.replace("void main()",`
    vec4 visibility(vec3 world,float visible){
      if(visible<.003)return vec4(3.,3.,3.,1.);
      return projectionMatrix*modelViewMatrix*vec4(world,1.);
    }
    void main()`);
const rainFS=`
  varying vec2 coord;
  varying vec3 colour;
  varying float coverage,mode,age;
  void main(){
    float alpha=0.;
    if(mode<1.5){
      float width=1.-smoothstep(.18,.98,abs(coord.x));
      float lengthMask=smoothstep(.0,.16,coord.y)*(1.-smoothstep(.25,1.,coord.y));
      alpha=coverage*width*lengthMask*(mode<.5?1.03:1.28);
    }else{
      vec2 c=vec2(coord.x,coord.y*2.-1.);
      float r=length(c);
      float angle=atan(c.y,c.x);
      float split=.31+.69*smoothstep(-.36,.22,sin(angle*3.+age*11.+mode));
      float ring=(1.-smoothstep(.07,.17,abs(r-.71+.07*sin(angle*4.+age*12.))))*split;
      float centre=exp2(-r*r*32.)*(1.-smoothstep(.02,.27,age));
      float offset=exp2(-length(c-vec2(.22,-.17))*15.)*(1.-age);
      alpha=coverage*(.49*ring+.95*centre+.67*offset);
    }
    if(alpha<.006) discard;
    gl_FragColor=vec4(min(vec3(1.88),colour*(mode<1.5?1.12:1.55)),alpha);
    #include <colorspace_fragment>
  }`;
