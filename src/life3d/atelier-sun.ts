import { NoColorSpace, Mesh, MeshStandardMaterial, Vector4, type Object3D } from "three";

const atmosphere=`
uniform vec4 artTime;
uniform sampler2D penumbra;
varying vec3 sunSite;
varying vec2 vDrape;
float halo(vec3 p,vec3 c,vec3 m){vec3 d=(p-c)*m;return exp(-dot(d,d));}
`;
const diffuse=`
 vec3 p=sunSite;
 float nite=artTime.x;
 float sun=(1.-nite)*(1.-.88*artTime.y);
 float warm=artTime.w;
 vec3 n=inverseTransformDirection(normal,viewMatrix);
 vec3 eye=normalize(cameraPosition-p);
 float edge=pow(max(0.,1.-abs(dot(n,eye))),3.);
 float reach=exp(-max(0.,p.z+2.99)*.52);
 float window=smoothstep(-2.67,-1.86,p.x)*(1.-smoothstep(.31,1.94,p.x));
 float room=smoothstep(-3.57,-2.92,p.z);
 float wrap=smoothstep(.21,1.15,p.y);
 vec3 paper=diffuseColor.rgb;
 float desk=halo(p,vec3(-2.005,1.02,-2.071),vec3(1.77,1.68,1.74));
 float lamp=halo(p,vec3(2.15,.747,-2.25),vec3(1.64,1.54,1.39));
 float pin=halo(p,vec3(-2.34,1.474,-1.59),vec3(1.43,4.81,.83));
 float cooker=halo(p,vec3(2.38,1.21,.722),vec3(1.35,2.,1.32));
 vec3 lampCol=vec3(1.,.509,.188);
 vec3 reflected=mix(vec3(.146,.195,.262),vec3(.37,.193,.147),warm);
 reflected*=reach*(.47+window*.67)*(.34+.66*wrap);
 float wallDistance=min(2.5-abs(p.x),p.z+3.);
 float ao=mix(.71,1.,smoothstep(.0,.183,wallDistance))*(.71+.29*smoothstep(.0,.375,p.y));
 vec3 local=(.63*desk+.98*lamp+.226*pin+.43*cooker)*lampCol;
 outgoingLight*=mix(vec3(.789,.847,1.066),vec3(.374,.493,.792),nite);
 outgoingLight+=paper*(local*(nite+.16+.14*artTime.y)+reflected*sun+vec3(.073,.036,.013)*sun);
 outgoingLight*=mix(1.,ao,room*.8);
 // Light trapped between objects: actual static raycast field on the desk,
 // parquet and wall, stored at different scales in one RGB map.
 float pen=0.;
 if(p.x< -1.73 && p.z<-.815 && p.z> -2.49 && p.y>.707 && p.y<.75)
   pen=texture2D(penumbra,vec2((p.z+2.484)/1.668,(p.x+2.476)/.74)).r*(1.-smoothstep(.001,.017,abs(p.y-.72)));
 if(p.y<.023 && p.z> -3.)pen=texture2D(penumbra,vec2((p.x+2.5)*.2,(p.z+3.)*.2)).g;
 if(p.x< -2.48 && p.z<.14)pen=texture2D(penumbra,vec2((p.z+3.)/3.14,p.y/2.732)).b;
 outgoingLight*=exp(-pen*vec3(2.81,3.12,2.58));
 outgoingLight+=paper*sun*vec3(.4,.205,.083)*max(n.y,0.)*reach*window*pow(1.-max(dot(n,eye),0.),3.);
 outgoingLight+=edge*(.051+.16*(1.-roughness))*(reach*sun*vec3(1.,.78,.58)+nite*local);
`;
export function sunRoom(root:Object3D,t:{value:Vector4},asset:string){
 const home=asset==="places/room-art.glb";
 const ao=root.getObjectByName("Detail_Penumbra_ffffff_0");
 if(ao instanceof Mesh){ao.visible=false;ao.material.map.colorSpace=NoColorSpace;}
 root.traverse(o=>{
  if(!(o instanceof Mesh)||!(o.material instanceof MeshStandardMaterial))return;
  const m=o.material,veil=/^Voile/.test(m.name),leaves=/^Foliage/.test(m.name);
  const shop=asset==="places/street-art.glb";
  if(!home&&!veil&&!leaves&&!shop)return;
  m.customProgramCacheKey=()=>"shio:"+[home,veil,leaves,shop].join(":");
  m.onBeforeCompile=s=>{
    s.uniforms.artTime=t;
    if(ao instanceof Mesh)s.uniforms.penumbra={value:ao.material.map};
    s.vertexShader=atmosphere+s.vertexShader.replace("#include <project_vertex>",`
      vDrape=uv;
      sunSite=(modelMatrix*vec4(transformed,1.)).xyz;
      ${veil?'transformed.x+=.072*pow(uv.y,2.)*sin(artTime.z*1.14+sunSite.y*2.16+sunSite.x*2.);transformed.z+=.094*uv.y*sin(artTime.z*1.14+sunSite.y*1.56);':''}
      ${leaves?'transformed.x+=.008*sin(sunSite.x*4.+sunSite.y*6.+artTime.z*1.72);':''}
      #include <project_vertex>`);
    s.fragmentShader=atmosphere+s.fragmentShader.replace("#include <opaque_fragment>",`{
      ${home?diffuse:""}
      ${shop?`
       vec3 q=sunSite;
       // Canopy bounce onto the shop glass and the shaded parts of the displays.
       vec3 lm=diffuseColor.rgb*vec3(1.,.52,.213);
       float intensity=.241+artTime.x*1.53+artTime.w*.12;
       float shopfront=halo(q,vec3(32.84,1.45,-4.624),vec3(.25,1.19,1.452));
       float photo=halo(q,vec3(32.94,1.98,6.056),vec3(.253,.714,1.026));
       outgoingLight+=lm*(photo+shopfront)*intensity;
       outgoingLight*=.71+.29*smoothstep(.138,.397,q.y);`:""}
      ${veil?'outgoingLight+=vec3(1.,.85,.66)*(.82-.74*artTime.x);diffuseColor.a*=.872+.284*cos(sunSite.z*57.)+.486*smoothstep(.977,.982,vDrape.y);':''}
      ${leaves?'outgoingLight+=diffuseColor.rgb*(.22-.17*artTime.x);':''}
      }
      #include <opaque_fragment>`);
  };
 });
}
