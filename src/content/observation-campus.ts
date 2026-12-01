import { campusLife } from "./story-lab.ts";
import { open } from "../life/places.ts";

// Playable front-end fixture. The P2/P3 labs and their rulesets stay unchanged.
export function observationCampus(startMs: number) {
  const life = campusLife();
  life.id = "observation-campus.v1";
  life.places.classroom!.label = "高二教室";
  life.places.room!.label = "起居室";
  life.places.school!.label = "学校";
  life.actors.lead!.label = "少女";
  life.actors.friend!.label = "同学";
  life.actions.homework = { ...life.actions.study!, label: "写作业", place: "classroom", exact: true,
    auto: { base: 8, minimum: 1, localOnly: true } };
  const day = new Date(startMs).getUTCDay();
  if (day > 0 && day < 6 && open(life, { closed: [] }, "classroom", startMs)) life.actors.lead!.place = "classroom";
  return life;
}
