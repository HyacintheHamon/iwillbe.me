import { supabase } from "./supabase";
import { MISSIONS } from "./round2";

// A catalogued interest can also need AI for timing, age or past choices.
// Do not count those requests as gaps in the catalogue.
const covered = new Set(
  MISSIONS.filter((m) => m.type === "do").flatMap((m) =>
    m.interests.map((i) => i.toLowerCase()),
  ),
);
export function noteMissingLadder(interest: string) {
  const name = interest.trim().toLowerCase().replace(/\s+/g, " ");
  if (!name || covered.has(name)) return;
  // Reporting must not block a personal idea.
  void Promise.resolve(
    supabase.rpc("note_missing_ladder", { p_interest: name }),
  ).catch(() => {});
}
