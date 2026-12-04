import { kinds } from "./language.ts";

const strings={type:"array",items:{type:"string"}};
export const hearingFormat={type:"json_schema",name:"heard_speech",strict:true,schema:{
  type:"object",required:["items","scope"],additionalProperties:false,properties:{
    items:{type:"array",items:{type:"object",required:["kind","quote"],additionalProperties:false,
      properties:{kind:{type:"string",enum:kinds},quote:{type:"string"}}}},
    scope:{anyOf:[{type:"string",enum:["personal","past","outside"]},
      {type:"object",required:["personal","past","outside"],additionalProperties:false,
        properties:{personal:strings,past:strings,outside:strings}}]},
  },
}};
export const r24Model="gpt-6-luna";
export const r24Effort="xhigh";
