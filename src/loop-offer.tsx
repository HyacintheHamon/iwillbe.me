import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { randomUUID } from "expo-crypto";
import { router } from "expo-router";
import { usePractice } from "./practice";
import { useAction } from "./use-action";
import { entryInput, interestState } from "./journey";
import { norm, STAGES, STAGE_VALUES } from "./round2";
import {
  bigGoal,
  loopsFor,
  loopInput,
  pendingStep,
  ladderPlan,
  type LoopPlan,
} from "./loops";
import { defaultPlan, fillCurrent, suggestions } from "./loop-service";
import { Body, Button, C, F, Notice, TextButton, s } from "./ui";
import type { PendingFocus } from "./today-flow";

// A successful night answer is already durable. New-loop generation or filling
// a blank can be resumed on a later visit without delaying or repeating the save.
export function LoopContinuation() {
  const { data, session, putEntry, loading } = usePractice();
  const attempted = useRef(new Set<string>());
  const [version, setVersion] = useState(0);
  const busy = useRef(false);
  const live = useRef({ data, session, putEntry });
  useEffect(() => {
    live.current = { data, session, putEntry };
    if (loading || !session || busy.current) return;
    for (const loop of loopsFor(data)) {
      if (interestState(data, loop.interest) === "On pause") continue;
      const step = loop.plan?.steps[loop.current];
      if (step?.text || (!step && !loop.previous)) continue;
      const key = [
        session.user.id,
        loop.interest.id,
        loop.number,
        step?.id,
      ].join(":");
      if (attempted.current.has(key)) continue;
      attempted.current.add(key);
      busy.current = true;
      void (async () => {
        let plan = loop.plan || defaultPlan(loop);
        if (!plan) {
          const draft = {
            number: loop.number,
            goal: loop.previous!.body,
            steps: [],
          };
          plan = {
            ...draft,
            steps: await suggestions("plan", loop.interest.title, draft),
          };
        }
        const ready = await fillCurrent(loop.interest, plan, loop.current);
        const fresh = loopsFor(live.current.data).find(
          (l) => l.interest.id === loop.interest.id,
        );
        if (
          live.current.session?.user.id === session.user.id &&
          fresh?.number === loop.number &&
          fresh.current === loop.current &&
          fresh.record?.revision === loop.record?.revision
        )
          await putEntry(loopInput(loop, ready));
      })()
        .catch(() => {
          // Retry on a fresh visit. The interest screen also exposes manual retry.
        })
        .finally(() => {
          busy.current = false;
          setVersion((n) => n + 1);
        });
      break;
    }
  }, [loading, session, data, putEntry, version]);
  return null;
}

export function BigFocusOffer({
  pending,
  onChoose,
}: {
  pending: PendingFocus | null;
  onChoose: (next: PendingFocus) => void;
}) {
  const { data, putEntry } = usePractice();
  const action = useAction();
  const [declined, setDeclined] = useState("");
  const input = pending?.text || "";
  const label = bigGoal(input);
  const latest = useRef(pending);
  useEffect(() => {
    latest.current = pending;
  }, [pending]);
  if (
    !pending ||
    pending.source !== "typed" ||
    pending.loopStepId ||
    !label ||
    declined === input
  )
    return null;
  const existing = loopsFor(data).find(
    (l) => norm(l.interest.title) === norm(label),
  );
  if (existing && interestState(data, existing.interest) === "On pause")
    return null;
  const accept = () =>
    action.run(async () => {
      let loop = existing;
      let plan = existing?.plan;
      if (!plan) {
        const initial: LoopPlan = {
          goal: input,
          number: existing?.number || 1,
          steps: [],
        };
        const ready = await suggestions("plan", label, initial).catch(
          (error) => {
            const fallback = ladderPlan(label, initial.number, randomUUID);
            if (!fallback) throw error;
            return fallback.steps;
          },
        );
        if (latest.current?.text !== input) return;
        if (!loop) {
          const interest = await putEntry(
            entryInput("interest", label, {
              state: "want_to_try",
              source: "Chosen for a loop",
            }),
          );
          loop = { interest, current: 0, number: 1 };
        }
        plan = { ...initial, steps: ready };
        await putEntry(loopInput(loop, plan));
      }
      if (!loop) return;
      const final = await fillCurrent(loop.interest, plan, loop.current);
      if (final !== plan) await putEntry(loopInput(loop, final));
      if (latest.current?.text === input)
        onChoose(pendingStep(loop.interest, final.steps[loop.current]));
    });
  return (
    <View style={[s.card, { backgroundColor: C.soft, gap: 6 }]}>
      <Body style={{ fontFamily: F.strong }}>
        That sounds like a path. Want to break it into steps?
      </Body>
      {existing?.plan && (
        <Body>
          Your {label} loop is already here. Want to take its next step?
        </Body>
      )}
      <Button
        compact
        label={existing?.plan ? "Choose this step" : "Yes, start my loop"}
        loading={action.busy}
        onPress={accept}
      />
      <TextButton
        label="Keep my focus as it is"
        disabled={action.busy}
        onPress={() => setDeclined(input)}
      />
      <Notice tone="error" text={action.error} />
    </View>
  );
}

export function LoopCelebration({ day }: { day: string }) {
  const { data, putEntry } = usePractice();
  const action = useAction();
  const today = data.intentions.find((i) => i.day === day);
  if (
    !today?.loop_step_id ||
    !data.checkIns.some(
      (c) => c.intention_id === today.id && c.outcome === "yes",
    )
  )
    return null;
  const loop = loopsFor(data).find(
    (l) => l.previous?.meta.loop?.steps.at(-1)?.id === today.loop_step_id,
  );
  const record = loop?.previous;
  const plan = record?.meta.loop;
  if (!loop || !plan || !record) return null;
  const stage = interestState(data, loop.interest),
    next = STAGES.indexOf(stage) + 1;
  const decide = (yes: boolean) =>
    action.run(async () => {
      if (yes)
        await putEntry({
          ...loop.interest,
          state: STAGE_VALUES[next],
          meta: { ...loop.interest.meta, previous_state: loop.interest.state },
        });
      await putEntry({
        ...record,
        meta: { ...record.meta, loop: { ...plan, stageAsked: true } },
      });
    });
  return (
    <View style={[s.card, { backgroundColor: C.soft, gap: 8 }]}>
      <Body style={{ fontFamily: F.strong }}>
        That’s a full loop around {loop.interest.title}.
      </Body>
      {next <= 3 && !plan.stageAsked && (
        <>
          <Body>Does “{STAGES[next]}” feel right now?</Body>
          <View style={s.wrap}>
            <Button
              compact
              label="Yes, move it"
              loading={action.busy}
              onPress={() => decide(true)}
            />
            <TextButton
              label="Keep it here"
              disabled={action.busy}
              onPress={() => decide(false)}
            />
          </View>
        </>
      )}
      <TextButton
        label="See my next loop"
        onPress={() =>
          router.push({
            pathname: "/galaxy",
            params: { grow: loop.interest.id },
          })
        }
      />
      <Notice text={action.error} tone="error" />
    </View>
  );
}
