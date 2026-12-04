import type { ExperienceRules } from "../../interaction/lived-appraisal.ts";

// Program-owned anchors for experiences that already exist in the town.
// Model labels, reported speech and new story proposals cannot add entries.
export const townExperienceAppraisals={
  "friend-heard":{magnitude:54,valence:1},
  "shared-notes":{magnitude:52,valence:1},
  "study-help":{magnitude:46,valence:1},
  "study-tutor-return":{magnitude:57,valence:1},
  "budget-tight":{magnitude:63,valence:-1},
  "school-lag":{magnitude:58,valence:-1},
} satisfies ExperienceRules;
