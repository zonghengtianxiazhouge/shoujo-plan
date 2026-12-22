import { LinearMipmapLinearFilter, Matrix4, Vector3, Vector4, DepthTexture, HalfFloatType, ShaderMaterial, Vector2, WebGLRenderTarget, type PerspectiveCamera, type Scene, type WebGLRenderer } from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

// Resolved metric depth drives contact shadows, a fine
// pigment line, and distant defocus. No second geometry/normal render.
export class Finish {
  private buffer=new WebGLRenderTarget(1,1,{type:HalfFloatType,samples:4,depthTexture:new DepthTexture(1,1)});
  // Extract highlights in linear space, before compressing bright window light.
  private glow=new WebGLRenderTarget(1,1,{type:HalfFloatType,depthBuffer:false,generateMipmaps:true,minFilter:LinearMipmapLinearFilter});
  private extract=new ShaderMaterial({
    uniforms:{image:{value:this.buffer.texture},stepSize:{value:new Vector2()}},depthTest:false,depthWrite:false,
    vertexShader:`varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`varying vec2 v;uniform sampler2D image;uniform vec2 stepSize;
      vec3 bright(vec2 p){
        vec3 c=min(texture2D(image,p).rgb,vec3(3.7));
        return c*smoothstep(.44,1.36,dot(c,vec3(.32,.55,.13)));
      }
      void main(){
        vec2 a=stepSize,b=vec2(a.x,-a.y);
        gl_FragColor=vec4(.25*(bright(v+a)+bright(v-a)+bright(v+b)+bright(v-b)),1.);
      }`,
  });
  private u={
    sky:{value:new Vector4()},world:{value:new Matrix4()},lens:{value:new Matrix4()},
    sun:{value:new Vector3()},haze:{value:this.glow.texture},
    image:{value:this.buffer.texture},depth:{value:this.buffer.depthTexture},
    texel:{value:new Vector2()},range:{value:new Vector2()},focus:{value:1},radius:{value:1},
  };
  private mat=new ShaderMaterial({
    uniforms:{...this.u,atelier:{value:0}},depthTest:false,depthWrite:false,
    vertexShader:`varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`
      varying vec2 coord;
      uniform sampler2D depth,image;
      uniform vec2 texel,range;
      uniform float focus,radius,atelier;
      uniform vec4 sky;
      uniform vec3 sun;
      uniform mat4 world,lens;
      uniform sampler2D haze;
      // Cast a short segment of the view ray back towards the real sash.
      // Stop at the first visible surface; no shafts painted across Mio.
      float shafts(float z){
        vec3 v=(world*vec4((lens*vec4(coord*2.-1.,0.,1.)).xyz,0.)).xyz;
        float span=min(z,5.5),amount=0.;
        float seed=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        for(int j=0;j<12;j++){
          vec3 p=world[3].xyz+v*span*((float(j)+seed)/12.);
          float d=p.z+2.965;
          vec2 q=p.xy+sun.xy*d;
          float frame=smoothstep(-2.38,-2.12,q.x)*(1.-smoothstep(.52,.88,q.x));
          frame*=smoothstep(.696,.83,q.y)*(1.-smoothstep(2.08,2.44,q.y));
          float slat=abs(fract((q.x+.015)/1.187+.5)-.5);
          frame*=.31+.69*smoothstep(.014,.081,slat);
          frame*=1.-.64*(1.-smoothstep(.011,.068,abs(q.y-2.038)));
          amount+=frame*smoothstep(-.06,.18,d)*exp(-.52*abs(d));
        }
        return amount*span/12.;
      }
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
        if(atelier>0.){
          float warm=sky.w;
          float clear=(1.-sky.x)*(1.-.89*sky.y);
          vec3 light=textureLod(haze,coord,.85).rgb*.067
                    +textureLod(haze,coord,2.67).rgb*.137
                    +textureLod(haze,coord,4.1).rgb*.168;
          if(atelier>1.5&&clear>.01){
            float air=shafts(z);
            vec3 tone=mix(vec3(1.,.753,.455),vec3(1.,.429,.158),warm);
            col+=tone*air*clear*(.069+.093*warm);
          }
          col+=light*mix(vec3(1.,.924,.816),vec3(1.,.688,.427),warm*clear);
          col=pow(max(col,vec3(0.)),vec3(1.107,1.092,1.079));
          float luma=dot(col,vec3(.26,.59,.15));
          col=mix(vec3(luma),col,1.147);
          col+=vec3(.002,.004,.012)*(1.-smoothstep(.014,.32,luma));
          vec3 peak=max(col-.613,vec3(0.));
          col=min(col,vec3(.613))+.387*(1.-exp(-peak/.387));
          vec2 d=coord-.5;
          col*=1.046-.385*dot(d,d);
        }
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  });
  private quad=new FullScreenQuad(this.mat);
  draw(r:WebGLRenderer,s:Scene,c:PerspectiveCamera,focus:number,sky?:Vector4,hour?:number) {
    this.mat.uniforms.atelier!.value=sky?(hour===undefined?1:2):0;
    const {width:w,height:h}=r.domElement;
    this.buffer.setSize(w,h);
    this.u.texel.value.set(1/w,1/h);this.u.range.value.set(c.near,c.far);
    this.u.focus.value=focus;this.u.radius.value=.5*h/Math.tan(c.fov*Math.PI/360);
    r.setRenderTarget(this.buffer);r.render(s,c);
    if(sky){
      this.u.sky.value.copy(sky);
      this.u.world.value.copy(c.matrixWorld);this.u.lens.value.copy(c.projectionMatrixInverse);
      const a=((hour??12)-12)*Math.PI/14;
      this.u.sun.value.set(.58*Math.sin(a),.51+.23*Math.cos(a),-1);
      this.glow.setSize(Math.ceil(w/4),Math.ceil(h/4));
      this.extract.uniforms.stepSize!.value.set(1/w,1/h);
      this.quad.material=this.extract;
      r.setRenderTarget(this.glow);this.quad.render(r);
      this.quad.material=this.mat;
    }
    r.setRenderTarget(null);this.quad.render(r);
  }
  release(){this.quad.dispose();this.mat.dispose();this.buffer.dispose();this.glow.dispose();this.extract.dispose();}
}
