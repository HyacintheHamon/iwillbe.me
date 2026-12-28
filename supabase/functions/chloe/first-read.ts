import { supportLevel } from "../_shared/safety.ts";

type Item = {
  kind: string;
  title: string;
  body?: string;
  source?: string;
  meta?: { onboarding_session?: string; onboarding_people?: string[] };
};

type Answer = { read?: unknown; idea?: unknown; support_level?: unknown };

export async function makeFirstRead(
  entries: Item[],
  body: Record<string, unknown>,
  ask: (task: string, context: unknown) => Promise<Answer>,
) {
  // Do not pass general chat context, private preferences or inferred attributes.
  const selected = entries.filter(
    (row) =>
      row.meta?.onboarding_session === "one-minute-v1" ||
      row.source === "Chosen in Start your map",
  );
  const why = selected.find((row) => row.kind === "why")?.body;
  const priorities = selected
    .filter((row) => row.kind === "value")
    .map((row) => row.title);
  const interests = selected
    .filter((row) => row.kind === "interest")
    .map((row) => row.title);
  const people =
    entries.find(
      (row) =>
        row.kind === "preferences" && row.title === "Onboarding schedule",
    )?.meta?.onboarding_people || [];
  if (!why || priorities.length !== 7)
    throw new Error("Missing onboarding answers");
  const correction =
    typeof body.correction === "string"
      ? body.correction.trim().slice(0, 700)
      : "";
  const previous =
    correction && typeof body.previous === "string"
      ? body.previous.slice(0, 1000)
      : "";
  const localLevel = supportLevel(
    [why, ...interests, ...people, correction].join(" "),
  );
  if (localLevel >= 2) return { support_level: localLevel, suppressed: true };
  const answer = await ask(
    "Use FIRST READ. The app supplies the introduction. Return {read:string, idea:string, support_level:0|1|2|3}. Read is only the 1–2 sentence hunch between the opening and closing questions, without either question. Use two different explicit answers. Do not invent a gap or use faith, tradition, or ages. The separate idea is one specific 5–20 minute real-world action for today in the first person without 'I will'. At level 2 or 3 omit read and idea." +
      (correction
        ? " This is the only adjustment. Accept the correction without arguing and replace both the hunch and the action. No further questions."
        : ""),
    {
      why,
      priorities,
      interests,
      people,
      ...(correction ? { previous, correction } : {}),
    },
  );
  if (answer.support_level === 2 || answer.support_level === 3)
    return { support_level: answer.support_level, suppressed: true };
  const hunch =
    typeof answer.read === "string"
      ? answer.read
          .replace(/^Can I share something I noticed\?\s*/i, "")
          .replace(/Does that land, or am I off\?$/i, "")
          .trim()
      : "";
  const idea =
    typeof answer.idea === "string"
      ? answer.idea.trim().replace(/^I will\s+/i, "")
      : "";
  if (
    !hunch ||
    hunch.length > 800 ||
    !idea ||
    idea.length > 500 ||
    /\[[^\]]+\]/.test(idea)
  )
    throw new Error("Invalid first read");
  return {
    read: correction
      ? hunch
      : "Can I share something I noticed? " +
        hunch +
        " Does that land, or am I off?",
    idea,
  };
}
