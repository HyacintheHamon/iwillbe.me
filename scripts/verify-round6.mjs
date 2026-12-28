// Run against the same-origin, fictional onboarding fixture only.
import { chromium, devices } from "playwright";
import { expect } from "playwright/test";
import assert from "node:assert/strict";
const base = "http://127.0.0.1:" + (process.env.PORT || 4185);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const errors = [];
async function exercise(standalone, sunday) {
  const context = await browser.newContext({
    ...devices["Pixel 7"],
    timezoneId: "America/New_York",
    serviceWorkers: "block",
  });
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === base
      ? route.continue()
      : route.abort(),
  );
  if (standalone)
    await context.addInitScript(() => {
      const media = window.matchMedia.bind(window);
      window.matchMedia = (q) =>
        q.includes("display-mode: standalone")
          ? { matches: true, addEventListener() {}, removeEventListener() {} }
          : media(q);
    });
  const page = await context.newPage();
  page.setDefaultTimeout(7500);
  page.on("pageerror", (error) => errors.push(String(error)));
  const btn = (name) => page.getByRole("button", { name, exact: true });
  const txt = (t) => page.getByText(t, { exact: true });
  const day = sunday ? "2026-12-13" : "2026-12-15";
  const go = (iso, failure = "") =>
    page.goto(
      base +
        "/?qaScenario=morning&qaClock=" +
        iso +
        "&qaReset=" +
        day +
        "&qaFailure=" +
        failure,
    );
  const inspect = () => page.evaluate(() => window.__ONBOARDING_QA__.inspect());
  const note = page.getByRole("textbox", { name: "My note" });
  const review = btn("Start my Sunday review");
  try {
    await go(day + "T14:00:00Z", !sunday ? "startup" : "");
    if (!sunday) await btn("Try again").click();
    await expect(page.getByRole("textbox", { name: "My focus" })).toBeVisible();
    if (sunday) await expect(review).toBeVisible();
    await page
      .getByRole("textbox", { name: "My focus" })
      .fill("go for a short walk");
    await btn("Set my focus").click();
    await btn("morning").click();
    await expect(page.getByTestId("today-focus-card")).toBeVisible();
    if (sunday) await expect(review).toBeVisible();
    await go(day + "T23:00:00Z", "save");
    if (sunday) await expect(review).toBeVisible();
    await btn("A little").click();
    await expect(page.getByText(/^Part of it happened, nice/)).toBeVisible();
    await btn("Not this time").click();
    await expect(page.getByText(/^That one didn't happen today/)).toBeVisible();
    await btn("A little").click();
    await note.fill("Walked to the small park");
    await btn("Gave me energy").click();
    await btn("Goodnight").click();
    await expect(txt("Couldn't save, try again")).toBeVisible();
    await expect(note).toHaveValue("Walked to the small park");
    assert.equal((await inspect()).check_ins.length, 0);
    await btn("Goodnight").click();
    if (sunday) {
      await btn("Next").click();
      if (await btn("Not really").isVisible()) await btn("Not really").click();
      await page
        .getByRole("textbox", { name: "In your words" })
        .fill("I needed a little more time outside.");
      await btn("Next").click();
      await btn("Save for this week").click();
      await btn("Plan the week").click();
      await btn("Set my week").click();
    }
    await expect(txt("Leave today here.")).toBeVisible({ timeout: 15000 });
    await expect(review).not.toBeVisible();
    const data = await inspect();
    assert.equal(data.check_ins.length, 1);
    assert.equal(data.check_ins[0].outcome, "partly");
    if (sunday)
      assert.ok(data.journey_entries.some((e) => e.kind === "backlog"));
    await page.reload();
    await expect(txt("Leave today here.")).toBeVisible();
    await btn("Edit tonight's check-in").click();
    await expect(note).toHaveValue("Walked to the small park");
    await btn("I did").click();
    await note.fill("Walked to the park with Sam");
    await btn("Goodnight").click();
    await expect(txt("Leave today here.")).toBeVisible();
    assert.equal((await inspect()).check_ins[0].outcome, "yes");
    await go(sunday ? "2026-12-14T13:02:00Z" : "2026-12-16T13:02:00Z");
    await expect(page.getByRole("textbox", { name: "My focus" })).toBeVisible();
    await expect(review).not.toBeVisible();
    await go(sunday ? "2026-12-14T23:02:00Z" : "2026-12-16T23:02:00Z");
    await btn("A little").click();
    await note.fill("A walk without a morning focus");
    await btn("Goodnight").click();
    await expect(txt("Leave today here.")).toBeVisible();
    await page.reload();
    await btn("Edit tonight's check-in").click();
    await expect(note).toHaveValue("A walk without a morning focus");
    console.log(
      "PASS",
      day,
      standalone ? "standalone" : "browser",
      "save, reopen, edit, rollover",
    );
  } catch (e) {
    console.error(
      errors,
      page.url(),
      (await page.locator("body").innerText()).slice(-920),
    );
    throw e;
  } finally {
    await context.close();
  }
}
try {
  for (const app of [false, true])
    for (const sun of [false, true]) await exercise(app, sun);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
