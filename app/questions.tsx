import React, { useState } from "react";
import { View } from "react-native";
import { withAccount } from "../src/access-gate";
import { usePractice } from "../src/practice";
import { useToday } from "../src/use-today";
import { useAction } from "../src/use-action";
import {
  entryInput,
  REVIEW_QUESTIONS,
  questionKey,
  type Entry,
} from "../src/journey";
import { NightFollowupCard } from "../src/night-followup";
import { SundayOnboarding } from "../src/sunday-onboarding";
import { GrowingInput } from "../src/growing-input";
import {
  followupRecord,
  REMINDER_QUESTION,
  PLACE_QUESTION,
  CHILDHOOD_QUESTION,
  STRENGTH_QUESTION,
  HELP_QUESTION,
  GROWTH_QUESTION,
  type NightFollowup,
} from "../src/onboarding-followups";
import {
  Body,
  Button,
  Chip,
  Notice,
  Page,
  TextButton,
  Title,
  TopBar,
  s,
} from "../src/ui";

const knownQuestions = new Map(
  [
    [REMINDER_QUESTION, "reminders"],
    [PLACE_QUESTION, "places"],
    [CHILDHOOD_QUESTION, "sunday:1:childhood"],
    [STRENGTH_QUESTION, "sunday:1:strengths"],
    [HELP_QUESTION, "sunday:2:help"],
    [GROWTH_QUESTION, "sunday:2:growth"],
  ].map(([title, key]) => [questionKey(title), key] as const),
);

function Answer({ question, close }: { question: Entry; close: () => void }) {
  const { data, putEntry, saveProfile } = usePractice();
  const today = useToday();
  const action = useAction();
  const [answer, setAnswer] = useState("");
  const [score, setScore] = useState<number | null>(null);
  const key =
    question.meta.followup_key ||
    knownQuestions.get(questionKey(question.title)) ||
    "";
  const kind = key.split(":")[0];
  if (["reminders", "places", "interest", "priority"].includes(kind))
    return (
      <NightFollowupCard
        day={today}
        reflection=""
        openQuestion={question}
        taskOverride={{
          key,
          kind: kind as NightFollowup["kind"],
          question: question.title,
          targetId: question.meta.target_id,
        }}
        onDone={close}
      />
    );
  const sunday = key.match(/^sunday:([12]):(childhood|strengths|help|growth)$/);
  if (sunday)
    return (
      <SundayOnboarding
        phase={Number(sunday[1]) as 1 | 2}
        day={today}
        revisit={{ ...question, meta: { ...question.meta, followup_key: key } }}
        onDone={close}
      />
    );
  const baseline = key.match(/^sunday:1:baseline:([0-2])$/);
  return (
    <>
      {baseline ? (
        <View style={s.wrap}>
          {Array.from({ length: 11 }, (_, value) => (
            <Chip
              key={value}
              label={String(value)}
              selected={score === value}
              onPress={() => setScore(value)}
            />
          ))}
        </View>
      ) : (
        <GrowingInput
          accessibilityLabel="In your words"
          placeholder="In your words"
          style={s.input}
          value={answer}
          onChangeText={setAnswer}
          maxLength={2000}
        />
      )}
      <Button
        label="Save"
        disabled={baseline ? score === null : !answer.trim()}
        loading={action.busy}
        onPress={() =>
          action.run(async () => {
            if (baseline) {
              const answers = [
                ...(data.profile.baseline_answers ||
                  REVIEW_QUESTIONS.map(() => null)),
              ];
              answers[Number(baseline[1])] = score;
              await saveProfile({ ...data.profile, baseline_answers: answers });
            } else {
              const existing = data.entries.find(
                (item) =>
                  item.kind === "story" &&
                  item.source_ids.includes(question.id),
              );
              const why = question.source === "A why question left to sit";
              await putEntry(
                entryInput("story", question.title, {
                  ...existing,
                  body: answer.trim(),
                  source_ids: [question.id],
                  source: why
                    ? "A why reflection · in your words"
                    : "Open Question · in your words",
                  meta: why ? { period: `why-thought:${today}` } : {},
                }),
              );
            }
            await putEntry({
              ...question,
              state: "answered",
              body: baseline ? String(score) : answer.trim(),
            });
            close();
          })
        }
      />
      <Notice text={action.error} tone="error" />
    </>
  );
}

function Questions() {
  const { data, putEntry } = usePractice();
  const action = useAction();
  const [selected, setSelected] = useState("");
  const questions = data.entries.filter(
    (entry) =>
      entry.kind === "question" &&
      !["answered", "stopped"].includes(entry.state),
  );
  return (
    <Page header={<TopBar title="Open Questions" />}>
      {questions.length ? (
        <>
          <Title>A little room to think.</Title>
          <Body>
            Questions you left for another day. Come back to one whenever you
            want.
          </Body>
        </>
      ) : (
        <Body>Nothing waiting. Questions you skip will show up here.</Body>
      )}
      {questions.map((question) => (
        <View key={question.id} style={s.card}>
          <Body>{question.title}</Body>
          {selected === question.id ? (
            <Answer question={question} close={() => setSelected("")} />
          ) : (
            <Button
              label="Answer now"
              onPress={() => setSelected(question.id)}
            />
          )}
          {selected === question.id ? (
            <TextButton label="Cancel" onPress={() => setSelected("")} />
          ) : (
            <TextButton
              label="Let it go"
              disabled={action.busy}
              onPress={() =>
                action.run(async () => {
                  const reserved = question.meta.followup_key
                    ? followupRecord(data, question.meta.followup_key)
                    : undefined;
                  if (reserved)
                    await putEntry({
                      ...reserved,
                      meta: { ...reserved.meta, followup_status: "skipped" },
                    });
                  await putEntry({
                    ...question,
                    state: "stopped",
                    meta: { ...question.meta, stopped: true },
                  });
                })
              }
            />
          )}
        </View>
      ))}
      <Notice text={action.error} tone="error" />
    </Page>
  );
}
export default withAccount(Questions);
