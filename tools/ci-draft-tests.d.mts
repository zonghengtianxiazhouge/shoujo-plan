export interface DraftPlan {
  mode: "none" | "focused" | "fallback";
  tests: string[];
}
export function planDraftTests(root: string, changedPaths: readonly string[] | null, trackedPaths: readonly string[]): DraftPlan;
