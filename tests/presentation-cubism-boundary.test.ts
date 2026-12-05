import test from "node:test";
import assert from "node:assert/strict";
import {parseSceneCatalog} from "../src/presentation/catalog.ts";
import {assertPinnedCubismAppearance,cubismLocalResource} from "../src/presentation/actors/live2d.ts";
const appearance={modelKey:"content/live2d/test/role.model3.json",related:{"textures/00.png":"content/live2d/test/textures/00.png"},
  expressionNames:{neutral:null},motions:{}};

test("Cubism follows only manifest-approved model-relative files",()=>{
  assert.equal(cubismLocalResource(appearance,"textures/00.png"),appearance.related["textures/00.png"]);
  for(const invalid of ["https://outside.invalid/0.png","../textures/00.png","a/../../textures/00.png",
    "//outside.invalid/assets","/textures/00.png","textures\\00.png","textures/%30%30.png",
    "constructor", "textures/unknown.png","textures/00.png?q=x",null,0]) {
    assert.throws(()=>cubismLocalResource(appearance,invalid),/无效|未登记/);
  }
});

const key="content/live2d/test/role.model3.json";
const moc="content/live2d/test/role.moc3";
const tex="content/live2d/test/textures/00.png";
const actor={actorId:"actor",appearanceKey:key,renderer:"live2d",displayName:"演员"} as const;
const spec={modelKey:key,related:{"role.moc3":moc,"textures/00.png":tex},expressionNames:{neutral:null},motions:{}};
const resources=[key,moc,tex].map(key=>({key,purpose:"actor" as const,sha256:"a".repeat(64),sizeBytes:1}));
const catalog=parseSceneCatalog({schemaVersion:1,assetsRevision:"test-v1",
  actors:[{...actor,relatedKeys:[moc,tex],expressions:["neutral"],motions:[]}],
  assets:resources.map(pin=>({...pin,actorId:actor.actorId})),
});
test("Cubism appearance binds the actor's exact directory, mapping, and all scene resource pins",()=>{
  const scope={actor,catalog,resources};
  assert.equal(assertPinnedCubismAppearance(spec,scope).appearanceKey,key);
  assert.throws(()=>assertPinnedCubismAppearance({...spec,related:{"role.moc3":moc,"textures/00.png":"content/live2d/another/textures/00.png"}},scope),
    /不属于该演员/);
  assert.throws(()=>assertPinnedCubismAppearance(spec,{...scope,resources:resources.slice(0,-1)}), /未固定/);
  assert.throws(()=>assertPinnedCubismAppearance(spec,{...scope,actor:{...actor,actorId:"other"}}), /形象未登记/);
});
test("Cubism refuses any actor pin whose hash or size differs from the catalog",()=>{
  for(const change of [{sha256:"b".repeat(64)},{sizeBytes:2}]){
    const shifted=resources.map(r=>r.key===tex?{...r,...change}:r);
    assert.throws(()=>assertPinnedCubismAppearance(spec,{actor,catalog,resources:shifted}), /未固定/);
  }
});
