import { randomUUID } from "expo-crypto";
import { router } from "expo-router";
import { noteMissingLadder } from "./missing-ladder";
import { supabase } from "./supabase";
import { ladderPlan, type LoopPlan, type LoopStep, type Loop } from "./loops";
import type { Entry } from "./journey";

export function defaultPlan(loop: Loop) {
  return ladderPlan(loop.interest.title, loop.number, randomUUID);
}
export function blankStep(): LoopStep {
  return { id: randomUUID(), text: "", source: "blank" };
}
export async function suggestions(
  mode: "plan" | "split" | "fill" | "swap" | "harder",
  interest: string,
  plan: LoopPlan,
  position = 0,
): Promise<LoopStep[]> {
  if (mode === "plan") noteMissingLadder(interest);
  const { data, error } = await supabase.functions.invoke("chloe", {
    body: {
      action: "round2_loop",
      mode,
      interest,
      number: plan.number,
      goal: plan.goal,
      position,
      steps: plan.steps.map((s) => s.text),
      ladder: ladderPlan(interest, plan.number, randomUUID)?.steps.map(
        (s) => s.text,
      ),
    },
  });
  const expected = mode === "split" ? 2 : 1;
  if (
    error ||
    !Array.isArray(data?.steps) ||
    (mode === "plan"
      ? data.steps.length < 3 || data.steps.length > 5
      : data.steps.length !== expected) ||
    data.steps.some(
      (step: { text?: string }) =>
        typeof step?.text !== "string" || !step.text.trim(),
    )
  )
    throw new Error(
      "Chloe couldn’t find a step just now. Try again or write your own.",
    );
  return data.steps.map(
    ({ text, minutes }: { text: string; minutes: number }) => ({
      text,
      minutes,
      source: "chloe",
      id: randomUUID(),
    }),
  );
}

export async function fillCurrent(
  interest: Entry,
  plan: LoopPlan,
  at: number,
): Promise<LoopPlan> {
  if (plan.steps[at].text.trim()) return plan;
  const [fresh] = await suggestions("fill", interest.title, plan, at);
  const steps = plan.steps.slice();
  steps[at] = fresh;
  return { ...plan, steps };
}
export function chooseStep(step: LoopStep) {
  router.push({ pathname: "/", params: { loopStepId: step.id } });
}
