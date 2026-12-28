import type { Practice } from "./domain";
import { entryInput } from "./journey";

export function nightCompletionMarker(practice: Practice, day: string) {
  const existing = practice.entries.find(
    (entry) =>
      entry.kind === "event" &&
      entry.title === "Night check-in completed" &&
      entry.meta.commitment_day === day,
  );
  return entryInput("event", "Night check-in completed", {
    ...existing,
    body: "",
    state: "done",
    source: "Night check-in",
    source_ids: [],
    meta: { commitment_day: day },
  });
}

// A saved check-in, including a reflection without a focus, is authoritative.
// Never let an old completion event close a replacement focus or another day.
export function nightAnswers(practice: Practice, day: string) {
  const focus = practice.intentions.find((i) => i.day === day);
  if (focus) return practice.checkIns.find((c) => c.intention_id === focus.id);
  const story = practice.entries.find(
    (e) =>
      e.kind === "story" &&
      e.title === "Tonight's reflection" &&
      e.meta.period === "night:" + day,
  );
  return story?.meta.night_outcome
    ? {
        outcome: story.meta.night_outcome,
        reflection: story.body,
        energy: story.meta.night_energy,
        revision: story.revision,
        value_choice: null,
      }
    : undefined;
}

export function obstacleCopy(outcome?: import("./domain").Outcome) {
  return outcome === "partly"
    ? "Part of it happened, nice. Want to look at what got in the way of the rest?"
    : "That one didn't happen today. Want to look at what made it tricky?";
}
