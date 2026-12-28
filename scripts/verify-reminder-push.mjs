// Run after a web export against a local preview. Supabase, permissions and
// install dialogs are mocked. No account is created or real push sent.
import { chromium } from "playwright";
import { expect } from "playwright/test";
import assert from "node:assert/strict";
import {
  installAccountFixture,
  fixturePracticeKey,
} from "./account-fixture.mjs";
import { emptyPractice } from "../src/domain.ts";

const base = process.env.UI_BASE_URL || "http://localhost:4173";
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
});
const iphone =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";
const android =
  "Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36";
const errors = [];
async function launch(userAgent, standalone = false, screen = "onboarding") {
  const context = await browser.newContext({
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
    userAgent,
  });
  await installAccountFixture(context);
  const practice = emptyPractice();
  practice.profile.onboarded = screen !== "onboarding";
  if (screen === "questions") {
    const stamp = new Date().toISOString();
    practice.entries.push({
      id: "01111111-1111-4111-8111-111111111111",
      kind: "question",
      title: "When should I remind you each morning and each night?",
      state: "open",
      body: "",
      meta: { followup_key: "reminders" },
      source: "Left for another day",
      source_ids: [],
      created_at: stamp,
      updated_at: stamp,
      revision: 1,
    });
  }
  await context.addInitScript(
    ({ key, practice, standalone }) => {
      localStorage.setItem(key, JSON.stringify(practice));
      Object.defineProperty(navigator, "standalone", { value: standalone });
      window.promptCount = 0;
      window.installCount = 0;
      let subscription = null;
      Object.defineProperty(window, "Notification", {
        value: {
          permission: "default",
          requestPermission: async () => {
            window.promptCount++;
            window.Notification.permission = "granted";
            return "granted";
          },
        },
      });
      Object.defineProperty(window, "PushManager", { value: class {} });
      navigator.serviceWorker.getRegistration = async () => ({
        active: true,
        pushManager: {
          getSubscription: async () => subscription,
          subscribe: async () =>
            (subscription = {
              endpoint: "https://fcm.googleapis.com/fcm/send/ui-fixture",
              toJSON: () => ({
                endpoint: subscription.endpoint,
                keys: { auth: "a".repeat(22), p256dh: "b".repeat(87) },
              }),
              unsubscribe: async () => {
                subscription = null;
                return true;
              },
            }),
        },
      });
    },
    { key: fixturePracticeKey, practice, standalone },
  );
  const actions = [];
  await context.route("https://*.supabase.co/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === "OPTIONS") return route.fallback();
    if (
      [
        "places",
        "someday_items",
        "chloe_moments",
        "checkin_summaries",
      ].includes(path.split("/").at(-1))
    )
      return route.fulfill({ json: [] });
    if (path.endsWith("/reminder-push")) {
      actions.push("key");
      return route.fulfill({ json: { publicKey: "x".repeat(87) } });
    }
    if (path.includes("/rpc/web_push_")) {
      actions.push(path.split("/").at(-1));
      return route.fulfill({ json: true });
    }
    return route.fallback();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base + "/" + screen);
  const button = (name) => page.getByRole("button", { name, exact: true });
  return { context, page, button, actions };
}
try {
  const ios = await launch(iphone);
  await ios.button("Add it").click();
  await expect(ios.page.getByText("Tap Share", { exact: true })).toBeVisible();
  await expect(
    ios.page.getByText("Tap Add to Home Screen", { exact: true }),
  ).toBeVisible();
  await ios.button("Close").click();
  await ios.button("Later").click();
  await expect(ios.button("Let's begin")).toBeVisible();
  await ios.context.close();
  const installed = await launch(iphone, true);
  await expect(installed.button("Let's begin")).toBeVisible();
  await expect(installed.button("Add it")).toHaveCount(0);
  await installed.context.close();
  const embedded = await launch(iphone + " Instagram");
  await expect(
    embedded.page.getByText("Open in Safari to finish setup"),
  ).toBeVisible();
  await expect(embedded.button("Copy link")).toBeVisible();
  await embedded.context.close();
  const chrome = await launch(android);
  await chrome.page.evaluate(() => {
    const event = Object.assign(
      new Event("beforeinstallprompt", { cancelable: true }),
      {
        prompt: async () => {
          window.installCount++;
        },
        userChoice: Promise.resolve({ outcome: "accepted" }),
      },
    );
    window.dispatchEvent(event);
  });
  await chrome.button("Add iwillbe.me to your phone").click();
  await expect(chrome.button("Let's begin")).toBeVisible();
  assert.equal(await chrome.page.evaluate(() => window.installCount), 1);
  await chrome.context.close();
  const { context, page, button, actions } = await launch(
    android,
    false,
    "settings",
  );
  await expect(button("Add to home screen")).toBeVisible();
  await expect(button("Download my calendar reminders")).toHaveCount(0);
  await button("Prefer calendar reminders?").click();
  await expect(button("Download my calendar reminders")).toBeVisible();
  await page.getByLabel("Morning", { exact: true }).fill("07:07");
  await page.getByLabel("Night", { exact: true }).fill("21:35");
  assert.equal(await page.evaluate(() => window.promptCount), 0);
  const toggle = page.getByRole("switch", { name: "Notifications" });
  await toggle.click();
  await expect(
    page.getByText("Your reminders are set on this phone."),
  ).toBeVisible();
  assert.equal(await page.evaluate(() => window.promptCount), 1);
  await expect(button("Prefer calendar reminders?")).toHaveCount(0);
  await toggle.click();
  await expect(page.getByText("Reminders are off.")).toBeVisible();
  assert.deepEqual(actions, [
    "key",
    "web_push_subscribe",
    "web_push_unsubscribe",
  ]);
  await context.close();
  const night = await launch(iphone, true, "questions");
  await night.button("Answer now").click();
  await night.page.getByLabel("Morning", { exact: true }).fill("07:07");
  await night.page.getByLabel("Night", { exact: true }).fill("21:35");
  assert.equal(await night.page.evaluate(() => window.promptCount), 0);
  await night.button("Turn on reminders").click();
  await expect(
    night.page.getByText(
      "Nothing waiting. Questions you skip will show up here.",
    ),
  ).toBeVisible();
  assert.equal(await night.page.evaluate(() => window.promptCount), 1);
  assert.deepEqual(night.actions, ["key", "web_push_subscribe"]);
  await night.context.close();
  assert.deepEqual(errors, []);
  console.log(
    "PASS install, standalone, embedded, calendar fallback, explicit opt-in and unsubscribe",
  );
} finally {
  await browser.close();
}
