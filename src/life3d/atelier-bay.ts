import { DoubleSide, Mesh, type MeshStandardMaterial, ShaderMaterial, Vector3, type Vector4 } from "three";

// Both the existing sky and the normals on the Blender terrain use this axis.
export function solarAxis(out:Vector3,hour:number,file:string){
  const angle=(hour-12)*Math.PI/14;
  if(file==="places/street.glb")
    return out.set(-Math.sin(angle),.36+.58*Math.cos(angle),-.47*Math.sin(angle)).normalize();
  if(file==="places/field.glb")
    return out.set(-Math.sin(angle),Math.max(.07,Math.abs(Math.cos(angle))),hour<12?.62:-.62).normalize();
  const a=(hour-12)*Math.PI/12;
  const h=Math.max(.046,.62*Math.cos(a));
  return file==="places/canteen.glb" ? out.set(-1,h,.51*Math.sin(a)).normalize() : out.set(.46*Math.sin(a),h,-1).normalize();
}

const groups=["Port","Grove","Light","Ridge","Water","Cloud"];
export function bayMaterial(o:Mesh,m:MeshStandardMaterial,clock:{value:Vector4},axis:Vector3){
  const part=groups.indexOf(m.name.slice(3).replace(/_.*/,""));
  if(part<0 || !o.geometry.hasAttribute("color") || m.map)throw Error("错误的港湾网格："+o.name);
  o.receiveShadow=false;o.castShadow=false;
  m.dispose();
  o.material=new ShaderMaterial({
    side:DoubleSide,vertexColors:true,
    uniforms:{artTime:clock,axis:{value:axis},part:{value:part}},
    vertexShader:`
    uniform vec4 artTime;
    uniform int part;
    varying vec3 tint,p,n;
    void main(){
      vec4 w=modelMatrix*vec4(position,1.);
      if(part==5){w.x+=1.35*sin(.037*artTime.z+w.z*.05);w.z+=.7*sin(.032*artTime.z+w.x*.046);}
      if(part==4)w.y+=.022*sin(w.z*.776+artTime.z*1.41+w.x*.44);
      p=w.xyz;n=mat3(modelMatrix)*normal;tint=color.rgb;
      gl_Position=projectionMatrix*viewMatrix*w;
    }`,
    fragmentShader:`
    varying vec3 tint,p,n;
    uniform vec4 artTime;
    uniform vec3 axis;
    uniform int part;
    // Band-limited variations of local roughness on real surfaces.
    float grain(vec2 q) {
      vec3 a=fract(vec3(q.xyx)*vec3(.1319,.1213,.1335));
      a+=dot(a,a.yzx+19.19);
      return fract((a.x+a.z)*a.y);
    }
    float wobble(vec2 q) {
      vec2 i=floor(q),u=fract(q);u=u*u*(3.-2.*u);
      return mix(mix(grain(i),grain(i+vec2(1.,0.)),u.x),
                 mix(grain(i+vec2(0.,1.)),grain(i+1.),u.x),u.y);
    }
    void main(){
      float night=artTime.x,wet=artTime.y,warm=artTime.w;
      vec3 toSite=p-cameraPosition;
      vec3 ray=normalize(toSite),normal=normalize(n);
      if(dot(normal,ray)>0.)normal=-normal;
      float day=(1.-night)*(1.-.85*wet);
      float facing=max(0.,dot(ray,axis));
      float sun=pow(facing,36.)*day;
      float light=dot(normal,axis);
      float dist=length(toSite);
      float far=smoothstep(22.,144.,dist);
      vec3 sky=mix(vec3(.257,.694,1.276),vec3(1.3,.529,.27),warm);
      sky=mix(sky,vec3(.042,.088,.251),night);
      vec3 key=mix(vec3(1.53,1.341,1.132),vec3(1.944,.842,.359),warm);
      vec3 ambient=mix(vec3(.318,.482,.758),vec3(.066,.088,.214),night);
      vec3 c;
      if(part==5){
        // Volumetric lobes, with occlusion encoded on mesh vertices. Rim and
        // transmissive light are functions of the real normals and view ray.
        float edge=pow(max(0.,1.+dot(ray,normal)),1.49);
        float high=smoothstep(.45,.99,tint.r);
        vec2 cell=(p.xy+p.z*vec2(.49,.25))*.53;
        float scatter=wobble(cell)*.575+wobble(cell*2.93)*.297+wobble(cell*6.59)*.128;
        float silver=clamp(high*.54+.26*normal.y+max(0.,light)*.226+.144*edge+.48*(scatter-.46)+.15,0.,1.);
        vec3 shade=mix(vec3(.206,.426,.845),vec3(.377,.261,.528),warm);
        vec3 top=mix(vec3(.986,1.001,1.09),vec3(1.318,.782,.506),warm);
        c=mix(shade,top,smoothstep(.086,.836,silver));
        c+=day*key*(edge*.038+pow(facing,18.)*(.093+.332*high));
        c=mix(c,mix(vec3(.018,.037,.127),vec3(.114,.211,.511),silver),night);
      }else if(part==4){
        // Light reflected by the modelled waves, not an environment map.
        vec2 w=p.xz;
        float time=artTime.z;
        vec2 tile=w*vec2(1.216,3.143);
        float breaker=wobble(w*.733+.151*time);
        float ripple=wobble(tile+vec2(time*.55,breaker*2.))-0.5;
        float streak=wobble(tile*vec2(2.81,1.31)+vec2(.31*time,time*.792))-.5;
        vec3 reflected=reflect(ray,normalize(normal+vec3(.088*ripple,0.,.109*streak)));
        float fire=pow(max(0.,dot(axis,reflected)),126.);
        float glint=smoothstep(.358,.619,ripple*.931+streak*.714);
        c=mix(vec3(.009,.252,.523),vec3(.103,.461,.843),far);
        c=mix(c,vec3(.313,.278,.511),warm*.855);
        c+=vec3(.043,.116,.157)*(.33+ripple*.48+streak*.273);
        c=mix(c,vec3(.015,.049,.148)+vec3(.012,.038,.054)*ripple,night);
        c+=key*day*(fire*(.167+1.02*warm+glint*4.1)+.337*glint+sun*.146);
        c+=vec3(1.,.482,.164)*night*(.146+2.86*glint)*smoothstep(.756,.942,wobble(vec2(ray.x*93.+ripple*.653,2.14)));
        c*=.84+.21*breaker+.132*streak;
      }else if(part==3){
        float layers=smoothstep(82.,146.,dist);
        c=tint*(vec3(.64,.83,1.24)*(.42+.61*max(0.,light)+.27*normal.y));
        c+=vec3(.043,.121,.186)*layers;
        c=mix(c,c*vec3(1.123,.677,.701)+vec3(.127,.033,.081)*layers,warm);
        c=mix(c,c*vec3(.071,.137,.262),night);
        c+=key*sun*.229;
        c=mix(c,sky,(1.-smoothstep(-2.,5.,p.y))*.225);
        vec2 q=vec2(p.x+.084*p.z,p.y*1.05-.065*p.z);
        c*=.796+.139*wobble(q*.616)+.178*wobble(q*.315)+.131*wobble(q*2.8);
        c+=day*vec3(.064,.081,.072)*max(0.,normal.y)*(.35+wobble(q*3.74));
      }else if(part==2){
        c=tint*(.251+night*3.146+.938*warm);
      }else{
        float w=clamp(.13+.72*light+.21*normal.y,0.,1.);
        c=tint*(ambient+key*day*w);
        if(part==1){
          float leaf=2.8*(wobble((p.xy+p.z*.6)*5.)-.5);
          c+=tint*(.22+.12*sun+.195*leaf)*day;
        }
        if(part==0)c+=day*vec3(.085,.087,.13)*(1.-max(normal.y,0.));
        c+=sky*sun*.114;
      }
      if(part<5)c=mix(c,sky,clamp(.014+.174*far+.347*wet*far,0.,.67));
      c=mix(c,vec3(.61,.726,.849)*dot(c,vec3(.26,.62,.12))+.139*(1.-.937*night),.831*wet);
      gl_FragColor=vec4(max(vec3(0.),c),1.);
      #include <colorspace_fragment>
    }`
  });
}
