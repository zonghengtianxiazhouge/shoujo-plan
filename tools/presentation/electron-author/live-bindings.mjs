// Artist-supplied semantic bindings are data, not code. Resolve exact Model3 names/clip indices at build time.
import {assertCubismModelFiles} from "../../../src/presentation/catalog.ts";
const own=(o,k)=>Object.hasOwn(o,k);
const record=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const keys=(o,list)=>record(o)&&Object.keys(o).every(k=>list.includes(k));
export function compileLiveBindings(catalog,files,bindings={},usedAppearances) {
  if(!record(bindings))throw Error("live2dBindings 必须是按运行模型键索引的对象");
  const live=catalog.actors.filter(a=>a.renderer==="live2d");
  const byKey=Object.create(null);
  for(const actor of live) {
    if(usedAppearances&&!usedAppearances.has(actor.appearanceKey))continue;
    const k=actor.appearanceKey, data=files.get(k)?.data;
    if(!data)throw Error("缺少已固定的运行模型："+k);
    const model=JSON.parse(data.toString("utf8")); assertCubismModelFiles(catalog,k,model);
    const bind=own(bindings,k)?bindings[k]:null;
    if(!keys(bind,["expressionNames","motions","position","idleBlink","idleBreath","restParameters"]))throw Error("缺少或无效的演员绑定："+k);
    const refs=model.FileReferences, available=new Set((refs.Expressions??[]).map(x=>x.Name));
    if(!record(bind.expressionNames)||Object.keys(bind.expressionNames).length!==actor.expressions.length||
      !actor.expressions.every(e=>own(bind.expressionNames,e)&&(bind.expressionNames[e]===null||available.has(bind.expressionNames[e]))))
      throw Error("语义表情与角色登记或模型文件不符："+k);
    if(!record(bind.motions)||Object.keys(bind.motions).length!==actor.motions.length||
      !actor.motions.every(m=>{const t=bind.motions[m];return own(bind.motions,m)&&keys(t,["group","index"])&&typeof t.group==="string"&&
        Number.isSafeInteger(t.index)&&t.index>=0&&own(refs.Motions??{},t.group)&&refs.Motions[t.group][t.index];}))
      throw Error("动作与角色登记或模型片段不符："+k);
    if(bind.position!==undefined&&(!keys(bind.position,["x","y","height"])||!["x","y","height"].every(a=>Number.isFinite(bind.position[a]))||
      Math.abs(bind.position.x)>4||Math.abs(bind.position.y)>4||bind.position.height<.25||bind.position.height>6))
      throw Error("镜头构图参数无效："+k);
    if(bind.idleBlink!==undefined&&(!actor.motions.includes(bind.idleBlink)||typeof bind.idleBlink!=="string"))throw Error("眨眼必须使用本模型登记的动作："+k);
    if(bind.idleBreath!==undefined&&typeof bind.idleBreath!=="boolean")throw Error("呼吸开关无效："+k);
    if(bind.restParameters!==undefined&&(!record(bind.restParameters)||Object.keys(bind.restParameters).length>16||
      Object.entries(bind.restParameters).some(([id,value])=>!/^Param[A-Za-z0-9_]{1,63}$/.test(id)||!Number.isFinite(value))))throw Error("待机姿态参数无效："+k);
    const dir=k.slice(0,k.lastIndexOf("/")+1);
    byKey[k]={modelKey:k,unvoiced:true,related:Object.fromEntries(actor.relatedKeys.map(v=>[v.slice(dir.length),v])),
      expressionNames:bind.expressionNames,motions:bind.motions,...(bind.position?{position:bind.position}:{}),
      ...(bind.idleBlink?{idleBlink:bind.idleBlink}:{}),...(bind.idleBreath?{idleBreath:true}:{}),...(bind.restParameters?{restParameters:bind.restParameters}:{})};
  }
  if(Object.keys(bindings).some(k=>!live.some(a=>a.appearanceKey===k)))throw Error("绑定含未登记的演员模型");
  return byKey;
}
