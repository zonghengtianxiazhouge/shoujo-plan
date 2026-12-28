// Jobs own separate profiles; a restart or persistence job may reopen its
// own profile but every launched host must finish cleanly.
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

export function cleanGameExit(exit){
  return exit?.forced===false&&exit.killed===false&&exit.nodeExitCode===0&&
    exit.nodeSignal===null&&!exit.treeKill;
}

// Register at spawn, not at successful attachment. An expected renderer
// fault (missing WebGL/asset) never excuses a failed host shutdown.
export function watchExits(report,role){
  return pid=>{
    const window={role,pid,status:"pending"};
    (report.exits??=[]).push(window);
    return exit=>{
      window.exit=exit;
      window.status=cleanGameExit(exit)?"clean":"failed";
    };
  };
}
export function finishChecks(report){
  for(const [index,window] of (report.exits??[]).entries()){
    if(window.status!=="clean")report.failures.push(window.role+"-window-"+(index+1)+"-exit-"+window.status);
  }
  return report.failures.length?"failed":"completed";
}

// A routine local run opens a single Windows client.
export function clientRun(values){
  const only=values.only??(values.mode==="full"?"gpu":"functional");
  const scope=values["functional-scope"]??(!values.only&&only==="functional"?"interaction":undefined);
  return {only,scope};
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
