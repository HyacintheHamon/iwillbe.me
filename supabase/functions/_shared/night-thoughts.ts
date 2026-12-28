export type NightThought = {
  id: number;
  format: "quote" | "story" | "reframe";
  text: string;
  person: string;
  source: string;
  credit: string;
  preface?: string;
  priorities: string[];
  traditions: string[];
  once_only: boolean;
  status: string;
};
export type ThoughtHistory = {
  thought_id: number | null;
  shown_at: string;
  day?: string;
  snapshot: NightThought | null;
};
const STOICS = new Set(["Marcus Aurelius", "Epictetus", "Seneca"]);
const DAY = 86_400_000;

const people = (credit: string) =>
  credit
    .split(" and ")
    .map((name) => name.replace(/ \(.*$/, "").replace(/['’]s .*/, ""));

// Vary equal matches from day to day, without churning the shortlist on a retry.
function dailyOrder(day: string, id: number) {
  let n = id;
  for (const char of day) n = Math.imul(n ^ char.charCodeAt(0), 16777619);
  return n >>> 0;
}

export function shortlistThoughts(
  all: NightThought[],
  history: ThoughtHistory[],
  working: string[],
  important: string[],
  faith: string | null,
  now = new Date(),
  focus: string[] = [],
  day = now.toISOString().slice(0, 10),
): NightThought[] {
  const priorPeople = new Set<string>();
  const excluded = new Set<number>();
  const seen = new Set<number>();
  const byId = new Map(all.map((t) => [t.id, t]));
  let stoicNights = 0;
  for (const record of history) {
    if (!record.thought_id) continue;
    const age =
      (Date.parse(day) -
        Date.parse(record.day || record.shown_at.slice(0, 10))) /
      DAY;
    const person =
      record.snapshot?.person || byId.get(record.thought_id)?.person || "";
    seen.add(record.thought_id);
    if (age <= 180) excluded.add(record.thought_id);
    if (age <= 7 && person)
      people(person).forEach((name) => priorPeople.add(name));
    // Today's choice and the previous six local dates form one seven-night window.
    if (age <= 6 && STOICS.has(person)) stoicNights++;
  }
  const hasFaith = [...working, ...important].includes("guided by faith");
  const eligible = all.filter(
    (t) =>
      t.status === "verified" &&
      !excluded.has(t.id) &&
      !(t.once_only && seen.has(t.id)) &&
      !people(t.person).some((name) => priorPeople.has(name)) &&
      !(stoicNights >= 2 && STOICS.has(t.person)) &&
      (!(t.priorities.includes("guided by faith") || t.traditions.length) ||
        (hasFaith &&
          !!faith &&
          faith !== "Prefer not to say" &&
          (faith === "Spiritual, from many traditions" ||
            t.traditions.includes(faith)))),
  );
  const score = (t: NightThought) =>
    t.priorities.reduce(
      (sum, p) =>
        sum +
        (focus.includes(p) ? 32 : 0) +
        (working.includes(p) ? 4 : important.includes(p) ? 1 : 0),
      0,
    );
  return eligible
    .sort(
      (a, b) =>
        score(b) - score(a) || dailyOrder(day, a.id) - dailyOrder(day, b.id),
    )
    .slice(0, 5);
}

// Reject invented attributions, stories and quoted text even in the optional preface.
export function originalLine(value: unknown, limit: number) {
  if (typeof value !== "string") return "";
  const text = value.trim();
  return text &&
    text.length <= limit &&
    !/["“”«»?—\n]|(?:^|\s)['‘]|\b(?:said|wrote|attributed to|according to|once upon|told the story|Aurelius|Epictetus|Seneca)\b/i.test(
      text,
    )
    ? text
    : "";
}
