import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { Session, base, sleep, token } from "./client.mjs";

const writer = await new Session(process.env.NODE_A).register(1);
const reader = await new Session(process.env.NODE_B).register(2);
const outsider = await new Session().register(3);
const { room } = await writer.call("action", {
  op: "direct",
  users: [reader.id],
});
const messages = [];
// Cross two page boundaries with both text and files. Respect the send limit.
for (let i = 0; i < 124; i++) {
  if (i && i % 40 === 0) await sleep(1050);
  let body;
  if (i < 62) {
    body = { client: token(), room, body: "回溯测试-" + i };
  } else {
    body = new FormData();
    body.set("client", token());
    body.set("room", room);
    body.set("file", new Blob(["test"]), "note-" + i + ".txt");
  }
  const { id } = await writer.call("send", body);
  messages.push(id);
  if (i < 62)
    await reader.call("action", { op: "star", room, id, value: true });
}
const id = messages[0];
const reply = await writer.call("send", {
  room,
  client: token(),
  reply: id,
  body: "引用最早的消息",
});
const history = (params, session = reader) =>
  session.call("messages?" + new URLSearchParams({ room, ...params }));
assert.deepEqual(
  (await history({ after: id })).map((m) => m.id),
  messages.slice(1, 61),
);
assert.deepEqual(
  (await history({ before: messages[2] })).map((m) => m.id),
  [messages[1], id],
);
assert.equal((await history({ id }))[0].starred, true);
assert.deepEqual(await history({ id }, outsider), []);
assert.deepEqual(await history({ after: id }, outsider), []);
assert.deepEqual(await history({ mode: "stars" }, writer), []);
console.log("PASS cursor order, boundaries, membership and private stars");

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 850 } });
page.setDefaultTimeout(7000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const click = (name) => page.getByRole("button", { name, exact: true }).click();
async function more(selector, count) {
  await click("加载更多");
  await page
    .locator(selector)
    .nth(count - 1)
    .waitFor();
  assert.equal(await page.locator(selector).count(), count);
}
try {
  let disconnect;
  await page.routeWebSocket("**/ws", (socket) => {
    const server = socket.connectToServer();
    disconnect = () => server.close();
  });
  await page
    .context()
    .addCookies([
      { name: "lumen", value: reader.cookie.split("=")[1], url: base },
    ]);
  await page.goto(base);
  await page.locator("#m" + reply.id).waitFor();
  await click("共享文件");
  await more(".modal .attachment", 62);
  await page.keyboard.press("Escape");
  await click("文件");
  await page.route(
    (url) => url.pathname === "/api/messages" && url.searchParams.has("before"),
    (route) => route.fulfill({ status: 503, json: { error: "临时中断" } }),
    { times: 1 },
  );
  await click("加载更多");
  await click("临时中断，点击重试");
  await page.locator(".side .hit").nth(61).waitFor();
  assert.equal(await page.locator(".side .hit").count(), 62);
  await click("收藏");
  await more(".side .hit", 62);
  const firstStar = page
    .locator(".side .result")
    .filter({ hasText: "回溯测试-0" });
  await firstStar.getByTitle("取消收藏").click();
  await firstStar.waitFor({ state: "detached" });
  assert.equal(await page.locator(".side .hit").count(), 61);
  await click("消息");
  const search = page.locator(".side .search input");
  const slow = (url) => url.searchParams.get("q") === "note";
  await page.route(slow, async (route) => {
    await sleep(500);
    await route.continue();
  });
  const started = page.waitForRequest((r) => slow(new URL(r.url())));
  const cancelled = page.waitForEvent("requestfailed", (r) =>
    slow(new URL(r.url())),
  );
  await search.fill("note");
  await started;
  await search.fill("回溯测试");
  await cancelled;
  await more(".side .hit", 62);
  await page.locator(".side .hit").filter({ hasText: "回溯测试-0" }).click();
  await click("定位到原消息");
  await page.locator("#m" + id + ".located").waitFor();
  assert.equal(await page.locator(".feed .message").count(), 61);
  await disconnect();
  await page.getByText("重新连接中", { exact: true }).waitFor();
  await writer.call("action", { op: "edit", room, id, text: "断线期间编辑" });
  await page.locator(".located").filter({ hasText: "断线期间编辑" }).waitFor();
  console.log(
    "PASS page retry, search cancellation and reconnect during history browsing",
  );
  const unread = await writer.call("send", {
    room,
    client: token(),
    body: "阅读期间的新消息",
  });
  await page.locator(".entry em").waitFor();
  assert.equal(await page.locator("#m" + unread.id).count(), 0);
  await click("加载更新的消息");
  await page.locator("#m" + messages[120]).waitFor();
  assert.equal(await page.locator(".feed .message").count(), 121);
  assert.equal((await reader.call("state")).rooms[0].unread, 1);
  await click("回到最新消息");
  await page.locator("#m" + unread.id).waitFor();
  await page.locator(".entry em").waitFor({ state: "detached" });
  console.log(
    "PASS search, stars, files, locating messages and unread position",
  );

  await click("搜索聊天记录");
  await page.locator(".modal .search input").fill("回溯测试");
  await more(".modal .hit", 61);
  await page.keyboard.press("Escape");
  await click("加载更早的消息");
  await page.locator("#m" + messages[6]).waitFor();
  await click("加载更早的消息");
  await page.locator("#m" + id).waitFor();
  await writer.call("action", { op: "edit", room, id, text: "已同步旧消息" });
  await page
    .locator("#m" + id)
    .filter({ hasText: "已同步旧消息" })
    .waitFor();
  await page.locator(".quote").filter({ hasText: "已同步旧消息" }).waitFor();
  await writer.call("action", { op: "remove", room, id });
  await page.locator("#m" + id + ".date").waitFor();
  await page.locator(".quote").filter({ hasText: "消息已撤回" }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await click("返回会话");
  await page.locator(".entry").first().click();
  await page.locator(".quote").click();
  await page.locator("#m" + id + ".located").waitFor();
  await click("回到最新消息");
  await page.locator("#m" + unread.id).waitFor();
  assert.deepEqual(errors, []);
  console.log("PASS older edits, recall, quotes and mobile navigation");
} finally {
  await browser.close();
}
