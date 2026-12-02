import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { TaskPort, TaskRequest } from "../src/model/tasks.ts";

export const digest = (text: string) => createHash("sha256").update(text).digest("hex");
export class MissingAgentResponse extends Error {}
export type RecordedCall = {
  id: string; task: string; inputSha256: string; outputSha256: string;
  inputBytes: number; outputBytes: number; request: string; response: string;
};

/** File-backed experimental transport. It never invents a missing model answer.
 * Run once to export the next exact request, answer it with an isolated agent,
 * then rerun from the seed. Completed requests are replayed byte for byte.
 * This avoids making human/agent orchestration time a game-network timeout.
 */
export function recordedAgentPort(directory: string, route: string, exportMissing = false) {
  if (!/^[a-z0-9-]+$/.test(route)) throw new Error("Invalid experiment route");
  let sequence = 0;
  const calls: RecordedCall[] = [];
  const missing: { id: string; request: string; response: string }[] = [];
  const port: TaskPort = { async respond(request: TaskRequest) {
    const inputSha256 = digest(JSON.stringify({ task: request.task, system: request.system, prompt: request.prompt }));
    const id = `${String(++sequence).padStart(2,"0")}-${request.task}-${inputSha256.slice(0,12)}`;
    const folder = join(directory,route), inputFile = join(folder,id+".request.json"), outputFile = join(folder,id+".response.txt");
    let text: string;
    try { text = await readFile(outputFile,"utf8"); }
    catch (error) {
      if (!(error instanceof Error) || !("code" in error) || error.code !== "ENOENT") throw error;
      const entry = {id,request:inputFile,response:outputFile};
      missing.push(entry);
      if (exportMissing) {
        await mkdir(folder,{recursive:true});
        await writeFile(inputFile,JSON.stringify({ version:1, route, id, task:request.task, inputSha256,
          modelRequested:"gpt-6.2-astra", contextIsolation:"new subagent with fork_turns=none; request only; no repository reads",
          system:request.system, prompt:request.prompt },null,2)+"\n");
      }
      throw new MissingAgentResponse(`Missing isolated model response: ${outputFile}`);
    }
    const recorded = JSON.parse(await readFile(inputFile,"utf8")) as { inputSha256:string; system:string; prompt:string; task:string };
    if (recorded.inputSha256 !== inputSha256 || recorded.system !== request.system ||
        recorded.prompt !== request.prompt || recorded.task !== request.task) throw new Error("Request replay mismatch");
    calls.push({id,task:request.task,inputSha256,outputSha256:digest(text),
      inputBytes:Buffer.byteLength(request.system+request.prompt),outputBytes:Buffer.byteLength(text),
      request:inputFile,response:outputFile});
    return {text};
  } };
  return {port,calls,missing,assertComplete() {
    if (missing.length) throw new MissingAgentResponse(JSON.stringify(missing));
  }};
}
