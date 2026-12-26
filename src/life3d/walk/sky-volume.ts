import {Data3DTexture,LinearFilter,RedFormat,Vector4} from "three";
import {desktopBridge} from "../../adapters/desktop-client.ts";
import {selectedTracing} from "../quality.ts";

// The volume is a world-space cache, not tied to a camera, a clock or a save.
// Sample positions lie at texel centres (0.25 m spacing), X/Z/height order.
export class SkyVolume {
  private data=new Uint8Array(64*64*16);
  private texture=new Data3DTexture(this.data,64,64,16);
  private tile=new Vector4(0,0,0,0);
  readonly uniforms={skyField:{value:this.texture},skyTile:{value:this.tile}};
  private pending=false;
  private dead=false;
  private failed=false;
  private backend:"CPU"|"CUDA"|undefined;
  private generation=0;
  constructor(){
    this.texture.format=RedFormat;
    this.texture.magFilter=this.texture.minFilter=LinearFilter;
    this.texture.needsUpdate=true;
  }
  sample(canvas:HTMLCanvasElement,x:number,y:number,z:number){
    if(!this.update(x,y,z)){
      if(!canvas.dataset.tracing)return;
      delete canvas.dataset.tracing;
    }else{
      const state=this.failed?"unavailable":this.backend??"pending";
      if(canvas.dataset.tracing===state)return;
      canvas.dataset.tracing=state;
    }
    canvas.dispatchEvent(new Event("town-light"));
  }
  private update(x:number,y:number,z:number){
    if(!selectedTracing()){
      if(this.tile.w||this.pending||this.failed){
        this.generation++;this.pending=false;this.failed=false;this.tile.w=0;this.backend=undefined;
      }
      return false;
    }
    if(this.failed)return true;
    const t=this.tile;
    const distance=Math.max(Math.abs(t.x-x),Math.abs(t.z-z));
    if(t.w&&distance<=4&&Math.abs(t.y-y)<=1)return true;
    if(distance>7||Math.abs(t.y-y)>1.5){t.w=0;this.backend=undefined;}
    if(this.pending)return true;
    const trace=desktopBridge()?.townLight;
    if(!trace){this.failed=true;return true;}
    const generation=++this.generation;
    const cx=Math.round(x/4)*4,cy=Math.round(y),cz=Math.round(z/4)*4;
    this.pending=true;
    void trace(cx,cy,cz).catch(()=>null).then(result=>{
      if(this.dead||this.generation!==generation)return;
      this.pending=false;
      // The previous scene may still be draining its last request.
      if(result?.backend==="busy")return;
      if(!result||result.values.length!==this.data.length){
        this.failed=true;t.w=0;return;
      }
      this.data.set(result.values);
      this.texture.needsUpdate=true;
      t.set(cx,cy,cz,1);
      this.backend=result.backend;
    });
    return true;
  }
  dispose(){this.dead=true;this.texture.dispose();}
}
