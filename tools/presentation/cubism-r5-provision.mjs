// Verifies already acquired local files and never downloads, writes, or stages the SDK.
import {createHash} from "node:crypto";
import {lstat,readFile,readdir} from "node:fs/promises";
import {join,normalize,posix,resolve} from "node:path";
import {pathToFileURL} from "node:url";

export const CUBISM_R5=Object.freeze({
  archive:"67064a7fb1812cf502f5c4a03bfe12cc638c75a621bb4acf06bb28763df06ba0",
  core:"8741f739779b5d5210872bd3d7d99f0f1e56e6c87409e7d26d6bb4b80aa1ef47",
  framework:"eaa758cbdcca15b90bd7304612c02275c540fa3511a13a8b957d311c8fffc740",
  shaders:"2e6d25818a2714594699fefa7162989cd072c221d854d8384095da007b135c17",
});
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
function assertHash(bytes,expected,label){
  if(sha(bytes)!==expected)throw Error("官方 Cubism Web 5-r.5 校验不匹配："+label);
}
async function regular(base,relative,limit){
  let file=base;
  for(const [i,segment] of relative.split("/").entries()){
    file=join(file,segment);
    const state=await lstat(file);
    if(state.isSymbolicLink()||i===relative.split("/").length-1&&(!state.isFile()||state.size>limit))
      throw Error("官方 SDK 仅接受私有目录中的普通文件："+relative);
  }
  return readFile(file);
}
async function tree(base,selection,pattern,max){
  const map=new Map();
  const visit=async (dir="",depth=0)=>{
    if(depth>9)throw Error("官方 SDK 目录深度超出限制");
    const path=posix.join(selection,dir);
    const children=await readdir(join(base,path),{withFileTypes:true});
    for(const child of children) {
      if(child.isSymbolicLink())throw Error("官方 SDK 目录不得包含符号链接");
      if(child.isDirectory()){await visit(posix.join(dir,child.name),depth+1);continue;}
      if(!child.isFile()||!pattern.test(child.name))continue;
      const leaf=posix.join(dir,child.name);
      if(map.size>=max)throw Error("官方 SDK 文件数与固定版本不符");
      map.set(leaf,await regular(base,posix.join(selection,leaf),2_000_000));
    }
  };
  await visit();
  return map;
}
const inventory=map=>Buffer.from([...map.keys()].sort().map(k=>k+"\u0000"+sha(map.get(k))+"\n").join(""));
export async function prepareCubismR5(localRoot,archive){
  if(!localRoot||!archive)throw Error("未配置私有 Cubism Web 5-r.5；不影响普通 GLB 或静态预览");
  const root=resolve(localRoot), zip=resolve(archive);
  try{
    if(!(await lstat(root)).isDirectory())throw Error("官方 SDK 根路径应是实际解包目录");
    const zipMetadata=await lstat(zip);
    if(!zipMetadata.isFile()||zipMetadata.size!==20_708_681)throw Error("官方 SDK ZIP 大小或类型不匹配");
    assertHash(await readFile(zip),CUBISM_R5.archive,"ZIP");
    const core=await regular(root,"Core/live2dcubismcore.min.js",1_000_000);
    assertHash(core,CUBISM_R5.core,"Core");
    const source=await tree(root,"Framework/src",/\.ts$/,59);
    const shaders=await tree(root,"Framework/Shaders/WebGL",/\.(vert|frag)$/,13);
    if(source.size!==59||shaders.size!==13)throw Error("官方 SDK 文件数不匹配");
    assertHash(inventory(source),CUBISM_R5.framework,"Framework");
    assertHash(inventory(shaders),CUBISM_R5.shaders,"WebGL Shaders");
    return {core,shaders,plugin:{
      name:"locally-verified-cubism-web-r5",
      setup(build){
        const namespace="private-cubism-r5";
        const check=(path)=>{
          const file=normalize(path).replaceAll("\\","/");
          return file.startsWith("../")||!source.has(file)?null:file;
        };
        const file=path=>check(path)??check(path+".ts");
        build.onResolve({filter:/^@local-cubism\//},args=>{
          const path=file(args.path.slice("@local-cubism/".length));
          if(!path)return {errors:[{text:"未登记的官方 Cubism R5 构建入口"}]};
          return {path,namespace};
        });
        build.onResolve({filter:/.*/,namespace},args=>{
          const path=args.path.startsWith(".")&&file(posix.join(posix.dirname(args.importer),args.path));
          if(!path)return {errors:[{text:"官方 Cubism R5 不允许未固定的源码依赖"}]};
          return {path,namespace};
        });
        build.onLoad({filter:/.*/,namespace},args=>({contents:source.get(args.path),loader:"ts"}));
      }
    }};
  }catch(error){
    if(error?.code==="ENOENT")throw Error("私有官方 Cubism Web 5-r.5 文件不齐。用已授权的官方压缩包在仓库外解包。");
    throw error;
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  await prepareCubismR5(process.argv[2],process.argv[3]);
  console.log("Cubism Web 5-r.5 approved local inputs match lock; no SDK files were staged.");
}
