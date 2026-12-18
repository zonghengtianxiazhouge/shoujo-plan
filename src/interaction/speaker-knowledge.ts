import type { SimulationEngine } from "../core/engine.ts";
import { DAY_MS } from "../core/clock.ts";
import type { Fact } from "../life/types.ts";
import { storyView } from "../story/runtime.ts";
import type { Evidence } from "../model/language.ts";
import { confideTopic, legacyChatTopic } from "./relationship.ts";
import type { Frame, InteractionOptions, InteractionState, Memory, Turn } from "./types.ts";
import { heardDialogue as heard } from "./recent-dialogue.ts";
import { protectedObservation } from "./private-dialogue.ts";
import { sharedMemory } from "./voice-memory.ts";
import { personalBook } from "./voice-personal.ts";

export const speakerConfideTopic = "有件心事，想找人听一听";
export function conversationTopic(topic: string) {
  return topic === confideTopic ? speakerConfideTopic :
    topic === legacyChatTopic ? "想找人说几句话" : topic;
}

export function speakerProfile(config: InteractionOptions, frozen: readonly string[], heardBefore: boolean, hearingNow=false) {
  const lines = [...frozen];
  // Trust/dependency exist in the simulation before the speaker has ever
  // encountered anyone. Neither a diary nor a rejected input is an encounter.
  if(config.voiceBook&&!heardBefore){
    lines[8]=hearingNow?"刚听到一个陌生的声音":"";
    return lines;
  }
  // This exact slot is authored by the engine, not by a player or a model.
  const [trust, seeking] = lines[8]!.split("；");
  const neutral: Record<string,string> = {
    "对神明的话有些戒备，还不太相信承诺":heardBefore ? "对这道声音有些戒备，还不太相信承诺" : "面对陌生的声音，还不太相信承诺",
    "对神明有所了解，仍会自己判断":heardBefore ? "对这道声音有所了解，仍会自己判断" : "愿意听对方说，仍会自己判断",
    "通常相信神明的承诺，愿意考虑建议，也能说不同意":"通常相信承诺，愿意考虑建议，也能说不同意",
    "愿意和神明谈心，也能说不同意":"愿意谈心，也能说不同意",
  };
  const habit = config.dependency.descriptions.indexOf(seeking ?? "");
  lines[8] = [neutral[trust!] ?? "", [
    "有心事时通常先自己想想","有时会找对方商量心事","有心事时比较愿意向对方倾诉或求助",
  ][habit]].filter(Boolean).join("；");
  return lines;
}

// Direct interventions already require an awake local witness. The generic
// story opportunity path records co-location but can count a sleeping actor.
// Recover its actual sleep state at the committed fact, not at request time.
export function observedAwake(engine: Pick<SimulationEngine,"historyBetween"> | undefined, actor: string, load:()=>ReturnType<typeof storyView>) {
  let story: ReturnType<typeof storyView> | undefined;
  return (m:Memory) => {
    if (!engine) return false;
    story ??= load();
    let root = story.observations.filter(o=>o.observer===actor)[Number(m.original.slice(2))];
    if (!root || root.at!==m.at) return false;
    while (root?.source) root = story.observations[Number(root.source.slice(2))];
    const fact = root?.fact ? story.facts[Number(root.fact.slice(2))] : undefined;
    if (root?.channel!=="witnessed" || !fact) return false;
    if (fact.kind==="intervention") return true;
    // The official town's only sleep action is shorter than one day. Start and
    // interruption/resumption/completion are journaled; its scene clock is not.
    const notes = engine.historyBetween(fact.at-DAY_MS,fact.at,new Set(["life.action","story.fact"]));
    let asleep = false;
    for (const note of notes) {
      if (note.id==="story.fact" && (note.payload as {id?:string})?.id===fact.id) return !asleep;
      if (note.id!=="life.action") continue;
      const action = note.payload as Fact;
      if (action.actor!==root.observer || action.action!=="sleep" || action.phase==="progress") continue;
      asleep = action.phase==="start" || action.phase==="resume";
    }
    return false;
  };
}

export function speakerFrame(s: InteractionState, config: InteractionOptions, frame: Frame, actor: string, at: number,
  engine?: SimulationEngine, completeEvidence = false, current?:string, dialogueInWindow=false) {
  const turns:Turn[]=[];
  for(const t of Object.values(s.turns)){
    if(t.id===current)break;
    if(t.actor===actor&&t.at<=at)turns.push(t);
  }
  // A question about an event may use the old evidence or two-pair path.
  // Neither is a back door to withdrawn speech or a day already reviewed.
  const book=config.voiceBook;
  const personal=book?.actor===actor&&turns.length&&(!dialogueInWindow||frame.recent.length)?
    personalBook(s,book,turns,at,sharedMemory(book,turns,at)):undefined;
  const privateLine=(id:string)=>personal&&(personal.hidden.has(id)||personal.reviewed(id));
  const memories = new Map(s.memories[actor]!.map(m=>[m.ref,m]));
  const labels = config.actorClaimView!, witnessed = observedAwake(engine,actor,()=>storyView(engine!));
  let underlying: ReturnType<typeof storyView> | undefined, own:ReturnType<typeof storyView>["observations"]|undefined;
  function hidden(m:Memory) {
    if(!engine||m.source!=="claim")return false;
    underlying??=storyView(engine);
    own??=underlying.observations.filter(o=>o.observer===actor&&o.at<=at);
    return protectedObservation(underlying,own[Number(m.original.slice(2))]);
  }
  function source(m: Memory): string {
    if (m.at > at || hidden(m)) return "";
    // The voice window already supplies heard exchanges, and older fragments
    // have their own topic/correction rules. Diary anchors cannot bypass them.
    if((m.source==="heard"||m.source==="reply")&&(dialogueInWindow||privateLine(m.original)))return "";
    if (m.source === "heard") {
      const t = s.turns[m.original];
      const quote = t?.actor === actor ? heard(t,at) : "";
      return quote ? "来话（是对方的说法）：" + quote : "";
    }
    if (m.source === "reply") return "我当时说过（不代表事实已证实）：" + m.text.slice("我说：".length);
    if (m.source !== "claim") return m.text;
    // The historical k-* source has an authored channel prefix and label.
    // Match that exact label, never replace substrings in a user's words or fiction.
    const colon = m.text.indexOf("：");
    const label = m.text.slice(colon+1);
    if (Object.hasOwn(labels,label)) {
      const projected = labels[label];
      return projected && (!projected.witness || witnessed(m)) ? m.text.slice(0,colon+1)+projected.text : "";
    }
    // Optional catalog domains/extensions may have only an internal technical tag.
    return label.startsWith("divine-") ? "" : m.text;
  }
  function item(e: Evidence): Evidence[] {
    const m = memories.get(e.ref);
    if (!m || m.at>at || hidden(m)) return [];
    if(config.rSeriesRecall&&frame.recalled?.refs.includes(e.ref))return [e];
    if(config.rSeriesMemoryRevisions&&frame.memoryRevisionRefs?.includes(e.ref))return [e];
    let content: string;
    if (m.source === "summary") {
      const [id,index] = m.original.split(".");
      const page = s.pages[id!];
      const summary = page?.result?.summaries[Number(index)];
      if (page?.actor!==actor || !summary) return [];
      // Give a successfully recalled summary its attributable basis, not its prose
      // (which may mix speculation, raw claims and old narrator attribution).
      const refs = new Set(summary.refs);
      const anchors = page.frame.evidence.filter(e=>refs.has(e.ref)).flatMap(e=>{
        const base = memories.get(e.ref);
        return base && base.source!=="summary" && base.at<=m.at ? [source(base)] : [];
      }).filter(Boolean);
      content = anchors.length ? "日记记得的是："+anchors.join("；") : "";
    } else content = source(m);
    if (!content) return [];
    const [,date] = /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2} )/u.exec(e.text) ?? [];
    return [{ref:e.ref,text:(date??"")+(completeEvidence ? content : content.slice(0,160))}];
  }
  const recent = completeEvidence ? [] : frame.recent.flatMap(pair=>{
    const matches = turns.filter(t=>t.reply && !t.reply.perspective && t.reply.at<=at &&
      pair.player===(t.input??"").slice(0,90) && pair.reply===t.reply.text.slice(0,100));
    if (!matches.length||matches.some(t=>privateLine(t.id))) return [];
    // An old frame does not identify the turn. If identical older snippets had
    // different scopes, retain the character's line without guessing the quote.
    const quotations = new Set(matches.map(t=>heard(t,at).slice(0,90)));
    return [{player:quotations.size===1 ? [...quotations][0]! : "",reply:pair.reply}];
  });
  const now=current?s.turns[current]:undefined;
  return {profile:speakerProfile(config,frame.profile,turns.some(t=>heard(t,at)),!!now&&now.actor===actor&&!!heard(now,at)),
    evidence:frame.evidence.flatMap(item),recent};
}
