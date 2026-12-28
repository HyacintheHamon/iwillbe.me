export const SUNDAY_QUESTIONS = [
  "Where are you waiting for permission you don't actually need?",
  "Is there a no you've been putting off so you won't seem difficult?",
  "What's a story you tell about yourself that isn't helping anymore?",
  "When did you last do something that scared you in a good way? What could be next?",
  "What do you want more of in your weeks, and what's one way to make room for it?",
  "What's an 'I can't because…' you say a lot? Is it still true?",
  "Where are you settling for fine when you'd like more?",
  "Who are you when you're not trying to prove anything?",
];

const EASY = [
  "What was the best part of your week?",
  "What's one thing you did this week you'd happily do again?",
  "When did time disappear on you recently?",
  "What would you do with a free Saturday?",
  "Who lifted you up this week?",
  "Who would you like more of in your life?",
  "What was something you loved doing as a kid?",
  "Who do you admire, and why?",
];

export type SundayQuestion = { day: string; question: string };
type HistoryRow = {
  kind?: string;
  title?: string;
  body?: string;
  meta?: { asked_day?: string };
};

export function sundayHistory(entries: HistoryRow[]): SundayQuestion[] {
  return entries
    .flatMap((row) =>
      row.kind === "preferences" &&
      row.title === "Sunday reflection" &&
      row.body &&
      row.meta?.asked_day &&
      /^\d{4}-\d{2}-\d{2}$/.test(row.meta.asked_day)
        ? [{ day: row.meta.asked_day, question: row.body }]
        : [],
    )
    .sort((a, b) => b.day.localeCompare(a.day));
}

export function sundayQuestion({
  day,
  history,
  joined,
  hardWeek,
  hardSeason,
  regularWhy,
  people,
}: {
  day: string;
  history: SundayQuestion[];
  joined?: string;
  hardWeek?: boolean;
  hardSeason?: boolean;
  regularWhy?: string | null;
  people?: boolean;
}) {
  const prior = history.find((item) => item.day === day);
  if (prior) return prior.question;
  const age = (when: string) =>
    (Date.parse(day) - Date.parse(when.slice(0, 10))) / 86400000;
  const eligible = (question: string) => {
    const limit = question === SUNDAY_QUESTIONS[7] ? 92 : 56;
    return !history.some(
      (item) => item.question === question && age(item.day) < limit,
    );
  };
  if (regularWhy && eligible(regularWhy)) return regularWhy;
  if (people && !hardWeek) {
    const choice = EASY.slice(4, 6).find(eligible);
    if (choice) return choice;
  }
  if (!hardWeek) {
    const choice = SUNDAY_QUESTIONS.find(
      (question, i) =>
        eligible(question) &&
        (i !== 6 || !hardSeason) &&
        (i !== 7 || (!!joined && age(joined) >= 31)),
    );
    if (choice) return choice;
  }
  // Light prompts keep a difficult week gentle and fill gaps between seasons.
  return EASY.find(eligible) || "";
}
