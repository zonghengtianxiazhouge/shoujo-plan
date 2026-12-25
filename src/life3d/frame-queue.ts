// Keep a short queue instead of filling the driver until it has to stall
// the JS thread. Never wait on a fence; input and the world clock keep running.
const depth=3;
export class FrameQueue {
  private pending:WebGLSync[]=[];
  private gl:WebGL2RenderingContext;
  constructor(gl:WebGL2RenderingContext){this.gl=gl;}
  available(){
    if(this.pending.length<depth)return true;
    const gl=this.gl,oldest=this.pending[0]!;
    if(gl.clientWaitSync(oldest,0,0)===gl.TIMEOUT_EXPIRED)return false;
    gl.deleteSync(oldest);this.pending.shift();
    return true;
  }
  submitted(){
    if(this.pending.length>=depth)return;
    const gl=this.gl,done=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
    if(done){this.pending.push(done);gl.flush();}
  }
  clear(){
    for(const sync of this.pending)this.gl.deleteSync(sync);
    this.pending.length=0;
  }
}
