'use strict';

// Pure shared grammar for the browser and the native validator. Only keys
// already in this text request can appear in the constrained model output.
const base=require('./voice-hearing.json');
function ids(values){
  if(!Array.isArray(values)||values.length>64||new Set(values).size!==values.length||
    !values.every(k=>typeof k==='string'&&/^[a-z0-9_-]{1,48}$/i.test(k)))throw Error('理解候选编号不受支持');
  return values;
}
function reference(keys){
  if(!keys.length)return {type:'null'};
  return {anyOf:[{type:'null'},{type:'object',properties:{
    key:{type:'string',enum:ids(keys)},item:{type:'integer',minimum:1,maximum:6}
  },required:['key','item'],additionalProperties:false}]};
}
module.exports=function hearingFormat(prompt){
  const {associations,topics,ideas,listeningNow}=JSON.parse(prompt);
  const memories=ids(associations.memories.map(row=>row.key));
  const text=structuredClone(base);
  const fields=text.format.schema.properties;
  if(listeningNow===true){
    fields.association.properties.listening={anyOf:[{type:'null'},{type:'string',maxLength:480}]};
    fields.association.required.push('listening');
  }
  const recall=fields.association.properties.recall;
  if(memories.length)recall.items.enum=memories;
  else recall.maxItems=0;
  fields.about=reference(Object.keys(topics??{}));
  fields.idea=reference(Object.keys(ideas??{}));
  return text;
};
