import assert from "node:assert/strict";
import type { bindMioSession } from "../../src/app/mio-session.ts";
import { interactionView } from "../../src/interaction/state.ts";
import type { InteractionState, Turn } from "../../src/interaction/types.ts";
import { readManualSave, writeManualSave } from "../../src/storage/schemas.ts";

type Session = ReturnType<typeof bindMioSession>;

// Check the new turn, not merely a plausible answer left by an earlier one.
export function delivered(state:InteractionState,turn:Turn) {
  const job=state.jobs["v-"+turn.id];
  assert.ok(job,turn.id);
  assert.equal(job.owner,turn.id);
  assert.equal(job.actor,turn.actor);
  assert.equal(job.status,"done");
  assert.ok(turn.reply||turn.silence);
  assert.ok(!(turn.reply&&turn.silence));
  assert.ok((turn.reply?.at??turn.silence!.at)>=turn.at);
}

export async function receive(session:Session,input:string,pointedAt?:string) {
  const {engine}=session;
  const before=interactionView(engine).turns;
  await session.say(input,pointedAt);
  const state=interactionView(engine);
  const added=Object.values(state.turns).filter(t=>t.input!==null&&!before[t.id]);
  assert.equal(added.length,1,input);
  const turn=added[0]!;
  assert.equal(turn.input,input);
  assert.equal(turn.actor,"lead");
  assert.equal(turn.pointedAt,pointedAt);
  assert.ok(turn.receipt,input);
  delivered(state,turn);
  const at=turn.reply?.at??turn.silence!.at;
  assert.ok(turn.at<=turn.receipt.at&&turn.receipt.at<=at&&at<=engine.nowMs);
  return {...turn,receipt:turn.receipt};
}

export async function exchange(session:Session,input:string,pointedAt?:string) {
  const turn=await receive(session,input,pointedAt);
  assert.ok(turn.reply,input);
  return {...turn,reply:turn.reply};
}

// A simulation fixture must preserve the owner, receipt and spoken outcome,
// not recover an equivalent-looking sentence by asking the model again.
export function voiceArchive(engine:Session["engine"]) {
  const live=engine.snapshot(),snapshot=readManualSave(writeManualSave(live));
  assert.deepEqual(snapshot,live);
  return snapshot;
}
