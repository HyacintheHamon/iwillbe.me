import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { emptyPractice, type Outcome, type Practice } from "../src/domain";
import { entryInput, type Entry, type EntryInput } from "../src/journey";
import {
  bigGoal,
  harderVersion,
  ladderPlan,
  loopInput,
  loopsFor,
  pendingForLoopId,
  splitStep,
  trailHistory,
  withLoopIdea,
  type LoopPlan,
  type LoopStep,
} from "../src/loops";
import { QUICK_PICKS } from "../src/priorities";
import { suggestLoop } from "../supabase/functions/chloe/loops";

const day = "2026-12-27";
const timestamp = day + "T09:00:00Z";
const saved = (input: EntryInput): Entry => ({
  ...input,
  id: randomUUID(),
  created_at: timestamp,
  updated_at: timestamp,
});
const step = (text: string): LoopStep => ({
  text,
  source: "own",
  id: randomUUID(),
});
function fixture() {
  const data = emptyPractice();
  const interest = saved(
    entryInput("interest", "hosting", { state: "want_to_try" }),
  );
  const plan: LoopPlan = {
    number: 1,
    goal: "Host a brunch",
    steps: ["Pick a day", "Text three friends", "Make brunch"].map(step),
  };
  const record = saved(loopInput({ interest, number: 1, current: 0 }, plan));
  data.entries.push(interest, record);
  return { data, interest, plan, record };
}
function complete(
  data: Practice,
  interest: Entry,
  which: LoopStep,
  outcome: Outcome,
) {
  const id = randomUUID();
  data.intentions.push({
    id,
    interest_id: interest.id,
    interest: interest.title,
    action: which.text,
    value: "",
    source: "suggested",
    person: "",
    day,
    loop_step_id: which.id,
    created_at: timestamp,
  });
  data.checkIns.push({
    intention_id: id,
    outcome,
    reflection: "",
    created_at: timestamp,
  });
}

test("only I did advances the exact step, editing is reversible, stage stays manual", () => {
  const { data, interest, plan, record } = fixture();
  const [first, second, third] = plan.steps;
  complete(data, interest, first, "partly");
  assert.equal(loopsFor(data)[0].current, 0);
  data.checkIns[0].outcome = "not_yet";
  assert.equal(loopsFor(data)[0].current, 0);
  data.checkIns[0].outcome = "yes";
  assert.equal(loopsFor(data)[0].current, 1);
  assert.throws(() => pendingForLoopId(data, first.id));
  const pending = pendingForLoopId(data, second.id);
  assert.equal(pending.text, "Text three friends");
  const ideas = withLoopIdea(data, [], day);
  assert.deepEqual(
    ideas.map((i) => i.pending.loopStepId),
    [second.id],
  );
  assert.equal(withLoopIdea(data, ideas, day).length, 1);
  complete(data, interest, second, "yes");
  complete(data, interest, third, "yes");
  const completed = loopsFor(data)[0];
  assert.equal(completed.previous?.id, record.id);
  assert.equal(completed.number, 2);
  assert.equal(interest.state, "want_to_try");
  data.entries.push(
    saved(
      loopInput(completed, {
        ...plan,
        number: 2,
        steps: plan.steps.map((s) => step(s.text)),
      }),
    ),
  );
  assert.equal(loopsFor(data)[0].number, 2);
  data.checkIns[2].outcome = "partly";
  assert.equal(loopsFor(data)[0].number, 1);
  assert.equal(loopsFor(data)[0].current, 2);
  interest.state = "on_pause";
  assert.deepEqual(withLoopIdea(data, [], day), []);
  assert.throws(() => pendingForLoopId(data, third.id));
});

test("ladders include every quick pick, new ladders and rest. Stretch keeps the step", () => {
  for (const name of [
    ...QUICK_PICKS.map((x) => x.title),
    "finding my next job",
    "earning more",
    "letting people in",
    "staying steady",
    "rest and let go",
    "a book club",
    "baking",
    "journaling",
    "birdwatching",
    "yoga",
    "running",
    "pickleball",
    "singing",
    "sketching",
    "camping",
  ]) {
    const plan = ladderPlan(name, 1, randomUUID);
    assert.ok(plan, name);
    assert.equal(plan.steps.length, 5);
    const stretch = harderVersion(plan.steps[0]);
    assert.ok(stretch, name);
    assert.equal(stretch.level, "stretch");
    assert.equal(stretch.ladder_step, 1);
    assert.notEqual(
      ladderPlan(name, 2, randomUUID)?.steps[0].missionId,
      plan.steps[0].missionId,
    );
  }
  assert.equal(ladderPlan("unknown hobby", 1, randomUUID), undefined);
  assert.equal(bigGoal("Get in shape"), "working out");
  assert.equal(bigGoal("I will change jobs"), "finding my next job");
  assert.equal(bigGoal("Work out for 5 minutes"), undefined);
  const plan = ladderPlan("reading", 1, randomUUID)!;
  for (let i = 0; i < 5; i++) {
    const parts = [step("Choose a book"), step("Read one page")];
    const split = splitStep(plan, i, parts);
    assert.equal(split.steps.length, 5);
    assert.equal(split.steps.filter((s) => parts.includes(s)).length, 2);
    assert.equal(plan.steps.length, 5);
  }
});

test("trail records partly as a day, hides missed days and colors rest and typed actions orange", () => {
  const { data, interest, plan } = fixture();
  complete(data, interest, plan.steps[0], "partly");
  complete(data, interest, plan.steps[1], "not_yet");
  complete(data, interest, plan.steps[2], "yes");
  data.intentions[2].mission_id = "GR-LET-1a";
  data.intentions[2].day = "2026-11-25";
  data.profile.values = [
    "kind",
    "patient",
    "honest",
    "joyful",
    "curious",
    "creative",
    "healthy",
  ];
  data.intentions[2].value = "patient";
  let history = trailHistory(data, day);
  assert.deepEqual(
    history.marks.map((m) => m.orange),
    [true, false],
  );
  assert.equal(history.touches.length, 7);
  assert.equal(history.touches.find((v) => v.label === "patient")?.hits, 0);
  data.intentions[0].source = "typed";
  data.intentions[0].value = "kind";
  history = trailHistory(data, day);
  assert.ok(history.marks.every((mark) => mark.orange));
  assert.equal(history.touches.find((v) => v.label === "kind")?.hits, 1);
});

test("Chloe plans against a specific goal and rejects templates or malformed steps", async () => {
  const input = {
    interest: "hosting",
    goal: "Host a brunch",
    position: 0,
    mode: "plan",
  };
  const steps = ["Pick a date", "Text three friends", "Make brunch"].map(
    (text) => ({ text, minutes: 10 }),
  );
  const res = await suggestLoop(input, async (_, context) => {
    assert.equal((context as { goal: string }).goal, input.goal);
    return { steps };
  });
  assert.deepEqual(res.steps, steps);
  await assert.rejects(() =>
    suggestLoop(input, async () => ({ steps: steps.slice(1) })),
  );
  await assert.rejects(() =>
    suggestLoop({ ...input, mode: "swap" }, async () => ({
      steps: [{ text: "Read about [interest]", minutes: 5 }],
    })),
  );
});

test("Supabase computes owner-only progress, rejects duplicate loops, edits undo completion", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create schema auth;create role anon;create role authenticated;create role service_role bypassrls;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth,public to anon,authenticated,service_role;
    grant execute on function auth.uid() to anon,authenticated,service_role;`);
    for (const file of [
      "20261020003806_initial_practice.sql",
      "20261020014449_practice_continuity.sql",
      "20261020031103_galaxy_journey.sql",
      "20261020034801_journey_identity_and_metrics.sql",
      "20261029154648_practice_revision_guards.sql",
      "20261228085222_interest_loops.sql",
    ]) {
      await db.exec(
        await readFile(
          new URL("../supabase/migrations/" + file, import.meta.url),
          "utf8",
        ),
      );
    }
    const owner = randomUUID(),
      other = randomUUID(),
      { interest, record, plan } = fixture();
    await db.exec(`insert into auth.users values('${owner}'),('${other}');set role authenticated;
      select set_config('request.jwt.claim.sub','${owner}',false);`);
    const save = (entry: Entry) =>
      db.query(
        "insert into journey_entries(id,user_id,kind,entry) values($1,auth.uid(),$2,$3)",
        [entry.id, entry.kind, JSON.stringify(entry)],
      );
    await save(interest);
    await save(record);
    await assert.rejects(
      () => save({ ...record, id: randomUUID() }),
      /duplicate key/,
    );
    const state = async () =>
      (
        await db.query(
          "select current_step,finished,active from interest_loops",
        )
      ).rows;
    assert.deepEqual(await state(), [
      { current_step: 1, finished: false, active: true },
    ]);
    for (const [index, s] of plan.steps.entries()) {
      const id = randomUUID();
      await db.query(
        "insert into intentions(id,user_id,day,action,value,interest_id,loop_step_id) values($1,auth.uid(),$2,$3,'',$4,$5)",
        [id, "2026-12-2" + index, s.text, interest.id, s.id],
      );
      await db.query(
        "insert into check_ins(intention_id,user_id,outcome) values($1,auth.uid(),'yes')",
        [id],
      );
    }
    assert.deepEqual(await state(), [
      { current_step: null, finished: true, active: false },
    ]);
    await db.exec("update check_ins set outcome='partly'");
    assert.deepEqual(await state(), [
      { current_step: 1, finished: false, active: true },
    ]);
    await db.exec(
      `select set_config('request.jwt.claim.sub','${other}',false)`,
    );
    assert.deepEqual(await state(), []);
    await assert.rejects(
      () => save({ ...record, id: randomUUID() }),
      /Choose an interest/,
    );
  } finally {
    await db.close();
  }
});
