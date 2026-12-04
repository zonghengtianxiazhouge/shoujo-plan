// Pre-registered before running the first new request. Public holdout and
// private final questions are not imported by this file or the author loader.
export const diagnostic=["day2-1","day2-3","day2-4","unavailable"];
export const screeningNumbers=[1,5,8,11,14,19,21,24,30,34,42,46,49,54,57,61];
export const screeningArms=["L-A","L-B","L-C","L-D1","L-E0","L-E1","L-E2","L-E4-fixed","L-E4-match"];
export const repetitions=3;
export const explorationSeed=20261206;
export const r23Commit="1e2fdddbd7e757d41f4ffd723d5f488d8b5e8fda";
export const r22Commit="9e4b9567152324135b5c81ced9b0a29fef5fe249";
export const reportFields=["自然度","接话准确","人格辨识","自主与关系适配","连续性"];
export const reviewChoices=["左","右","平局","都不好","看不出"];

export function shuffled(rows,seed) {
  const out=[...rows];
  for(let i=out.length-1;i>0;i--){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const j=seed%(i+1);
    [out[i],out[j]]=[out[j],out[i]];
  }
  return out;
}
