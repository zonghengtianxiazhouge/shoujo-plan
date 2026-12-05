import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { assertCubismModelFiles, assertPackagedCatalog, parseSceneCatalog } from "../src/presentation/catalog.ts";
import { canonicalSceneContent, compileScene, parseSceneCursor, parseSceneDraft, resolveScene, SceneValidationError } from "../src/presentation/schema.ts";

const readFixture = (name: string) => JSON.parse(readFileSync(new URL(`fixtures/presentation/${name}.json`, import.meta.url), "utf8"));
const digest = (input: string) => createHash("sha256").update(input, "utf8").digest("hex");
const catalog = parseSceneCatalog(readFixture("catalog"));
const compile = (name = "agreed") => compileScene(readFixture(name), catalog, digest);
const resolved = (value: unknown) => resolveScene(value, catalog, digest);
const failAt = (match: RegExp) => (e: unknown) => e instanceof SceneValidationError && match.test(e.path);
function reverseObjectOrder(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(reverseObjectOrder);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).reverse().map(([k, v]) => [k, reverseObjectOrder(v)]));
  return value;
}

test("two fixed Chinese dialogue fixtures compile and verify offline, with minimal resource pins", async () => {
  const a = await compile(), b = await compile("deferred");
  assert.equal(a.mode, "preview");
  assert.equal(a.resolvedBranchId, "agreed");
  assert.equal(b.resolvedBranchId, "deferred");
  assert.equal(a.scriptHash, "d865e9d640638f466ebf81c181ab5d47d6ca049bb1732f1cd9ba009feb1a4cc4");
  assert.equal(b.scriptHash, "e129dc081e4f6142c6671efa33a965a3a06fe66c49db80c167f078ee6171090b");
  assert.equal(a.contentSnapshot.commands.filter(x => x.kind === "line").length, 11);
  assert.equal(b.contentSnapshot.commands.filter(x => x.kind === "line").length, 11);
  assert.ok(a.resources.some(x => x.purpose === "cg"));
  assert.ok(!b.resources.some(x => x.purpose === "cg"), "different outcome CG is not pulled into the scene");
  assert.deepEqual(await resolved(JSON.parse(JSON.stringify(a))), a);
  assert.deepEqual(await resolved(JSON.parse(JSON.stringify(b))), b);
  assert.ok(Object.isFrozen(a) && Object.isFrozen(a.contentSnapshot.commands[0]) && Object.isFrozen(a.resources));
});
test("scene v1 hash is SHA-256 UTF-8 of sorted-object JSON, with unchanged text and ordered arrays", async () => {
  const draft = readFixture("agreed"), scene = await compile();
  const unordered = await compileScene(reverseObjectOrder(draft), catalog, digest);
  assert.equal(unordered.scriptHash, scene.scriptHash);
  assert.equal(digest(canonicalSceneContent(scene.contentSnapshot)), scene.scriptHash);
  const {contentSnapshot: {schemaVersion: _, title, actors, commands}, ...rest} = draft;
  assert.deepEqual(await compileScene({...rest, title, actors, commands}, catalog, digest), scene);
  assert.throws(() => parseSceneDraft({...draft, title}, catalog), failAt(/\.title$/));
  draft.contentSnapshot.commands[2].text += "　";
  assert.notEqual((await compileScene(draft, catalog, digest)).scriptHash, scene.scriptHash, "author whitespace is not lost");
  [draft.contentSnapshot.commands[3], draft.contentSnapshot.commands[5]] = [draft.contentSnapshot.commands[5], draft.contentSnapshot.commands[3]];
  assert.notEqual((await compileScene(draft, catalog, digest)).scriptHash, scene.scriptHash);
});
test("missing/unknown performers, poses, resources and command types give locatable errors", () => {
  const expected = [
    [2, {kind: "line", style: "dialogue", actorId: "unknown"}, /commands\[2\]\(slate\)\.actorId$/],
    [0, {backgroundKey: "content/backgrounds/unknown.png"}, /classroom\)\.backgroundKey$/],
    [1, {assetKey: "content/sound/g1-paper.ogg"}, /ambient-start\)\.assetKey$/],
    [6, {motion: "not-authored"}, /mio-paper\)\.motion$/],
    [6, {expression: "not-authored"}, /mio-paper\)\.expression$/],
    [6, {kind: "evaluate-world"}, /mio-paper\)\.kind$/],
    [7, {durationMs: Infinity}, /look\)\.durationMs$/],
    [7, {durationMs: 6020}, /look\)\.durationMs$/],
    [8, {worldEffects: [{key: "trust", set: 100}]}, /take-one\)\.worldEffects$/],
    [8, {js: "ignored in correct design"}, /take-one\)\.js$/],
    [8, {id: "slate"}, /commands\.slate$/],
  ] as const;
  for (const [index, fields, path] of expected) {
    const x = readFixture("agreed"), cs = x.contentSnapshot.commands;
    Object.assign(cs[index], fields);
    assert.throws(() => parseSceneDraft(x, catalog), failAt(path));
  }
  const badStage = readFixture("agreed");
  badStage.contentSnapshot.commands[0].actors[1].slot = "left";
  assert.throws(() => parseSceneDraft(badStage, catalog), failAt(/visibleSlots\.left$/));
  const unstaged = readFixture("agreed");
  unstaged.contentSnapshot.commands[0].actors = [unstaged.contentSnapshot.commands[0].actors[1]];
  assert.throws(() => parseSceneDraft(unstaged, catalog), failAt(/commands\.mio-paper$/));
});
test("reject external resources, path escape, bad sizes and mismatched host manifest", () => {
  for (const key of ["https://example.com/x.png", "content/backgrounds/../a.png", "content/backgrounds/%2e%2e/x.png",
    "/content/backgrounds/x.png", "content/backgrounds/a.png?remote", "content/backgrounds/a\\b.png", "content/backgrounds/CON.png"]) {
    const draft = readFixture("agreed");
    draft.contentSnapshot.commands[0].backgroundKey = key;
    assert.throws(() => parseSceneDraft(draft, catalog), failAt(/backgroundKey$/));
  }
  const catalogDraft = readFixture("catalog");
  catalogDraft.assets[0].sizeBytes = 0;
  assert.throws(() => parseSceneCatalog(catalogDraft), failAt(/assets\[0\]\.sizeBytes$/));
  const manifest = {version: 1, files: Object.fromEntries(catalog.assets.map(a => [a.key, {kind: a.key.split("/")[1], size: a.sizeBytes, sha256: a.sha256}]))};
  assert.doesNotThrow(() => assertPackagedCatalog(catalog, manifest), "compare declared metadata, not an assertion fixture files exist");
  const onlyCapitalDiffers = readFixture("catalog");
  onlyCapitalDiffers.assets.push({...onlyCapitalDiffers.assets[0], key: "content/backgrounds/G1-Classroom.png"});
  assert.throws(() => parseSceneCatalog(onlyCapitalDiffers), failAt(/catalog\.assets\./));
  manifest.files["content/backgrounds/g1-classroom.png"]!.sha256 = "0".repeat(64);
  assert.throws(() => assertPackagedCatalog(catalog, manifest), failAt(/manifest\.files\.content\/backgrounds/));
});
test("loader refuses stale bytes, missing or extra pins, and unavailable revisions", async () => {
  const scene = await compile(), other = await compile("deferred");
  await assert.rejects(resolved({...scene, scriptHash: other.scriptHash}), failAt(/\.scriptHash$/));
  await assert.rejects(resolved({...scene, assetsRevision: "latest"}), failAt(/\.assetsRevision$/));
  await assert.rejects(resolved({...scene, resources: undefined}), failAt(/\.resources$/));
  await assert.rejects(resolved({...scene, resources: scene.resources.slice(1)}), failAt(/\.resources$/));
  await assert.rejects(resolved({...scene, resources: [...scene.resources, scene.resources[0]]}), failAt(/\.resources\./));
  const unused = scene.resources.find(a => a.purpose === "cg");
  assert.ok(unused);
  await assert.rejects(resolved({...other, resources: [...other.resources, unused]}), failAt(/resources.*cg/));
  await assert.rejects(resolved({...scene, resources: scene.resources.map(a => ({...a, sizeBytes: a.sizeBytes + 1}))}), failAt(/\.resources\./));
});
test("preview timelines cannot carry facts or use formal id; replay needs internally pinned script and facts", async () => {
  const base = readFixture("agreed");
  assert.throws(() => parseSceneDraft({...base, sourceFactIds: ["f:1"]}, catalog), failAt(/\.sourceFactIds$/));
  assert.throws(() => parseSceneDraft({...base, timelineId: "life-50"}, catalog), failAt(/\.timelineId$/));
  assert.throws(() => parseSceneDraft({...base, mode: "replay"}, catalog), failAt(/\.timelineId$/));
  const formal = {...base, mode: "replay", timelineId: "life-50"};
  assert.throws(() => parseSceneDraft(formal, catalog), failAt(/\.sourceFactIds$/));
  const replay = await compileScene({...formal, sourceFactIds: ["f:1"]}, catalog, digest);
  assert.equal(replay.mode, "replay");
  assert.deepEqual((await resolved(replay)).sourceFactIds, ["f:1"]);
  assert.throws(() => parseSceneDraft({...formal, sourceFactIds: ["f:1", "f:1"]}, catalog), failAt(/\.sourceFactIds\.f:1$/));
});
test("resume cursor binds both revisions, timeline, scene instance, branch, and a stable line", async () => {
  const a = await compile(), b = await compile("deferred");
  const {scriptVersion, scriptHash, assetsRevision, timelineId, sceneInstanceId, sceneId, resolvedBranchId} = a;
  const cursor = {cursorVersion: 1, scriptVersion, scriptHash, assetsRevision, timelineId, sceneInstanceId, sceneId, resolvedBranchId,
    position: {kind: "line-start", lineCommandId: "mio-mark"}};
  assert.deepEqual((await resolved({...a, resumeFrom: cursor})).resumeFrom, cursor);
  assert.equal(parseSceneCursor({...cursor, position: {kind: "scene-end"}}, a).position.kind, "scene-end");
  for (const [k, value] of Object.entries({scriptVersion: "2", assetsRevision: "old", scriptHash: b.scriptHash,
      timelineId: "preview:other", sceneInstanceId: "other-instance", sceneId: "other-scene", resolvedBranchId: b.resolvedBranchId})) {
    assert.throws(() => parseSceneCursor({...cursor, [k]: value}, a), failAt(new RegExp(`\\.${k}$`)));
  }
  assert.throws(() => parseSceneCursor({...cursor, position: {kind: "line-start", lineCommandId: "classroom"}}, a),
    failAt(/position\.lineCommandId$/), "a stage cue is not a line");
});
test("Cubism v3 model relation inventory and same-actor fallback are checked without fake binaries", async () => {
  const catalogDraft = readFixture("catalog");
  const dir = "content/live2d/mio/";
  const model = dir + "school.model3.json";
  const deps = ["school.moc3", "tex/00.png", "physics.physics3.json", "face/neutral.exp3.json", "motions/nod.motion3.json"];
  for (const key of [model, ...deps.map(x => dir + x)]) catalogDraft.assets.push({key, purpose: "actor", actorId: "mio", sizeBytes: 30, sha256: digest(key),
    ...(key === model ? {fallbackKey:"content/portraits/g1-mio.png"} : {})});
  catalogDraft.actors[0] = {...catalogDraft.actors[0], appearanceKey:model, renderer:"live2d", relatedKeys:deps.map(x => dir + x)};
  const testCatalog = parseSceneCatalog(catalogDraft);
  const data = {Version:3, FileReferences: {Moc:deps[0], Textures:[deps[1]], Physics:deps[2],
    Expressions:[{Name:"neutral", File:deps[3]}], Motions:{Tap:[{File:deps[4]}]}}};
  assert.doesNotThrow(() => assertCubismModelFiles(testCatalog, model, data));
  for (const bad of ["tex/not-declared.png", "../tex/00.png", "https://other.example/00.png"]) {
    assert.throws(() => assertCubismModelFiles(testCatalog, model, {...data,FileReferences:{...data.FileReferences,Textures:[bad]}}),
      failAt(/FileReferences\.Textures\[0\]$/));
  }
  assert.throws(() => assertCubismModelFiles(testCatalog, model, {...data, FileReferences:{...data.FileReferences,Physics:undefined}}),
    failAt(/\.relatedKeys\./), "unused dependency is not silently accepted");
  const fixture = readFixture("agreed");
  fixture.contentSnapshot.actors[0].appearanceKey = model;
  fixture.contentSnapshot.actors[0].renderer = "live2d";
  const compiled = await compileScene(fixture, testCatalog, digest);
  for (const key of [model, ...deps.map(x => dir + x), "content/portraits/g1-mio.png"]) assert.ok(compiled.resources.some(r => r.key === key));
  catalogDraft.assets.find((x: {key:string}) => x.key === model).fallbackKey = "content/portraits/g1-rina.png";
  assert.throws(() => parseSceneCatalog(catalogDraft), failAt(/\.fallbackKey$/));
});
