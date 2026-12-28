import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";

const semantic = [
  /^src\/(?:core|life|story|divine|storage|content|interaction|model)\//,
  /^src\/app\/(?:.*session|model-(?!policy\.ts$|meter\.ts$).*)\.ts$/,
  /^src\/adapters\/(?:.*-runner|offline-simulation|first-meeting|divine-.*)\.ts$/,
  /^src\/player\/(?:mio|runtime|town-entry)\.ts$/,
  /^tools\/(?:(?:life|story|town|p1)-experiment|simulate|town-replay|current-opening|town-acceptance)\.ts$/,
  /^(?:tests\/fixtures\/first-meeting\.ts|tools\/p5-joint\.mjs|tools\/ci-evidence\.ts)$/,
];

// Only these surfaces can use the dependency selector on a ready PR.
// Combined changes take the highest scope. The selector widens unknown readers.
const focused = [
  /^(?:src\/(?:player|life3d)|assets\/life3d|(?:tests\/)?research)\//,
  /^src\/app\/(?:mio-connection|model-policy|model-meter)\.ts$/,
  /^src\/adapters\/(?:provider-api|model-profile|model-finish-status|model-trace-boundary)\.ts$/,
  /^tests\/(?:[^/]+\.test\.ts|fixtures\/.+\.ts)$/,
  /^tools\/player-theme\.mjs$/,
];

// For a proven diff only. Missing base or failed diff stays conservative in ci.yml.
export function simulationLevel(paths,event,draft) {
  const code=paths.filter(name=>name&&!name.startsWith("docs/")&&!name.endsWith(".md")&&name!==".gitignore");
  if(!code.length)return "docs";
  if(event==="push")return "tests";
  if(draft)return "draft";
  if(code.some(name=>semantic.some(pattern=>pattern.test(name))))return "full";
  return code.every(name=>focused.some(pattern=>pattern.test(name)))?"focused":"tests";
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const paths=readFileSync(process.argv[2],"utf8").split("\0");
  console.log(simulationLevel(paths,process.env.GITHUB_EVENT_NAME,process.env.DRAFT==="true"));
}
