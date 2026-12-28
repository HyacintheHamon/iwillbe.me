import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { disableWebPush, enableWebPush, webRemindersEnabled } from "./web-push";
import { phoneSchedule } from "../supabase/functions/_shared/reminder-copy";
import type { Practice } from "./domain";
import { reminderCalendar, validReminderTime } from "./reminder-calendar";

const KEY = "iwillbe.reminders.v2";
let pending: Promise<void> = Promise.resolve();
let generation = 0;
let lastSchedule = "";
export const phoneTimeZone = () =>
  Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
export async function reminderTimezone() {
  return Platform.OS !== "web" && (await AsyncStorage.getItem(KEY))
    ? phoneTimeZone()
    : null;
}
export async function downloadReminderCalendar(
  morning: string,
  evening: string,
  timezone: string,
) {
  const contents = reminderCalendar({ morning, evening, timezone });
  if (Platform.OS !== "web") {
    const { File, Paths } = await import("expo-file-system");
    const { shareAsync } = await import("expo-sharing");
    const file = new File(Paths.cache, "iwillbe-check-in-reminders.ics");
    file.write(contents);
    await shareAsync(file.uri, {
      mimeType: "text/calendar",
      UTI: "com.apple.ical.ics",
      dialogTitle: "Add to my calendar",
    });
    return;
  }
  const url = URL.createObjectURL(
    new Blob([contents], { type: "text/calendar;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "iwillbe-check-in-reminders.ics";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function remindersEnabled() {
  if (Platform.OS === "web") return webRemindersEnabled();
  return (
    !!(await AsyncStorage.getItem(KEY)) &&
    (await Notifications.getPermissionsAsync()).granted
  );
}
export async function scheduleReminders(
  morning: string,
  evening: string,
  saveTimes: () => Promise<void>,
  askPermission = true,
) {
  const requestedGeneration = generation;
  if (![morning, evening].every(validReminderTime))
    throw new Error("Use a time like 08:00 or 20:30.");
  if (Platform.OS === "web")
    return askPermission ? enableWebPush(saveTimes) : saveTimes();
  if (Platform.OS === "android")
    await Notifications.setNotificationChannelAsync("rituals", {
      name: "Your daily rituals",
      importance: 3,
    });
  const permission = askPermission
    ? await Notifications.requestPermissionsAsync()
    : await Notifications.getPermissionsAsync();
  if (!permission.granted)
    throw new Error(
      "Allow notifications in your phone settings to receive reminders.",
    );
  await saveTimes();
  pending = pending
    .catch(() => {})
    .then(async () => {
      if (requestedGeneration !== generation)
        throw new Error(
          "Reminders were turned off. You can turn them back on in Settings.",
        );
      await AsyncStorage.setItem(
        KEY,
        JSON.stringify({ morning, evening, policy: "phone-local" }),
      );
    });
  await pending;
  if (requestedGeneration !== generation) return;
  lastSchedule = "";
  await syncReminders();
}
export function syncReminders(_practice?: Practice) {
  if (Platform.OS === "web") return Promise.resolve();
  const requestedGeneration = generation;
  pending = pending
    .catch(() => {})
    .then(async () => {
      if (requestedGeneration !== generation) return;
      const stored = await AsyncStorage.getItem(KEY);
      if (!stored) return;
      const { morning, evening } = JSON.parse(stored);
      if (![morning, evening].every(validReminderTime))
        throw new Error("Check your reminder times in Settings.");
      const permission = await Notifications.getPermissionsAsync();
      if (!permission.granted)
        throw new Error(
          "Reminders are paused. Allow notifications in your phone settings to turn them back on.",
        );
      const fingerprint = `${morning}/${evening}/${phoneTimeZone()}`;
      if (fingerprint === lastSchedule) {
        const scheduled =
          await Notifications.getAllScheduledNotificationsAsync();
        if (
          scheduled.length === 8 &&
          scheduled.filter((item) => item.content.data?.url === "/").length ===
            7 &&
          scheduled.some((item) => item.content.data?.url === "/reflect")
        )
          return;
      }
      await Notifications.cancelAllScheduledNotificationsAsync();
      if (requestedGeneration !== generation) return;
      try {
        for (const { time, title, url, weekday } of phoneSchedule(
          morning,
          evening,
        )) {
          const [hour, minute] = time.split(":").map(Number);
          const components = { hour, minute, channelId: "rituals" };
          await Notifications.scheduleNotificationAsync({
            content: { title, data: { url } },
            trigger:
              weekday == null
                ? {
                    type: Notifications.SchedulableTriggerInputTypes.DAILY,
                    ...components,
                  }
                : {
                    type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
                    ...components,
                    weekday,
                  },
          });
        }
        if (requestedGeneration !== generation)
          await Notifications.cancelAllScheduledNotificationsAsync();
        else lastSchedule = fingerprint;
      } catch (error) {
        lastSchedule = "";
        await Notifications.cancelAllScheduledNotificationsAsync();
        throw error;
      }
    });
  return pending;
}
export async function cancelReminders() {
  generation += 1;
  lastSchedule = "";
  if (Platform.OS === "web") return disableWebPush();
  pending = pending
    .catch(() => {})
    .then(async () => {
      await AsyncStorage.removeItem(KEY);
      await Notifications.cancelAllScheduledNotificationsAsync();
    });
  await pending;
}
