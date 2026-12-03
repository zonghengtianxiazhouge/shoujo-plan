import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { mioCorpusV1 } from "../../src/content/town/mio-language.ts";
import { editLanguageSamples, readLanguageSamples } from "../../src/interaction/language-corpus.ts";

const [action,file,id,draft]=process.argv.slice(2);
if (!file || !["seed","draft","reject","freeze"].includes(action) || action!=="seed" && !id || action==="draft" && !draft)
  throw Error("用法：node research/r2/corpus.mjs seed <新语料文件> | draft <语料文件> <编号> <条目.json> | reject/freeze <语料文件> <编号>");
const path=resolve(file);
const read=async name=>JSON.parse(await readFile(name,"utf8"));
const result=action==="seed" ? mioCorpusV1 : editLanguageSamples(readLanguageSamples(await read(path)),id,action,
  action==="draft" ? await read(resolve(draft)) : undefined);
await writeFile(path,JSON.stringify(result,null,2)+"\n",{flag:action==="seed"?"wx":"w"});
console.log(action==="seed" ? `已写入 ${result.length} 条固定试验样本` : `${id}：${result.find(x=>x.id===id).status}`);
