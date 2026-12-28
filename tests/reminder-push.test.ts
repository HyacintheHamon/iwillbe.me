import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { PGlite } from "@electric-sql/pglite";
import {
  phoneSchedule,
  reminderTitle,
} from "../supabase/functions/_shared/reminder-copy";
import { installContext } from "../src/install-context";

test("mobile install context and double opt-in prevention", () => {
  for (const ua of [
    "FBAN/Messenger",
    "Instagram",
    "WhatsApp",
    "Gmail",
    "; wv)",
  ]) {
    assert.equal(installContext("Android " + ua, false).embedded, true);
  }
  assert.equal(
    installContext("iPhone AppleWebKit Mobile Safari", false).embedded,
    false,
  );
  assert.equal(installContext("Macintosh Safari", false, 5).apple, true);
  assert.equal(installContext("iPhone Instagram", true).standalone, true);
  assert.equal(
    installContext("iPhone AppleWebKit Mobile", true).embedded,
    false,
  );
});

test("each weekday has one morning phone reminder and one night reminder", () => {
  const events = phoneSchedule("07:07", "21:35");
  for (let i = 1; i <= 7; i++) {
    const day = events.filter((event) => !event.weekday || event.weekday === i);
    assert.deepEqual(
      day.map((event) => [event.url, event.time, event.title]),
      [
        [
          "/",
          "07:07",
          i === 1
            ? "It’s Sunday. Your weekly review is ready."
            : "Pick today's one thing",
        ],
        ["/reflect", "21:35", "Night check-in"],
      ],
    );
  }
});

test("worker displays only configured pushes and opens a same-origin route", async () => {
  const listeners: Record<string, (event: unknown) => void> = {};
  const displayed: unknown[] = [];
  const opened: string[] = [];
  const origin = "https://iwillbe.me";
  vm.runInNewContext(await readFile("public/sw.js", "utf8"), {
    URL,
    self: {
      addEventListener: (name: string, handler: (event: unknown) => void) => {
        listeners[name] = handler;
      },
      registration: {
        showNotification: (title: string, data: unknown) => {
          displayed.push([title, data]);
        },
      },
      location: { origin },
      clients: {
        matchAll: async () => [],
        openWindow: async (url: string) => opened.push(url),
      },
    },
  });
  const pending: Promise<unknown>[] = [];
  const waitUntil = (p: Promise<unknown>) => pending.push(p);
  for (const slot of ["morning", "night"] as const) {
    const body = {
      slot,
      day: "2026-12-13",
      title: reminderTitle(slot, true),
      url: "https://example.net",
    };
    listeners.push({ data: { json: () => body }, waitUntil });
    listeners.notificationclick({
      notification: { close: () => {}, data: body },
      waitUntil,
    });
  }
  await Promise.all(pending);
  assert.equal(displayed.length, 2);
  assert.deepEqual(opened, [origin + "/", origin + "/reflect"]);
});

test("subscription ownership, Vault access, local-day claims, DST and retry deduplication", async () => {
  const db = new PGlite();
  const a = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const b = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const endpoint = "https://web.push.apple.com/test";
  const subscribe = (url: string) =>
    db.query("select public.web_push_subscribe($1, $2, $3)", [
      url,
      "a".repeat(87),
      "b".repeat(22),
    ]);
  const due = async (at: string) =>
    (
      await db.query(
        "select local_day::text as day,slot from private.web_push_due($1)",
        [at],
      )
    ).rows;
  try {
    await db.exec(`
      create schema auth;create role anon;create role authenticated;create role service_role;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$select current_setting('request.jwt.claim.sub')::uuid$$;
      create table public.profiles(id uuid primary key,timezone text,morning_time text,evening_time text);
      insert into auth.users values('${a}'),('${b}');
      insert into public.profiles values('${a}','america/new_york','07:07','21:35');
      create schema vault;
      create table vault.decrypted_secrets(id uuid default gen_random_uuid(), decrypted_secret text, name text);
      create schema net;
      create table net.requests(headers jsonb);
      create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int)
        returns void language sql as $$insert into net.requests values($2)$$;
      create function vault.update_secret(uuid,text) returns void language sql as
        $$update vault.decrypted_secrets set decrypted_secret=$2 where id=$1$$;
      create function vault.create_secret(text,text) returns uuid language sql as $$insert into vault.decrypted_secrets(decrypted_secret,name) values($1,$2) returning id$$;
    `);
    await db.exec(
      await readFile(
        "supabase/migrations/20261228085209_round6_web_push.sql",
        "utf8",
      ),
    );
    await db.exec(
      await readFile(
        "supabase/migrations/20261228101949_reminder_dispatch_ticket.sql",
        "utf8",
      ),
    );
    await db.exec("set role anon");
    await assert.rejects(subscribe(endpoint), /permission denied/);
    await db.exec(`set role authenticated;set request.jwt.claim.sub='${a}'`);
    await assert.rejects(
      db.exec("select public.web_push_signing_keys('invalid')"),
      /permission denied/,
    );
    await assert.rejects(
      db.exec("select * from public.web_push_claim()"),
      /permission denied/,
    );
    await assert.rejects(
      subscribe("https://example.net/not-a-push-service"),
      /check constraint/,
    );
    await subscribe(endpoint);
    await db.exec(
      `set request.jwt.claim.sub='${b}';select public.web_push_unsubscribe('${endpoint}')`,
    );
    assert.deepEqual(
      (
        await db.query("select public.web_push_enabled($1) as enabled", [
          endpoint,
        ])
      ).rows,
      [{ enabled: false }],
    );
    await db.exec("set role service_role");
    const init = async (key: string) =>
      (
        await db.query(
          "select public.web_push_init('https://test.supabase.co/functions/v1/reminder-push',$1,'private') as k",
          [key],
        )
      ).rows;
    assert.deepEqual(await init("public"), await init("other"));
    assert.deepEqual(
      (await db.query("select public.web_push_signing_keys('invalid') as keys"))
        .rows,
      [{ keys: null }],
    );
    await db.exec(`reset role;
      update private.web_push_subscriptions set enabled_at='2025-01-01T00:00Z';`);
    assert.deepEqual(await due("2026-12-13T12:06:59Z"), []);
    assert.deepEqual(await due("2026-12-13T12:07:00Z"), [
      { day: "2026-12-13", slot: "morning" },
    ]);
    assert.deepEqual(await due("2026-12-14T02:35:10Z"), [
      { day: "2026-12-13", slot: "night" },
    ]);
    await db.exec(
      "update profiles set morning_time='02:15',evening_time='23:59'",
    );
    assert.deepEqual(await due("2026-03-08T07:15Z"), [
      { day: "2026-03-08", slot: "morning" },
    ]);
    assert.deepEqual(await due("2026-12-14T05:03Z"), [
      { day: "2026-12-13", slot: "night" },
    ]);
    await db.exec("update profiles set morning_time='01:30'");
    assert.deepEqual(await due("2026-11-01T05:30Z"), []);
    assert.deepEqual(await due("2026-11-01T06:30Z"), [
      { day: "2026-11-01", slot: "morning" },
    ]);
    await db.exec(`update profiles set timezone='UTC',morning_time=to_char(now() at time zone 'UTC','HH24:MI'),evening_time=to_char(now() at time zone 'UTC','HH24:MI');
      select private.web_push_tick();`);
    const request = await db.query<{ token: string }>(
      "select headers->>'x-reminder-token' as token from net.requests",
    );
    const token = request.rows[0].token;
    assert.equal(token.length, 72);
    await db.exec("set role service_role");
    const redeem = async (value: string) =>
      (
        await db.query(
          "select public.web_push_signing_keys($1) is not null as ok",
          [value],
        )
      ).rows;
    assert.deepEqual(await redeem("a".repeat(72)), [{ ok: false }]);
    assert.deepEqual(await redeem(token), [{ ok: true }]);
    assert.deepEqual(await redeem(token), [{ ok: false }]);
    await db.exec(`reset role; select private.web_push_tick();
      update private.web_push_config set ticket_expires_at=now()-interval '1 second';`);
    const expired = await db.query<{ token: string }>(
      "select headers->>'x-reminder-token' as token from net.requests where headers->>'x-reminder-token'<>$1",
      [token],
    );
    await db.exec("set role service_role");
    assert.deepEqual(await redeem(expired.rows[0].token), [{ ok: false }]);
    const claim = async () =>
      (
        await db.query<{ attempt_id: string; subscription_id: string }>(
          "select * from public.web_push_claim()",
        )
      ).rows;
    const rows = await claim();
    assert.equal(rows.length, 2);
    assert.equal((await claim()).length, 0);
    await db.query("select public.web_push_rejected($1,$2,503)", [
      rows[0].attempt_id,
      rows[0].subscription_id,
    ]);
    assert.equal((await claim()).length, 1);
    await db.query("select public.web_push_rejected($1,$2,410)", [
      rows[1].attempt_id,
      rows[1].subscription_id,
    ]);
    await db.exec("reset role");
    assert.equal(
      (await db.query("select from private.web_push_subscriptions")).rows
        .length,
      0,
    );
  } finally {
    await db.close();
  }
});
