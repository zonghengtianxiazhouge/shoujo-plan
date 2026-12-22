import { BackSide, Color, DoubleSide, Mesh, ShaderMaterial, SphereGeometry, Vector3 } from "three";

export const skyUniforms = () => ({
  bay:{value:0},
  zenith:{value:new Color()}, horizon:{value:new Color()}, sunPos:{value:new Vector3()},
  night:{value:0}, wet:{value:0}, clock:{value:0},
  folds:{value:new Vector3()},
});
type Sky = ReturnType<typeof skyUniforms>;
const header = `
uniform vec3 zenith, horizon, sunPos;
uniform float night, wet, clock;
float hash(vec2 p) {
  vec3 h=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  h+=dot(h,h.yzx+33.33);return fract((h.x+h.y)*h.z);
}
float cloud(vec2 p) {
  vec2 i=floor(p), f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
`;

export function skyDome(uniforms:Sky) {
  return new Mesh(new SphereGeometry(160,32,18),new ShaderMaterial({
    uniforms,side:BackSide,depthWrite:false,
    vertexShader:`varying vec3 ray;
      void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:header+`
    varying vec3 ray;
    uniform float bay;
    void main() {
      vec3 d=normalize(ray);
      vec3 color=mix(horizon,zenith,smoothstep(-.01,.53,d.y));
      float towards=max(0.,dot(sunPos,d));
      float disk=smoothstep(.99969,.99973,towards);
      color+=(1.-wet)*mix(vec3(1.,.81,.55),vec3(.6,.81,1.),night)
        *(disk*1.25 + pow(towards,100.)*mix(.54,.11,night));
      vec2 st=vec2(atan(d.z,d.x),asin(d.y))*153.;
      float star=step(.978,hash(floor(st)))*(1.-smoothstep(.035,.22,length(fract(st)-.5)));
      color+=night*(1.-wet)*star*.85;
      if(bay>0.){
        // No cloud layer here: the clouds of Aoniwa are Blender objects.
        float warm=bay-1.;
        float alt=smoothstep(-.056,.301,d.y);
        vec3 lower=mix(vec3(.536,.891,1.483),vec3(1.962,.672,.363),warm);
        vec3 upper=mix(vec3(.026,.219,.728),vec3(.176,.306,.846),warm);
        vec3 air=mix(lower,upper,alt);
        air=mix(air,mix(vec3(.063,.171,.406),vec3(.006,.017,.091),alt)+star*.851,night);
        float scatter=.053*pow(towards,5.)+.628*pow(towards,46.)+2.14*pow(towards,469.);
        air+=mix(vec3(1.,.819,.583),vec3(1.02,.519,.183),warm)*(scatter+6.*disk)*(1.-night);
        color=mix(air,mix(horizon,zenith,alt),wet);
      }else{
      vec2 uv=d.xz/(max(0.,d.y)+.12)*vec2(.9,1.55)+vec2(.007*clock,0);
      float c=.56*cloud(uv)+.24*cloud(uv*2.1)+.13*cloud(uv*4.5)+.07*cloud(uv*9.);
      float mask=smoothstep(.57-.26*wet,.605,c)*smoothstep(-.02,.12,d.y);
      vec3 bank=mix(mix(horizon,zenith,.18),horizon*1.44,smoothstep(.64,.665,c));
      color=mix(color,bank,mask*.79);
      }
      gl_FragColor=vec4(color,1.);
      #include <colorspace_fragment>
    }`,
  }));
}

const quad=`varying vec2 v;
void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
export function rainGlass(uniforms:Sky) {
  return new ShaderMaterial({uniforms,vertexShader:quad,side:DoubleSide,transparent:true,depthWrite:false,
    fragmentShader:header+`
    varying vec2 v;
    void main() {
      vec2 p=v*vec2(59.,7.);
      float seed=hash(vec2(floor(p.x),1));
      p.y+=clock*(.58+seed)*.44+seed*17.;
      vec2 d=fract(p)-.5; d.x-=.065*sin((d.y+seed)*11.);
      float bead=1.-smoothstep(.12,.2,length(d*vec2(1.,5.3)));
      float tail=(1.-smoothstep(.01,.085,abs(d.x)))*smoothstep(-.01,.01,d.y)*(1.-smoothstep(.06,.5,d.y));
      float opacity=(.73*bead+.29*tail)*step(.74,hash(floor(p)));
      // A second, distant plane of fast diagonal streaks behind the slow beads.
      vec2 stripes=vec2((v.x-v.y*.084)*135.,v.y*5.+clock*7.);
      stripes.y+=hash(vec2(floor(stripes.x),1.))*37.;
      float stripe=step(.91,hash(floor(stripes))) * (1.-smoothstep(.0,.14,abs(fract(stripes.x)-.5))) * sin(fract(stripes.y)*3.142);
      vec3 tint=mix(horizon+vec3(.24,.34,.4),vec3(.11,.19,.32),bead*smoothstep(-.009,.012,d.y));
      gl_FragColor=vec4(tint,.035+wet*(.11+opacity+.24*stripe));
      #include <colorspace_fragment>
    }`});
}

// An original moving seascape on the cinema's physical screen.
export function projection(uniforms:Sky) {
  return new ShaderMaterial({uniforms,vertexShader:quad,side:DoubleSide,
    fragmentShader:header+`
    varying vec2 v;
    void main(){
      float t=.016*clock;
      vec2 p=vec2(v.x*2.,v.y);
      float u=p.x+t;
      vec3 col=mix(vec3(1.,.41,.24),vec3(.28,.3,.58),smoothstep(.35,1.,v.y));
      float sun=1.-smoothstep(.074,.078,length(p-vec2(1.4,.52)));
      col+=vec3(1.,.67,.23)*sun;
      if(p.y<.32+.14*cloud(vec2(u*3.,1.)))col=vec3(.2,.14,.34);
      if(p.y<.34) {
        col=mix(vec3(.055,.11,.23),vec3(.43,.28,.46),p.y/.34);
        col+=vec3(1.,.58,.19)*pow(max(0.,1.-abs(p.x-1.4)),8.)*step(.53,cloud(vec2(u*17.,p.y*257.-t*120.)));
      }
      float wire=.82+.08*pow(2.*fract(p.x/2.+t*7.)-1.,2.);
      if(abs(p.y-wire)<.004 || fract(p.x/2.+t*7.)<.014 || p.y<.12)col=vec3(.035,.043,.09);
      gl_FragColor=vec4(col,1.);
      #include <colorspace_fragment>
    }`});
}
