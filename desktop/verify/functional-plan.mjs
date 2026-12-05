// Each listed job is sequential and has its own fresh game process and profile.
// The one exception by design is the restart job relaunching its OWN profile.
const io=["native-files","model","model-persistence"];
const cases=["interaction",...io,"restart","endurance","assets"];
export const nativeOnlyJob=role=>io.includes(role);
export function functionalPlan(scope="all",soakSeconds=0){
  if(scope!=="all"&&scope!=="native-io"&&!cases.includes(scope))throw Error("Unknown --functional-scope: "+scope);
  if(!Number.isInteger(soakSeconds)||soakSeconds<0)throw Error("Invalid soak duration");
  if(scope==="endurance"&&!soakSeconds)throw Error("Set --soak-seconds > 0 or use --mode full for endurance");
  return (scope==="all"?cases:scope==="native-io"?io:[scope]).filter(name=>name!=="endurance"||soakSeconds>0);
}
export async function runFunctionalJobs(names,runOne,onError){
  for(const name of names)try{await runOne(name);}catch(error){await onError(name,error);}
}
