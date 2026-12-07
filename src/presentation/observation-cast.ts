import type {PreviewAssets,PreviewCast} from "./preview.ts";
import type {ResolvedScene} from "./types.ts";

/** Injected by the 3D entry only. Importing the text game never pulls three.js, a model, or an SDK. */
type CastFactory=(host:HTMLElement,scene:ResolvedScene,media:PreviewAssets,warning:()=>void)=>PreviewCast;
let factory:CastFactory|undefined;
export function installObservationCast(make:CastFactory){factory=make;}
export const observationCast=()=>factory;
