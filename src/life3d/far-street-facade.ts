import {BufferGeometry,Uint16BufferAttribute,Float32BufferAttribute,Color,Vector3,Mesh,ShaderMaterial,DataTexture,RedFormat,UnsignedByteType,LinearFilter,LinearMipmapLinearFilter,DirectionalLight,type Scene} from "three";
import {facadeGeometry,facadeInk,facadeVertices,shopCentres} from "./packed-facades.ts";
const bytes=(b64:string)=>Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
function lettermask(){
 const p=bytes(facadeInk),a=new Uint8Array(p.length*2);
 for(let i=0;i<p.length;i++){a[2*i]=(p[i]!>>4)*17;a[2*i+1]=(p[i]!&15)*17;}
 const t=new DataTexture(a,256,384,RedFormat,UnsignedByteType);
 t.generateMipmaps=true;t.magFilter=LinearFilter;t.minFilter=LinearMipmapLinearFilter;t.needsUpdate=true;return t;
}
/** Isolated, unpickable render dressing on surveyed opposite plots. Owns only its one mesh, shader and tiny sign atlas. */
export class FarStreetFacade {
 private readonly uniforms={fogColor:{value:new Color()},fogNear:{value:1},fogFar:{value:120},fogDensity:{value:.01},
   ffNight:{value:0},ffWet:{value:0},ffSunPower:{value:1},ffSunDir:{value:new Vector3(.4,.7,-.6)},
   ffSkyColour:{value:new Color(0xe3e6dc)},ffSunColour:{value:new Color(0xf9e8c9)},ffInk:{value:lettermask()},ffCentres:{value:shopCentres}};
 private readonly mesh:Mesh<BufferGeometry,ShaderMaterial>;
 private readonly sun:DirectionalLight|undefined;
 constructor(scene:Scene){
  this.sun=scene.children.find((obj):obj is DirectionalLight=>obj instanceof DirectionalLight);
  const b=bytes(facadeGeometry),dv=new DataView(b.buffer,b.byteOffset,b.byteLength),n=facadeVertices;
  const xyz=new Float32Array(n*3),norm=new Float32Array(n*3),rgb=new Float32Array(n*3),info=new Float32Array(n*2);
  for(let i=0;i<n;i++)for(let j=0;j<3;j++){
    const off=i*14;xyz[i*3+j]=dv.getUint16(off+2*j,true)/1000-(j===0?16:0);norm[i*3+j]=dv.getInt8(off+6+j)/127;
    rgb[i*3+j]=Math.pow(dv.getUint8(off+9+j)/255,2.2);
    if(j===0){info[i*2]=dv.getUint8(off+12);info[i*2+1]=dv.getInt8(off+13)/100;}
  }
  const tri=new Uint16Array((b.byteLength-n*14)/2);
  for(let j=0;j<tri.length;j++)tri[j]=dv.getUint16(n*14+j*2,true);
  const g=new BufferGeometry().setAttribute("position",new Float32BufferAttribute(xyz,3)).setAttribute("normal",new Float32BufferAttribute(norm,3))
    .setAttribute("ffColour",new Float32BufferAttribute(rgb,3)).setAttribute("ffSpec",new Float32BufferAttribute(info,2));
  // Plot six is now the actual Blender-built Aoniwa, with its own shop glass.
  const kept:number[]=[];
  for(let i=0;i<tri.length;i+=3){
   if(xyz[tri[i]!*3]!<27.97)kept.push(tri[i]!,tri[i+1]!,tri[i+2]!);
  }
  g.setIndex(new Uint16BufferAttribute(kept,1));g.computeBoundingBox();g.computeBoundingSphere();
  const m=new ShaderMaterial({uniforms:this.uniforms,vertexShader:farV,fragmentShader:farF,fog:true});
  this.mesh=new Mesh(g,m);this.mesh.name="night-opposite-six-facades";this.mesh.visible=false;
  this.mesh.raycast=()=>{};scene.add(this.mesh);
 }
 set(active:boolean,night:number,wet:number,sky:readonly number[]|undefined){
  this.mesh.visible=active;if(!active)return;const u=this.uniforms;u.ffNight.value=night;u.ffWet.value=wet;
  if(this.sun){u.ffSunDir.value.copy(this.sun.position).sub(this.sun.target.position).normalize();
    u.ffSunPower.value=Math.min(1,this.sun.intensity/2.74);u.ffSunColour.value.copy(this.sun.color);}
  if(sky)u.ffSkyColour.value.setRGB(sky[0]!,sky[1]!,sky[2]!);
 }
 dispose(){this.mesh.removeFromParent();this.mesh.geometry.dispose();this.mesh.material.dispose();this.uniforms.ffInk.value.dispose();}
}
const farV=`
  attribute vec3 ffColour;attribute vec2 ffSpec;
  varying vec3 Fw,Fn,Fd;
  varying vec2 Fm;
  #include <fog_pars_vertex>
  void main(){
    vec4 mvPosition=modelViewMatrix*vec4(position,1.);
    Fw=position;Fn=normal;Fd=ffColour;Fm=ffSpec;
    gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
  }
`;
const farF=`
  uniform float ffNight,ffWet,ffSunPower;
  uniform vec3 ffSunDir,ffSunColour,ffSkyColour;
  uniform sampler2D ffInk;uniform float ffCentres[6];
  varying vec3 Fw,Fn,Fd;
  varying vec2 Fm;
  #include <fog_pars_fragment>
  float dice(vec2 f){return fract(sin(dot(f,vec2(21.87,173.07)))*4575.23);}
  float noiseF(vec2 uv){
    vec2 f=floor(uv),t=fract(uv);t=t*t*(3.-2.*t);
    return mix(mix(dice(f),dice(f+vec2(1.,0.)),t.x),mix(dice(f+vec2(0.,1.)),dice(f+vec2(1.)),t.x),t.y);
  }
  float falls(float p,float a){return 1.-smoothstep(.025,.128+a,abs(fract(p+.5)-.5));}
  void main(){
    vec3 n=normalize(Fn),v=normalize(cameraPosition-Fw);
    float skyFace=.63+.37*clamp(n.y+.11,0.,1.);
    float key=max(0.,dot(n,normalize(ffSunDir)));
    float night=ffNight;
    vec3 sunny=mix(vec3(.49,.53,.57),ffSkyColour*.57,.34)*skyFace+
      mix(vec3(.59,.50,.37),ffSunColour*.67,.63)*key*ffSunPower;
    sunny=mix(sunny,sunny*vec3(.84,.94,1.03),ffWet*.73);
    vec3 misty=vec3(.245,.30,.385)*skyFace+vec3(.062,.075,.105)*key;
    vec3 r=Fd*mix(sunny,misty,night);
    float material=Fm.x, x=abs(n.x)>abs(n.z)?Fw.z:Fw.x, y=Fw.y;
    vec2 p=vec2(x,y), slope=Fw.xz;
    float nearEdge=length(fwidth(p));
    float porous=noiseF(p*vec2(9.25,10.3)), wide=noiseF(p*vec2(.49,.21));
    float dryBand=smoothstep(.4,1.06,y);
    if(material>=10.5){
      int idx=int(floor(material-11.+.5));
      float u=.5-(Fw.x-ffCentres[idx])/2.38; // street face is -Z: outward-facing right points toward -X
      float vy=.5-(Fw.y-3.12)/.48;
      float ink=texture2D(ffInk,vec2(clamp(u,0.002,.998),(float(idx)+clamp(vy,.005,.995))/6.)).r;
      vec3 lettering=mix(vec3(.56,.56,.46),vec3(.21,.24,.23),night);
      r=mix(r*.84,lettering*(.86+.14*key),ink);
    }else if(material<2.5){
      float broads=wide*.115+.9+(.069*porous-.032)*(1.-smoothstep(.021,.18,nearEdge));
      float fascia=exp2(-max(.0,6.1-y)*.89);
      float streak=pow(noiseF(p*vec2(1.82,.24)),2.)*.52+pow(noiseF(p*vec2(4.47,.33)),4.)*.36;
      r*=broads*(.77+.23*dryBand)*(.985-.21*fascia*streak)*(.98-.16*ffWet*streak);
      r-=r*.19*(1.-dryBand)*(1.-porous);
      if(material>=1.5){
        vec2 s=p*vec2(7.18,3.35);
        float planks=falls(s.y,fwidth(s.y));
        float seam= falls(s.y-.105,fwidth(s.y));
        float muted= (1.-smoothstep(.071,.41,nearEdge));
        r*=1.-(.31*planks-.14*seam)*muted;
        r*=.86+.18*dice(vec2(floor(s.y),floor(x*.22)));
      }
    }else if(material<4.5){
      float raa=length(fwidth(slope));
      vec2 t=slope*vec2(2.77,3.25);
      float overlap=falls(t.x,fwidth(t.x));
      float row=falls(t.y+.47*mod(floor(t.x),2.),fwidth(t.y));
      float crown=.35+.65*sin(fract(t.y)*3.1416);
      if(material>3.5){
        t=slope*vec2(1.88,.43);
        overlap=falls(t.y,fwidth(t.y))*.25;
        row=falls(t.x,fwidth(t.x));
        crown=.84+.16*sin(fract(t.x)*3.14);
      }
      float band=(1.-smoothstep(.025,.17,raa))*(.82*row+.54*overlap);
      float tile=(.70+.33*crown+.09*dice(floor(t)))-.44*band;
      float run=ffWet*pow(noiseF(slope*vec2(1.81,4.73)),2.);
      r*=tile*(1.-run*.21);
      r+=.13*ffWet*max(.0,dot(reflect(-v,n),vec3(.32,.89,-.31)))*Fd*(.26+.74*crown);
    }else if(material<6.5){
      // Window pockets are also modeled. Base glass is dark, selective warmer
      // windows give one recognizable room, not a point light or bleached card.
      float rim=pow(1.-clamp(dot(n,v),0.,1.),4.);
      float sky=.32+.68*smoothstep(1.20,5.32,y);
      float breakup=noiseF(p*vec2(.78,2.15));
      float interior=material>5.5?mix(.045,.129,.46+Fm.y*.30)*night:.0045;
      r=Fd*.17*mix(.87,.53,night)+vec3(.019,.032,.044)*(rim*.88+.26*sky)+
        interior*vec3(1.,.64,.36)*(1.03-.27*breakup);
      r*=.74+.19*noiseF(p*vec2(.24,3.61))+.10*sky;
    }else if(material<7.5){
      float fold=.50+.5*cos(p.x*69.5+Fm.y*5.3);
      r*=.69+.18*fold*(1.-smoothstep(.039,.112,nearEdge))+.14*smoothstep(.9,6.,y);
      r+=.015*Fd*night;
    }else if(material>9.5){
      float row=floor(y*7.9);
      float j=falls(y*7.9,fwidth(y)*7.9),k=falls(x*3.49+.50*mod(row,2.),fwidth(x)*3.49);
      r*=.86+.18*noiseF(p*vec2(4.8,7.1))-.22*max(j,k)*(1.-smoothstep(.03,.14,nearEdge));
    }else{
      r*=.87+.17*noiseF(p*vec2(5.9,3.3));
    }
    gl_FragColor=vec4(max(vec3(.0),r),1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;
