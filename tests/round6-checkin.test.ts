import test from "node:test";
import assert from "node:assert/strict";
import {
  dayInZone,
  entryInput,
  rhythmDue,
  sundayDue,
  type Entry,
} from "../src/journey";
import { emptyPractice } from "../src/domain";
import { nightAnswers, obstacleCopy } from "../src/night-completion";
import { MISSIONS } from "../src/round2";
import v2 from "../data/round5/missions.json";

const saved = (entry: ReturnType<typeof entryInput>): Entry => ({
  ...entry,
  id: "sample",
  created_at: "2026-10-01T04:00:00Z",
  updated_at: "2026-10-01T04:00:00Z",
});
test("Sunday is pinned all local day, ahead of an outstanding monthly review", () => {
  const practice = emptyPractice();
  practice.profile.timezone = "America/New_York";
  practice.profile.evening_time = "21:37";
  practice.entries.push(saved(entryInput("story", "October")));
  for (const time of [
    "2026-12-13T05:00Z",
    "2026-12-13T14:00Z",
    "2026-12-14T02:37Z",
    "2026-12-14T04:59Z",
  ]) {
    const now = new Date(time);
    assert.equal(rhythmDue(practice, now)?.period, "week:2026-12-13");
    assert.ok(sundayDue(practice, dayInZone(practice.profile.timezone, now)));
  }
  for (const time of ["2026-12-13T04:59Z", "2026-12-14T05:00Z"]) {
    assert.equal(rhythmDue(practice, new Date(time))?.kind, "monthly");
  }
  practice.entries.push(
    saved(
      entryInput("review", "Sunday", {
        state: "done",
        meta: { period: "week:2026-12-13" },
      }),
    ),
  );
  assert.equal(sundayDue(practice, "2026-12-13"), false);
  assert.equal(sundayDue(practice, "2026-12-20"), true);
});
test("Saved night answers survive reopening, with and without a morning focus", () => {
  const practice = emptyPractice(),
    day = "2026-12-13";
  practice.entries.push(
    saved(
      entryInput("story", "Tonight's reflection", {
        body: "a short walk",
        meta: {
          period: "night:" + day,
          night_outcome: "partly",
          night_energy: "lit",
        },
      }),
    ),
  );
  assert.equal(nightAnswers(practice, day)?.energy, "lit");
  assert.equal(nightAnswers(practice, day)?.reflection, "a short walk");
  assert.equal(nightAnswers(practice, "2026-12-14"), undefined);
  practice.intentions.push({
    day,
    id: "a",
    action: "walk",
    person: "",
    value: "",
    created_at: "",
  });
  assert.equal(nightAnswers(practice, day), undefined);
  practice.checkIns.push({
    intention_id: "a",
    reflection: "five minutes",
    outcome: "partly",
    created_at: "",
  });
  assert.equal(nightAnswers(practice, day)?.reflection, "five minutes");
  assert.match(
    obstacleCopy(nightAnswers(practice, day)?.outcome),
    /^Part of it happened, nice/,
  );
  assert.match(obstacleCopy("not_yet"), /^That one didn't happen today/);
});
test("v4 preserves historical IDs, rewrites only LR-I01–23 and includes all five new ladders", () => {
  const byId = new Map(MISSIONS.map((m) => [m.id, m]));
  for (const previous of v2) {
    const next = byId.get(previous.id);
    assert.ok(next, previous.id);
    if (/^LR-I\d\d-1[abc]$/.test(previous.id)) {
      assert.notEqual(next.mission_text, previous.mission_text);
      assert.notEqual(next.first_step, previous.first_step);
    } else assert.deepEqual(next, previous);
  }
  for (const prefix of [
    "GR-LET",
    "GR-JOB",
    "GR-ERN",
    "PE-OPN",
    "GR-STD",
    "PA-EXP",
  ])
    for (const n of [1, 2, 3, 4, 5])
      for (const size of "abc")
        assert.ok(byId.get(prefix + "-" + n + size)?.active);
});
