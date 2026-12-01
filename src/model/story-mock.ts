import type { Json } from "../core/json.ts";
import { parseJson } from "../story/schema.ts";

// Fixed recorded proposals cross the same input boundary as a later model adapter.
const draft = `{
 "id":"reading-recommendation","version":1,"entry":"offer","deadline":1500,"size":"small",
 "nodes":{
  "offer":{"kind":"choice","start":10,"end":70,"importance":2,
   "score":{"actor":"lead","threshold":12,"base":9,"trait":"hobby","weight":0.6},
   "branches":[{"on":"accept","next":"followup","tag":"book-recommended","observations":[{"actor":"lead","channel":"notified","tag":"book-recommended"}]},
    {"on":"decline","next":"completed","tag":"recommendation-refused"}]},
  "followup":{"kind":"objective","start":1440,"end":1490,
   "branches":[{"on":"done","next":"completed","tag":"recommendation-resolved","effects":[{"type":"mood","actor":"lead","key":"joy","delta":2}]}]}
 }
}`;

export function mockStoryProposal(revision = false): Json {
  const data = parseJson(draft) as { version: number; nodes: { followup: { start: number } } };
  if (revision) {
    data.version = 2;
    data.nodes.followup.start = 1430;
  }
  return data;
}
