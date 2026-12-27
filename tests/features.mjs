import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { Session, base, prefix, token, sleep } from "./client.mjs";
console.log(prefix);
const guest = new Session();
await guest.call("metrics", null, 401);
await guest.call("assistant", null, 401);
const [a, b, c] = await Promise.all(
  [1, 2, 3].map((i) => new Session().register(i)),
);
const { room } = await a.call("action", { op: "direct", users: [b.id] });
const { room: other } = await c.call("action", { op: "direct", users: [a.id] });
await a.call("send", {
  room,
  client: token(),
  body: "周六九点在公园门口集合。",
});
await c.call("assistant", { op: "summary", room }, 403);
await c.call("send", { room, effect: "stars", client: token() }, 403);
await a.call("send", { room, effect: "unknown", client: token() }, 400);
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
    "--autoplay-policy=no-user-gesture-required",
  ],
});
const errors = [];
async function logged(user) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  page.setDefaultTimeout(10000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.status() + " " + r.url());
  });
  await page.context().addCookies([
    {
      name: user.cookie.split("=")[0],
      value: user.cookie.split("=")[1],
      url: base,
    },
  ]);
  await page.goto(base);
  await page.locator(".bubble.text").waitFor();
  return page;
}
const button = (p, name) => p.getByRole("button", { name, exact: true });
const click = (p, name) => button(p, name).click();
let x, y, z, ws;
try {
  [x, y, z] = await Promise.all([logged(a), logged(b), logged(b)]);
  ws = await c.connect(() => {});
  await c.call("call", { op: "invite", room, link: ws.link }, 403);
  await a.call("call", { op: "invite", room, link: ws.link }, 403);
  for (const label of ["绽放烟花", "心动时刻", "许愿流星"]) {
    await click(x, "发送特效");
    await click(x, label);
    await y.locator(".effect-card").filter({ hasText: label }).click();
    await y.waitForFunction(
      () => document.querySelector(".fx-canvas").width >= innerWidth,
    );
  }
  assert.equal(
    (await b.call("messages?room=" + room)).filter((m) => m.kind === "effect")
      .length,
    3,
  );
  console.log("PASS effects and persistence");
  const dial = async () => {
    await click(x, "视频通话");
    await click(x, "呼叫 联调2");
    await button(y, "接听").waitFor();
  };
  await dial();
  await button(z, "接听").waitFor();
  await c.call("call", { op: "invite", room: other, link: ws.link }, 409);
  await click(y, "接听");
  await z.locator(".call-stage").waitFor({ state: "detached" });
  for (const p of [x, y]) {
    await p.waitForFunction(
      () => document.querySelector(".connected .remote-video")?.videoWidth > 0,
    );
    await click(p, "静音");
    await click(p, "关闭摄像头");
    assert(
      await p
        .locator(".local-video")
        .evaluate((v) => v.srcObject.getTracks().every((t) => !t.enabled)),
    );
    await click(p, "打开麦克风");
    await click(p, "打开摄像头");
  }
  await sleep(10200);
  assert((await a.call("metrics")).calls >= 1);
  assert.equal((await c.call("calls?room=" + room)).length, 0);
  await click(x, "挂断");
  await y.locator(".call-stage").waitFor({ state: "detached" });
  let [call] = await b.call("calls?room=" + room);
  assert.equal(call.status, "ended");
  assert(call.connected && call.ended);
  await dial();
  await click(y, "拒接");
  await x.locator(".call-stage").waitFor({ state: "detached" });
  assert.equal((await a.call("calls?room=" + room))[0].status, "declined");
  console.log(
    "PASS two-way WebRTC video, mute, camera, heartbeat, history, busy, decline and multi-tab handling",
  );
  await click(x, "实时监控");
  await x.locator(".machines section").first().waitFor();
  await click(x, "5 分钟");
  const metrics = await a.call("metrics");
  assert(
    metrics.samples.some((s) => s.effects > 0) &&
      metrics.samples.some((s) => s.links >= 2),
  );
  console.log("PASS dashboard", [
    ...new Set(metrics.samples.map((s) => s.node)),
  ]);
  await click(x, "退出大屏");
  if ((await a.call("assistant")).enabled) {
    await click(x, "AI 助手");
    await x.getByPlaceholder("向微光提问…").fill("用一句话和我打个招呼。");
    await click(x, "向助手发送");
    const insert = button(x, "放入输入框");
    await insert.waitFor({ timeout: 120000 });
    await insert.click();
    assert((await x.locator(".composer textarea").inputValue()).trim());
    await click(x, "AI 助手");
    for (const [i, label] of ["总结聊天", "帮我回复"].entries()) {
      await click(x, label);
      await button(x, "追加到草稿")
        .nth(i + 1)
        .waitFor({ timeout: 120000 });
    }
    assert.equal((await a.call("assistant")).history.length, 3);
    assert.equal((await b.call("assistant")).history.length, 0);
    assert.equal((await b.call("messages?room=" + room)).length, 4);
    await click(x, "清空助手记录");
    await click(x, "清空");
    await x.locator(".ai-intro").waitFor();
    assert.equal((await a.call("assistant")).history.length, 0);
    console.log(
      "PASS live model, summaries, draft replies, isolation and clearing",
    );
  } else console.log("SKIP model disabled");
  assert.deepEqual(errors, []);
} catch (e) {
  for (const [i, p] of [x, y, z].entries())
    if (p) await p.screenshot({ path: "build/feature-error" + i + ".png" });
  console.error(errors);
  throw e;
} finally {
  ws?.close();
  await browser.close();
}
