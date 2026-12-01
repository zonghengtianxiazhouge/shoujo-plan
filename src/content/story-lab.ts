import type { Json } from "../core/json.ts";
import { json } from "../core/json.ts";
import type { LifeConfig } from "../life/types.ts";
import { parseJson } from "../story/schema.ts";
import type { StoryOptions } from "../story/runtime.ts";
import { lifeLab } from "./life-lab.ts";

export function campusLife() {
  const life = json(lifeLab) as unknown as LifeConfig;
  life.id = "story-lab.v1";
  life.inventoryCaps.notebook = 3;
  life.inventoryCaps.zine = 8;
  life.actors.lead!.resources.notebook = 1;
  life.actors.friend!.resources.notebook = 0;
  life.places.shop!.facilities!.push("books");
  life.actions["book-browse"] = {
    label: "在书柜挑书", place: "shop", facility: "books", channels: ["body", "attention"], tags: ["awake"],
    minutes: 28, intensity: .12, interrupt: false, phases: [{ at: 1, resources: { coins: -3, zine: 1 } }],
  };
  life.actions["return-notebook"] = {
    label: "在教室交还笔记", place: "classroom", channels: ["attention", "hands"], tags: ["awake"], minutes: 2,
  };
  return life;
}

export const borrowDraft = (): Json => parseJson(`{
 "id":"borrow-notebook","version":1,"entry":"ask","deadline":4080,"size":"large",
 "traits":[{"actor":"lead","key":"trust","delta":2,"on":"completed"},{"actor":"lead","key":"trust","delta":-2,"on":"failed"}],
 "nodes":{
  "ask":{"kind":"choice","start":120,"end":320,"importance":3,
   "conditions":[{"type":"open","place":"school"},{"type":"resource","actor":"lead","key":"notebook","op":"gte","value":1}],
   "score":{"actor":"lead","threshold":15,"base":11,"trait":"trust","weight":0.45,"other":"friend","relationWeight":0.1},
   "branches":[{"on":"accept","next":"return","tag":"notebook-lent","effects":[{"type":"resource","actor":"lead","key":"notebook","delta":-1},{"type":"resource","actor":"friend","key":"notebook","delta":1},{"type":"relation","actor":"lead","other":"friend","delta":3}],"observations":[{"actor":"lead","channel":"notified","tag":"notebook-lent"},{"actor":"friend","channel":"notified","tag":"notebook-lent"}]},
    {"on":"decline","next":"completed","tag":"loan-refused","observations":[{"actor":"friend","channel":"notified","tag":"loan-refused"}]}]},
  "return":{"kind":"choice","start":1500,"end":1730,"importance":3,
   "conditions":[{"type":"resource","actor":"friend","key":"notebook","op":"gte","value":1}],
   "score":{"actor":"friend","threshold":10,"base":2,"trait":"trust","weight":0.2},
   "branches":[{"on":"accept","next":"completed","tag":"notebook-returned","effects":[{"type":"resource","actor":"friend","key":"notebook","delta":-1},{"type":"resource","actor":"lead","key":"notebook","delta":1},{"type":"relation","actor":"lead","other":"friend","delta":5}],"observations":[{"actor":"lead","channel":"notified","tag":"notebook-returned"},{"actor":"friend","channel":"notified","tag":"notebook-returned"}]},
     {"on":"decline","next":"review","tag":"notebook-overdue","observations":[{"actor":"friend","channel":"notified","tag":"notebook-overdue"}]},
     {"on":"timeout","next":"review","tag":"return-window-missed"}]},
  "review":{"kind":"encounter","start":1560,"end":3220,"importance":4,
   "conditions":[{"type":"open","place":"school"},{"type":"present","actor":"lead","place":"classroom"},{"type":"resource","actor":"friend","key":"notebook","op":"gte","value":1},{"type":"fact","tag":"notebook-lent"}],
   "check":{"id":"teacher-check","actor":"lead","attribute":"knowledge","base":0.34,"weight":0.7,"maximum":1},
   "branches":[{"on":"pass","next":"completed","tag":"teacher-accepted","effects":[{"type":"resource","actor":"friend","key":"notebook","delta":-1},{"type":"resource","actor":"lead","key":"notebook","delta":1},{"type":"mood","actor":"lead","key":"ease","delta":5}],"observations":[{"actor":"lead","channel":"experienced","tag":"teacher-accepted","place":"classroom"}]},
    {"on":"fail","next":"failed","tag":"teacher-warned","effects":[{"type":"resource","actor":"friend","key":"notebook","delta":-1},{"type":"resource","actor":"lead","key":"notebook","delta":1},{"type":"mood","actor":"lead","key":"ease","delta":-8}],"observations":[{"actor":"lead","channel":"experienced","tag":"teacher-warned","place":"classroom"}]},
    {"on":"timeout","next":"expired","tag":"inspection-missed"}]}
 }
}`);

export const bookstoreDraft = (): Json => parseJson(`{
 "id":"bookstore","version":1,"entry":"invite","deadline":2820,"size":"medium",
 "nodes":{
  "invite":{"kind":"choice","start":480,"end":1260,"importance":3,
   "score":{"actor":"lead","threshold":20,"base":23,"trait":"hobby","weight":1,"other":"friend","relationWeight":0.2},
   "offer":{"actors":["lead","friend"],"action":"book-browse","places":["shop"],"earliest":2040,"latest":2180},
   "branches":[{"on":"accept","next":"visit","tag":"bookstore-promised","observations":[{"actor":"lead","channel":"notified","tag":"bookstore-promised"},{"actor":"friend","channel":"notified","tag":"bookstore-promised"}]},
    {"on":"decline","next":"completed","tag":"bookstore-declined","observations":[{"actor":"friend","channel":"notified","tag":"bookstore-declined"}]}]},
  "visit":{"kind":"objective","start":2010,"end":2240,"importance":4,"perform":true,
   "branches":[{"on":"done","next":"completed","tag":"bookstore-visited","effects":[{"type":"relation","actor":"lead","other":"friend","delta":4}],"observations":[{"actor":"lead","channel":"notified","tag":"bookstore-visited"},{"actor":"friend","channel":"notified","tag":"bookstore-visited"}]},
     {"on":"blocked","next":"failed","tag":"bookstore-absent","observations":[{"actor":"lead","channel":"notified","tag":"bookstore-absent"}]},
     {"on":"timeout","next":"expired","tag":"bookstore-too-late"}]}
 }
}`);

export const closureDraft = (): Json => parseJson(`{
 "id":"temporary-closure","version":1,"entry":"inspection","deadline":730,"size":"small",
 "nodes":{
  "inspection":{"kind":"objective","start":515,"end":520,"importance":0,
   "branches":[{"on":"done","next":"notice","tag":"building-inspection"}]},
  "notice":{"kind":"objective","start":520,"end":545,"importance":3,
   "branches":[{"on":"done","next":"reopen","tag":"class-canceled","observations":[{"actor":"lead","channel":"notified","tag":"class-canceled"}],
    "effects":[{"type":"environment","place":"school","closed":true},{"type":"schedule","actor":"lead","id":"lesson","minute":540,"duration":45,"place":"classroom","cancel":true}]}]},
  "reopen":{"kind":"objective","start":615,"end":675,"importance":1,
   "branches":[{"on":"done","next":"completed","tag":"school-reopened","effects":[{"type":"environment","place":"school","closed":false}]}]}
 }
}`);

export const campusStories = (): StoryOptions => ({
  initial: [{ id: "campus-loan", definition: borrowDraft() }],
  daily: [
    { key: "closure", days: [2], definition: closureDraft() },
    { key: "weekend-books", days: [5], definition: bookstoreDraft() },
  ],
});
