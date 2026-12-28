// Start the isolated onboarding fixture first. This cannot contact live services.
import { chromium, devices } from "playwright";
import { expect } from "playwright/test";
import assert from "node:assert/strict";
const base = "http://127.0.0.1:" + (process.env.PORT || "4185");
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
  headless: true,
});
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
const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(String(error)));
page.setDefaultTimeout(7500);
const btn = (name) => page.getByRole("button", { name, exact: true });
const inspect = () => page.evaluate(() => window.__ONBOARDING_QA__.inspect());
const go = (path, iso, token = "trail") =>
  page.goto(
    base + path + "?qaScenario=morning&qaClock=" + iso + "&qaReset=" + token,
  );
const loopPlans = async () =>
  (await inspect()).journey_entries
    .filter((e) => e.entry.meta.loop)
    .map((e) => e.entry.meta.loop);
try {
  await go("/galaxy", "2026-12-15T14:00:00Z");
  await btn("My trail").click();
  await btn("Open cooking for friends loop").click();
  await btn("Plan my loop").click();
  await page.getByLabel("My goal").fill("Host a brunch for six");
  await btn("Suggest my steps").click();
  await btn("Save my loop").click();
  await expect.poll(async () => (await loopPlans()).length).toBe(1);
  await btn("Harder").click();
  await btn("Original step").click();
  await btn("Break it down").click();
  await btn("Use these steps").click();
  await expect.poll(async () => (await loopPlans())[0].steps.length).toBe(5);
  await btn("Write my own").click();
  await page.getByLabel("My step", { exact: true }).fill("Make my guest list");
  await btn("Leave blank").nth(1).click();
  await btn("Save my loop").click();
  await expect
    .poll(async () => (await loopPlans())[0].steps[0].text)
    .toBe("Make my guest list");
  assert.equal((await loopPlans())[0].steps[1].source, "blank");
  await btn("See this tree on My trail").click();
  await btn("Mark a milestone").click();
  await page
    .getByLabel("What do you want to remember?")
    .fill("My first brunch");
  await btn("Place my flag").click();
  await expect(
    page.getByText("My first brunch", { exact: true }),
  ).toBeVisible();
  await btn("Make it today’s focus").click();
  await btn("morning").click();
  await expect(page.getByTestId("today-focus-card")).toBeVisible();
  assert.equal(
    (await inspect()).intentions[0].loop_step_id,
    (await loopPlans())[0].steps[0].id,
  );
  await go("/", "2026-12-15T23:00:00Z");
  await btn("I did").click();
  await btn("Gave me energy").click();
  await btn("Goodnight").click();
  await expect(
    page.getByText("Leave today here.", { exact: true }),
  ).toBeVisible();
  await expect
    .poll(async () => (await loopPlans())[0].steps[1].source)
    .toBe("chloe");
  await go("/", "2026-12-16T14:00:00Z");
  await expect(btn("Use idea: Choose the brunch day")).toBeVisible();
  await expect(btn("Use idea: Make my guest list")).toHaveCount(0);
  await go("/", "2026-12-16T14:00:00Z", "big-focus");
  await page.getByRole("textbox", { name: "My focus" }).fill("get in shape");
  await btn("Set my focus").click();
  await btn("Yes, start my loop").click();
  await expect.poll(async () => (await loopPlans()).length).toBe(1);
  await btn("morning").click();
  await expect(page.getByTestId("today-focus-card")).toBeVisible();
  assert.equal(
    (await inspect()).intentions[0].loop_step_id,
    (await loopPlans())[0].steps[0].id,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS loop planner, stretch, split, custom steps, blank fill after completion, milestones, Today and big typed focus",
  );
} catch (error) {
  console.error(
    errors,
    page.url(),
    (await page.locator("body").innerText()).slice(-900),
  );
  throw error;
} finally {
  await browser.close();
}
