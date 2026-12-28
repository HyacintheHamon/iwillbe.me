import { shiftDay, type Practice } from "./domain";
import { entryInput, interestState, type Entry } from "./journey";
import { growingInterests, actionWheelItems } from "./round4-map";
import {
  MISSIONS,
  norm,
  missionFamilyId,
  missionUnavailableReason,
  type Round2Mission,
} from "./round2";
import { morningForDay, type TodayIdea } from "./round4-flow";
import { priorityName } from "./priorities";
import { missionLocalMoment } from "./mission-selection";
import type { PendingFocus } from "./today-flow";

export type LoopStep = {
  id: string;
  source: "chloe" | "own" | "blank";
  text: string;
  minutes?: number;
  missionId?: string;
};
export type LoopPlan = {
  number: number;
  goal: string;
  steps: LoopStep[];
  stageAsked?: boolean;
};
export type Loop = {
  interest: Entry;
  record?: Entry;
  previous?: Entry;
  number: number;
  current: number;
  plan?: LoopPlan;
};
export function loopInput(loop: Loop, plan: LoopPlan) {
  return entryInput("preferences", "Interest loop", {
    id: loop.record?.id,
    revision: loop.record?.revision,
    body: plan.goal,
    source: "My trail",
    source_ids: [loop.interest.id],
    meta: {
      target_id: loop.interest.id,
      interest: loop.interest.title,
      loop: plan,
    },
  });
}

// Read the cursor from saved check-ins, never from a second best-effort write.
// Editing tonight’s response or replacing today's focus rolls it back naturally.
export function loopsFor(data: Practice): Loop[] {
  const yes = new Set(
    data.checkIns.filter((c) => c.outcome === "yes").map((c) => c.intention_id),
  );
  const walked = new Set(
    data.intentions
      .filter((i) => i.loop_step_id && i.interest_id && yes.has(i.id))
      .map((i) => i.interest_id + ":" + i.loop_step_id),
  );
  const plans = data.entries
    .filter(
      (e) =>
        e.kind === "preferences" &&
        e.title === "Interest loop" &&
        e.meta.loop?.steps?.length,
    )
    .sort((a, b) => a.meta.loop!.number - b.meta.loop!.number);
  return growingInterests(data).map((interest) => {
    let previous: Entry | undefined;
    for (const record of plans) {
      if (record.meta.target_id !== interest.id) continue;
      const plan = record.meta.loop!;
      const current = plan.steps.findIndex(
        (step) => !walked.has(interest.id + ":" + step.id),
      );
      if (current >= 0)
        return {
          interest,
          record,
          previous,
          plan,
          number: plan.number,
          current,
        };
      previous = record;
    }
    return {
      interest,
      previous,
      number: (previous?.meta.loop?.number || 0) + 1,
      current: 0,
    };
  });
}

const ladders = new Map<string, Round2Mission[]>();
for (const mission of MISSIONS) {
  if (
    !mission.active ||
    mission.type !== "do" ||
    !/-[1-5][abc]$/.test(mission.id)
  )
    continue;
  const key = mission.id.slice(0, -3);
  const ladder = ladders.get(key) || [];
  ladder.push(mission);
  ladders.set(key, ladder);
}
const preferred: Record<string, string> = {
  "mentoring someone": "CA-MEN",
  volunteering: "CA-HUN",
  meditating: "GR-MED",
  "working out": "GR-FIT",
  "taking photos": "PA-PHO",
  "exploring new places": "PA-EXP",
  "hosting game night": "PA-GAM",
  "finding my next job": "GR-JOB",
  "earning more": "GR-ERN",
  "letting people in": "PE-OPN",
  "staying steady": "GR-STD",
  "rest and let go": "GR-LET",
};
export function ladderFor(interest: string) {
  const key = norm(interest);
  if (preferred[key]) return ladders.get(preferred[key]) || [];
  let best: Round2Mission[] = [],
    bestCount = 0;
  for (const rows of ladders.values()) {
    const n = rows.filter(
      (m) => m.interests.some((i) => norm(i) === key) || norm(m.ladder) === key,
    ).length;
    if (
      n >= 5 &&
      n > bestCount &&
      new Set(rows.map((m) => m.ladder_step)).size === 5
    ) {
      bestCount = n;
      best = rows;
    }
  }
  return best;
}
export function fromMission(mission: Round2Mission, id: string): LoopStep {
  return {
    id,
    source: "chloe",
    text: mission.mission_text,
    minutes: mission.minutes,
    missionId: mission.id,
  };
}
export function ladderPlan(
  interest: string,
  number: number,
  newId: () => string,
): LoopPlan | undefined {
  const ladder = ladderFor(interest);
  const level = number === 1 ? "easy" : number === 2 ? "normal" : "stretch";
  const steps = [1, 2, 3, 4, 5].flatMap((n) => {
    const row = ladder.find((m) => m.level === level && m.ladder_step === n);
    return row ? [fromMission(row, newId())] : [];
  });
  return steps.length === 5 ? { number, goal: interest, steps } : undefined;
}
export function harderVersion(step: LoopStep) {
  if (!step.missionId) return;
  const family = missionFamilyId(step.missionId);
  return MISSIONS.find(
    (m) => missionFamilyId(m) === family && m.level === "stretch" && m.active,
  );
}

// Preserve prior and future steps. If a split would exceed five stones, combine
// adjacent future or completed actions into one stone. Never silently erase the person's text.
export function splitStep(
  plan: LoopPlan,
  current: number,
  parts: LoopStep[],
): LoopPlan {
  const steps = [
    ...plan.steps.slice(0, current),
    ...parts,
    ...plan.steps.slice(current + 1),
  ];
  while (steps.length > 5) {
    const future = steps.length - current - parts.length;
    const start = future >= 2 ? steps.length - 2 : 0;
    const [a, b] = steps.splice(start, 2);
    const text = [a.text, b.text].filter(Boolean).join(" ");
    if (text.length > 500)
      throw new Error("Please shorten the nearby steps first.");
    steps.splice(start, 0, {
      id: a.id,
      text,
      source: !text
        ? "blank"
        : a.source === "own" || b.source === "own"
          ? "own"
          : "chloe",
    });
  }
  return { ...plan, steps };
}
export function pendingStep(interest: Entry, step: LoopStep): PendingFocus {
  const mission = MISSIONS.find((m) => m.id === step.missionId);
  return {
    text: step.text,
    source: step.source === "own" ? "typed" : "suggested",
    loopStepId: step.id,
    interest: interest.title,
    missionId: mission?.id || null,
    missionStep: mission?.ladder_step || null,
    level: (mission?.level as PendingFocus["level"]) || null,
    type: "do",
    priority: "",
    place: "",
    somedayId: null,
  };
}
export function pendingForLoopId(data: Practice, id: string) {
  const loop = loopsFor(data).find((l) => l.plan?.steps[l.current]?.id === id);
  if (
    !loop ||
    !loop.plan?.steps[loop.current]?.text ||
    interestState(data, loop.interest) === "On pause"
  )
    throw new Error(
      "That step changed. Please choose the next one from My trail.",
    );
  return pendingStep(loop.interest, loop.plan.steps[loop.current]);
}
export function nextLoop(data: Practice, day: string, loops = loopsFor(data)) {
  const now = new Date();
  const when =
    missionLocalMoment(data, now).day === day
      ? now
      : morningForDay(data.profile.timezone, day);
  return loops
    .filter((loop) => {
      const step = loop.plan?.steps[loop.current];
      if (!step?.text || interestState(data, loop.interest) === "On pause")
        return false;
      const mission = MISSIONS.find((m) => m.id === step.missionId);
      return !mission || !missionUnavailableReason(mission, data, when, day);
    })
    .sort((a, b) =>
      b.record!.updated_at.localeCompare(a.record!.updated_at),
    )[0];
}
export function withLoopIdea(
  data: Practice,
  ideas: TodayIdea[],
  day: string,
): TodayIdea[] {
  const loop = nextLoop(data, day);
  if (!loop) return ideas;
  const step = loop.plan!.steps[loop.current];
  const pending = pendingStep(loop.interest, step);
  const matches = (item: TodayIdea) =>
    item.text.trim().toLowerCase() === step.text.trim().toLowerCase() ||
    (!!pending.missionId &&
      !!item.pending.missionId &&
      missionFamilyId(pending.missionId) ===
        missionFamilyId(item.pending.missionId));
  const reminder = ideas.find((idea) => matches(idea) && idea.entryId);
  const idea: TodayIdea = {
    id: "loop:" + step.id,
    label: "Next on your " + loop.interest.title + " loop",
    stage: interestState(data, loop.interest),
    kind: "interest",
    text: step.text,
    minutes: step.minutes,
    pending,
    entryId: reminder?.entryId,
  };
  const remaining = ideas.filter(
    (i) =>
      !matches(i) &&
      !(
        i.kind === "interest" &&
        norm(i.pending.interest || i.suggestedInterest || i.label) ===
          norm(loop.interest.title)
      ),
  );
  const at = remaining.findIndex(
    (i) => i.kind !== "reminder" && i.kind !== "meaning_to",
  );
  remaining.splice(at < 0 ? remaining.length : at, 0, idea);
  return remaining;
}
export function bigGoal(text: string) {
  const input = norm(text).replace(
    /^(i will |i want to |i hope to |i['’]ll )/,
    "",
  );
  if (
    /\b(minutes?|mins?|today|tonight|for an hour|this morning|one |a call|one page)\b/.test(
      input,
    )
  )
    return;
  if (
    /^(get (back )?(in|into) shape|become fit|get fit|start (exercising|working out)|run a (half )?marathon)\b/.test(
      input,
    )
  )
    return "working out";
  if (
    /^(change (jobs?|career)|switch (jobs?|career)|(?:find|get|land) (?:a |my )?(?:new |next |better )?job)\b/.test(
      input,
    )
  )
    return "finding my next job";
  if (/^(earn|make) more money/.test(input)) return "earning more";
  if (
    /^(host|organize|plan) (a )?(brunch|party|dinner|gathering)\b/.test(input)
  )
    return "hosting";
  if (
    /^(start (my own|a)|learn (to|a)|train for|build (my|a)|write (a|my) book|become (a|an)|save up for|move to|renovate |master )\b/.test(
      input,
    )
  )
    return input.slice(0, 80).trim();
}

export function trailHistory(data: Practice, day: string) {
  const shown = new Set(
    data.checkIns
      .filter((c) => c.outcome === "yes" || c.outcome === "partly")
      .map((c) => c.intention_id),
  );
  const walked = data.intentions
    .filter((i) => i.day <= day && shown.has(i.id))
    .sort((a, b) => a.day.localeCompare(b.day));
  const touches = actionWheelItems(data)
    .filter((x) => x.priority)
    .map(({ label }) => ({
      label,
      hits: walked.filter(
        (i) =>
          i.day >= shiftDay(day, -13) &&
          (priorityName(i.value) === label ||
            MISSIONS.find((m) => m.id === i.mission_id)?.priorities.includes(
              label,
            )),
      ).length,
    }));
  const marks = walked.map((i) => ({
    day: i.day,
    orange:
      !i.interest ||
      !!i.value ||
      i.source === "typed" ||
      !!i.mission_id?.startsWith("GR-LET-"),
  }));
  const flags = data.entries.filter(
    (e) => e.kind === "event" && e.title === "Trail milestone" && e.body,
  );
  return { touches, marks, flags };
}
