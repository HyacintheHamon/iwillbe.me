import { browserContext } from "./install-context";
import { supabase } from "./supabase";

const unavailable =
  "Notifications aren’t available here. Try your phone’s browser or use calendar reminders.";
const blocked =
  "Allow notifications in your browser settings to receive reminders.";

async function activeSubscription() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window))
    return null;
  const registration = await navigator.serviceWorker.getRegistration("/");
  return (await registration?.pushManager?.getSubscription()) || null;
}

export async function webRemindersEnabled() {
  if (!("Notification" in window) || Notification.permission !== "granted")
    return false;
  const subscription = await activeSubscription();
  if (!subscription) return false;
  const { data, error } = await supabase.rpc("web_push_enabled", {
    p_endpoint: subscription.endpoint,
  });
  if (error) throw new Error("Couldn’t load your notification settings.");
  return !!data;
}

/** Must be called directly from the opt-in tap, before any async work. */
export async function enableWebPush(saveTimes: () => Promise<void>) {
  const { apple, standalone, embedded } = browserContext();
  if (apple && !standalone)
    throw new Error(
      "Add iwillbe.me to your home screen, then turn on reminders from Me in the app.",
    );
  if (
    embedded ||
    !("Notification" in window) ||
    !("PushManager" in window) ||
    !("serviceWorker" in navigator) ||
    !window.isSecureContext
  )
    throw new Error(unavailable);
  if (
    Notification.permission === "denied" ||
    (Notification.permission !== "granted" &&
      (await Notification.requestPermission()) !== "granted")
  )
    throw new Error(blocked);

  const { data, error } = await supabase.functions.invoke("reminder-push", {
    body: { action: "public-key" },
  });
  if (error || typeof data?.publicKey !== "string")
    throw new Error("Couldn’t start reminders. Please try again.");
  await saveTimes();
  const registration = await navigator.serviceWorker.getRegistration("/");
  if (!registration?.active || !registration.pushManager)
    throw new Error("Reminders are still starting. Try again in a moment.");
  const key = Uint8Array.from(
    atob(data.publicKey.replace(/-/g, "+").replace(/_/g, "/")),
    (char) => char.charCodeAt(0),
  );
  let subscription = await registration.pushManager.getSubscription();
  const existingKey = subscription?.options.applicationServerKey;
  if (
    subscription &&
    existingKey &&
    !key.every((v, i) => new Uint8Array(existingKey)[i] === v)
  ) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: key,
  });
  const { endpoint, keys } = subscription.toJSON();
  const { error: registrationError } = await supabase.rpc(
    "web_push_subscribe",
    {
      p_endpoint: endpoint,
      p_p256dh: keys?.p256dh,
      p_auth: keys?.auth,
    },
  );
  if (registrationError)
    throw new Error("Couldn’t save your subscription. Please try again.");
}

export async function disableWebPush() {
  const subscription = await activeSubscription();
  if (!subscription) return;
  const { error } = await supabase.rpc("web_push_unsubscribe", {
    p_endpoint: subscription.endpoint,
  });
  // Revoking this browser's endpoint also stops deliveries if the account
  // has already been deleted and the signed-in RPC is no longer available.
  const removed = await subscription.unsubscribe().catch(() => false);
  if (!removed && error)
    throw new Error("Couldn’t turn reminders off. Please try again.");
}
