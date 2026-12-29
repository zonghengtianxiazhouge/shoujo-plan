import * as T from 'three';
import {Reflector} from 'three/addons/objects/Reflector.js';
import {walkerLayer} from './mirrors.ts';
import type {Plan} from './path.ts';
import type {Daylight} from './daylight.ts';

// Single bounced image of the real street, underneath the paver and asphalt
// surfaces. The plane is only an optical probe, never drawn across the town.
export function puddles(day:Daylight,plan:Plan){
 // Reuse a single reflection pass. The mill, lake, rice terraces and wet
 // streets have different measured levels. Polished dry aggregate reflects
 // the broad mip levels of the same measurement as a wet surface.
 const patches=new Map<string,T.Box3>();
 function add(h:number,x:number,z:number){
  const a=Math.floor(x/18)*18,b=Math.floor(z/18)*18,key=h+':'+a+':'+b;
  if(!patches.has(key))patches.set(key,new T.Box3(new T.Vector3(a-2,h-.02,b-2),new T.Vector3(a+20,h+.02,b+20)));
 }
 for(const [k,x,,z] of plan.items)if(k==='seedRows')add(.072,x,z);
 for(const [h,ring] of plan.ponds)for(const [x,z] of ring)add(h,x,z);
 const lens=new T.Frustum(),vp=new T.Matrix4();
 const g=new T.PlaneGeometry(1,1);
 const plane=new Reflector(g,{textureWidth:832,textureHeight:468,multisample:0,clipBias:.00024});
 const reflected=plane.getRenderTarget().texture;
 const street=new T.Box3(new T.Vector3(-243,0,-165),new T.Vector3(-180,.14,-130));
 plane.rotation.x=-Math.PI/2;
 plane.position.y=.115;plane.updateMatrixWorld();
 const mat=plane.material as T.ShaderMaterial;
 const bucket=new T.Group();
 const u=day.uniforms;
 function view(r:T.WebGLRenderer,scene:T.Scene,cam:T.PerspectiveCamera,detailed=false){
  u.pavement.value=null;u.sheen.value=0;
  if(cam.position.y>5.4||cam.position.y<.16)return;
  cam.updateMatrixWorld();
  lens.setFromProjectionMatrix(vp.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
  let level=u.wet.value?.033:undefined,closest=u.wet.value?12:46;
  for(const box of patches.values()){
    const distance=box.distanceToPoint(cam.position);
    if(distance<closest&&lens.intersectsBox(box)){closest=distance;level=box.min.y+.02;}
  }
  if(level===undefined&&detailed&&street.distanceToPoint(cam.position)<31&&lens.intersectsBox(street))level=.023;
  if(level===undefined)return;
  // Keep the original sampler and budget on the wet town and other
  // quality settings. Only a dry, rough surface uses the mip chain.
  const rough=detailed&&u.wet.value<.5;
  if(rough!==reflected.generateMipmaps){
   plane.getRenderTarget().dispose();
   reflected.generateMipmaps=rough;
   reflected.minFilter=rough?T.LinearMipmapLinearFilter:T.LinearFilter;
  }
  // No sampling our own render target during the oblique pass.
  plane.position.y=level;plane.updateMatrixWorld();
  plane.getReflectionCamera(cam).layers.enable(walkerLayer);
  plane.onBeforeRender(r,scene,cam,g,mat,bucket);
  u.probe.value.copy(mat.uniforms.textureMatrix!.value);
  u.pavement.value=plane.getRenderTarget().texture;
  u.sheen.value=1;
 }
 return {view,dispose(){plane.dispose();g.dispose()}};
}
