// Draft PRs select tests from the changed paths and their reverse import graph.
// Final acceptance is intentionally independent of this optimization.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const renderTest = /^(?:cast-|contact-kernel\.|desktop-renderer\.|draw-stream\.|horizon-cull\.|life3d|light-cadence\.|observation-camera\.|paint-layout\.|pose-sampling\.|rig-tracks\.|road-weather\.|school-runs\.|shadow-cover\.|shopglass\.|static-lots\.|static-town\.|street-sun\.|town-(?:hands|lamp-grid|normals|quality|seats|sight|worker)\.|tree-line\.|window-cover\.)/;
const uiTest = /^(?:player-|model-|offline-|aoniwa-player\.|observation(?:-|\.)|desktop-renderer\.|presentation-)/;
const uiPath = /^(?:src\/.*\.css$|src\/player\/.*\.(?:woff2|png|jpg|svg)$|tools\/player-theme\.mjs$)/;
const nativePath = /^desktop\/(?!package(?:-lock)?\.json$)/;
const nativeTest = /^(?:desktop-renderer\.|storage\.|model-|provider-api\.|player-|life3d-startup\.)/;
const renderPath = /^(?:src\/life3d\/|tools\/life3d\/|assets\/life3d\/)/;
const isDoc = name => name.startsWith("docs/") || name.endsWith(".md") || name === ".gitignore";
const diagnostic = name => name.startsWith("tests/research/") || name.startsWith("research/");
const isTest = name => /^tests\/[a-zA-Z0-9_-]+\.test\.ts$/.test(name);
const isCode = name => /^(?:src|tools|research|tests)\/.*\.(?:[cm]?[jt]s|tsx|jsx|json)$/.test(name);

// Only tracked, existing test files are candidates: no untracked local diagnostics.
export function planDraftTests(root, changedPaths, trackedPaths) {
  const tracked = new Set(trackedPaths);
  const tests = trackedPaths.filter(isTest).filter(name => fs.existsSync(path.join(root, name))).sort();
  if (!tests.length) throw new Error("No tracked tests");
  const changes = [...new Set(changedPaths.filter(name => name && !isDoc(name)))];
  if (!changes.length) return { mode: "none", tests: [] };
  const full = () => ({ mode: "fallback", tests });
  // Configuration, unclassified assets and deletions are deliberately conservative.
  if (changes.some(name => !tracked.has(name) || !fs.existsSync(path.join(root,name)) ||
      !diagnostic(name) &&
      (!isCode(name) && !renderPath.test(name) && !uiPath.test(name) && !nativePath.test(name)))) return full();

  const imports = new Map();
  function dependencies(name) {
    if (imports.has(name)) return imports.get(name);
    const ext = /\.(?:[cm]?[jt]s|tsx|jsx)$/.test(name);
    const result = [];
    if (ext) {
      const abs = path.join(root, name);
      const text = fs.readFileSync(abs, "utf8");
      const info = ts.preProcessFile(text, true, true);
      // Runtime assets read via new URL(relative, import.meta.url) are not imports.
      // Traverse them from tests and helpers alike, in addition to the render suite.
      const urls=Array.from(text.matchAll(/\bnew\s+URL\(\s*["'](\.[^"']+)["']\s*,\s*import\.meta\.url\s*\)/g),
        match=>({fileName:match[1]}));
      for (const {fileName} of [...info.importedFiles, ...info.referencedFiles, ...urls]) {
        // Never scan dependencies outside the tracked project.
        if (!fileName.startsWith(".")) continue;
        const base = path.resolve(path.dirname(abs), fileName);
        const candidates = [base, base.replace(/\.m?js$/, ".ts"), base+".ts", base+".mjs", path.join(base,"index.ts")];
        for (const candidate of candidates) {
          const rel = path.relative(root,candidate).split(path.sep).join("/");
          if (tracked.has(rel) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
            result.push(rel); break;
          }
        }
      }
    }
    imports.set(name,result);
    return result;
  }
  const matched = new Set();
  const selected = tests.filter(test => {
    const seen = new Set();
    const pending = [test];
    while (pending.length) {
      const name = pending.pop();
      if (seen.has(name)) continue;
      seen.add(name);
      pending.push(...dependencies(name));
    }
    const hits = changes.filter(name => seen.has(name));
    hits.forEach(name => matched.add(name));
    return hits.length ||
      (changes.some(name => renderPath.test(name)) && renderTest.test(path.basename(test))) ||
      (changes.some(name => uiPath.test(name)) && uiTest.test(path.basename(test))) ||
      (changes.some(name => nativePath.test(name)) && nativeTest.test(path.basename(test)));
  });
  // Render assets and runtime shader/worker entry points can be read indirectly.
  // Always include their established specialist group; otherwise no silent holes.
  if (changes.some(name => !matched.has(name) && !diagnostic(name) && !renderPath.test(name) && !uiPath.test(name) && !nativePath.test(name))) return full();
  if (!selected.length && changes.every(diagnostic)) return { mode:"none", tests:[] };
  return selected.length ? { mode: "focused", tests: selected } : full();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = process.cwd();
  const changed = fs.readFileSync(process.argv[2],"utf8").split("\0").filter(Boolean);
  const tracked = execFileSync("git",["ls-files","-z"],{encoding:"utf8",maxBuffer:16*1024*1024}).split("\0").filter(Boolean);
  const plan = planDraftTests(root, changed, tracked);
  console.log("Draft regression: "+plan.mode+" ("+plan.tests.length+" test files)");
  if (plan.tests.length) {
    console.log(plan.tests.join("\n"));
    const result = spawnSync(process.execPath,["--test",...plan.tests],{stdio:"inherit"});
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  }
}

