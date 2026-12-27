import {execFileSync} from "node:child_process";
import {existsSync} from "node:fs";
import {readFile,readdir,lstat} from "node:fs/promises";
import {createRequire} from "node:module";
import {pathToFileURL} from "node:url";
import {basename,dirname,join,relative} from "node:path";
import {largeJob,packageReserve,root,temporary,workspaces} from "./storage.mjs";
import {publish,readSlots} from "./windows-slots.mjs";
import unzipper from "unzipper";
import {checkClientAssets,checkArchiveEntries} from "./verify/assets.mjs";

const require=createRequire(import.meta.url);
const desktop=join(root,"desktop");
export async function verify(candidate){
  const unpacked=join(candidate,"win-unpacked"),exe=join(unpacked,"少女计划.exe");
  const resources=join(unpacked,"resources"),assets=join(resources,"game-assets");
  for(const path of [exe,join(resources,"app.asar"),join(resources,"TownLight.exe")]){
    const file=await lstat(path);
    if(!file.isFile()||!file.size)throw Error("Missing Windows component: "+path);
  }
  const manifest=JSON.parse(await readFile(join(assets,"manifest.json"),"utf8"));
  const parity=await checkClientAssets(assets,manifest);
  if(!parity.matching)throw Error("Invalid game asset inventory: "+JSON.stringify(parity));
  // Test the actual archive using the packer's own 7-Zip, without extracting a second tree.
  const zips=(await readdir(candidate)).filter(n=>/\.zip$/i.test(n));
  if(zips.length!==1||zips[0]!=="Shoujo-Unpacked-"+require("../package.json").version+"-x64.zip")throw Error("Expected one current Windows ZIP");
  const zip=join(candidate,zips[0]);
  const {getPath7za}=require("app-builder-lib/out/toolsets/7zip");
  execFileSync(await getPath7za(),["t",zip],{windowsHide:true});
  await checkArchiveEntries(unpacked,(await unzipper.Open.file(zip)).files);
  const {launch,normalExit,requireCleanExit}=await import("./verify/process.mjs");
  await using profile=await temporary("package-test-");
  const app=await launch("electron",{exe,nativeViewport:true},profile.path);
  try{
    await app.page.locator("#town-start:enabled").waitFor({timeout:30000});
    await app.page.locator(".entry-sheet").waitFor({state:"attached"});
    requireCleanExit(await normalExit(app));
  }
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
  await publish(release,candidate);
  console.log("已验证完整资源、ZIP 同版、隔离标题窗口与正常退出："+release);
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
  await pack().catch(e=>{console.error(e.message);process.exitCode=1;});
