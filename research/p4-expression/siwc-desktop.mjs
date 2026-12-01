import { app, safeStorage, shell } from "electron";
import { readFile, open } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { runBatch } from "./siwc-benchmark.mjs";

const flags = process.argv.slice(2);
const value = (flag) => flags.includes(flag) ? flags[flags.indexOf(flag)+1] : undefined;
app.setName("Shoujo Plan P4 Research");
try {
  await app.whenReady();
  const sdk = value("--sdk");
  if (!sdk || !isAbsolute(sdk)) throw Error("请指定本机已构建的官方 DevKit dist/index.js 的绝对路径");
  const { createChatGPT } = await import(pathToFileURL(sdk).href);
  if (!safeStorage.isEncryptionAvailable() || (process.platform==="linux" && safeStorage.getSelectedStorageBackend()==="basic_text")) {
    throw Error("系统安全存储不可用，停止。请用 Windows/macOS 或启用 Linux 系统密钥环。");
  }
  const client = createChatGPT({
    appName: "Shoujo Plan P4 Research", appId: "shoujo-plan-p4-research", redirectPort: 0, sendHostId: true,
    storageDir: resolve(app.getPath("appData"),"ShoujoPlanP4Research","chatgpt"),
    credentialEncryption: {
      id:"electron-safe-storage-v1",
      isAvailable:()=>safeStorage.isEncryptionAvailable(),
      encrypt:value=>safeStorage.encryptString(value),
      decrypt:value=>safeStorage.decryptString(Buffer.from(value)),
    },
    openBrowser(url) {
      const parsed = new URL(url);
      if (parsed.origin !== "https://auth.openai.com" || parsed.username || parsed.password) throw Error("拒绝非官方授权地址");
      return shell.openExternal(url);
    },
  });
  if (flags.includes("--disconnect")) {
    await client.disconnect();
    console.log("已断开选中的研究应用连接。");
  } else {
    if (flags.includes("--sign-in")) await client.signIn({signal:AbortSignal.timeout(180000)});
    if (!(await client.getSession()).sharing) throw Error("还没有对本研究应用授权 ChatGPT 额度。请用 --sign-in，在系统浏览器亲自确认。");
    if (flags.includes("--models") || !value("--prompts")) {
      console.log(JSON.stringify((await client.listModels({signal:AbortSignal.timeout(30000)})).map(m=>m.slug),null,2));
    } else {
      const { model, limit, result } = {model:value("--model"),limit:Number(value("--limit")??4),result:value("--out")};
      if (!result) throw Error("指定 --out，结果只写本地新文件");
      const requests = JSON.parse((await readFile(value("--prompts"),"utf8")).replace(/^\uFEFF/, ""));
      const selected=value("--case");
      const subset=selected?requests.filter(r=>r.caseId===selected):requests;
      if(selected&&subset.length!==4) throw Error("评测输入未找到完整四组");
      const handle=await open(result,"wx",0o600); // Check destination before spending quota.
      let evidence;
      try {
        evidence=await runBatch(client,subset,{model,limit,status:x=>console.log(x.caseId,x.arm)});
        await handle.writeFile(JSON.stringify(evidence,null,2)+"\n");
      } finally { await handle.close(); }
      console.log(JSON.stringify({completed:evidence.results.length,stopped:evidence.stopped}));
      if (evidence.stopped) process.exitCode=1;
    }
  }
} catch (e) {
  // Use an allowlist for own messages; never print a network diagnostic or OAuth data.
  const msg=typeof e?.message==="string"&&/^(请指定本机|系统安全存储|还没有对|指定 --out|需用 --model|只允许|评测输入)/.test(e.message)?e.message:null;
  const code=typeof e?.code==="string"&&/^[a-z0-9_-]{1,80}$/i.test(e.code)?e.code:"LOCAL_RUN_FAILED";
  console.error(msg??code);process.exitCode=1;
} finally { app.exit(process.exitCode??0); }
