import type { TaskRequest } from "../../src/model/tasks.ts";

// Stop on a real outgoing request. The test drives a lifecycle event (pause,
// close, stale action...) before returning the answer to the real runner.
export function heldResponse<Result>() {
  let entered!:(req:TaskRequest)=>void, release!:(result:Result)=>void;
  const ready=new Promise<TaskRequest>(r=>{entered=r;});
  const reply=new Promise<Result>(r=>{release=r;});
  return {
    respond(req:TaskRequest){entered(req);return reply;},
    reached(task:Promise<unknown>){
      return Promise.race([ready,task.then(()=>{throw Error("本轮没有到达待答请求");})]);
    },
    answer(result:Result){release(result);}
  };
}
