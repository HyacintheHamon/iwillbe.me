import type { SupabaseClient } from "npm:@supabase/supabase-js@2.118.0";
import { supportLevel } from "../_shared/safety.ts";

export async function getLoopContext(scoped: SupabaseClient) {
  const { data, error } = await scoped
    .from("interest_loops")
    .select("interest,goal,loop_number,current_step,steps")
    .eq("active", true)
    .limit(30);
  if (error) throw error;
  return data;
}

const instructions = {
  plan: "Suggest 3 to 5 short steps toward this person's specific goal, smallest first. Use the supplied ladder as a starting point where it fits. Each action needs its own concrete result. Name specific things, not generic templates. For subsequent loops, go a little deeper.",
  harder:
    "Suggest exactly 1 action. Make the current step a stretch version of the same step, not a new task.",
  split:
    "Suggest exactly 2 smaller, different, consecutive actions that together achieve only the current step. Make the first action especially small.",
  fill: "Fill only the blank step at the given position, taking account of nearby steps. Return exactly 1 action.",
  swap: "Replace only this step with a different concrete action serving the same goal. Return exactly 1 action.",
};
type Mode = keyof typeof instructions;
const clip = (v: unknown, n = 500) =>
  typeof v === "string" ? v.trim().slice(0, n) : "";
export async function suggestLoop(
  body: Record<string, unknown>,
  ask: (task: string, context: unknown) => Promise<unknown>,
) {
  const mode = body.mode as Mode;
  if (!Object.hasOwn(instructions, mode))
    throw new Error("Choose a way to plan this loop.");
  const interest = clip(body.interest, 80),
    goal = clip(body.goal);
  const items = (v: unknown) =>
    Array.isArray(v) ? v.slice(0, 5).map((x) => clip(x)) : [];
  const steps = items(body.steps);
  const position = Number(body.position);
  if (
    !interest ||
    !goal ||
    !Number.isInteger(position) ||
    position < 0 ||
    position > 4 ||
    supportLevel([interest, goal, ...steps].join(" ")) >= 2
  )
    return { suppressed: true };
  const context = {
    interest,
    goal,
    steps,
    current_position: position + 1,
    ladder: items(body.ladder),
    loop_number: Number(body.number) || 1,
  };
  const reply = (await ask(
    instructions[mode] +
      " Return {steps:[{text:string,minutes:integer}]}. Each step is a single action in imperative form, doable on its own day. No dates, deadlines, labels, counts of missed steps, medical advice, streaks or generic reading or watching suggestions.",
    context,
  )) as { steps?: unknown[] };
  const rows = Array.isArray(reply?.steps) ? reply.steps : [];
  const output = rows.map((raw) => {
    const row = raw as Record<string, unknown> | null;
    const text = clip(row?.text);
    const minutes = Number(row?.minutes);
    if (
      !text ||
      /\[[^\]]+\]|___/.test(text) ||
      supportLevel(text) >= 2 ||
      !Number.isInteger(minutes) ||
      minutes < 1 ||
      minutes > 240
    )
      throw new Error("Please try another step.");
    return { text, minutes };
  });
  const expected = mode === "split" ? 2 : 1;
  if (
    (mode === "plan"
      ? output.length < 3 || output.length > 5
      : output.length !== expected) ||
    new Set(output.map((step) => step.text.toLowerCase())).size !==
      output.length
  )
    throw new Error("Please try another step.");
  return { steps: output };
}
