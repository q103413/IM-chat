import { chromium } from "playwright-core";
import { base, prefix, token } from "./client.mjs";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const errors = [];
console.log(prefix);
async function page(n) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 850 } });
  p.setDefaultTimeout(5000);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => {
    if (r.status() >= 400 && r.status() !== 401)
      errors.push(r.status() + " " + r.url());
  });
  await p.goto(base);
  await p.locator(".entry").first().waitFor();
  await p.getByTitle("设置", { exact: true }).click();
  await p.getByText("注册新账号", { exact: true }).click();
  await p.getByPlaceholder("你的昵称").fill("联调" + n);
  await p.getByPlaceholder("字母、数字或下划线").fill(prefix + n);
  await p.getByPlaceholder("至少 8 位").fill(token());
  await p.getByRole("button", { name: "注册并进入" }).click();
  await p.locator(".welcome").waitFor();
  return p;
}
let a, b;
try {
  a = await page(1);
  b = await page(2);
  await b.getByTitle("发起聊天", { exact: true }).click();
  await b
    .locator(".chooser button")
    .filter({ hasText: prefix + "1" })
    .click();
  await b.getByText("开始聊天", { exact: true }).click();
  await b.locator(".composer textarea").fill("这是一条跨浏览器的消息");
  await b.locator(".composer textarea").press("Enter");
  await a
    .locator(".bubble.text")
    .getByText("这是一条跨浏览器的消息")
    .or(a.locator(".bubble.text").filter({ hasText: "跨浏览器" }))
    .first()
    .waitFor();
  await a.locator(".message").last().hover();
  await a.getByTitle("更多操作", { exact: true }).last().click();
  await a.getByText("引用回复", { exact: true }).click();
  await a.locator(".composer textarea").fill("成功收到！");
  await a.locator("button.send").click();
  await b.locator(".bubble .quote").waitFor();
  await a.locator(".message.own").last().hover();
  await a.getByTitle("更多操作", { exact: true }).last().click();
  await a.getByText("收藏消息", { exact: true }).click();
  await a.getByTitle("收藏", { exact: true }).click();
  await a.locator(".hit").filter({ hasText: "成功收到" }).waitFor();
  await b.getByTitle("搜索聊天记录").click();
  await b.locator(".modal .search input").fill("成功收到");
  await b.locator(".modal .hit").first().waitFor();
  await b.keyboard.press("Escape");
  await b
    .locator("input[type=file]")
    .last()
    .setInputFiles({
      name: "meeting.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("notes"),
    });
  await b.locator("button.send").click();
  await a.locator(".bubble.file").waitFor();
  await b.reload();
  await b.locator(".bubble.file").waitFor();
  await b.locator(".message.own").last().hover();
  await b.getByTitle("更多操作", { exact: true }).last().click();
  await b.getByText("撤回消息", { exact: true }).click();
  await b.getByText("确认撤回", { exact: true }).click();
  await a.locator(".date").filter({ hasText: "撤回了一条消息" }).waitFor();
  await b.getByTitle("关闭特效").click();
  await b.getByTitle("开启特效").click();
  await b.getByTitle("浅色模式").click();
  assert.equal(await b.locator("html").getAttribute("data-theme"), "");
  await b.getByTitle("深色模式").click();
  assert.equal(await b.locator("html").getAttribute("data-theme"), "dark");
  await b.setViewportSize({ width: 390, height: 844 });
  await b.locator("nav").waitFor();
  await b.locator(".entry").first().click();
  await b.locator(".composer textarea").fill("移动端测试");
  await b.locator("button.send").click();
  await a.locator(".bubble").filter({ hasText: "移动端测试" }).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "PASS browser registration, live DM, reply, star, search, file, reload, recall, dark mode, mobile",
  );
} catch (e) {
  for (let p of [a, b])
    if (p)
      await p.screenshot({
        path: "build/error" + (p === a ? "a" : "b") + ".png",
      });
  console.error(errors);
  throw e;
} finally {
  await browser.close();
}
