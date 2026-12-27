import {PortraitLight,lighting} from './walk/lamps.ts';
import {solarAxis} from "./atelier-bay.ts";
import {
  BufferGeometry, Color, DirectionalLight, Float32BufferAttribute, FogExp2, HemisphereLight,
  LineSegments, Mesh, MeshToonMaterial, PointLight, ShaderMaterial, SkinnedMesh, Vector2, Vector3, type Object3D, type Scene, type MeshStandardMaterial,
} from "three";
import type { RelightFrame, RelightLight } from "./relight.ts";
import { projection, rainGlass, skyDome, skyUniforms } from "./sky.ts";
import type { Location, Vec3 } from "./catalog.ts";
import { finishSurface } from "./surface.ts";
import { Pressure } from "./pressure.ts";
import { artFiles } from "./atelier-list.ts";
import { Tailoring } from "./tailoring.ts";
import { boundSkin } from "./cast-bounds.ts";

type Key = [hour:number, top:number, bottom:number, sun:number, sky:number, dark:number];
const night:Key = [0, 0x192849,0x675f8c,0x97baff,0xa5b9fc,1];
const keys:Key[] = [
  night,[5,...night.slice(1)] as Key,
  [6,0x747dc2,0xffcda9,0xffd8ae,0xffe2ed,.36],
  [7.5,0x639dda,0xffeccd,0xffead0,0xe0f0ff,0],
  [11,0x4498e0,0xcbf1ff,0xfff5e5,0xe6f6ff,0],
  [16,0x659edc,0xffecd9,0xffeedb,0xfff3ed,0],
  [17.5,0x8977ba,0xffc08b,0xffc18c,0xffdeec,.12],
  [18.25,0x645295,0xf99391,0xffa870,0xd3ccff,.42],
  [19,0x283d76,0x956997,0xd4c8ff,0xbdc6ff,.9],
  [20,...night.slice(1)] as Key,[24,...night.slice(1)] as Key,
];

function fallingRain(clock:{value:number}) {
  const positions:number[]=[];
  const random=(i:number,k:number)=>((i*k)%1);
  for(let i=0;i<2400;i++){
    const x=(random(i,.618034)-.5)*16, z=(random(i,.754877)-.5)*16;
    const y=random(i,.5698403)*6;
    positions.push(x,y,z,x,y,z);
  }
  const g=new BufferGeometry().setAttribute("position",new Float32BufferAttribute(positions,3));
  const lines=new LineSegments(g,new ShaderMaterial({
    uniforms:{clock}, transparent:true,depthWrite:false,
    vertexShader:`uniform float clock;varying float alpha;
      void main(){
        vec3 p=position;float end=float(gl_VertexID%2);
        p.y=mod(p.y-7.6*clock,6.)+end*.134;
        p.x+=.11*p.y;
        vec4 mv=modelViewMatrix*vec4(p,1.);
        alpha=(1.-.72*end)*smoothstep(.63,1.15,-mv.z);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`varying float alpha;void main(){gl_FragColor=vec4(.8,.9,1.,.48*alpha);}`,
  }));
  lines.frustumCulled=false;
  return lines;
}

// The cast exporter splits a painted portrait across several materials.
// Use the slot names: three may rename mesh nodes to avoid duplicates.
function contactProfile(id:unknown,mesh:Mesh,name:string){
  if(name==="Mio • Portrait")return new Vector2(mesh.name==="Mio_Face" ? .9 : .52,-1);
  if(typeof id==="string" && name.startsWith(id+"_")){
    switch(name.slice(id.length+1)){
      case "Head": return new Vector2(.9,mesh instanceof SkinnedMesh ? mesh.skeleton.bones.findIndex(b=>b.name==="head") : -1);
      case "Face_Eyes": case "Face_Lashes": case "Face_Mouth": return new Vector2(.9,-1);
      case "Head_NeckInset": return new Vector2(.52,-1);
    }
  }
  return new Vector2(0,-1);
}

export class LightRig {
  readonly portrait=new PortraitLight();
  readonly tailoring=new Tailoring();
  readonly pressure=new Pressure();
  private u=skyUniforms();
  private sky=skyDome(this.u);
  private rain=fallingRain(this.u.clock);
  private hemi=new HemisphereLight();
  private sun=new DirectionalLight();
  private bulbs={value:1};
  private lamps=[new PointLight(0xffcb8a,0,6), new PointLight(0xffdfb4,0,6)];
  private fog=new FogExp2(0xffffff,.045);
  private direction=new Vector3();
  private cinema=false;
  private edgeLight={value:new Vector3()};
  private streetlights:Vec3[]|undefined;
  private blendStreet=false;
  get folds(){return this.u.folds.value;}
  get roadSky(){return {horizon:this.u.horizon,zenith:this.u.zenith};}
  get rainVisible(){return this.rain.visible;}
  set rainVisible(show:boolean){this.rain.visible=show;}
  constructor(scene:Scene){
    scene.fog=this.fog;
    scene.add(this.sky,this.sun,this.sun.target,this.hemi,...this.lamps,this.rain);
    const shadow=this.sun.shadow;
    this.sun.castShadow=true;
    shadow.mapSize.set(2048,2048);
    Object.assign(shadow.camera,{left:-5,right:5,top:5,bottom:-5,far:52,near:.1});
    shadow.camera.updateProjectionMatrix();
    shadow.bias=-.00016;
    shadow.normalBias=.008;
    shadow.radius=2;
  }

  /** V2 meshes carry color/AO; the skinned model also carries its painted shading. */
  paint(root:Object3D,person:boolean,indoors:boolean){
    const convert=(base:MeshStandardMaterial, mesh:Mesh, tailored:boolean, page:boolean)=>{
      const name=base.name || mesh.name;
      const kind=person ? "actor" : /^Lamp(?!City)/.test(name)?"light":name.startsWith("Outside")?"outside":"town";
      if(name.startsWith("RainWindow"))return rainGlass(this.u);
      if(name.startsWith("Screen"))return projection(this.u);
      const material=new MeshToonMaterial({
        color:base.color,map:base.map,vertexColors:base.vertexColors,side:base.side,
        opacity:base.opacity,transparent:base.transparent,alphaTest:base.alphaTest,
        emissive:base.emissive ?? 0,emissiveMap:base.emissiveMap ?? null,depthWrite:base.depthWrite,
      });
      material.name=name;
      if(name.startsWith("Glass")){
        material.transparent=true;material.depthWrite=false;material.opacity=.19;
      }
      const support=kind==="town" && /^(Wood|Fabric|Studio)/.test(name);
      // Alpha above 1 attenuates only screen-space contact. Keep the light
      // and shadow passes intact, including the hair's shadow on the neck.
      const contact=person ? contactProfile(root.userData.castAsset,mesh,name) : undefined;
      material.customProgramCacheKey=()=>tailored?"mio-garment":page?"mio-page":support?"support":kind;
      material.onBeforeCompile=s=>{
        s.uniforms.night=this.u.night;
        if(kind==="light")s.uniforms.bulbs=this.bulbs;
        s.uniforms.edgeLight=this.edgeLight;
        s.uniforms.wet=this.u.wet;
        // Broad painted light planes, a soft-edged cel boundary and a fine rim
        // keep highlights quiet on the face (the albedo already shades the nose).
        s.fragmentShader=(kind==="light"?"uniform float bulbs;":"")+"uniform vec3 edgeLight;uniform float night, wet;\n"+s.fragmentShader.replace(
          "#include <gradientmap_pars_fragment>",`
            vec3 getGradientIrradiance(vec3 n,vec3 l){
              float d=dot(n,l);
              return vec3(.05+.41*smoothstep(-.04,.12,d)+.53*max(0.,d));
            }`);
        if(person){
          Object.assign(s.uniforms,this.portrait.beams);
          s.uniforms.lightRecords=this.portrait.lightRecords;
          s.uniforms.localAir=this.portrait.air;
          s.uniforms.contactProfile={value:contact};
          // The head mesh also contains the upper neck. Fade to the inset's
          // weight along the existing rig, not at a visible triangle seam.
          s.vertexShader="uniform vec2 contactProfile;varying float paintedContact;\n"+s.vertexShader.replace(
            "#include <begin_vertex>",`#include <begin_vertex>
            paintedContact=contactProfile.x;
            #ifdef USE_SKINNING
              if(contactProfile.y>=0.){
                float head=dot(skinWeight,vec4(equal(skinIndex,vec4(contactProfile.y))));
                paintedContact=mix(.52,paintedContact,smoothstep(.5,.95,head));
              }
            #endif`);
          s.fragmentShader=lighting+"\nuniform vec2 localAir;varying float paintedContact;\n"+s.fragmentShader;
        }
        const finish=kind==="actor" ? `
          float rim=pow(max(0.,1.-abs(dot(normal,normalize(vViewPosition)))),3.);
          outgoingLight=mix(outgoingLight,diffuseColor.rgb*vec3(1.11,1.08,1.13),.5);
          outgoingLight+=vec3(.087,.079,.102)*rim;
          if(dot(edgeLight,edgeLight)>.1){
            vec3 outside=inverseTransformDirection(normal,viewMatrix);
            vec3 N=normalize(edgeLight);
            float crest=pow(max(0.,1.-abs(dot(normal,normalize(vViewPosition)))),2.);
            float meet=dot(outside,N);
            float scatter=.18+.82*smoothstep(-.56,.47,meet);
            float day=(1.-night)*(1.-.81*wet);
            vec3 key=mix(vec3(.99,.76,.46),vec3(1.,.421,.12),smoothstep(.15,.5,edgeLight.x));
            vec3 sky=mix(vec3(.842,.88,1.086),vec3(.71,.79,1.),night);
            outgoingLight*=mix(sky,vec3(1.29,1.154,1.096),smoothstep(.03,.77,meet)*day);
            outgoingLight+=key*day*scatter*crest*.841+vec3(.148,.194,.365)*night*scatter*crest;
            outgoingLight+=diffuseColor.rgb*key*smoothstep(.12,.83,meet)*day*.49;
          }
          if(localAir.x>=0.){
            // Reconstruct the actual skin/cloth point after morphs and skinning.
            vec3 N=inverseTransformDirection(normal,viewMatrix);
            vec3 p=cameraPosition-vViewPosition*mat3(viewMatrix);
            float fill;
            vec4 lamp=illumination(p,N,localAir.x,localAir.y,fill);
            vec3 duskTint=mix(vec3(.686,.746,.877),vec3(1.),.72*fill);
            // Let nearby warm light replace some of the cool painted fill.
            // A sleeping face still takes its key from the bedside lamp.
            float amber=smoothstep(.018,.29,lamp.r-lamp.b);
            duskTint*=mix(vec3(1.),vec3(1.226,1.042,.887),amber);
            if(quietBounds.w>0.&&inQuietFlat(p))duskTint*=vec3(.604,.534,.485);
            outgoingLight*=mix(vec3(1.),duskTint,localAir.x);
            // A near field blocker takes a little of the cel fill too.
            // Otherwise pale paper appears to glow right through the hand.
            outgoingLight*=1.-lamp.a*${page?".326":".158"};
            outgoingLight+=lamp.rgb*(diffuseColor.rgb*.293+vec3(.023)*rim);
          }
          // Soft shoulder for paper and skin under the desk light.
          float peak=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));
          if(peak>.82) outgoingLight *= (.82+.18*(1.-exp((.82-peak)/.18)))/peak;
        ` : kind==="outside" ? `
          outgoingLight*=mix(vec3(.88,.98,1.),vec3(.15,.2,.38),night);
          outgoingLight=mix(outgoingLight,vec3(.23,.31,.5)*(1.-night*.82),.19*wet);
        ` : kind==="light" ? `
          outgoingLight+=bulbs*mix(.53,2.2,night)*diffuseColor.rgb*vec3(1.,.73,.44);
        ` : "";
        s.fragmentShader=s.fragmentShader.replace("#include <opaque_fragment>", finish+"\n#include <opaque_fragment>"+
          (person?"\nif(localAir.x>=0.)gl_FragColor.a+=paintedContact;":""));
        if(kind==="town"){
          finishSurface(s,name,this.u);
          if(support)this.pressure.paint(s,"furniture");
        }else if(tailored){
          this.tailoring.paint(s);
          this.pressure.paint(s,"clothes");
        }else if(page)this.pressure.paint(s,"page");
      };
      return material;
    };
    root.traverse(o=>{
      if(!(o instanceof Mesh))return;
      const tailored=person && o.geometry.hasAttribute("_mio_panel");
      const page=person && /^prop_(notes|sketch)/.test(o.name);
      const wrap=(m:MeshStandardMaterial)=>convert(m,o,tailored,page);
      o.material=Array.isArray(o.material)?o.material.map(wrap):wrap(o.material);
      const name=o.material.name ?? o.name;
      o.castShadow=person || (!(o.material instanceof ShaderMaterial) && !/^(Ceiling|Glass|Lamp|Display)/.test(name)
        && (!indoors || /^(Wood|Stucco|WindowFrame|Curtain|Cloth|Leaf|BathDoor|Metal|Fabric)/.test(name)));
      if(person)o.layers.enable(2); // Included in the town's working-lamp shadow pass.
      o.receiveShadow=true;
      // Skinning can leave bind-pose bounds when lying down.
      if(person){
        o.frustumCulled=false;
        // Opaque skins only need a depth-sort centre. Reuse the GLB bounds
        // instead of CPU-skinning every vertex on the first visible frame.
        if(o instanceof SkinnedMesh&&!Array.isArray(o.material)&&!o.material.transparent){
          if(!o.geometry.boundingSphere)o.geometry.computeBoundingSphere();
          o.boundingSphere=o.geometry.boundingSphere!.clone();
          if(tailored&&o.material instanceof MeshToonMaterial)boundSkin(o,true);
        }
      }
    });
  }

  set(time:number, wet:boolean, place:Location, anchor:string, enhanced=false, firstDesk=false) {
    const hour=time%86_400_000/3_600_000, i=keys.findIndex(k=>k[0]>hour);
    const a=keys[i-1]!,b=keys[i]!,t=(hour-a[0])/(b[0]-a[0]), w=t*t*(3-2*t);
    const lerp=(n:1|2|3|4)=>new Color(a[n]).lerp(new Color(b[n]),w);
    const u=this.u;
    const dark=u.night.value=a[5]+(b[5]-a[5])*w;
    u.wet.value=wet?1:0;
    u.zenith.value.copy(lerp(1));u.horizon.value.copy(lerp(2));
    const cloudy=new Color(0x839dbb).multiplyScalar(1-.77*dark);
    if(wet){u.horizon.value.lerp(cloudy,.7);u.zenith.value.lerp(cloudy,.75);}
    this.fog.color.copy(u.horizon.value);
    const indoor=place.indoors && anchor!=="balcony" && anchor!=="laundry";
    this.streetlights=place.indoors?undefined:place.lamps;
    this.blendStreet=place.file==="places/street.glb";
    const cinematic=this.cinema=anchor.startsWith("screen");
    this.fog.density=(indoor?.019:.008)*(wet?1.83:1);
    this.rain.visible=wet && !indoor;
    const angle=(hour-12)*Math.PI/14;
    u.sunPos.value.set(-Math.sin(angle),Math.max(.07,Math.abs(Math.cos(angle))),-.62).normalize();
    u.bay.value=enhanced&&artFiles.has(place.file)?1+Math.max(0,1-Math.min(Math.abs(hour-17.68),Math.abs(hour-6.48))/2.05):0;
    if(u.bay.value)solarAxis(u.sunPos.value,hour,place.file);
    if(indoor){
      this.direction.fromArray(place.sun??[.1,.70,-1]);
      this.direction.applyAxisAngle(new Vector3(0,1,0),.29*Math.sin(angle));
      this.direction.y*=.44+.66*Math.max(0,Math.cos(angle));
    }else {
      this.direction.copy(u.sunPos.value);
      this.direction.y=Math.max(.23,this.direction.y);
    }
    this.direction.normalize().multiplyScalar(28);
    this.hemi.color.copy(lerp(4));
    this.hemi.groundColor.set(0xffdec6).lerp(new Color(0xc0b8ea),dark*.8);
    this.hemi.intensity=cinematic ? .84 : 2.12-dark*(indoor?.77:1.02)+(wet?.08:0);
    if(indoor && /\/(convenience|supermarket)\.glb$/.test(place.file)){
      this.hemi.color.lerp(new Color(0xffeddc),.72*dark);
      this.hemi.groundColor.lerp(new Color(0xffdec6),dark*.5);
      this.hemi.intensity+=1.07*dark;
    }
    this.sun.color.copy(lerp(3));this.sun.intensity=(cinematic?0:2.74*(1-dark)+(indoor?0:.48*dark))*(wet?.22:1);
    this.bulbs.value=firstDesk?0:1;
    this.lamps.forEach((lamp,j)=>{
      const coord=place.lamps?.[j];
      lamp.color.set(j?0xffdfb4:0xffcb8a);
      if(coord)lamp.position.fromArray(coord);
      lamp.intensity=coord&&!firstDesk ? .1+(dark+(wet?.21:0))*(anchor==="bed"?.68:2.35) : 0;
    });
    this.edgeLight.value.set(0,0,0);
    if(enhanced&&artFiles.has(place.file)){
      const clear=(1-dark)*(wet?.18:1);
      this.sun.color.lerp(new Color(hour>=15?0xffc383:0xffe4b9),clear*.52);
      this.sun.intensity*=indoor?1.19:1.37;
      this.hemi.color.lerp(new Color(0xa5cafa),.42*clear);
      this.hemi.groundColor.lerp(new Color(0xf2b99a),.45*clear);
      this.hemi.intensity*=.83-.12*clear;
      if(indoor){
        this.lamps[0]!.color.set(0xffbc76);
        this.lamps[1]!.color.set(0xffcb86);
        if(place.file==="places/room.glb"){
          this.edgeLight.value.set(.58*Math.sin(angle),.51+.23*Math.cos(angle),-1);
          this.direction.copy(this.edgeLight.value);
          this.direction.normalize().multiplyScalar(28);
          this.sun.intensity*=1.52;
          this.hemi.intensity*=.81;
          this.hemi.color.lerp(new Color(0x93b9ff),.68*clear);
        }else{
          this.direction.set(.675*Math.sin(angle),.24+.39*Math.cos(angle),-1);
          if(place.file==="places/canteen.glb")this.direction.set(-1,.29+.35*Math.cos(angle),.49*Math.sin(angle));
          this.sun.intensity*=1.52;
          this.hemi.intensity*=.79;
          this.hemi.color.lerp(new Color(0x91b2ff),.72*clear);
          this.direction.normalize().multiplyScalar(28);
        }
      }else if(place.file==="places/street.glb"){
        // At the end of the day the light runs the length of the avenue;
        // it reaches the north row in the morning and the south row by dusk.
        this.direction.copy(u.sunPos.value).multiplyScalar(28);
        this.sun.intensity*=1.19;this.hemi.intensity*=.89;
      }
      this.edgeLight.value.copy(this.direction).normalize();
    }
    if(cinematic){
      const a=place.anchors.screen!;
      this.lamps[0]!.position.set(a.position[0]+1.75*Math.sin(a.yaw),a.position[1]+1.54,a.position[2]+1.75*Math.cos(a.yaw));
      this.lamps[0]!.intensity=6.8;
    }
  }
  tick(seconds:number, point:Vector3, allowStreetBlend=false){
    if(this.streetlights?.length){
      const blend=allowStreetBlend&&this.blendStreet;
      let first:Vec3|undefined,second:Vec3|undefined,d1=Infinity,d2=Infinity,d3=Infinity;
      for(const p of this.streetlights){
        const d=(point.x-p[0])**2+(point.z-p[2])**2;
        if(d<d1){second=first;if(blend)d3=d2;d2=d1;first=p;d1=d;}
        else if(d<d2){second=p;if(blend)d3=d2;d2=d;}
        else if(blend&&d<d3)d3=d;
      }
      [first,second].forEach((p,i)=>{
        if(!p)return;
        const lamp=this.lamps[i]!;
        lamp.position.fromArray(p);lamp.color.set(0xffd59a);
        // Fixtures close to a reflective surface (doorbells and vending
        // machines) light themselves. They are not 4 m overhead lamps.
        const height=p[1]-point.y;
        lamp.intensity=(height<1.9?.13:height<2.4?1.7:height<3.1?25:42)*this.u.night.value;
        // On the street's two-light budget, no secondary emitter may silently
        // jump from a tall pole to a wall fixture at nonzero contribution.
        // Only this physical GLB also has the persistent authored ground bake.
        if(blend&&Number.isFinite(d3)){
          const q=Math.min(1,Math.max(0,(Math.sqrt(d3)-Math.sqrt(i?d2:d1))/.72));
          lamp.intensity*=q*q*(3-2*q);
        }
      });
    }
    if(this.cinema)this.lamps[0]!.color.set(0xffac81).lerp(new Color(0xa9c4ff),.5+.49*Math.sin(seconds*.73));
    this.u.clock.value=seconds;
    this.sun.target.position.copy(point);this.sun.target.position.y+=.72;
    this.sun.position.copy(this.sun.target.position).add(this.direction);
    this.sky.position.copy(point);this.rain.position.copy(point);
  }
  projection(time:number,quality:RelightFrame["quality"]):RelightFrame{
    const snapshot=(light:DirectionalLight|PointLight|HemisphereLight,kind:string,key:string):RelightLight=>Object.freeze({
      key,kind,position:Object.freeze(light.position.toArray()),
      color:Object.freeze([light.color.r,light.color.g,light.color.b] as const),
      intensity:light.intensity,range:light instanceof PointLight?light.distance:0,
    });
    return Object.freeze({minuteOfDay:time%86_400_000/60_000,seconds:this.u.clock.value,rain:!!this.u.wet.value,
      wetness:this.u.wet.value,night:this.u.night.value,quality,
      lights:Object.freeze([snapshot(this.sun,"directional","sun"),snapshot(this.hemi,"hemisphere","sky"),
        ...this.lamps.map((lamp,i)=>snapshot(lamp,"point","rig-"+i))]),
    });
  }
  release(){
    this.sun.shadow.dispose();
    for (const o of [this.rain,this.sky]){o.geometry.dispose();o.material.dispose();}
  }
}
