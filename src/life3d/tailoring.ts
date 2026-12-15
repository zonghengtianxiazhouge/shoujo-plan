import {Vector2, Vector3, type MeshToonMaterial} from "three";
import type {Mio} from "./mio.ts";

type Shader=Parameters<MeshToonMaterial["onBeforeCompile"]>[0];

// _MIO_PANEL is assigned per original V1 surface in garment.py. Interpolate
// the masks, not their numeric IDs, across the shoulder seam. Bind-space
// metres keep the stitches attached to the sleeve, including on a bent arm.
const vary=`
varying vec3 clothRest;
varying vec4 clothZones;
varying vec4 garmentState;
`;
const vertex=`
  clothRest=_mio_rest;
  clothZones=vec4(float(_mio_panel==1. || _mio_panel==2.),
    float(_mio_panel==3.),float(_mio_panel==4.),float(_mio_panel==5.));
  float sleeve=float(_mio_panel==2.);
  float side=step(.00335,clothRest.x);
  float elbow=mix(bend.y,bend.x,side);
  // Distance along the sleeve from the crook of the elbow.
  vec2 along=vec2(abs(clothRest.x-.00335)-.219,.943-clothRest.y);
  float arc=dot(along,vec2(.54,.842));
  float joint=1.-smoothstep(.017,.097,abs(arc));
  float gather=smoothstep(.10,.155,arc)*(1.-smoothstep(.158,.193,arc));
  float inside=smoothstep(-.026,.027,clothRest.z);
  float fold=sleeve*elbow*(joint*(.18+.82*inside)+gather*.58);
  vec3 outer=inverseTransformDirection(transformedNormal,modelViewMatrix);
  transformed+=outer*.00185*fold*sin(arc*264.+clothRest.z*47.);
  float press=0.;
  if(sleeve>.5 && desk.x>.5){
    float lip=mix(.349,.3506+.1405*transformed.x,desk.z);
    float edge=smoothstep(lip-.009,lip+.007,transformed.z);
    float paper=(1.-smoothstep(.126,.139,abs(transformed.x)))*
      (1.-smoothstep(.078,.091,abs(transformed.z-desk.y)));
    float surfaceY=.720+.018*paper;
    float gap=transformed.y-surfaceY;
    press=edge*(1.-smoothstep(.001,.035,gap));
    // The plane stays rigid. Spread the bottom of the knit into a small
    // contact patch and keep the rest of the sleeve round.
    float down=min(.0058*press,max(0.,gap-.00045));
    transformed.y+=edge*max(-gap+.00025,0.)-down;
    transformed.xz+=outer.xz*press*.0028;
  }
  garmentState=vec4(arc,fold,press,float(_mio_panel==6.));
`;
const fragment=`
  float yarn=clothZones.x;
  float bow=clothZones.y;
  float skirt=clothZones.z;
  float hair=clothZones.w;
  float rimCloth=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
  // Broad soft edges for wool, a quieter sheen on the pleats and a broken
  // directional band for the hair. No colour or normals on the face change.
  float cuff=garmentState.y;
  float roll=garmentState.x*264.+clothRest.z*47.;
  float seam=garmentState.z;
  vec2 weave=vec2(abs(clothRest.x-.00335)*.85+clothRest.y*.52+clothRest.z*.43,
    clothRest.y*.85-abs(clothRest.x-.00335)*.52+clothRest.z*.24);
  float sampleWidth=length(fwidth(weave));
  float detail=1.-smoothstep(.00065,.00265,sampleWidth);
  float column=weave.x*1730.;
  float stitch=.5*cos(column)+.5*cos(weave.y*2180.+1.31*cos(column*.5));
  float wool=smoothstep(.13,.48,diffuseColor.r)*yarn;
  outgoingLight*=1.+wool*(.046*detail*stitch-.033*pow(rimCloth,2.));
  outgoingLight*=1.+cuff*(.053*sin(roll)-.032)-seam*.19;
  outgoingLight+=vec3(.027,.019,.016)*wool*pow(rimCloth,3.);
  float lobe=pow(max(0.,dot(normal,normalize(vec3(-.35,.6,.84)))),9.);
  outgoingLight+=vec3(.035,.031,.043)*lobe*(bow+.32*skirt+.24*garmentState.w);
  float band=clothRest.y-1.403+.12*clothRest.z-.04*normal.y
    +.0038*sin(clothRest.x*163.+clothRest.y*40.);
  float glint=1.-smoothstep(.003,.023,abs(band));
  outgoingLight+=vec3(.030,.024,.038)*hair*glint*(.37+.63*max(0.,normal.z));
`;

export class Tailoring {
  private desk={value:new Vector3(0,-1,0)};
  private bend={value:new Vector2()};
  private upper=new Vector3();
  private lower=new Vector3();
  private elbow=new Vector3();
  private page=new Vector3();

  pose(mio:Mio,table:boolean,paper:string|undefined,angled:boolean) {
    const desk=this.desk.value;
    desk.set(table?1:0,-1,angled?1:0);
    if(table && paper){
      const book=mio.root.getObjectByName(paper)!;
      desk.y=mio.root.worldToLocal(book.getWorldPosition(this.page)).z;
    }
    for(let i=0;i<2;i++){
      const wrist=mio.hands[i]!,arm=wrist.parent!;
      arm.getWorldPosition(this.elbow);
      wrist.getWorldPosition(this.lower).sub(this.elbow).normalize();
      arm.parent!.getWorldPosition(this.upper).sub(this.elbow).normalize();
      // Slightly bent, fully bent. No creases when the arm hangs straight.
      const angle=Math.min(1,Math.max(0,(this.lower.dot(this.upper)+.90)/1.48));
      this.bend.value.setComponent(i,angle*angle*(3-2*angle));
    }
    return desk;
  }

  paint(shader:Shader){
    shader.uniforms.desk=this.desk;
    shader.uniforms.bend=this.bend;
    shader.vertexShader=`attribute float _mio_panel;
      attribute vec3 _mio_rest;
      uniform vec3 desk;
      uniform vec2 bend;
      `+vary+shader.vertexShader.replace("#include <project_vertex>",vertex+"\n#include <project_vertex>");
    shader.fragmentShader=vary+shader.fragmentShader.replace("#include <opaque_fragment>",
      fragment+"\n#include <opaque_fragment>");
  }
}
