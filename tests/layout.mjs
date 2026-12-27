import { chromium } from "playwright-core";
import { base } from "./client.mjs";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage();
page.on("pageerror", (e) => console.error("PAGEERROR", e.message));
page.on("console", (m) => {
  if (m.type() === "error") console.error(m.text());
});
for (let [width, height, name] of [
  [1440, 800, "desktop"],
  [1366, 768, "laptop"],
  [1120, 860, "medium"],
  [390, 844, "mobile"],
]) {
  await page.setViewportSize({ width, height });
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".entry", { timeout: 9000 });
  if (width < 600) {
    await page.screenshot({ path: "build/list.png" });
    await page.locator(".entry").first().click();
  }
  await page.waitForSelector(".chat-photo img", {
    state: "attached",
    timeout: 4000,
  });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images, (img) => img.decode()));
  });
  await page.waitForTimeout(1100);
  console.log(
    name,
    await page.evaluate(() => [
      document.body.scrollWidth,
      document.querySelector(".feed").scrollHeight,
      document.querySelector(".feed").clientHeight,
      document.querySelector(".feed").scrollTop,
      document.querySelector(".chat-photo").getBoundingClientRect().y,
    ]),
  );
  await page.screenshot({ path: "build/" + name + ".png" });
}
await browser.close();
