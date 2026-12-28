import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, View } from "react-native";
import type { Entry } from "./journey";
import type { Intention } from "./domain";
import { usePractice } from "./practice";
import { useRound2 } from "./round2-store";
import { useAction } from "./use-action";
import { Body, Button, Chip, Field, Notice, TextButton, s } from "./ui";
import { ReminderTimePicker } from "./reminder-time-picker";
import {
  downloadReminderCalendar,
  phoneTimeZone,
  scheduleReminders,
} from "./reminders";
import { validReminderTime } from "./reminder-calendar";
import {
  DAY_PLACES,
  followupInput,
  followupRecord,
  nightFollowup,
  openFollowupInput,
  type NightFollowup,
} from "./onboarding-followups";

/** One reserved optional question after the regular night check-in. */
export function NightFollowupCard({
  day,
  focus,
  reflection,
  taskOverride,
  openQuestion,
  onDone,
}: {
  day: string;
  focus?: Intention;
  reflection: string;
  taskOverride?: NightFollowup;
  openQuestion?: Entry;
  onDone?: () => void;
}) {
  const { data, putEntry, saveProfile } = usePractice();
  const extra = useRound2();
  const action = useAction();
  const [task] = useState(
    () => taskOverride || nightFollowup(data, day, focus, reflection),
  );
  const [ready, setReady] = useState(!!openQuestion);
  const [done, setDone] = useState(false);
  const [choice, setChoice] = useState("");
  const [calendar, setCalendar] = useState(false);
  const [calendarAdded, setCalendarAdded] = useState(false);
  const [reserveError, setReserveError] = useState("");
  const [retry, setRetry] = useState(0);
  const [morning, setMorning] = useState(
    data.profile.morning_time?.slice(0, 5) || "08:00",
  );
  const [night, setNight] = useState(
    data.profile.evening_time?.slice(0, 5) || "21:00",
  );
  const [places, setPlaces] = useState<string[]>([]);
  const [customPlace, setCustomPlace] = useState("");
  const record = useRef<Entry | undefined>(
    openQuestion && task ? followupRecord(data, task.key) : undefined,
  );
  const openRecord = useRef<Entry | undefined>(openQuestion);
  const request = useRef<Promise<Entry> | null>(null);
  const profile = useRef(data.profile);
  const initial = useRef(data);
  useEffect(() => {
    profile.current = data.profile;
  }, [data.profile]);
  useEffect(() => {
    if (!task || openQuestion) return;
    let active = true;
    if (!request.current)
      request.current = (async () => {
        const reserved =
          record.current ||
          (await putEntry(
            followupInput(
              initial.current,
              task.key,
              task.question,
              day,
              "shown",
              task.targetId,
            ),
          ));
        record.current = reserved;
        // Keep an unanswered question reachable even when the person leaves
        // with Goodnight, changes tabs, or closes the app instead of tapping Skip.
        openRecord.current = await putEntry(
          openFollowupInput(initial.current, task, day),
        );
        return reserved;
      })();
    void request.current
      .then((entry) => {
        record.current = entry;
        if (active) {
          setReady(true);
          setReserveError("");
        }
      })
      .catch(() => {
        request.current = null;
        if (active)
          setReserveError(
            "This question couldn't load. Your check-in is saved.",
          );
      });
    return () => {
      active = false;
    };
  }, [task, day, putEntry, retry, openQuestion]);

  const finish = async (skipped = false) => {
    if (!task) return;
    if (skipped && !openRecord.current)
      openRecord.current = await putEntry(openFollowupInput(data, task, day));
    record.current = await putEntry(
      record.current
        ? {
            ...record.current,
            meta: {
              ...record.current.meta,
              followup_status: skipped ? "skipped" : "answered",
            },
          }
        : followupInput(
            data,
            task.key,
            task.question,
            day,
            skipped ? "skipped" : "answered",
            task.targetId,
          ),
    );
    if (!skipped) {
      const open =
        openRecord.current ||
        data.entries.find(
          (entry) =>
            entry.kind === "question" &&
            entry.meta.followup_key === task.key &&
            entry.state !== "stopped",
        );
      if (open) await putEntry({ ...open, state: "answered" });
    }

    setDone(true);
    onDone?.();
  };

  const reminders = (enable: boolean) =>
    action.run(async () => {
      if (![morning, night].every(validReminderTime))
        throw new Error("Choose a morning time and a night time.");
      const timezone =
        Platform.OS === "web" ? profile.current.timezone : phoneTimeZone();
      const saveTimes = async () => {
        profile.current = await saveProfile({
          ...profile.current,
          morning_time: morning,
          evening_time: night,
          timezone,
        });
      };
      if (enable) await scheduleReminders(morning, night, saveTimes);
      else await saveTimes();
      await finish();
    });

  const changeStage = (state: string) =>
    action.run(async () => {
      const interest = data.entries.find(
        (entry) => entry.id === task?.targetId,
      );
      if (!interest)
        throw new Error("This interest changed. Reopen your map to check it.");
      await putEntry({
        ...interest,
        state,
        meta: {
          ...interest.meta,
          last_stage_asked_day: day,
          into_it_since:
            state === "into_it"
              ? interest.meta.into_it_since || new Date().toISOString()
              : undefined,
        },
      });
      await finish();
    });

  const promote = (yes: boolean) =>
    action.run(async () => {
      const priority = data.entries.find(
        (entry) => entry.id === task?.targetId,
      );
      if (!priority)
        throw new Error("This priority changed. Reopen your map to check it.");
      await putEntry({
        ...priority,
        state: yes ? "important" : "working_on",
        meta: { ...priority.meta, promotion_asked: true },
      });
      await finish();
    });

  if (!task) return null;
  if (done) return null;
  if (!ready)
    return (
      <View style={s.card}>
        {reserveError ? (
          <>
            <Notice text={reserveError} />
            <TextButton
              label="Try again"
              onPress={() => setRetry((value) => value + 1)}
            />
          </>
        ) : (
          <ActivityIndicator accessibilityLabel="Loading one question" />
        )}
      </View>
    );
  return (
    <View style={[!openQuestion && s.card, { gap: 16 }]}>
      {!openQuestion && <Body style={{ fontSize: 20 }}>{task.question}</Body>}
      {task.kind === "reminders" && (
        <>
          <ReminderTimePicker
            label="Morning"
            value={morning}
            onChange={setMorning}
          />
          <ReminderTimePicker label="Night" value={night} onChange={setNight} />
          <Button
            label="Turn on reminders"
            loading={action.busy}
            onPress={() => reminders(true)}
          />
          <TextButton
            label="Save times only"
            disabled={action.busy}
            onPress={() => reminders(false)}
          />
          <Body style={{ fontSize: 13 }}>
            You can change this anytime on the Me page.
          </Body>
          <TextButton
            label="Prefer calendar reminders?"
            onPress={() => setCalendar(!calendar)}
          />
          {calendar && (
            <Button
              secondary
              label="Download my calendar reminders"
              disabled={action.busy}
              onPress={() =>
                action.run(async () => {
                  await downloadReminderCalendar(
                    morning,
                    night,
                    Platform.OS === "web"
                      ? profile.current.timezone
                      : phoneTimeZone(),
                  );
                  setCalendarAdded(true);
                })
              }
            />
          )}
          {calendarAdded && (
            <Body>
              Open the file in your calendar and accept the reminders.
            </Body>
          )}
        </>
      )}
      {task.kind === "places" && (
        <>
          <View style={s.wrap}>
            {DAY_PLACES.map((place) => (
              <Chip
                key={place}
                label={place}
                selected={places.includes(place)}
                disabled={action.busy}
                onPress={() =>
                  setPlaces((old) =>
                    old.includes(place)
                      ? old.filter((value) => value !== place)
                      : [...old, place],
                  )
                }
              />
            ))}
          </View>
          <Field
            label="My own words"
            value={customPlace}
            onChangeText={setCustomPlace}
            maxLength={100}
          />
          <Button
            label="Save"
            disabled={!places.length && !customPlace.trim()}
            loading={action.busy}
            onPress={() =>
              action.run(async () => {
                for (const place of new Set(
                  [...places, customPlace.trim()].filter(Boolean),
                ))
                  await extra.addPlace(place);
                await finish();
              })
            }
          />
        </>
      )}
      {(task.kind === "interest" || task.kind === "priority") && (
        <>
          <View style={s.wrap}>
            {(task.kind === "interest"
              ? [
                  ["want_to_try", "New to me"],
                  ["from_time_to_time", "Now and then"],
                  ["into_it", "A big part of my life"],
                ]
              : [
                  ["yes", "Yes, it's important to me"],
                  ["no", "Keep working on it"],
                ]
            ).map(([value, label]) => (
              <Chip
                key={value}
                label={label}
                selected={choice === value}
                disabled={action.busy}
                onPress={() => setChoice(value)}
              />
            ))}
          </View>
          <Button
            label="Save"
            disabled={!choice}
            loading={action.busy}
            onPress={() =>
              task.kind === "interest"
                ? changeStage(choice)
                : promote(choice === "yes")
            }
          />
        </>
      )}
      {!openQuestion && (
        <TextButton
          label="Skip for now"
          disabled={action.busy}
          onPress={() => action.run(() => finish(true))}
        />
      )}
      <Notice text={action.error} tone="error" />
    </View>
  );
}
