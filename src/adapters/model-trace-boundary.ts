import type { BeginModelTrace } from "../model/diagnostics.ts";

export type TraceRedactor=(value:string)=>string;
const hidden="[已隐去密钥]";

/** Credential spellings are derived only while writing a trace, never retained by the recorder. */
export function redactConnectionKeys(value:string,keys:Iterable<string>) {
  const forms=new Set<string>();
  for(const key of keys)if(key){
    const escaped=JSON.stringify(key).slice(1,-1);
    forms.add(key);forms.add(escaped);forms.add(JSON.stringify(escaped).slice(1,-1));
    try {forms.add(encodeURIComponent(key));} catch { /* Invalid Unicode cannot authenticate. */ }
  }
  for(const form of Array.from(forms).sort((a,b)=>b.length-a.length))value=value.replaceAll(form,hidden);
  return value;
}

/** Decorate observation only. No change to the request, result or canonical world state. */
export function protectModelTrace(begin:BeginModelTrace,info:Parameters<BeginModelTrace>[0],redact:TraceRedactor):ReturnType<BeginModelTrace> {
  const trace=begin({...info,input:info.input===null?null:redact(info.input)});
  if(!trace)return;
  return {
    update(next){
      trace.update(Object.fromEntries(Object.entries(next).map(([key,value])=>[key,redact(value)])));
    },
    wire:{
      request(format,body,origin){trace.wire.request(redact(format),redact(body),origin===undefined?undefined:redact(origin));},
      response({finish,text,parts}){
        trace.wire.response({finish:redact(finish),...(text===undefined?{}:{text:redact(text)}),...(parts===undefined?{}:{parts:parts.map(redact)})});
      },
      failure(reason){trace.wire.failure(redact(reason));},
    },
  };
}
