import type { Cue,Entry,Source,TurnResult } from "./types.ts";

// The authoritative boundary is provenance, before ranking or forgetting.
// Also catch verbatim disclosures from a generated line (including a quoted
// password in an otherwise unrelated sentence). Ordinary short greetings
// and overlapping topics do not make a new conversation private.
const compact=(s:string)=>s.normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{Cf}]/gu,"");
function privateEcho(events:Source[]){
  const phrases=new Map<string,Set<string>>();
  function remember(word:string){
    if(word.length<2)return;
    const head=word.slice(0,2),variants=phrases.get(head)??new Set<string>();
    variants.add(word);
    phrases.set(head,variants);
  }
  function protect(text:string){
    for(const line of text.split("\n")){
      const key=compact(line);
      if(key.length>=10)remember(key);
      for(const [,word] of line.matchAll(/(?:暗号|口令|密语|代号)(?:是|叫|为)?[\s:：=「“‘"]*([\p{L}\p{N}_-]{2,})/gu))
        remember(compact(word!));
    }
  }
  for(const s of events){
    if(s.channel==="player_claim")protect(s.text);
    if(s.kind==="speech"&&!s.peer&&s.channel==="lived")protect(s.text.slice("我说：".length));
  }
  return (text:string)=>{
    if(!text)return false;
    const key=compact(text);
    for(let i=0;i<key.length-1;i++){
      const candidates=phrases.get(key.slice(i,i+2));
      if(candidates)for(const phrase of candidates)if(key.startsWith(phrase,i))return true;
    }
    return false;
  };
}

// Mio's own player and solitary frames retain the complete personal view.
// A classmate already has an independent ledger, never a redacted copy of hers.
export function audience(cue:Cue,entries:Entry[],events:Source[]){
  if(cue.actor!=="lead"||cue.scene!=="peer")return;
  const echo=privateEcho(events);
  const peers=new Set(entries.filter(e=>e.actor===cue.actor&&e.kind==="turn"&&e.cue.scene==="peer"&&e.result).map(e=>e.id));
  const allowed=new Set<string>();
  const roots=(ids:string[])=>ids.every(id=>allowed.has(id));
  const safe=(...texts:(string|undefined)[])=>texts.every(text=>!text||!echo(text));
  const visible=events.filter(s=>{
    if(s.kind==="speech")return !!s.peer&&s.channel!=="player_claim";
    if(s.kind==="mind")return peers.has(s.id)&&safe(s.text);
    if(s.kind==="card"||s.kind==="diary"||s.channel==="personal")return false;
    return s.channel==="lived"||s.channel==="heard_direct"||s.channel==="heard_relay";
  });
  for(const s of visible)allowed.add(s.id);
  for(const s of events){
    if(s.kind!=="card")continue;
    // Authored opening observations have a world-fact root. A nightly card
    // needs every root, not just one legitimate encounter amongst private ones.
    if(s.id.startsWith("o-")||s.source_ids?.length&&roots(s.source_ids)&&safe(s.text,s.gist,s.trigger))
      allowed.add(s.id);
  }
  return {events:events.filter(s=>allowed.has(s.id)),peers,roots,safe,permits:(result:TurnResult)=>safe(result.say)};
}
