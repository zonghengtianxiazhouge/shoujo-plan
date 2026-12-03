import { DepthTexture, HalfFloatType, ShaderMaterial, Vector2, WebGLRenderTarget, type PerspectiveCamera, type Scene, type WebGLRenderer } from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

// One extra pass; the resolved metric depth drives contact shadows, a fine
// pigment line, and distant defocus. No second geometry/normal render.
export class Finish {
  private buffer=new WebGLRenderTarget(1,1,{type:HalfFloatType,samples:4,depthTexture:new DepthTexture(1,1)});
  private u={
    image:{value:this.buffer.texture},depth:{value:this.buffer.depthTexture},
    texel:{value:new Vector2()},range:{value:new Vector2()},focus:{value:1},radius:{value:1},
  };
  private mat=new ShaderMaterial({
    uniforms:this.u,depthTest:false,depthWrite:false,
    vertexShader:`varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`
      varying vec2 coord;
      uniform sampler2D depth,image;
      uniform vec2 texel,range;
      uniform float focus,radius;
      float distanceAt(vec2 uv){
        return range.x*range.y/mix(range.y,range.x,texture2D(depth,uv).x);
      }
      void main(){
        float z=distanceAt(coord);
        vec3 source=texture2D(image,coord).rgb;
        float ao=0.,line=0.;
        vec3 bloom=vec3(0.),blur=vec3(0.);
        float defocus=smoothstep(focus*1.4,focus*3.,z);
        float size=clamp(.026*radius/z,3.,22.);
        float weight=0.;
        for(int i=0;i<12;i++){
          float a=float(i)*2.399963;
          vec2 axis=vec2(sin(a),cos(a))*texel;
          float r=(float(i)+1.)/12.;
          vec2 sampleUV=coord+axis*(size*r);
          float dz=z-distanceAt(sampleUV);
          float other=z-distanceAt(coord-axis*(size*r));
          // A planar slope cancels against its opposite; contacts do not.
          ao+=smoothstep(.002,.019,dz+other)*smoothstep(0.,.006,dz)*(1.-smoothstep(.012,.123,dz));
          vec2 soft=coord+axis*sqrt(r)*defocus*min(4.,.0029/texel.y);
          float matchDepth=step(focus*1.2,distanceAt(soft));
          blur+=texture2D(image,soft).rgb*matchDepth;weight+=matchDepth;
          bloom+=max(vec3(0.),min(vec3(1.6),texture2D(image,coord+axis*(.016*r/texel.y)).rgb-1.));
          if(i<6){
            float stepZ=distanceAt(coord+axis)-z;
            line=max(line,smoothstep(.014*z,.05*z,stepZ));
          }
        }
        vec3 col=mix(source,blur/max(1.,weight),defocus*.84);
        ao*=1.-smoothstep(12.,24.,z);
        col*=1.-mix(.46,1.,smoothstep(.6,1.65,z))*ao*vec3(.051,.057,.041);
        col*=1.-.245*line*(1.-defocus);
        col+=bloom*.027+vec3(.0018,.0017,.005);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  });
  private quad=new FullScreenQuad(this.mat);
  draw(r:WebGLRenderer,s:Scene,c:PerspectiveCamera,focus:number) {
    const {width:w,height:h}=r.domElement;
    this.buffer.setSize(w,h);
    this.u.texel.value.set(1/w,1/h);this.u.range.value.set(c.near,c.far);
    this.u.focus.value=focus;this.u.radius.value=.5*h/Math.tan(c.fov*Math.PI/360);
    r.setRenderTarget(this.buffer);r.render(s,c);
    r.setRenderTarget(null);this.quad.render(r);
  }
  release(){this.quad.dispose();this.mat.dispose();this.buffer.dispose();}
}
