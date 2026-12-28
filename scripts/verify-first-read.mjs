// Run only against the local, fictional onboarding fixture.
import assert from "node:assert/strict";
import { chromium, devices } from "playwright";
import { expect } from "playwright/test";

const base = "http://127.0.0.1:" + (process.env.PORT || 4185);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

async function visit(adjust) {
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
  const button = (name) => page.getByRole("button", { name, exact: true });
  const field = (name) => page.getByRole("textbox", { name });
  try {
    await page.goto(
      base + "/onboarding?qaScenario=new&qaClock=2026-12-15T14:00:00Z",
    );
    await button("Later").click();
    await button("Let's begin").click();
    for (const word of [
      "kind",
      "patient",
      "healthy",
      "brave",
      "creative",
      "calm",
      "joyful",
    ])
      await button(word).click();
    await button("7 of 7 chosen").click();
    await button("gardening").click();
    await field("Add your own").fill("drawing");
    await button("Next").click();
    await button("friends").click();
    await button("Next").click();
    await field("My why").fill(
      "I want to bring some calm to the people I love.",
    );
    await button("Start my first day").click();
    await expect(page.getByText(/^Hi, I’m Chloe, your sidekick/)).toBeVisible();
    await expect(
      page.getByText(/^Can I share something I noticed/),
    ).toBeVisible();
    if (adjust) {
      await button("Not quite").click();
      await field("What’s closer?").fill(
        "I really want time to draw together.",
      );
      await button("Send to Chloe").click();
      await expect(
        page.getByText(/^Maybe it’s the space to draw/),
      ).toBeVisible();
    } else await button("That’s me").click();
    await expect(button("Not quite")).not.toBeVisible();
    const idea = adjust
      ? "draw with someone for ten minutes"
      : "spend ten minutes together with phones put away";
    await expect(
      page.getByRole("button", { name: /^Use idea:/ }).first(),
    ).toHaveAccessibleName("Use idea: " + idea);
    const rows = await page.evaluate(() =>
      window.__ONBOARDING_QA__
        .inspect()
        .journey_entries.map((item) => item.entry),
    );
    assert.deepEqual(
      rows.find((item) => item.title === "Onboarding schedule").meta
        .onboarding_people,
      ["friends"],
    );
    assert.ok(
      rows.some(
        (item) => item.title === "Chloe introduction" && item.meta.intro_shown,
      ),
    );
    assert.ok(
      rows.some((item) => item.kind === "interest" && item.title === "drawing"),
    );
    await button("Use idea: " + idea).click();
    await expect(field("My focus")).toHaveValue(idea);
    await page.reload();
    await expect(field("My focus")).toBeVisible();
    await expect(
      page.getByText(/^Hi, I’m Chloe, your sidekick/),
    ).not.toBeVisible();
    assert.deepEqual(errors, []);
    console.log(
      "PASS first Today",
      adjust ? "adjusted read" : "accepted read",
      "and no repeat on reload",
    );
  } catch (error) {
    console.error(
      errors,
      page.url(),
      (await page.locator("body").innerText()).slice(0, 1100),
    );
    throw error;
  } finally {
    await context.close();
  }
}
try {
  await visit(false);
  await visit(true);
} finally {
  await browser.close();
}
