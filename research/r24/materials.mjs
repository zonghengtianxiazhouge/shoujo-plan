import { readFile } from "node:fs/promises";

const read=name=>readFile(new URL("./author/"+name,import.meta.url),"utf8");
export const authorCommit="3ea7335952c5cbdd56f64b2b02df4af3210ace46";
export async function loadMaterials() {
  const [views,directions,corpus]=await Promise.all(["persona-views.json","expression-directions.md","dialogue-corpus.jsonl"].map(read));
  return {views:JSON.parse(views),directions,corpus:corpus.trimEnd().split(/\r?\n/u).map(line=>JSON.parse(line))};
}
