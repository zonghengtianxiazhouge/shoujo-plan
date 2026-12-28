// Shared by local work, drafts and eligible ready PRs. Deletions, configuration
// changes and code with no known reader widen the selection to all formal tests.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { posix as path, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const formal = /^tests\/[^/]+\.test\.ts$/;
const docs = /^(?:docs\/|\.gitignore$)|\.md$/;
const research = /^(?:tests\/)?research\//;
const code = /\.(?:[cm]?[jt]s|tsx|jsx)$/;
const families = [
  // Shaders, worker entry points and asset names may be chosen at runtime.
  { change:/^(?:src|tools|assets)\/life3d\//, reader:/^(?:src|tools|assets)\/life3d\// },
  { change:/^src\/.*\.css$|^src\/player\/.*\.(?:woff2|png|jpg|svg|html)$|^tools\/player-theme\.mjs$/,
    reader:/^src\/player\/|^tools\/(?:player-|frontend-browser)/ },
  { change:/^desktop\/(?!package(?:-lock)?\.json$)/,
    reader:/^desktop\/|^src\/(?:adapters|storage|player|life3d|model)\// }
];

function imports(name,read,present) {
  if (!code.test(name)) return [];
  const source=read(name), info=ts.preProcessFile(source,true,true);
  const linked=[...info.importedFiles,...info.referencedFiles].map(item=>item.fileName);
  // Include literal runtime assets both in tests and in their helper modules.
  for (const match of source.matchAll(/\bnew\s+URL\(\s*["'](\.[^"']+)["']\s*,\s*import\.meta\.url\s*\)/g))
    linked.push(match[1]);
  const deps=[];
  for (const relative of linked) {
    if (!relative.startsWith(".")) continue;
    const base=path.join(path.dirname(name),relative);
    const dep=[base,base.replace(/\.m?js$/,".ts"),base+".ts",base+".mjs",path.join(base,"index.ts")].find(present);
    if(dep) deps.push(dep);
  }
  return deps;
}

export function planDraftTests(root,changedPaths,trackedPaths) {
  const tracked=new Set(trackedPaths);
  const present=name=>tracked.has(name)&&existsSync(resolve(root,name));
  const all=trackedPaths.filter(name=>formal.test(name)&&present(name)).sort();
  if(!all.length) throw Error("No tracked formal tests");
  const fallback={mode:"fallback",tests:all};
  if(changedPaths===null)return fallback;
  const changes=new Set(changedPaths.filter(name=>name&&!docs.test(name)&&!research.test(name)));
  if(!changes.size)return {mode:"none",tests:[]};
  for(const name of changes)if(!present(name)||!(/^(?:src|tools|tests)\//.test(name)&&code.test(name)||
    families.some(f=>f.change.test(name))))return fallback;

  const readers=new Map(),read=name=>readFileSync(resolve(root,name),"utf8");
  const discover=name=>{
    if(readers.has(name))return;
    readers.set(name,new Set());
    for(const dependency of imports(name,read,present)){
      discover(dependency);
      readers.get(dependency).add(name);
    }
  };
  all.forEach(discover);
  const affected=new Set();
  for(const name of changes){
    if(readers.has(name))affected.add(name);
    const family=families.find(item=>item.change.test(name));
    if(!family){
      if(!readers.has(name))return fallback;
      continue;
    }
    const entryPoints=[...readers.keys()].filter(file=>family.reader.test(file));
    if(!entryPoints.length)return fallback;
    entryPoints.forEach(file=>affected.add(file));
  }
  // Keep disabled-task and transport checks together across the connection boundary.
  const connection=/^src\/(?:app\/(?:mio-connection|model-policy|model-meter)|adapters\/(?:provider-api|model-.*)|player\/model-entry)\.ts$/;
  if([...changes].some(name=>connection.test(name)))
    for(const test of all)if(/^tests\/(?:model-.*|provider-api|mind-transport)\.test\.ts$/.test(test))affected.add(test);
  // Set iteration visits newly added transitive readers exactly once, even
  // when the source graph contains cycles.
  for(const file of affected)for(const reader of readers.get(file))affected.add(reader);
  const tests=all.filter(name=>affected.has(name));
  return tests.length?{mode:"focused",tests}:fallback;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const paths=text=>text.split("\0").filter(Boolean);
  const [input,option,...extra]=process.argv.slice(2);
  if(!input||extra.length||option!==undefined&&option!=="--list")
    throw Error("Expected --local or a NUL-separated changed-path file, then optional --list");
  const git=(...args)=>paths(execFileSync("git",args,{encoding:"utf8",maxBuffer:16*1024*1024}));
  const tracked=git("ls-files","-z");
  let changed;
  if(input==="--local"){
    const untracked=git("ls-files","--others","--exclude-standard","-z");
    tracked.push(...untracked);
    // Diff each layer separately: restoring a file in the worktree does not unstage it.
    const diff=(...refs)=>git("diff","--no-renames","--name-only","-z",...refs,"--");
    const staged=diff("--cached");
    const working=new Set([...diff(),...untracked]);
    const split=staged.filter(name=>working.has(name));
    if(split.length)console.warn("同一文件有两版：只测工作区，未验证暂存版本。",...split);
    const base=spawnSync("git",["merge-base","origin/main","HEAD"],{encoding:"utf8"});
    if(base.error)throw base.error;
    if(base.status!==0){
      console.warn("No merge base with origin/main; running all formal tests.",base.stderr.trim());
      changed=null;
    }else{
      changed=[...diff(base.stdout.trim(),"HEAD"),...staged,...working];
    }
  }else changed=paths(readFileSync(input,"utf8"));
  const {mode,tests}=planDraftTests(process.cwd(),changed,tracked);
  console.log("Formal regression:",mode,tests.length,...tests);
  if(tests.length&&option!=="--list"){
    const result=spawnSync(process.execPath,["--test",...tests],{stdio:"inherit"});
    if(result.error)throw result.error;
    process.exitCode=result.status??1;
  }
}
