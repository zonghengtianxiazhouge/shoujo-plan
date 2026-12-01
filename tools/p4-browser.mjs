import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

export async function checkInteractionBrowser(page, url, p3Save) {
  await page.goto(url);
  await page.getByRole("link",{name:"进入 P4 交流与日记试验场"}).click();
  assert.equal(new URL(page.url()).search,"?mode=p4");
  await page.locator("summary",{hasText:"任务模型配置"}).click();
  await page.getByLabel("模型配置 JSON").fill('{"defaults":{"provider":"mock"},"tasks":{"daily":{"maxOutput":256}}}');
  await page.getByRole("button",{name:"应用配置"}).click();
  await page.locator("summary",{hasText:"任务模型配置"}).click();
  await page.getByRole("button",{name:"暂停",exact:true}).click();
  await page.getByLabel("跟她说").fill("辛苦啦。我的书签暗号是青瓷。");
  await page.getByRole("button",{name:"发送",exact:true}).click();
  assert.match(await page.locator("#p4-thread").innerText(),/等待处理/);
  await page.getByRole("button",{name:"启用离线示例"}).click();
  await page.waitForFunction(()=>document.querySelector("#p4-thread").textContent.includes("固定示例"));
  assert.match(await page.locator("#p4-thread").innerText(),/回执/);
  await page.getByLabel("交流角色").selectOption("friend");
  assert.doesNotMatch(await page.locator("#p4-thread").innerText(),/青瓷/);
  assert.equal(await page.locator("#history").isVisible(),false);
  await page.getByLabel("交流角色").selectOption("lead");
  await page.getByRole("button",{name:"停用离线示例"}).click();
  await page.getByRole("button",{name:"推进一天",exact:true}).click();
  assert.match(await page.locator("#p4-diary").innerText(),/未生成/);
  await page.getByRole("button",{name:"启用离线示例"}).click();
  await page.waitForFunction(()=>document.querySelector("#p4-diary").textContent.includes("固定示例"));
  const first=await page.locator("#p4-date").inputValue();
  const written=await page.locator("#p4-diary").innerText();
  await page.getByRole("button",{name:"推进一天",exact:true}).click();
  await page.waitForFunction(()=>document.querySelector("#p4-date").options.length===2);
  await page.getByLabel("虚拟日期").selectOption(first);
  assert.equal(await page.locator("#p4-diary").innerText(),written);
  const [download]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"导出手动存档"}).click()]);
  const content=await readFile(await download.path());
  // Interrupt the new session's service display while the previous offline runner is still in use.
  await page.locator("#p4-service").evaluate(button => {
    const text = Object.getOwnPropertyDescriptor(Node.prototype, "textContent");
    Object.defineProperty(button, "textContent", {
      configurable: true, get: text.get,
      set(value) {
        if (value === "启用离线示例") {
          delete this.textContent;
          throw new Error("测试交流显示中断");
        }
        text.set.call(this, value);
      },
    });
  });
  await page.locator("#import").setInputFiles({name:"interrupted.json",mimeType:"application/json",buffer:content});
  await page.locator("#status").filter({hasText:/导入失败.*测试交流显示中断/}).waitFor();
  assert.equal(await page.locator("#p4-service").innerText(), "停用离线示例");
  await page.locator("#import").setInputFiles({name:"p4.json",mimeType:"application/json",buffer:content});
  await page.waitForFunction(()=>document.querySelector("#status").textContent==="已导入手动存档。");
  assert.match(await page.locator("#p4-mode").innerText(),/纯程序模式/);
  await page.getByLabel("虚拟日期").selectOption(first);
  assert.equal(await page.locator("#p4-diary").innerText(),written);
  await page.screenshot({path:"dist/p4-evidence/offline-entry.png",fullPage:true});
  await page.locator("#import").setInputFiles({name:"p3.json",mimeType:"application/json",buffer:p3Save});
  await page.waitForFunction(()=>document.querySelector("#status").textContent.includes("已导入 P3"));
  assert.match(await page.locator("#p4-thread").innerText(),/还没有对话/);
  assert.equal(await page.locator("#p4-date option").count(),0);
  await page.close();
}
