import React, { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { interestState, type Entry } from "./journey";
import { useAction } from "./use-action";
import { usePractice } from "./practice";
import { MISSIONS, missionUnavailableReason } from "./round2";
import {
  loopsFor,
  loopInput,
  fromMission,
  harderVersion,
  splitStep,
  type LoopPlan,
  type LoopStep,
} from "./loops";
import {
  blankStep,
  chooseStep,
  defaultPlan,
  fillCurrent,
  suggestions,
} from "./loop-service";
import { LoopTree } from "./trail-art";
import { Body, Button, C, F, Field, Notice, Sheet, TextButton, s } from "./ui";

function Link({
  label,
  onPress,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={{ paddingVertical: 12, opacity: disabled ? 0.45 : 1 }}
    >
      <Body
        style={{
          fontSize: 14,
          lineHeight: 20,
          color: C.ink,
          textDecorationLine: "underline",
        }}
      >
        {label}
      </Body>
    </Pressable>
  );
}
function StepPath({ plan, current }: { plan: LoopPlan; current: number }) {
  return (
    <View style={{ paddingHorizontal: 6 }}>
      {plan.steps.map((step, i) => (
        <View
          key={step.id}
          style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}
        >
          <View
            style={{ width: 28, alignSelf: "stretch", alignItems: "center" }}
          >
            {i + 1 !== plan.steps.length && (
              <View
                style={{
                  position: "absolute",
                  top: 10,
                  bottom: -10,
                  width: 2,
                  backgroundColor: "#DFC7AA",
                }}
              />
            )}
            <View
              style={{
                marginTop: 4,
                width: 27,
                height: 16,
                borderRadius: 12,
                borderColor: i === current ? C.gold : "#CBB394",
                borderWidth: 2,
                backgroundColor:
                  i < current
                    ? "#997853"
                    : i === current
                      ? "#FFD4A0"
                      : "#FFF2D7",
              }}
            />
          </View>
          <View style={{ flex: 1, paddingBottom: 15, gap: 3 }}>
            <Body
              style={{
                fontSize: 15,
                lineHeight: 21,
                fontFamily: i === current ? F.strong : F.sans,
                color: i > current ? C.muted : C.ink,
              }}
            >
              {step.text || "Chloe will fill this when you get here."}
            </Body>
            {step.source !== "blank" && (
              <Body style={{ fontSize: 11, lineHeight: 16, color: C.muted }}>
                {step.source === "own" ? "My own" : "Chloe suggested"}
                {step.minutes ? " · " + step.minutes + " min" : ""}
              </Body>
            )}
          </View>
          {i === current && (
            <View
              style={{
                backgroundColor: C.gold,
                borderRadius: 9,
                paddingHorizontal: 9,
                paddingVertical: 3,
              }}
            >
              <Body
                style={{
                  fontFamily: F.strong,
                  fontSize: 12,
                  lineHeight: 16,
                  color: C.white,
                }}
              >
                Next
              </Body>
            </View>
          )}
        </View>
      ))}
    </View>
  );
}

export function LoopPanel({
  interest,
  onStage,
  onTrail,
}: {
  interest: Entry;
  onStage: () => void;
  onTrail: () => void;
}) {
  const { data, putEntry } = usePractice();
  const loop = loopsFor(data).find((l) => l.interest.id === interest.id)!;
  const { number, current } = loop;
  const fallback = useMemo(
    () => defaultPlan({ interest, number, current: 0 }),
    [interest, number],
  );
  const plan = loop.plan || fallback;
  const stage = interestState(data, interest);
  const step = plan?.steps[current];
  const action = useAction();
  const [dialog, setDialog] = useState<"plan" | "steps" | "split" | null>(null);
  const [goal, setGoal] = useState("");
  const [draft, setDraft] = useState<LoopPlan | null>(null);
  const [edit, setEdit] = useState(-1);
  const [stretch, setStretch] = useState<LoopStep>();
  const chosen = stretch || step;
  const sourceMission = MISSIONS.find((m) => m.id === chosen?.missionId);
  const reason = sourceMission && missionUnavailableReason(sourceMission, data);
  const dismiss = () => {
    setDialog(null);
    setDraft(null);
    setEdit(-1);
  };
  const save = async (next: LoopPlan, at = current) => {
    const checked = await fillCurrent(interest, next, at);
    await putEntry(loopInput(loop, checked));
    setStretch(undefined);
    dismiss();
    return checked;
  };
  const draftWith = (steps: LoopStep[], title: string) => {
    setDraft({ number, goal: title, steps });
    setDialog("steps");
  };
  const adjust = (index: number, update: LoopStep) => {
    setDraft(
      (old) =>
        old && {
          ...old,
          steps: old.steps.map((item, k) => (k === index ? update : item)),
        },
    );
  };
  const requestPlan = () =>
    action.run(async () => {
      const initial = { number, goal: goal.trim(), steps: plan?.steps || [] };
      const suggested = await suggestions(
        "plan",
        interest.title,
        initial,
        current,
      );
      const kept = initial.steps.slice(0, current);
      draftWith([...kept, ...suggested.slice(0, 5 - current)], initial.goal);
    });
  const own = () => {
    draftWith(
      plan?.steps || Array.from({ length: 4 }, blankStep),
      goal.trim() || plan?.goal || interest.title,
    );
    setEdit(current);
  };
  const choose = () =>
    action.run(async () => {
      if (!plan || !chosen) return;
      const steps = plan.steps.slice();
      steps[current] = chosen;
      const ready =
        stretch || !loop.record || !step?.text
          ? await save({ ...plan, steps })
          : plan;
      chooseStep(ready.steps[current]);
    });
  const harder = () =>
    action.run(async () => {
      if (!plan || !step) return;
      if (stretch) {
        setStretch(undefined);
        return;
      }
      const harder = harderVersion(step);
      setStretch(
        harder
          ? fromMission(harder, randomUUID())
          : (await suggestions("harder", interest.title, plan, current))[0],
      );
    });
  const split = () =>
    action.run(async () => {
      if (!plan || !step) return;
      const source = MISSIONS.find((m) => m.id === step.missionId);
      const parts = await suggestions(
        "split",
        interest.title,
        plan,
        current,
      ).catch((err) => {
        if (!source?.first_step) throw err;
        return [
          {
            id: randomUUID(),
            text: source.first_step,
            source: "chloe" as const,
            minutes: 5,
          },
          step,
        ];
      });
      setDraft(splitStep(plan, current, parts));
      setDialog("split");
    });
  const draftCursor =
    dialog === "split" && plan?.steps.length === 5 && current >= 3
      ? current - 1
      : current;
  const activePlan =
    plan && chosen && stretch
      ? {
          ...plan,
          steps: plan.steps.map((s, i) => (i === current ? chosen : s)),
        }
      : plan;
  return (
    <View style={[s.card, { backgroundColor: "#FFF8EC", padding: 16, gap: 8 }]}>
      <View style={[s.row, { justifyContent: "space-between" }]}>
        <View style={{ flex: 1 }}>
          <Body style={{ fontSize: 13, lineHeight: 18, color: C.muted }}>
            {stage}
          </Body>
          <Body style={{ fontFamily: F.bold, fontSize: 19, lineHeight: 24 }}>
            {plan?.goal || interest.title}
          </Body>
        </View>
        <Link
          label={stage === "On pause" ? "Bring it back" : "Change stage"}
          onPress={onStage}
        />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="See this tree on My trail"
        onPress={onTrail}
        style={{ alignItems: "center" }}
      >
        <LoopTree
          stage={stage}
          size={152}
          finished={number - 1}
          walked={current}
          count={plan?.steps.length}
        />
      </Pressable>
      {stage !== "On pause" && (
        <>
          {activePlan && <StepPath plan={activePlan} current={current} />}
          {!step && (
            <Button
              compact
              label="Suggest my steps"
              loading={action.busy}
              onPress={() =>
                action.run(async () => {
                  const initial = { number, goal: interest.title, steps: [] };
                  const steps = await suggestions(
                    "plan",
                    interest.title,
                    initial,
                  );
                  await save({ ...initial, steps });
                })
              }
            />
          )}
          {step && (
            <>
              {reason && (
                <Body style={{ color: C.muted, fontSize: 14 }}>{reason}</Body>
              )}
              <Button
                label={step.text ? "Choose this step" : "Fill this step"}
                compact
                disabled={!!reason}
                loading={action.busy}
                onPress={
                  step.text
                    ? choose
                    : () =>
                        action.run(async () => {
                          if (plan) await save(plan);
                        })
                }
              />
            </>
          )}
          <View style={[s.wrap, { justifyContent: "space-evenly", gap: 10 }]}>
            {!!step?.text && (
              <>
                <Link
                  label={stretch ? "Original step" : "Harder"}
                  disabled={
                    action.busy ||
                    (sourceMission?.level === "stretch" && !stretch)
                  }
                  onPress={harder}
                />
                <Link
                  label="Break it down"
                  disabled={action.busy || !!stretch}
                  onPress={split}
                />
              </>
            )}
            <Link label="Write my own" disabled={action.busy} onPress={own} />
          </View>
          <View
            style={[
              s.row,
              {
                borderTopWidth: 1,
                borderColor: C.line,
                justifyContent: "space-between",
              },
            ]}
          >
            <Body style={{ fontSize: 12, flex: 1, color: C.muted }}>
              Loop {number} around {interest.title}
            </Body>
            <Link
              label="Plan my loop"
              disabled={action.busy}
              onPress={() => {
                setGoal(loop.plan?.goal || "");
                setDialog("plan");
              }}
            />
          </View>
          {!dialog && <Notice tone="error" text={action.error} />}
        </>
      )}
      <Sheet
        open={dialog !== null}
        title={
          dialog === "plan"
            ? "Where do you want this loop to take you?"
            : dialog === "split"
              ? "A smaller way in"
              : draft?.goal || "My steps"
        }
        onClose={dismiss}
      >
        {dialog === "plan" && (
          <>
            <Field
              label="My goal"
              value={goal}
              onChangeText={setGoal}
              placeholder="Host a brunch for six"
              maxLength={180}
            />
            <Button
              label="Suggest my steps"
              disabled={!goal.trim()}
              loading={action.busy}
              onPress={requestPlan}
            />
            <TextButton
              label="Write my own"
              disabled={action.busy}
              onPress={own}
            />
          </>
        )}
        {dialog === "steps" && draft && (
          <>
            {draft.steps.map((item, index) => (
              <View
                key={index}
                style={{ gap: 7, borderBottomWidth: 1, borderColor: C.line }}
              >
                {edit === index ? (
                  <Field
                    multiline
                    value={item.text}
                    maxLength={500}
                    label="My step"
                    placeholder="Write a small action"
                    onChangeText={(text) =>
                      adjust(index, {
                        id: item.id,
                        text,
                        source: text.trim() ? "own" : "blank",
                      })
                    }
                  />
                ) : (
                  <Body style={{ fontFamily: F.strong }}>
                    {item.text ||
                      "Chloe will fill this step when you get here."}
                  </Body>
                )}
                {index >= current && (
                  <View style={[s.wrap, { gap: 16 }]}>
                    <Link
                      label={edit === index ? "Keep" : "Rewrite"}
                      onPress={() => setEdit(edit === index ? -1 : index)}
                    />
                    <Link
                      label="Swap"
                      disabled={action.busy}
                      onPress={() =>
                        action.run(async () => {
                          const [swap] = await suggestions(
                            "swap",
                            interest.title,
                            draft,
                            index,
                          );
                          adjust(index, swap);
                          setEdit(-1);
                        })
                      }
                    />
                    <Link
                      label="Leave blank"
                      onPress={() => {
                        adjust(index, blankStep());
                        setEdit(-1);
                      }}
                    />
                  </View>
                )}
              </View>
            ))}
            <View style={[s.wrap, { justifyContent: "center", gap: 26 }]}>
              {draft.steps.length < 5 && (
                <Link
                  label="+ One more step"
                  onPress={() =>
                    setDraft({ ...draft, steps: [...draft.steps, blankStep()] })
                  }
                />
              )}
              {draft.steps.length > Math.max(3, current + 1) && (
                <Link
                  label="Remove last step"
                  onPress={() =>
                    setDraft({ ...draft, steps: draft.steps.slice(0, -1) })
                  }
                />
              )}
            </View>
          </>
        )}
        {dialog === "split" && draft && (
          <>
            {plan?.steps.length === 5 && (
              <Body>
                Two nearby steps are grouped so everything still fits in one
                loop.
              </Body>
            )}
            <StepPath plan={draft} current={draftCursor} />
          </>
        )}
        {draft && (
          <Button
            label={dialog === "split" ? "Use these steps" : "Save my loop"}
            loading={action.busy}
            onPress={() =>
              action.run(async () => {
                const steps = draft.steps.map((item, i) =>
                  i < draftCursor || plan?.steps[i] === item
                    ? item
                    : { ...item, id: randomUUID(), text: item.text.trim() },
                );
                await save({ ...draft, steps }, draftCursor);
              })
            }
          />
        )}
        <Notice tone="error" text={action.error} />
      </Sheet>
    </View>
  );
}
