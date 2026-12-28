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

for(const [branch,hash,cg] of [
  ["agreed","d865e9d640638f466ebf81c181ab5d47d6ca049bb1732f1cd9ba009feb1a4cc4",true],
  ["deferred","e129dc081e4f6142c6671efa33a965a3a06fe66c49db80c167f078ee6171090b",false],
] as const)test("本地编译、序列化与复原，分支："+branch,async()=>{
  const scene=await compile(branch);
  assert.equal(scene.mode,"preview");
  assert.equal(scene.resolvedBranchId,branch);
  assert.equal(scene.scriptHash,hash);
  assert.equal(scene.resources.some(r=>r.purpose==="cg"),cg);
  assert.equal(new Set(scene.resources.map(r=>r.key)).size,scene.resources.length);
  const copy=await resolved(JSON.parse(JSON.stringify(scene)));
  assert.deepEqual(copy,scene);
  for(const value of [scene,copy]){
    assert.equal(value.contentSnapshot.commands.filter(c=>c.kind==="line").length,11);
    assert.ok(Object.isFrozen(value)&&Object.isFrozen(value.resources));
    for(const cue of value.contentSnapshot.commands)assert.ok(Object.isFrozen(cue));
  }
});

test("scene v1 hash is SHA-256 UTF-8 of sorted-object JSON, with unchanged text and ordered arrays", async () => {
  const draft=readFixture("agreed"),scene=await compile();
  const {contentSnapshot:body,...meta}=draft;
  const {title,actors,commands}=body;
  for(const same of [reverseObjectOrder(draft),{...meta,title,actors,commands}]){
    const compiled=await compileScene(same,catalog,digest);
    assert.deepEqual(compiled,scene);
    assert.equal(digest(canonicalSceneContent(compiled.contentSnapshot)),scene.scriptHash);
  }
  assert.throws(()=>parseSceneDraft({...draft,title},catalog),failAt(/\.title$/));
  const spaced=structuredClone(draft),reordered=structuredClone(draft);
  spaced.contentSnapshot.commands[2].text+="　";
  const rows=reordered.contentSnapshot.commands;
  [rows[3],rows[5]]=[rows[5],rows[3]];
  for(const changed of [spaced,reordered]){
    const compiled=await compileScene(changed,catalog,digest);
    assert.notEqual(compiled.scriptHash,scene.scriptHash);
  }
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
  const template=readFixture("agreed");
  for(const [index,fields,path] of expected){
    const probe=structuredClone(template);
    Object.assign(probe.contentSnapshot.commands[index],fields);
    assert.throws(()=>parseSceneDraft(probe,catalog),failAt(path),JSON.stringify(fields));
  }
  const actors=template.contentSnapshot.commands[0].actors;
  for(const [roster,path] of [
    [[actors[0],{...actors[1],slot:"left"}],/visibleSlots\.left$/],
    [[actors[1]],/commands\.mio-paper$/],
  ] as const){
    const probe=structuredClone(template);
    probe.contentSnapshot.commands[0].actors=roster;
    assert.throws(()=>parseSceneDraft(probe,catalog),failAt(path));
  }
});
test("reject external resources, path escape, bad sizes and mismatched host manifest", () => {
  for (const key of ["https://example.com/x.png", "content/backgrounds/../a.png", "content/backgrounds/%2e%2e/x.png",
    "/content/backgrounds/x.png", "content/backgrounds/a.png?remote", "content/backgrounds/a\\b.png", "content/backgrounds/CON.png"]) {
    const draft = readFixture("agreed");
    draft.contentSnapshot.commands[0].backgroundKey = key;
    assert.throws(() => parseSceneDraft(draft, catalog), failAt(/backgroundKey$/));
  }
  const badSize=readFixture("catalog"),duplicate=readFixture("catalog");
  badSize.assets[0].sizeBytes=0;
  duplicate.assets.push({...duplicate.assets[0],key:"content/backgrounds/G1-Classroom.png"});
  for(const [candidate,error] of [[badSize,/assets\[0\]\.sizeBytes$/],[duplicate,/catalog\.assets\./]] as const){
    assert.throws(()=>parseSceneCatalog(candidate),failAt(error));
  }
  const files=Object.fromEntries(catalog.assets.map(a=>[a.key,{kind:a.key.split("/")[1],size:a.sizeBytes,sha256:a.sha256}]));
  assert.doesNotThrow(()=>assertPackagedCatalog(catalog,{version:1,files}));
  const key="content/backgrounds/g1-classroom.png";
  for(const mismatch of [{sha256:"0".repeat(64)},{size:files[key]!.size+1}]){
    const changed={...files,[key]:{...files[key],...mismatch}};
    assert.throws(()=>assertPackagedCatalog(catalog,{version:1,files:changed}),failAt(/manifest\.files\.content\/backgrounds/));
  }
});
test("loader refuses stale bytes, missing or extra pins, and unavailable revisions", async () => {
  const [scene,other]=await Promise.all([compile(),compile("deferred")]);
  const pins=scene.resources,unused=pins.find(p=>p.purpose==="cg");
  assert.ok(unused);
  const bad=[
    [scene,{scriptHash:other.scriptHash},/\.scriptHash$/],
    [scene,{assetsRevision:"latest"},/\.assetsRevision$/],
    [scene,{resources:undefined},/\.resources$/],
    [scene,{resources:pins.slice(1)},/\.resources$/],
    [scene,{resources:[...pins,pins[0]]},/\.resources\./],
    [other,{resources:[...other.resources,unused]},/resources.*cg/],
    [scene,{resources:pins.map(p=>({...p,sizeBytes:p.sizeBytes+1}))},/\.resources\./],
  ] as const;
  for(const [source,change,error] of bad)await assert.rejects(resolved({...source,...change}),failAt(error));
});
test("preview timelines cannot carry facts or use formal id; replay needs internally pinned script and facts", async () => {
  const rehearsal=readFixture("agreed"),timelineId="life-50",sourceFactIds=["f:1"];
  const replay={...rehearsal,mode:"replay",timelineId};
  for(const [input,error] of [
    [{...rehearsal,sourceFactIds},/\.sourceFactIds$/],
    [{...rehearsal,timelineId},/\.timelineId$/],
    [{...rehearsal,mode:"replay"},/\.timelineId$/],
    [replay,/\.sourceFactIds$/],
    [{...replay,sourceFactIds:["f:1","f:1"]},/\.sourceFactIds\.f:1$/],
  ] as const)assert.throws(()=>parseSceneDraft(input,catalog),failAt(error));
  const playback=await resolved(await compileScene({...replay,sourceFactIds},catalog,digest));
  assert.deepEqual([playback.mode,playback.timelineId,playback.sourceFactIds],["replay",timelineId,sourceFactIds]);
});
test("续读只能回到同一演出版本与分支的段首、行首和段尾",async()=>{
  const scripts=await Promise.all([compile(),compile("deferred")]);
  for(const scene of scripts){
    const other=scripts.find(other=>scene!==other)!;
    const {scriptVersion,scriptHash,assetsRevision,timelineId,sceneInstanceId,sceneId,resolvedBranchId}=scene;
    const id={cursorVersion:1,scriptVersion,scriptHash,assetsRevision,timelineId,sceneInstanceId,sceneId,resolvedBranchId};
    for(const cue of scene.contentSnapshot.commands){
      const cursor={...id,position:{kind:"line-start",lineCommandId:cue.id}};
      if(cue.kind==="line")assert.deepEqual(parseSceneCursor(cursor,scene),cursor);
      else assert.throws(()=>parseSceneCursor(cursor,scene),failAt(/position\.lineCommandId$/));
    }
    const line=scene.contentSnapshot.commands.find(c=>c.kind==="line")!;
    for(const position of [{kind:"scene-start"},{kind:"scene-end"},{kind:"line-start",lineCommandId:line.id}]){
      const resumeFrom={...id,position};
      assert.deepEqual((await resolved({...scene,resumeFrom})).resumeFrom,resumeFrom);
      const wrong={scriptVersion:"2",assetsRevision:"old",scriptHash:other.scriptHash,timelineId:"preview:other",
        sceneInstanceId:other.sceneInstanceId,sceneId:"other-scene",resolvedBranchId:other.resolvedBranchId};
      for(const [field,value] of Object.entries(wrong)){
        assert.throws(()=>parseSceneCursor({...resumeFrom,[field]:value},scene),failAt(new RegExp("\\."+field+"$")));
      }
    }
  }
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
  const verify=(delta:object)=>assertCubismModelFiles(testCatalog,model,{Version:3,FileReferences:{...data.FileReferences,...delta}});
  verify({});
  for(const bad of ["tex/not-declared.png","../tex/00.png","https://other.example/00.png"]){
    assert.throws(()=>verify({Textures:[bad]}),failAt(/FileReferences\.Textures\[0\]$/));
  }
  for(const [change,error] of [
    [{Moc:deps[1]},/\.Moc$/],
    [{Physics:undefined},/\.relatedKeys\./],
    [{Motions:undefined},/\.relatedKeys\./],
    [{Expressions:[{Name:"neutral",File:deps[4]}]},/Expressions\[0\]\.File$/],
    [{Motions:{Tap:[{File:deps[4],Sound:"inline.ogg"}]}},/Motions\.Tap\[0\]\.Sound$/],
  ] as const){
    assert.throws(()=>verify(change),failAt(error));
    verify({});
  }
  const fixture = readFixture("agreed");
  fixture.contentSnapshot.actors[0].appearanceKey = model;
  fixture.contentSnapshot.actors[0].renderer = "live2d";
  const compiled = await compileScene(fixture, testCatalog, digest);
  const pins=new Set(compiled.resources.map(p=>p.key));
  const required=[model,...deps.map(name=>dir+name),"content/portraits/g1-mio.png"];
  assert.deepEqual(required.filter(key=>!pins.has(key)),[]);
  catalogDraft.assets.find((x: {key:string}) => x.key === model).fallbackKey = "content/portraits/g1-rina.png";
  assert.throws(() => parseSceneCatalog(catalogDraft), failAt(/\.fallbackKey$/));
});
