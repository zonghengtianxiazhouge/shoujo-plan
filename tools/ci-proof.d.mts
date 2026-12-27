export interface MergeTree {
  base: string;
  head: string;
  tree: string;
}
export interface WorkflowRun {
  event?: string;
  status?: string;
  conclusion?: string;
  head_sha?: string;
  head_repository?: { id?: number | string } | null;
  id?: number | string;
  run_attempt?: number | string | undefined;
}
export function checkedPullMerge(payload:unknown,env:Record<string,string|undefined>,read?:(...args:string[])=>string):MergeTree|null;
export function windowsCheckout(payload:unknown,env:Record<string,string|undefined>,read?:(...args:string[])=>string):
  {event:string;checkout:string;tree:string;runId:string;attempt:string;base?:string;head?:string;pr?:number};
export function normalMerge(parents: readonly string[], before: string, tree: string): MergeTree | null;
export function acceptedRun(run: WorkflowRun, merge: MergeTree | null, repositoryId: number | string): boolean;
export function matchesProof(proof: unknown, merge: MergeTree, run: WorkflowRun): boolean;
