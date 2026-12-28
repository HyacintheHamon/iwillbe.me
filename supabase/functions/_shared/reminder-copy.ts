export type ReminderSlot = "morning" | "night";
export const reminderTitle = (slot: ReminderSlot, sunday: boolean) =>
  slot === "night"
    ? "Night check-in"
    : sunday
      ? "It’s Sunday. Your weekly review is ready."
      : "Pick today's one thing";

// Expo uses 1 for Sunday. A single daily night and seven weekly mornings
// keeps the Sunday replacement from becoming a third notification.
export function phoneSchedule(morning: string, night: string) {
  return [
    ...Array.from({ length: 7 }, (_, index) => ({
      title: reminderTitle("morning", index === 0),
      url: "/",
      time: morning,
      weekday: index + 1,
    })),
    {
      title: reminderTitle("night", false),
      url: "/reflect",
      time: night,
      weekday: null,
    },
  ];
}
