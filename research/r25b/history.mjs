import {msg} from "./service.mjs";

export const deliveredMio=t=>!t.studyOnly&&!t.mio?.studyOnly&&Number.isFinite(t.mio?.deliveredAt)?t.mio:null;

export const studyDraft=t=>t.draft??((t.studyOnly||t.mio?.studyOnly)?t.mio:null);

export function draftMessage(t){
  // Old study archives used mio.studyOnly and a field named deliveredAt for
  // candidates. Preserve the text, never promote that timestamp to delivery.
  const draft=studyDraft(t);
  return draft?msg("developer","未送达的研究草稿（仅作同轨续写参考；不是澪在游戏里说过的话，也不是事实或回执）："+
    JSON.stringify(draft.text)):null;
}
