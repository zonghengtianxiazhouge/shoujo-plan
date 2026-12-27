import { officialTown } from "../../src/app/town-session.ts";
import { directPower } from "../../src/divine/runtime.ts";
import { supportPlan } from "../../src/content/town/interventions.ts";
import { writeManualSave } from "../../src/storage/schemas.ts";

// Save real engine outputs, not hand-authored action fixtures. Same seed as
// the formal player. Two optional invitations use its unlocked public power.
export function samplesAt(minutes) {
  const t=officialTown(),e=t.start(undefined,"aoniwa"),origin=e.nowMs,samples=new Map();
  for(const m of [...minutes].sort((a,b)=>a-b)){
    e.advanceVirtual(origin+Math.round(m*60000)-e.nowMs);
    samples.set(m,writeManualSave(e.snapshot()));
  }
  for(const [key,m] of [["friend",10080],["reading",9839]]){
    const candidate=t.start(undefined,"aoniwa");
    candidate.advanceVirtual(6*86400000);
    directPower(candidate,"topic",supportPlan(key,candidate.nowMs,"topic"));
    candidate.advanceVirtual(origin+m*60000-candidate.nowMs);
    samples.set(m,writeManualSave(candidate.snapshot()));
  }
  return {t,e,origin,samples};
}
