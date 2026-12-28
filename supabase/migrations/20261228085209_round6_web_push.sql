-- The latest browser enabled by each account receives its two reminders.
-- Journal content, timezone and clock changes stay in their existing tables.
create schema if not exists private;
create table private.web_push_subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  id uuid not null unique default gen_random_uuid(),
  endpoint text not null unique check (
    length(endpoint) <= 2048 and
    endpoint ~ '^https://(fcm\.googleapis\.com|web\.push\.apple\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)/[^[:space:]]+$'
  ),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth_key text not null check (auth_key ~ '^[A-Za-z0-9_-]{22}$'),
  enabled_at timestamptz not null default now()
);
create table private.web_push_deliveries (
  user_id uuid not null references auth.users(id) on delete cascade,
  local_day date not null,
  slot text not null check (slot in ('morning','night')),
  attempt_id uuid not null unique default gen_random_uuid(),
  primary key(user_id, local_day, slot)
);
create table private.web_push_config (
  singleton boolean primary key default true check(singleton),
  url text not null check (url ~ '^https://[a-z0-9-]+\.supabase\.co/functions/v1/reminder-push$'
    or url='http://kong:8000/functions/v1/reminder-push'),
  public_key text not null,
  private_key_id uuid not null,
  cron_token_id uuid not null
);
alter table private.web_push_subscriptions enable row level security;
alter table private.web_push_deliveries enable row level security;
alter table private.web_push_config enable row level security;
revoke all on private.web_push_subscriptions, private.web_push_deliveries, private.web_push_config
  from public, anon, authenticated;

-- The caller never supplies an account ID or receives another device's keys.
create function public.web_push_subscribe(p_endpoint text, p_p256dh text, p_auth text)
returns void language sql security definer set search_path = '' as $$
  insert into private.web_push_subscriptions(user_id,endpoint,p256dh,auth_key)
  values(auth.uid(),p_endpoint,p_p256dh,p_auth)
  on conflict(user_id) do update set
    endpoint=excluded.endpoint,p256dh=excluded.p256dh,auth_key=excluded.auth_key,
    id=excluded.id,enabled_at=excluded.enabled_at
$$;

create function public.web_push_enabled(p_endpoint text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select from private.web_push_subscriptions
                where user_id=auth.uid() and endpoint=p_endpoint)
$$;

create function public.web_push_unsubscribe(p_endpoint text)
returns void language sql security definer set search_path = '' as $$
  delete from private.web_push_subscriptions where user_id=auth.uid() and endpoint=p_endpoint
$$;

revoke all on function public.web_push_subscribe(text,text,text),public.web_push_enabled(text),
  public.web_push_unsubscribe(text) from public, anon, authenticated;
grant execute on function public.web_push_subscribe(text,text,text),public.web_push_enabled(text),
  public.web_push_unsubscribe(text) to authenticated;

-- The first authenticated opt-in provisions this project's VAPID pair and
-- dispatch token in Vault. Concurrent first requests return the same key.
create function public.web_push_init(p_url text,p_public text,p_private text)
returns text language plpgsql security definer set search_path = '' as $$
declare key text;
begin
  perform pg_advisory_xact_lock(80332995);
  select public_key into key from private.web_push_config;
  if key is null then
    insert into private.web_push_config(url,public_key,private_key_id,cron_token_id)
    values(p_url,p_public,
      vault.create_secret(p_private,'iwillbe_vapid_private'),
      vault.create_secret(gen_random_uuid()::text || gen_random_uuid()::text,'iwillbe_reminder_cron'));
    key := p_public;
  end if;
  return key;
end;
$$;

create function public.web_push_signing_keys(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  return (select jsonb_build_object('publicKey',c.public_key,'privateKey',k.decrypted_secret)
    from private.web_push_config c
    join vault.decrypted_secrets k on k.id=c.private_key_id
    join vault.decrypted_secrets t on t.id=c.cron_token_id
    where t.decrypted_secret=p_token);
end;
$$;

-- Use the profile's wall clock, including local Sundays. Convert each chosen
-- date + time to an instant before comparing. A missing spring-forward time
-- rolls forward by the DST gap. A repeated hour still has a single claim.
create function private.web_push_due(p_now timestamptz)
returns table(owner uuid, local_day date, slot text)
language sql stable set search_path = '' as $$
  with subscribed as materialized (
    select s.user_id, s.enabled_at, z.name as timezone, p.morning_time, p.evening_time
    from private.web_push_subscriptions s
    join public.profiles p on p.id=s.user_id
    join pg_catalog.pg_timezone_names z on lower(z.name)=lower(p.timezone)
  )
  select s.user_id,d.day, t.slot
  from subscribed s
  cross join lateral (values ((p_now at time zone s.timezone)::date),
    ((p_now at time zone s.timezone)::date-1)) d(day)
  cross join lateral (values ('morning',s.morning_time),('night',s.evening_time)) t(slot,clock)
  cross join lateral (values ((d.day + t.clock::time) at time zone s.timezone)) due(instant)
  where due.instant between greatest(p_now - interval '15 minutes',s.enabled_at) and p_now
  and not exists (select from private.web_push_deliveries x
    where x.user_id=s.user_id and x.local_day=d.day and x.slot=t.slot)
$$;

-- Reserve before sending. Overlapping workers or changing the time after a
-- send cannot create a second reminder for the same account, date and slot.
create function public.web_push_claim()
returns table(attempt_id uuid,subscription_id uuid,local_day date,slot text,endpoint text,p256dh text,auth_key text)
language sql security definer set search_path = '' as $$
  with claims as (
    insert into private.web_push_deliveries(user_id,local_day,slot)
    select owner,local_day,slot from private.web_push_due(now()) limit 80
    on conflict do nothing returning *
  )
  select c.attempt_id,s.id,c.local_day,c.slot,s.endpoint,s.p256dh,s.auth_key
    from claims c join private.web_push_subscriptions s using (user_id)
$$;

-- Retry explicit temporary rejections only. A timeout is ambiguous, so do
-- not replay it. Never revoke a replacement subscription after a late 410.
create function public.web_push_rejected(p_attempt uuid,p_subscription uuid,p_status integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_status in (404,410) then
    delete from private.web_push_subscriptions where id=p_subscription;
  elsif p_status=429 or p_status between 500 and 599 then
    delete from private.web_push_deliveries where attempt_id=p_attempt;
  end if;
end;
$$;

create function private.web_push_tick()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists(select from private.web_push_subscriptions) then return; end if;
  if not exists(select from private.web_push_due(now())) then return; end if;
  delete from private.web_push_deliveries where local_day < current_date-7;
  perform net.http_post(
      url := c.url,
      headers := jsonb_build_object('Content-Type','application/json','x-reminder-token',t.decrypted_secret),
      body := '{"action":"deliver"}'::jsonb,
      timeout_milliseconds := 55000)
  from private.web_push_config c join vault.decrypted_secrets t on t.id=c.cron_token_id;
end;
$$;

revoke all on function private.web_push_due(timestamptz),private.web_push_tick(),
  public.web_push_init(text,text,text),public.web_push_signing_keys(text),
  public.web_push_claim(),public.web_push_rejected(uuid,uuid,integer) from public,anon,authenticated;
grant execute on function public.web_push_init(text,text,text),public.web_push_signing_keys(text),
  public.web_push_claim(),public.web_push_rejected(uuid,uuid,integer) to service_role;

-- Hosted Supabase supports these extensions. The offline PGlite suite runs
-- the same schema and claim logic without a scheduler or a network.
do $$
begin
  if exists (select from pg_available_extensions where name='pg_cron') then
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
    create extension if not exists supabase_vault;
    perform cron.schedule('iwillbe-quarter-hour','*/15 * * * *','select private.web_push_tick()');
    -- The existing pickers also allow 07:07 and 21:35. Check those minutes
    -- between regular sweeps, without invoking an Edge function when idle.
    perform cron.schedule('iwillbe-between-quarters','1-14,16-29,31-44,46-59 * * * *','select private.web_push_tick()');
  end if;
end;
$$;
