import {execFileSync} from "node:child_process";
import {existsSync} from "node:fs";
import {readFile,readdir,stat} from "node:fs/promises";
import {createRequire} from "node:module";
import {pathToFileURL} from "node:url";
import {basename,dirname,join,relative} from "node:path";
import {largeJob,packageReserve,root,temporary,workspaces} from "./storage.mjs";
import {publish,readSlots} from "./windows-slots.mjs";
import {validateManifest} from "./host-assets.cjs";

const require=createRequire(import.meta.url);
const desktop=join(root,"desktop");
export async function verify(candidate){
  const unpacked=join(candidate,"win-unpacked"),exe=join(unpacked,"少女计划.exe");
  const resources=join(unpacked,"resources"),assets=join(resources,"game-assets");
  for(const path of [exe,join(resources,"app.asar"),join(resources,"TownLight.exe")]){
    const file=await stat(path);
    if(!file.isFile()||!file.size)throw Error("Missing Windows component: "+path);
  }
  const manifest=validateManifest(JSON.parse(await readFile(join(assets,"manifest.json"),"utf8")));
  if(!manifest.has("life3d/mio.glb"))throw Error("Incomplete game asset inventory");
  for(const [name,{size}] of manifest){
    if((await stat(join(assets,name))).size!==size)throw Error("Incomplete packaged asset: "+name);
  }
  // Test the actual archive using the packer's own 7-Zip, without extracting a second tree.
  const zips=(await readdir(candidate)).filter(n=>n.endsWith(".zip"));
  if(zips.length!==1)throw Error("Expected one Windows ZIP");
  const {getPath7za}=require("app-builder-lib/out/toolsets/7zip");
  execFileSync(await getPath7za(),["t",join(candidate,zips[0])],{windowsHide:true});
  const {launch}=await import("./verify/process.mjs");
  await using profile=await temporary("package-test-");
  const app=await launch("electron",{exe,nativeViewport:true},profile.path);
  try{await app.page.locator("#town-start:enabled").waitFor({timeout:30000});}
  finally{await app.close();}
}

async function pack(){
  const args=process.argv.slice(2);
  if(args.join(" ")!=="--win zip --x64 --publish never")throw Error("Use npm run desktop:win without output overrides");
  const paths=workspaces();
  await using lock=await largeJob(packageReserve,paths);
  const main=!relative(paths[0],root);
  const development=main||process.env.SHOUJO_DEVELOPMENT_BUILD==="1";
  const release=join(development?paths[0]:root,"desktop","release");
  if(!main){
    const allowed=["青庭-临时开发","青庭-Dot审核"].map(name=>join(dirname(paths[0]),name));
    if(!allowed.some(p=>!relative(p,root)))throw Error("请复用固定临时开发或 Dot 审核工作区");
    if(!development&&paths.slice(1).some(p=>relative(p,root)&&existsSync(join(p,"desktop/release/win-unpacked"))))
      throw Error("对照包槽位已占用；请先核对原构建");
  }
  await readSlots(release,{preflight:true});
  await using job=await temporary("build-");
  const options={cwd:desktop,windowsHide:true,stdio:"inherit",env:{...process.env,SHOUJO_WIN_JOB:basename(job.path)}};
  execFileSync(process.execPath,["stage.mjs"],options);
  execFileSync(process.execPath,[require.resolve("electron-builder/cli.js"),"--config","builder.cjs",...args],options);
  const candidate=join(job.path,"candidate");
  await verify(candidate);
  await publish(release,candidate,development);
  console.log("已验证资源、ZIP 和独立标题窗口："+release);
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
  await pack().catch(e=>{console.error(e.message);process.exitCode=1;});
