// Each listed job is sequential and has its own fresh game process and profile.
// The one exception by design is the restart job relaunching its OWN profile.
const io=["native-files","title-recovery","model","model-persistence"];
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

// A routine local run opens one Windows client. The archived comparator
// is opt-in only for the old diagnostic command, never a release criterion.
export function clientRun(values){
  const only=values.only??(values.mode==="full"?"gpu":"functional");
  const compare=only==="perf"&&!!values.html;
  if((values.html||values.browser)&&!compare)throw Error("HTML requires the historical --only perf --html diagnostic");
  const scope=values["functional-scope"]??(!values.only&&only==="functional"?"interaction":undefined);
  return {only,scope,compare};
}

// Only these two presets carry acceptance meaning. Keep ad-hoc/diagnostic
// invocations distinct even when they happen to run on the same PC.
export function acceptancePlan(only,mode,graphics,values,soak){
  const cloud=only==="cloud",gpu=only==="gpu";
  if(cloud||gpu){
    for(const option of ["functional-scope","seconds","pairs","soak-seconds","quality","pacing","width","height"])
      if(values[option]!=null)throw Error("Acceptance presets do not allow --"+option);
    if(cloud&&mode!=="smoke")throw Error("Cloud does not measure performance or endurance");
    if(gpu&&graphics!=="hardware")throw Error("GPU acceptance requires hardware");
  }
  if(values.pacing!=null&&(only!=="perf"||graphics!=="hardware"||!["display","uncapped"].includes(values.pacing)))
    throw Error("--pacing display|uncapped is limited to --only perf on hardware");
  const jobs=only==="perf"?[]:gpu?["interaction",...(soak?["endurance"]:[])]:functionalPlan(values["functional-scope"]??"all",soak);
  return {lane:cloud?"cloud-functional":gpu?"hardware-"+mode:"diagnostic",jobs,
    perf:gpu||only==="perf"||only==="both",dpi:gpu};
}
