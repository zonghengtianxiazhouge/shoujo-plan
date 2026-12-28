import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

// Browser inspection stays separate from the headless simulation job.
const edge = [process.env["ProgramFiles(x86)"], process.env.ProgramFiles, process.env.LOCALAPPDATA]
  .filter(Boolean).map(base => join(base,"Microsoft","Edge","Application","msedge.exe")).find(existsSync);
const browser = process.env.BROWSER_EXECUTABLE || edge;
if (!browser) throw Error("未找到 Edge。请把 BROWSER_EXECUTABLE 指向已安装的 Chromium 浏览器。");
for (const suite of ["page-host","ui-glass","first-powers-panel","first-powers-world","archive-two-tabs",
  "player-copy","town-cache-concurrency"]) {
  const file = "tools/"+suite+"-browser.mjs";
  console.log(file);
  execFileSync(process.execPath,[file],{stdio:"inherit",env:{...process.env,BROWSER_EXECUTABLE:browser}});
}
