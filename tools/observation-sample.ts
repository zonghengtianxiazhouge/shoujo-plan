import { mkdir, writeFile } from "node:fs/promises";
import { campusWorld } from "../src/observation/world.ts";
import { writeManualSave } from "../src/storage/schemas.ts";

// A real manual save for reviewers visiting outside school hours. Never auto-loaded.
const sample=campusWorld(Date.UTC(2026,11,7,16,20)).start();
await mkdir("dist/observation-evidence",{recursive:true});
await writeFile("dist/observation-evidence/classroom.save.json",writeManualSave(sample.snapshot()));
