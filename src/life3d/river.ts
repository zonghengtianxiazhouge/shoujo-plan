import { DoubleSide, Float32BufferAttribute, ShaderMaterial, type Mesh } from "three";
import { Reflector } from "three/addons/objects/Reflector.js";

// Use the actual curved water mesh as the mirror, not a rectangle across land.
// Keep the painted water underneath available for the low-quality path.
export class River {
  private surface:Mesh;
  readonly mirror:Reflector;
  constructor(surface:Mesh) {
    this.surface=surface;
    surface.updateWorldMatrix(true,false);
    // GLB positions may be quantized. Work in unscaled local geometry and
    // rotate its plane to the reflector's XY convention.
    const g=surface.geometry.clone();
    const attr=g.getAttribute("position");
    const xyz=new Float32Array(attr.count*3);
    for(let i=0;i<attr.count;i++)xyz.set([attr.getX(i),attr.getY(i),attr.getZ(i)],3*i);
    g.setAttribute("position",new Float32BufferAttribute(xyz,3));
    g.deleteAttribute("normal");g.applyMatrix4(surface.matrixWorld);
    g.translate(0,1.25,0).rotateX(Math.PI/2);
    const m=this.mirror=new Reflector(g,{textureWidth:768,textureHeight:432,multisample:0,
      shader:{
        name:"Ripples",
        uniforms:{color:{value:null},textureMatrix:{value:null},tDiffuse:{value:null},t:{value:0},wet:{value:0}},
        vertexShader:`
          uniform mat4 textureMatrix;
          varying vec4 v;varying vec2 p;
          void main(){
            p=position.xy;
            v=textureMatrix*vec4(position,1.);
            gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
          }`,
        fragmentShader:`
          uniform sampler2D tDiffuse;uniform float t,wet;
          varying vec4 v;varying vec2 p;
          void main(){
            float a=sin(p.x*3.+p.y*2.9+t);
            float b=sin(p.y*12.+t*1.4+3.*a);
            float wave=.75*b+.25*sin(p.y*31.-p.x+t*3.);
            vec2 cell=p*2.25;
            float drop=fract(t*1.33+dot(floor(cell),vec2(.27,.618)));
            float r=length(fract(cell)-.5)-.45*drop;
            wave+=wet*sin(r*112.)*max(0.,1.-13.*abs(r))*(1.-drop);
            vec2 uv=clamp(v.xy/v.w+vec2(.0018*a,.013*wave),.001,.999);
            vec3 c=texture2D(tDiffuse,uv).rgb;
            c=c*vec3(.57,.69,.76)+vec3(.012,.037,.055)*(1.+a*.13);
            c+=smoothstep(.91,.989,wave)*(.22*c+.085);
            gl_FragColor=vec4(c,1.);
            #include <colorspace_fragment>
          }`,
      }});
    m.rotation.x=-Math.PI/2;m.position.y=-1.25;
    (m.material as ShaderMaterial).side=DoubleSide;
  }

  update(high:boolean,time:number,rain:boolean){
    this.surface.visible=!high;this.mirror.visible=high;
    const u=(this.mirror.material as ShaderMaterial).uniforms;
    u.t!.value=time;u.wet!.value=Number(rain);
  }

  release(){
    this.surface.visible=true;this.mirror.removeFromParent();
    this.mirror.geometry.dispose();this.mirror.dispose();
  }
}
