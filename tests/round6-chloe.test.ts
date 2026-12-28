import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  shortlistThoughts,
  originalLine,
  type NightThought,
  type ThoughtHistory,
} from "../supabase/functions/_shared/night-thoughts";
import {
  sundayHistory,
  sundayQuestion,
  SUNDAY_QUESTIONS,
  type SundayQuestion,
} from "../supabase/functions/_shared/sunday";
import { makeFirstRead } from "../supabase/functions/chloe/first-read";
import { genericIdea } from "../supabase/functions/chloe/library";
import { round2Action } from "../supabase/functions/chloe/round2";
import { MASTER_PROMPT } from "../supabase/functions/chloe/master-prompt";

const library: NightThought[] = JSON.parse(
  readFileSync(new URL("../data/night-thoughts.json", import.meta.url), "utf8"),
);
const date = (n: number) =>
  new Date(Date.parse("2026-12-27T18:00:00Z") + n * 86400000);
const day = (n: number) => date(n).toISOString().slice(0, 10);

test("Round 6 imports all eight weekly questions and every new credited story", () => {
  const clean = MASTER_PROMPT.replace(/\s+/g, " ");
  for (const q of SUNDAY_QUESTIONS) assert.ok(clean.includes(q), q);
  for (const row of library.slice(216)) {
    assert.equal(row.format, "story");
    assert.ok(row.credit && row.text && row.person);
    assert.ok(!/[\ue000-\uf8ff]/.test(JSON.stringify(row)));
  }
  assert.equal(
    library.filter((t) => t.priorities.includes("guided by faith")).length,
    76,
  );
});

test("Today outranks map matches. Every rolling seven-night window respects author and Stoic limits", () => {
  const pool = library.filter(
    (t) => t.status === "verified" && !t.traditions.length,
  );
  const shortlist = shortlistThoughts(
    pool,
    [],
    ["calm"],
    ["kind"],
    null,
    date(0),
    ["adventurous"],
  );
  assert.equal(shortlist.length, 5);
  assert.ok(shortlist.every((t) => t.priorities.includes("adventurous")));
  const history: ThoughtHistory[] = [];
  const stoic = (t: NightThought) =>
    ["Marcus Aurelius", "Epictetus", "Seneca"].includes(t.person);
  const previous = (n: number) => history.slice(-n).map((row) => row.snapshot!);
  for (let n = 0; n < 40; n++) {
    const choices = shortlistThoughts(
      pool,
      history,
      ["calm", "wise", "brave"],
      [],
      null,
      date(n),
    );
    assert.equal(choices.length, 5);
    for (const choice of choices) {
      assert.ok(!history.some((h) => h.thought_id === choice.id));
      assert.ok(!previous(7).some((t) => t.person === choice.person));
      if (stoic(choice)) assert.ok(previous(6).filter(stoic).length < 2);
    }
    const selected = choices.find(stoic) || choices[0];
    history.push({
      thought_id: selected.id,
      day: day(n),
      shown_at: date(n).toISOString(),
      snapshot: selected,
    });
  }
});

test("Two recent Stoics ban the third, even across a local midnight, and 180 days are respected", () => {
  const [a, b, c] = ["Epictetus", "Marcus Aurelius", "Seneca"].map((person) =>
    library.find((t) => t.person === person)!,
  );
  const seen = (t: NightThought, n: number): ThoughtHistory => ({
    day: day(n),
    shown_at: date(n + 1).toISOString(),
    thought_id: t.id,
    snapshot: t,
  });
  assert.deepEqual(
    shortlistThoughts([c], [seen(a, -1), seen(b, -6)], [], [], null, date(0)),
    [],
  );
  assert.deepEqual(
    shortlistThoughts([c], [seen(a, -1), seen(b, -7)], [], [], null, date(0)),
    [c],
  );
  assert.deepEqual(
    shortlistThoughts([c], [seen(c, -180)], [], [], null, date(0)),
    [],
  );
  assert.deepEqual(
    shortlistThoughts([c], [seen(c, -181)], [], [], null, date(0)),
    [c],
  );
  assert.equal(originalLine("“An invented quote” — An author", 450), "");
  assert.equal(
    originalLine("Another day can hold the rest.", 450),
    "Another day can hold the rest.",
  );
});

test("Sunday questions persist on skips and reopens, rotate for eight weeks, and protect the first month and difficult weeks", () => {
  const history: SundayQuestion[] = [];
  for (let n = 0; n < 30; n++) {
    const input = { day: day(7 * n), history, joined: day(-1) };
    const question = sundayQuestion(input);
    assert.ok(question);
    assert.ok(!history.slice(-7).some((item) => item.question === question));
    if (question === SUNDAY_QUESTIONS[7]) {
      assert.ok(7 * n + 1 >= 31);
      assert.ok(!history.slice(-13).some((item) => item.question === question));
    }
    history.push({ day: input.day, question });
    assert.equal(sundayQuestion({ ...input, hardWeek: true }), question);
  }
  assert.deepEqual(
    history.slice(0, 8).map((item) => item.question),
    SUNDAY_QUESTIONS,
  );
  assert.ok(
    !SUNDAY_QUESTIONS.includes(
      sundayQuestion({ day: day(0), history: [], hardWeek: true }),
    ),
  );
  assert.ok(
    !SUNDAY_QUESTIONS.includes(
      sundayQuestion({
        day: day(49),
        history: history.slice(0, 7),
        joined: day(32),
      }),
    ),
  );
  assert.notEqual(
    sundayQuestion({
      day: day(42),
      history: history.slice(0, 6),
      hardSeason: true,
    }),
    SUNDAY_QUESTIONS[6],
  );
  assert.deepEqual(
    sundayHistory([
      {
        kind: "preferences",
        title: "Sunday reflection",
        body: SUNDAY_QUESTIONS[0],
        meta: { asked_day: day(0) },
      },
    ]),
    [history[0]],
  );
});

test("First read includes only explicit onboarding choices and one optional correction", async () => {
  const meta = { onboarding_session: "one-minute-v1" };
  const entries = [
    { kind: "why", title: "My why", body: "Make family life calmer", meta },
    ...[
      "patient",
      "calm",
      "kind",
      "creative",
      "healthy",
      "brave",
      "joyful",
    ].map((title) => ({ kind: "value", title, meta })),
    { kind: "interest", title: "drawing", meta },
    {
      kind: "interest",
      title: "making paper masks",
      source: "Chosen in Start your map",
    },
    {
      kind: "preferences",
      title: "Onboarding schedule",
      meta: { onboarding_people: ["my kids"] },
    },
    { kind: "preferences", title: "Kids ages", body: "teens", meta },
    { kind: "preferences", title: "Faith tradition", body: "private" },
    { kind: "story", title: "Earlier", body: "private" },
  ];
  const first = await makeFirstRead(entries, {}, async (_prompt, context) => {
    assert.deepEqual(context, {
      why: "Make family life calmer",
      priorities: [
        "patient",
        "calm",
        "kind",
        "creative",
        "healthy",
        "brave",
        "joyful",
      ],
      interests: ["drawing", "making paper masks"],
      people: ["my kids"],
    });
    return {
      read: "Maybe drawing together could make a little quiet space.",
      idea: "I will draw together for 15 minutes",
    };
  });
  assert.match(
    first.read!,
    /^Can I share something I noticed\?.*Does that land, or am I off\?$/,
  );
  assert.equal(first.idea, "draw together for 15 minutes");
  const second = await makeFirstRead(
    entries,
    { previous: first.read, correction: "I need quiet time alone." },
    async (task, context) => {
      assert.match(task, /only adjustment/);
      assert.match(JSON.stringify(context), /quiet time alone/);
      return {
        read: "Maybe a little time to draw alone helps you feel calmer.",
        idea: "draw alone for ten minutes",
      };
    },
  );
  assert.doesNotMatch(second.read!, /Does that land/);
  assert.equal(second.idea, "draw alone for ten minutes");
});

test("Chloe cannot use generic media templates for an uncovered interest", () => {
  assert.equal(
    genericIdea(
      "Watch a short beginner video on exploring new places and note one tip to try.",
      "exploring new places",
    ),
    true,
  );
  assert.equal(genericIdea("Try [interest] today.", "rowing"), true);
  assert.equal(
    genericIdea(
      "Save one nearby park you have never visited.",
      "exploring new places",
    ),
    false,
  );
});

test("Weekly step is a proposal only; private data beyond the question and answer stays out", async (t) => {
  const question = SUNDAY_QUESTIONS[0],
    answer = "I want to start sketching again.";
  let payload: unknown;
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, init: RequestInit) => {
      payload = JSON.parse(JSON.parse(String(init.body)).messages[0].content);
      return Response.json({
        content: [
          {
            type: "text",
            text: JSON.stringify({
              support_level: 0,
              step: "I will sketch the tree outside my window",
            }),
          },
        ],
      });
    },
  );
  const result = await round2Action(
    {} as never,
    {} as never,
    "owner",
    { action: "round2_weekly_step", question, answer },
    "test",
    "test",
  );
  assert.deepEqual(payload, { question, answer });
  assert.deepEqual(result, { step: "sketch the tree outside my window" });
});
