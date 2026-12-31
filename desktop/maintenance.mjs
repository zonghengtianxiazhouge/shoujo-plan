import {join,relative} from "node:path";
import unzipper from "unzipper";
import {largeJob,root,workspaces,checkSpace} from "./storage.mjs";
import {clearStage,clearComparison,retireArchive} from "./windows-slots.mjs";
import {checkArchiveEntries} from "./verify/assets.mjs";

// No wildcard cleanup or caller-supplied target paths. Operate on one
// explicitly selected registered slot of this checkout under the build lock.
const [action,...extra]=process.argv.slice(2);
if(extra.length||!["--zip","--stage","--comparison","--shared"].includes(action))
  throw Error("Select one action: --zip, --stage, --comparison or --shared");
const roots=workspaces(),desktop=join(root,"desktop"),release=join(desktop,"release");
if(action==="--comparison"&&!relative(roots[0],root))throw Error("Cannot retire the main game");
await using lock=action==="--shared"?null:await largeJob(0,roots);
if(action==="--shared"){
  const {shareModels}=await import("./share-models.mjs");
  console.log("Shared model bytes saved:",await shareModels());
}else if(action==="--stage")await clearStage(desktop);
else if(action==="--comparison")await clearComparison(release);
else {
  const saved=await retireArchive(release,async(folder,zip)=>{
    await checkArchiveEntries(folder,(await unzipper.Open.file(zip)).files);
  });
  console.log("Retired verified ZIP bytes:",saved);
}
checkSpace(0,roots);
