import test from "node:test";
import assert from "node:assert/strict";
import {parseSceneCatalog} from "../src/presentation/catalog.ts";
import {assertPinnedCubismAppearance,cubismLocalResource} from "../src/presentation/actors/live2d.ts";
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
const scope={actor,catalog,resources};

test("模型目录内只允许逐字命中关联表的本地资源",()=>{
  for(const [local,key] of Object.entries(spec.related))assert.equal(cubismLocalResource(spec,local),key);
  for(const invalid of ["https://outside.invalid/0.png","../textures/00.png","a/../../textures/00.png",
    "//outside.invalid/assets","/textures/00.png","textures\\00.png","textures/%30%30.png",
    "constructor","textures/unknown.png","textures/00.png?q=x","role.moc3#part",null,0]){
    assert.throws(()=>cubismLocalResource(spec,invalid),/无效|未登记/);
  }
});

test("访问前同时验证演员、目录和资源清单",()=>{
  assert.equal(assertPinnedCubismAppearance(spec,scope).appearanceKey,key);
  assert.throws(()=>assertPinnedCubismAppearance(spec,{...scope,actor:{...actor,actorId:"other"}}),/形象未登记/);
  assert.throws(()=>assertPinnedCubismAppearance({...spec,related:{"role.moc3":moc}},scope),/一一对应/);
  const unrelated={...spec.related,"textures/00.png":"content/live2d/another/textures/00.png"};
  assert.throws(()=>assertPinnedCubismAppearance({...spec,related:unrelated},scope),/不属于该演员/);
});

for(const pin of resources)test("模型、二进制和贴图分别校验："+pin.key,()=>{
  const rest=resources.filter(r=>r!==pin);
  assert.throws(()=>assertPinnedCubismAppearance(spec,{...scope,resources:rest}),/未固定/);
  for(const change of [{sha256:"b".repeat(64)},{sizeBytes:2}]){
    const changed=[...rest,{...pin,...change}];
    assert.throws(()=>assertPinnedCubismAppearance(spec,{...scope,resources:changed}),/未固定/);
  }
  assert.equal(assertPinnedCubismAppearance(spec,{...scope,resources:[...rest,pin]}).actorId,actor.actorId);
});
