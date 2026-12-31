// Invoked from desktop/ with app files in an ASAR, separately-addressable immutable game content outside it.
const {devDependencies}=require("./package.json");
const job=process.env.SHOUJO_WIN_JOB;
if(job&&!/^build-[a-zA-Z0-9]{6}$/.test(job))throw Error("Invalid Windows job");
const stage=job?".scratch/"+job+"/stage":".stage";
// Both directories belong to this build. Move the finished asset tree
// once before ZIP creation, rather than copying it to another scratch tree.
async function installAssets({appOutDir}){
  const {join,relative}=require("node:path");
  const {rename}=require("node:fs/promises");
  const {directoryGuard}=await import("./storage.mjs");
  const work=join(__dirname,".scratch",job);
  const output=join(work,"candidate","win-unpacked");
  if(relative(output,appOutDir))throw Error("Unexpected Windows output: "+appOutDir);
  const source=join(work,"stage","game-assets"),resources=join(output,"resources");
  await directoryGuard(source);
  await directoryGuard(resources);
  await rename(source,join(resources,"game-assets"));
}
module.exports={appId:"org.shoujoplan.desktop",productName:"少女计划",electronVersion:devDependencies.electron,
  directories:{app:stage+"/app",output:job?".scratch/"+job+"/candidate":"release"},asar:true,npmRebuild:false,
  files:["**/*"],extraResources:(job?["TownLight.exe"]:["game-assets","TownLight.exe"]).map(to=>({from:stage+"/"+to,to})),
  ...(job?{afterPack:installAssets}:{}),
  compression:"normal",forceCodeSigning:false,electronFuses:{runAsNode:false,enableNodeOptionsEnvironmentVariable:false,
    enableNodeCliInspectArguments:false,grantFileProtocolExtraPrivileges:false,
    onlyLoadAppFromAsar:true,enableEmbeddedAsarIntegrityValidation:true},
  // Archive the complete win-unpacked app.
  win:{target:[{target:"zip",arch:["x64"]}],
    artifactName:"Shoujo-Unpacked-${version}-${arch}.${ext}",icon:stage+"/icon.png",signExecutable:false}};
