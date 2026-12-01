import {siftOnly} from "./sift.ts";
import {verify} from "./lab.ts";
import {lean,leanVerified} from "./lean.ts";
const viv=await verify(),light=leanVerified();
if(JSON.stringify(viv.outcomes)!==JSON.stringify(light.outcomes)||JSON.stringify(viv.control)!==JSON.stringify(light.control)||JSON.stringify(viv.unprepared)!==JSON.stringify(light.unprepared))throw Error("branch parity");
const durations={viv:[] as number[],lean:[] as number[],p2Only:[] as number[]};
for(let i=0;i<5;i++){
  const results=await verify();durations.viv.push(results.directMs);
  let t=performance.now(); lean();durations.lean.push(performance.now()-t);
  t=performance.now();lean({enableStory:false});durations.p2Only.push(performance.now()-t);
}
console.log(JSON.stringify({viv,light,siftOnly:await siftOnly(),durations},null,2));
