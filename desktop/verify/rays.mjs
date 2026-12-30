// Offline inspection before native denoising. The player shares textures
// instead of reading pixels back. Use gpu-rays.mjs for that path.
// A fallback, short read or empty light plane must fail this check.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {Color,DataUtils,PerspectiveCamera,Vector3} from 'three';
import {createRayHost} from '../host-rays.cjs';
import {cameraPacket} from '../../src/life3d/walk/hardware-light.ts';
import {houseSwitch} from '../../src/life3d/walk/house-light.ts';

const {values}=parseArgs({options:{directory:{type:'string',default:'desktop/.stage'}}});
const host=createRayHost(resolve(values.directory));
const views=[
 ['campus',[56,1.68,-47.9],[56,4.1,-85]],
 ['housing',[-269,1.64,-156.8],[-275,2.1,-163]],
 ['mill',[-657.125,1.504,51.294],[-656.918,1.158,54.53]],
];
const width=320,height=180,area=width*height;
const col=(r,g,b)=>({value:new Color(r,g,b)});
const sky={...houseSwitch(),dusk:{value:0},wet:{value:0},horizon:col(.53,.66,.8),zenith:col(.19,.38,.78)};
const source={skyUpper:col(.48,.61,.85),skyLower:col(.31,.28,.244),beam:col(2.43,2.14,1.81)};
const sun=new Vector3(.481,.743,.469).normalize();

function describe(buffer){
 const bytes=new DataView(buffer.buffer,buffer.byteOffset+1,buffer.byteLength-1);
 const plane=4*area;
 let energy=0,gloss=0,depths=0,sunlit=0;
 for(let i=0;i<area;i++){
  const z=DataUtils.fromHalfFloat(bytes.getUint16(2*plane+4*i,true));
  const v=DataUtils.fromHalfFloat(bytes.getUint16(2*plane+4*i+2,true));
  assert.ok(Number.isFinite(z)&&z>=0&&z<=740.5&&Number.isFinite(v)&&v>=-4&&v<=740.5);
  if(z>0)depths++;
  if(v<0&&(v>=-2||v<=-3))sunlit++;
  if(bytes.getUint32(4*i,true)&0xffffff)energy++;
  if(bytes.getUint32(plane+4*i,true)&0xffffff)gloss++;
 }
 assert.ok(depths>area/4&&sunlit>0&&energy>area/8&&gloss>0,'incomplete radiance or depth');
 return {depths,energy,gloss,opaque:sunlit};
}

function lightChange(a,b){
 let error=0;
 for(let k=1;k<4*area;k+=4){
  for(let c=0;c<3;c++)error+=Math.abs(a[k+c]-b[k+c]);
 }
 return error/(3*area);
}

try{
 for(const [areaName,from,to] of views){
  const cam=new PerspectiveCamera(48,width/height,.045,740);
  cam.position.fromArray(from);cam.lookAt(...to);cam.updateMatrixWorld();
  const view=cameraPacket(width,height,cam,sky,sun,source);
  const step=async (packet,expected)=>{
   const result=await host.trace(areaName,packet);
   assert.ok(result instanceof Uint8Array,'No hardware result for '+areaName);
   assert.equal(result.length,12*area+1);
   assert.equal(result[0],expected,'unexpected accumulation count');
   return result;
  };
  const first=await step(view,1);
  const again=await step(view,2);
  const stats=describe(again);
  const slight=view.with(4,view[4]+.00016);
  const carried=await step(slight,1);
  assert.notDeepEqual(again.subarray(1,4*area+1),carried.subarray(1,4*area+1));
  const moved=await step(view.with(4,view[4]+.84),1);
  assert.notDeepEqual(first.subarray(8*area+1),moved.subarray(8*area+1));
  const reset=await step(view,1);
  assert.deepEqual(first.subarray(8*area+1,8*area+3),reset.subarray(8*area+1,8*area+3));
  const lamps=await step(view.with(23,1).with(24,.03).with(25,.03).with(26,.02),1);
  assert.notDeepEqual(first.subarray(1,4*area+1),lamps.subarray(1,4*area+1));
  const cleared=await step(slight,1);
  const continuous=lightChange(again,carried),cut=lightChange(again,cleared);
  assert.ok(continuous<cut*.78,'a small movement should reuse only compatible hits');
  console.log(areaName,{...stats,continuous,cut});
 }
}finally{host.stop();}
