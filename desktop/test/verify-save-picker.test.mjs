import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const content=s=>readFile(new URL(s,import.meta.url),"utf8");

test("Save As helper identifies the official prefilled name and never commits before exact QA path verification",async()=>{
 const [ui,script]=await Promise.all([content("../../src/player/player-settings.ts"),content("../verify/dialog.ps1")]);
 const defaultName=ui.match(/downloadFile\("([^"]+?\.json)",world\.save\(\)\)/)?.[1];
 assert.ok(defaultName);assert.ok(script.includes("'"+defaultName+"'"));
 const save=script.indexOf("if($Kind -eq 'save'){noteControlShape"),check=script.indexOf("stage 'exact-qa-file-name-confirmed'",save);
 const push=script.indexOf("stage 'click-owned-idok'",check);assert.ok(save>=0&&check>save&&push>check);
 assert.match(script,/Exact QA file name did not round-trip; refusing commit/);
 assert.doesNotMatch(script,/\bSendKeys\b|\bSet-Clipboard\b|\bGet-Clipboard\b/);
});
test("native export cannot commit to an unverified directory or overwrite; diagnostics examine only controlled names",async()=>{
 const [s,m]=await Promise.all([content("../verify/dialog.ps1"),content("../verify/manual-json-observation.mjs")]);
 assert.ok(s.includes("navigatePrivate $h")&&s.includes("Private destination not confirmed; refusing to save")&&s.includes("refusing overwrite"));
 assert.ok(s.indexOf("stage 'verified-private-directory-and-native-official-basename'")<s.indexOf("stage 'click-owned-idok'"));
 assert.ok(m.includes("native-save-")&&m.includes("possibleDoubleExtension")&&m.includes("parseErrorType")&&m.includes("rendererSaveStatus"));
 assert.doesNotMatch(m,/readdir|Get-ChildItem/);
});
