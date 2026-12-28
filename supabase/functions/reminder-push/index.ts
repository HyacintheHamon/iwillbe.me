import { createClient } from "npm:@supabase/supabase-js@2.118.0";
// @deno-types="npm:@types/web-push@3.6.4"
import webPush from "npm:web-push@3.6.7";
import { reminderTitle, type ReminderSlot } from "../_shared/reminder-copy.ts";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization,x-client-info,apikey,content-type",
  "Cache-Control": "no-store",
};

type Delivery = {
  attempt_id: string;
  subscription_id: string;
  local_day: string;
  slot: ReminderSlot;
  endpoint: string;
  p256dh: string;
  auth_key: string;
};
type Keys = { publicKey: string; privateKey: string };

async function send(row: Delivery, keys: Keys) {
  // Subscriptions are user input. Do not follow redirects or allow requests
  // to arbitrary destinations, even from a compromised subscription record.
  const endpoint = new URL(row.endpoint);
  if (
    !/^https:\/\/(fcm\.googleapis\.com|web\.push\.apple\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/.test(
      endpoint.origin,
    ) ||
    endpoint.username ||
    endpoint.password
  )
    return 410;
  const sunday = new Date(row.local_day + "T12:00:00Z").getUTCDay() === 0;
  const request = webPush.generateRequestDetails(
    {
      endpoint: endpoint.href,
      keys: { auth: row.auth_key, p256dh: row.p256dh },
    },
    JSON.stringify({
      slot: row.slot,
      day: row.local_day,
      title: reminderTitle(row.slot, sunday),
    }),
    {
      TTL: 900,
      urgency: "high",
      topic: row.slot + "-" + row.local_day,
      vapidDetails: { subject: "https://iwillbe.me", ...keys },
    },
  );
  const response = await fetch(endpoint, {
    method: "POST",
    headers: Object.fromEntries(
      Object.entries(request.headers).map(([k, v]) => [k, String(v)]),
    ),
    body: new Uint8Array(request.body),
    redirect: "error",
    signal: AbortSignal.timeout(6000),
  });
  await response.body?.cancel();
  return response.status;
}

Deno.serve(async (req: Request) => {
  const json = (body: object, status = 200) =>
    Response.json(body, { status, headers });
  const denied = () => json({ error: "Not authorized." }, 401);
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return json({ error: "POST required." }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const input = await req.json();
    if (input?.action === "public-key") {
      const token = req.headers
        .get("Authorization")
        ?.match(/^Bearer (.+)$/i)?.[1];
      if (!token || !(await db.auth.getUser(token)).data.user) return denied();
      // SQL serializes initialization and reuses the established key.
      const keys = webPush.generateVAPIDKeys();
      const { data, error } = await db.rpc("web_push_init", {
        p_url: url + "/functions/v1/reminder-push",
        p_public: keys.publicKey,
        p_private: keys.privateKey,
      });
      if (error || !data) throw new Error();
      return json({ publicKey: data });
    }
    const token = req.headers.get("x-reminder-token");
    if (input?.action !== "deliver" || !token || !/^[0-9a-f-]{72}$/.test(token))
      return denied();
    const { data: keys, error } = await db.rpc("web_push_signing_keys", {
      p_token: token,
    });
    if (error) throw new Error();
    if (!keys) return denied();
    const { data: rows, error: claimError } = await db.rpc("web_push_claim");
    if (claimError) throw new Error();
    let accepted = 0;
    for (let i = 0; i < rows.length; i += 16) {
      await Promise.all(
        rows.slice(i, i + 16).map(async (row: Delivery) => {
          try {
            const status = await send(row, keys);
            if (status >= 200 && status < 300) accepted++;
            else
              await db.rpc("web_push_rejected", {
                p_attempt: row.attempt_id,
                p_subscription: row.subscription_id,
                p_status: status,
              });
          } catch {
            // A lost response is not proof of failure. Don't send a duplicate.
          }
        }),
      );
    }
    return json({ claimed: rows.length, accepted });
  } catch {
    // Do not log endpoints, Vault data or request headers.
    return json({ error: "Couldn’t process reminders." }, 500);
  }
});
