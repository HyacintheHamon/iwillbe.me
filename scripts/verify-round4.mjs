// Behavioral regression suite for the optional, fictional Round 4 QA export.
// The app's network interceptor and this context route both prevent live calls.
import { chromium } from "playwright";
import { expect } from "playwright/test";
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";

const base = (process.env.UI_BASE_URL || "http://localhost:4184").replace(
  /\/$/,
  "",
);
const browser = await chromium.launch({
  headless: true,
  ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH
    ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH }
    : process.env.PLAYWRIGHT_CHANNEL
      ? { channel: process.env.PLAYWRIGHT_CHANNEL }
      : {}),
});
const errors = [];
const escaped = [];
let sequence = 0;
await mkdir("test-results/round4-ui", { recursive: true });
async function setup(
  scenario = "morning",
  path = "/",
  width = 390,
  height = 844,
) {
  const context = await browser.newContext({
    viewport: { width, height },
    timezoneId: "America/New_York",
  });
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (
      url.origin === new URL(base).origin ||
      ["data:", "blob:"].includes(url.protocol)
    )
      return route.continue();
    escaped.push(url.origin + url.pathname);
    return route.abort("blockedbyclient");
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  const reset = `round4-${++sequence}`;
  const go = async (target = "/") => {
    const url = new URL(target, base);
    url.searchParams.set("qaScenario", scenario);
    url.searchParams.set("qaReset", reset);
    await page.goto(url.href);
    await page.waitForFunction(() => !!window.__ROUND4_QA__);
  };
  const state = () => page.evaluate(() => window.__ROUND4_QA__.inspect());
  const button = (name) => page.getByRole("button", { name, exact: true });
  const advance = async (clock, target = "/") => {
    await page.evaluate(
      (value) => window.__ROUND4_QA__.advanceTo(value),
      clock,
    );
    await go(target);
  };
  await go(path);
  return { context, page, button, state, go, advance };
}
const assertNoOverflow = async (page) => {
  const widths = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    body: document.body.scrollWidth,
  }));
  assert.ok(
    widths.body <= widths.viewport + 1,
    `Horizontal overflow: ${JSON.stringify(widths)}`,
  );
};

try {
  const morning = await setup();
  await expect(
    morning.page.getByRole("heading", {
      name: "Who will you be today?",
      exact: true,
    }),
  ).toBeVisible();
  await expect(morning.button("Set my focus")).toBeDisabled();
  await expect(
    morning.page.getByRole("button", { name: /^Use idea:/ }),
  ).toHaveCount(3);
  await expect(
    morning.page.getByRole("button", { name: /^Priority:/ }),
  ).toHaveCount(0);
  await morning.button("More ideas").click();
  await expect(
    morning.page.getByRole("button", { name: /^Use idea:/ }),
  ).toHaveCount(5);
  await morning.page
    .getByRole("button", { name: /^Use idea:/ })
    .first()
    .click();
  await expect(
    morning.page.getByRole("textbox", { name: "My focus", exact: true }),
  ).not.toHaveValue("");
  assert.equal(
    (await morning.state()).intentions.length,
    0,
    "Using an idea must not commit it",
  );
  const field = morning.page.getByRole("textbox", { name: "My focus" });
  await expect(field).toBeInViewport();
  await field.fill("A line of my focus\n".repeat(14));
  const tall = await field.evaluate((node) => ({
    height: node.clientHeight,
    content: node.scrollHeight,
    overflowX: node.scrollWidth - node.clientWidth,
  }));
  assert.ok(
    tall.height > 120 && tall.height <= 170 && tall.content > tall.height,
  );
  assert.ok(tall.overflowX <= 1);
  await field.fill("");
  await expect
    .poll(() => field.evaluate((node) => node.clientHeight))
    .toBeLessThan(60);
  const words = "CALL NASA about the API";
  await morning.page
    .getByRole("textbox", { name: "My focus", exact: true })
    .fill(words);
  await morning.button("Set my focus").click();
  await expect(
    morning.page.getByText("When will you do it?", { exact: true }),
  ).toBeVisible();
  assert.equal(
    (await morning.state()).intentions.length,
    0,
    "Choosing words must still wait for a time",
  );
  await morning.page
    .getByRole("textbox", { name: "My own time", exact: true })
    .fill("when I get home at 6 PM");
  await morning.button("Save my focus").click();
  await expect(morning.page.getByTestId("today-focus-card")).toBeVisible();
  await expect(
    morning.page.getByText(`I will ${words}`, { exact: true }),
  ).toBeVisible();
  const saved = (await morning.state()).intentions[0];
  assert.equal(saved.action, words);
  assert.equal(saved.source, "typed");
  assert.equal(saved.when_context, "when I get home at 6 PM");
  await assertNoOverflow(morning.page);
  await morning.page.screenshot({
    path: "test-results/round4-ui/today-saved.png",
    fullPage: true,
  });
  console.log(
    "PASS Today has 3+2 ideas, editable selection, no wheels, exact typed capitals and an explicit time before saving",
  );
  await morning.context.close();

  const map = await setup("morning", "/galaxy");
  for (const name of [
    "My why · Shape my why",
    "Who I'm becoming",
    "What I'm growing",
    "Who I show up for",
    "Try something new",
    "Future me",
  ])
    await expect(map.button(name)).toBeVisible();
  await map.page.screenshot({
    path: "test-results/round4-ui/my-map.png",
    fullPage: true,
  });
  await map.button("Build an action").click();
  await map.page.screenshot({
    path: "test-results/round4-ui/build-action.png",
  });
  const word = (name) => map.button("Choose one word: " + name);
  const chosen = (name) =>
    map.page.getByRole("button", {
      name: "Choose one word: " + name,
      pressed: true,
      exact: true,
    });
  await expect(
    map.page.getByLabel("Choose one word", { exact: true }),
  ).toHaveCount(1);
  await expect(word("taking photographs")).toHaveCount(0);
  const shownIds = async () =>
    (await map.state()).journey_entries
      .filter(
        (row) =>
          row.entry.title === "Mission feedback" &&
          row.entry.source === "build_action" &&
          row.entry.meta.outcome === "shown",
      )
      .map((row) => row.entry.meta.mission_id);
  await expect.poll(shownIds).not.toEqual([]);
  const initial = await shownIds();
  await map.button("↻ Another idea").click();
  await expect
    .poll(
      async () =>
        (await shownIds()).filter((id) => !initial.includes(id)).length,
    )
    .toBeGreaterThan(0);
  await word("playing tennis").click();
  await expect(chosen("playing tennis")).toHaveCount(1);
  await expect(
    map.page.getByText(/Take five minutes .*playing tennis\.$/),
  ).toBeVisible();
  await map.button("my kids").click();
  await expect(
    map.page.getByText(/Take five minutes .*playing tennis with my kids\.$/),
  ).toBeVisible();
  await map.button("my kids").click();
  await expect(
    map.page.getByText(/Take five minutes .*playing tennis\.$/),
  ).toBeVisible();
  await map.button("my kids").click();
  await map.button("Harder").click();
  await expect(
    map.page.getByText(/twenty minutes .*playing tennis idea with my kids/),
  ).toBeVisible();
  await map.button("Add to the top of Today").click();
  const first = map.page.getByRole("button", { name: /^Use idea:/ }).first();
  await expect(first).toContainText("Your reminder · playing tennis");
  const reminder = (await map.state()).journey_entries.find(
    (row) => row.entry.title === "Action reminder",
  );
  assert.equal(reminder.entry.meta.reminder_day, "2026-11-26");
  assert.equal(reminder.entry.meta.priority, "");
  assert.equal(reminder.entry.meta.mission_snapshot.ladder_step, 3);
  assert.equal((await map.state()).intentions.length, 0);
  await map.advance("2026-11-27T14:00:00Z");
  await expect(first).toHaveAccessibleName(`Use idea: ${reminder.entry.body}`);
  await map.button("Let it go").first().click();
  await expect(first).not.toContainText("Your reminder · playing tennis");
  await map.go("/galaxy");
  await map.page.setViewportSize({ width: 320, height: 568 });
  await map.button("What I'm growing").click();
  await map.button("Your interests: exploring new places").click();
  const checkFit = async (locator) => {
    const fits = await locator.evaluate((element) => {
      const text = element.lastElementChild,
        range = document.createRange();
      range.selectNodeContents(text);
      const b = element.getBoundingClientRect();
      return Array.from(range.getClientRects()).every(
        (r) =>
          r.left >= b.left - 1 &&
          r.right <= b.right + 1 &&
          r.top >= b.top - 1 &&
          r.bottom <= b.bottom + 1,
      );
    });
    assert.ok(fits, "The complete selected label must fit inside its row");
  };
  await checkFit(
    map.page.getByRole("button", {
      name: "Your interests: exploring new places",
      pressed: true,
    }),
  );
  await map.button("Next step").click();
  await expect(chosen("exploring new places")).toBeVisible();
  await checkFit(chosen("exploring new places"));
  await assertNoOverflow(map.page);
  await map.button("Make it today's focus").click();
  await expect(
    map.page.getByText("When will you do it?", { exact: true }),
  ).toBeVisible();
  await map.button("lunch").click();
  await expect(map.page.getByTestId("today-focus-card")).toContainText("lunch");
  const focus = (await map.state()).intentions.find(
    (item) => item.day === "2026-11-27",
  );
  assert.equal(focus.interest, "exploring new places");
  assert.equal(focus.mission_step, 1);
  console.log(
    "PASS activity-only wheel, contextual pill, stage, persistent same-day reminder, long labels and focus handoff",
  );
  await map.context.close();

  const night = await setup("evening", "/reflect");
  for (const name of [
    "Did you show up?",
    "How did it feel?",
    "Anything worth noting?",
  ])
    await expect(night.page.getByText(name, { exact: true })).toBeVisible();
  await expect(night.button("Done")).toBeDisabled();
  await night.button("I did").click();
  await night.button("Gave me energy").click();
  await night.page
    .getByRole("textbox", { name: "My note", exact: true })
    .fill("I kept my own words today.");
  await night.page.screenshot({
    path: "test-results/round4-ui/night-inline.png",
    fullPage: true,
  });
  await night.button("Done").click();
  await expect(
    night.page.getByText("Same focus tomorrow?", { exact: true }),
  ).toBeVisible();
  const check = (await night.state()).check_ins[0];
  assert.equal(check.outcome, "yes");
  assert.equal(check.energy, "lit");
  assert.equal(check.reflection, "I kept my own words today.");
  await night.button("Yes, keep it").click();
  await expect(night.button("Ready for tomorrow morning")).toBeVisible();
  assert.equal(
    (await night.state()).intentions.length,
    1,
    "Goodnight must not create tomorrow's focus",
  );
  await night.page.screenshot({
    path: "test-results/round4-ui/goodnight.png",
    fullPage: true,
  });
  await night.advance("2026-11-27T14:00:00Z");
  await expect(
    night.page.getByRole("textbox", { name: "My focus", exact: true }),
  ).toHaveValue("Call NASA about the API");
  assert.equal(
    (await night.state()).intentions.length,
    1,
    "Prefill must still await confirmation",
  );
  console.log(
    "PASS inline Night saves priority-only energy and Goodnight carries tomorrow's editable prefill without auto-committing",
  );
  await night.context.close();

  const overnight = await setup("evening");
  await expect(
    overnight.page.getByRole("heading", { name: "How did today go?" }),
  ).toBeVisible();
  await expect(
    overnight.page.getByRole("textbox", { name: "My focus" }),
  ).toHaveCount(0);
  await overnight.button("I did").click();
  await overnight.button("Done").click();
  await overnight.button("Set tomorrow's focus").click();
  await expect(
    overnight.page.getByRole("heading", { name: "Who will you be tomorrow?" }),
  ).toBeVisible();
  const nextField = overnight.page.getByRole("textbox", { name: "My focus" });
  await nextField.fill("Call my sister");
  await overnight.button("Set my focus").click();
  await overnight.button("lunch").click();
  await expect(
    overnight.page.getByText(
      "Set for tomorrow. I'll ask how it went tomorrow night.",
      { exact: true },
    ),
  ).toBeVisible();
  const savedDays = (await overnight.state()).intentions;
  assert.equal(
    savedDays.find((item) => item.day === "2026-11-26").action,
    "Call NASA about the API",
  );
  assert.equal(
    savedDays.find((item) => item.day === "2026-11-27").when_context,
    "lunch",
  );
  await overnight.advance("2026-11-27T14:00:00Z");
  await expect(nextField).toHaveValue("Call my sister");
  await expect(
    overnight.page.getByRole("button", { name: /^Use idea:/ }).first(),
  ).toBeVisible();
  await overnight.button("Set my focus").click();
  await expect(overnight.page.getByTestId("today-focus-card")).toContainText(
    "lunch",
  );
  await expect(overnight.page.getByText("When will you do it?")).toHaveCount(0);
  console.log(
    "PASS tomorrow's focus saves on the right day and reopens in the morning with the original time",
  );
  await overnight.context.close();

  const questions = await setup("morning", "/questions");
  await questions.page.evaluate(() => {
    const key = "round4.qa.database.v1";
    const store = JSON.parse(localStorage.getItem(key));
    const sample = store.db.journey_entries[0];
    const stamp = new Date().toISOString();
    store.db.journey_entries = store.db.journey_entries.filter(
      (row) => row.kind !== "question",
    );
    for (const [followup_key, title] of [
      ["reminders", "When should I remind you each morning and each night?"],
      ["places", "Where do you spend most of your day?"],
      ["sunday:1:childhood", "What did you love doing as a kid?"],
    ]) {
      const id = crypto.randomUUID();
      store.db.journey_entries.push({
        ...sample,
        id,
        kind: "question",
        revision: 1,
        updated_at: stamp,
        entry: {
          id,
          kind: "question",
          title,
          state: "open",
          body: "",
          meta: { followup_key },
          source: "Left for another day",
          source_ids: [],
          created_at: stamp,
          updated_at: stamp,
        },
      });
    }
    localStorage.setItem(key, JSON.stringify(store));
  });
  await questions.go("/questions");
  const card = (title) =>
    questions.page.getByText(title, { exact: true }).locator("..");
  const times = card("When should I remind you each morning and each night?");
  await times.getByRole("button", { name: "Answer now" }).click();
  await times.getByLabel("Morning", { exact: true }).fill("07:15");
  await times.getByLabel("Night", { exact: true }).fill("21:35");
  const downloading = questions.page.waitForEvent("download");
  await times
    .getByRole("button", { name: "Prefer calendar reminders?" })
    .click();
  await times
    .getByRole("button", { name: "Download my calendar reminders" })
    .click();
  const download = await downloading;
  const calendar = (await readFile(await download.path(), "utf8")).replace(
    /\r\n /g,
    "",
  );
  assert.equal(calendar.match(/^TRIGGER;RELATED=START:PT0S/gm).length, 2);
  assert.ok(calendar.includes("T071500") && calendar.includes("T213500"));
  await times
    .getByRole("button", { name: "Save times only", exact: true })
    .click();
  await expect(times).toHaveCount(0);
  const places = card("Where do you spend most of your day?");
  await places.getByRole("button", { name: "Answer now" }).click();
  await places.getByRole("button", { name: "at work" }).click();
  await places
    .getByRole("textbox", { name: "My own words" })
    .fill("with my sister");
  await places.getByRole("button", { name: "Save", exact: true }).click();
  await expect(places).toHaveCount(0);
  const kid = card("What did you love doing as a kid?");
  await kid.getByRole("button", { name: "Answer now" }).click();
  await kid
    .getByRole("textbox", { name: "In your words" })
    .fill("Drawing pictures");
  await kid.getByRole("button", { name: "Save", exact: true }).click();
  await kid.getByRole("button", { name: "Keep selected" }).click();
  await expect(
    questions.page.getByText(
      "Nothing waiting. Questions you skip will show up here.",
    ),
  ).toBeVisible();
  const answered = await questions.state();
  assert.equal(answered.profiles[0].morning_time, "07:15");
  assert.equal(answered.profiles[0].evening_time, "21:35");
  assert.ok(answered.places.some((row) => row.label === "my sister"));
  assert.ok(answered.places.some((row) => row.label === "at work"));
  assert.ok(
    answered.journey_entries.some(
      (row) => row.kind === "interest" && row.entry.title === "drawing",
    ),
  );
  console.log(
    "PASS inline answers update reminders, profile places and childhood interests; both alarms start with their events",
  );
  await questions.context.close();

  const obstacle = await setup("evening", "/reflect", 320, 568);
  await obstacle.button("Not this time").click();
  await obstacle.button("Drained me").click();
  await expect(obstacle.button("Ran out of time")).toBeVisible();
  await obstacle.button("Ran out of time").click();
  await obstacle.button("Done").click();
  await expect(
    obstacle.page.getByText("A smaller step for tomorrow", { exact: true }),
  ).toBeVisible();
  const smaller = (await obstacle.state()).journey_entries.find(
    (row) =>
      row.entry.title === "Action reminder" &&
      row.entry.meta.created_from === "night_obstacle",
  );
  assert.ok(smaller?.entry.body);
  assert.equal((await obstacle.state()).check_ins[0].energy, "drained");
  await obstacle.button("Goodnight").scrollIntoViewIfNeeded();
  await expect(obstacle.button("Goodnight")).toBeVisible();
  await assertNoOverflow(obstacle.page);
  await obstacle.page.screenshot({
    path: "test-results/round4-ui/goodnight-320.png",
    fullPage: true,
  });
  await obstacle.advance("2026-11-27T14:00:00Z");
  await expect(
    obstacle.page.getByRole("button", { name: /^Use idea:/ }).first(),
  ).toHaveAccessibleName(`Use idea: ${smaller.entry.body}`);
  console.log(
    "PASS Not this time retains energy, offers a smaller step next morning, and Goodnight remains reachable at 320px",
  );
  await obstacle.context.close();

  const repeated = await setup("previous-obstacle", "/reflect");
  await repeated.button("Not this time").click();
  await expect(repeated.button("Ran out of time")).toHaveCount(0);
  await repeated.button("Neutral").click();
  await repeated.button("Done").click();
  await expect(repeated.button("Goodnight")).toBeVisible();
  assert.equal(
    (await repeated.state()).journey_entries.filter(
      (row) => row.entry.title === "Night obstacle",
    ).length,
    1,
  );
  console.log(
    "PASS obstacle questions are not repeated on consecutive nights for the same focus",
  );
  await repeated.context.close();

  assert.deepEqual(
    escaped,
    [],
    "The fixture attempted a live external request",
  );
  assert.deepEqual(errors, [], "Unexpected browser page errors");
  console.log(
    "PASS Round 4 browser regression with fictional data and zero live external requests",
  );
} finally {
  await browser.close();
}
