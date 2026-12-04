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
