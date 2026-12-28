import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";

const semantic = [
  /^src\/(?:core|life|story|divine|storage|content|interaction|model)\//,
  /^src\/app\/(?:.*session|mio-connection|model-.*)\.ts$/,
  /^src\/adapters\/(?:.*-runner|offline-simulation|first-meeting|divine-.*|provider-api)\.ts$/,
  /^src\/player\/(?:mio|narrator|runtime|town-entry|model-entry)\.ts$/,
  /^tools\/(?:(?:life|story|town|p1|p4)-experiment|simulate|town-replay|current-opening|town-acceptance|p4-review)\.ts$/,
  /^(?:tests\/fixtures\/first-meeting\.ts|tools\/p5-joint\.mjs|tools\/ci-evidence\.ts)$/,
];

// For a proven diff only. Missing base or failed diff stays conservative in ci.yml.
export function simulationLevel(paths,event,draft) {
  const code=paths.filter(name=>name&&!name.startsWith("docs/")&&!name.endsWith(".md")&&name!==".gitignore");
  if(!code.length)return "docs";
  if(event==="push")return "tests";
  if(draft)return "draft";
  return code.some(name=>semantic.some(pattern=>pattern.test(name)))?"full":"tests";
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const paths=readFileSync(process.argv[2],"utf8").split("\0");
  console.log(simulationLevel(paths,process.env.GITHUB_EVENT_NAME,process.env.DRAFT==="true"));
}
