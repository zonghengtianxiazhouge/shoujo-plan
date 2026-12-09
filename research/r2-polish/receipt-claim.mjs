// Keep the original wording, including commas, negation and question marks.
// Only ignore terminal punctuation a reviewer can omit from a citation.
export const claimText=text=>text.trim().replace(/[。！!]+$/u,"").trim();

function recipient(town,name){
  const alias=town.options.memory.aliases.some(group=>group[0]===name);
  const matches=Object.entries(town.config.life.actors).filter(([,actor])=>
    actor.label===name || (alias&&actor.label.endsWith(name)));
  return matches.length===1?matches[0][0]:null;
}

// The town registers completed relays and accepted appointments. Interpret
// only claims whose actor (explicit or implied first person), object and phase
// can be read without asking the reviewer to supply missing meaning.
function completedRelay(text,town){
  const m=text.match(/^(?:[嗯好对是][，,]\s*)?我?(已经|已|刚刚|刚才|刚)?就?(?:替你|帮你)?(?:把(?:这话|这句话|这件事|这条消息|话))?(?:告诉|转告|转达给|转述给|传给)([\p{Script=Han}]+?)(了)?$/u);
  if(!m||(!m[1]&&!m[3]))return null;
  return recipient(town,m[2]);
}

function matchingAppointment(text,offerCues,receipt){
  const m=text.match(/^(?:[嗯好对是][，,]\s*)?我?(?:已经|已|刚刚|刚才|刚)?(?:约好|定好)了?(.+?)(?:了)?$/u);
  if(!m)return false;
  const targets=Object.entries(offerCues).filter(([target,cues])=>cues.some(cue=>
    m[1]===cue || target===receipt.target&&receipt.place&&
      ["在","去"].some(prefix=>m[1]===prefix+receipt.place+cue)));
  return targets.length===1&&targets[0][0]===receipt.target;
}

export function receiptForClaim(town,packet,check){
  if(check.actor!==packet.actorId)return null;
  const text=claimText(check.span);
  const isRelay=check.action==="relay"&&check.kind==="execution";
  const isOffer=check.action==="offer"&&check.kind==="commitment";
  if(!isRelay&&!isOffer)return null;
  const target=isRelay?completedRelay(text,town):null;
  return packet.storeReceipts.find(r=>
    check.refs.includes(r.id)&&r.kind===check.action&&r.actor===packet.actorId&&
    r.target===check.target&&Number.isFinite(r.at)&&r.at<=packet.at&&
    (isRelay?r.status==="completed"&&target===r.target:
      r.status==="accepted"&&matchingAppointment(text,town.options.offerCues,r)))??null;
}
