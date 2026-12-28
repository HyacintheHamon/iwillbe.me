-- Only a short-lived, single-use ticket crosses the pg_net request queue.
-- Long-lived credentials stay in Vault. The Edge function still checks a
-- high-entropy header through a service-only RPC before claiming deliveries.
alter table private.web_push_config
  add column ticket_expires_at timestamptz;

create or replace function private.web_push_tick()
returns void language plpgsql security definer set search_path = '' as $$
declare request_url text; ticket_id uuid; ticket text;
begin
  if not exists(select from private.web_push_subscriptions) then return; end if;
  if not exists(select from private.web_push_due(now())) then return; end if;
  delete from private.web_push_deliveries where local_day < current_date-7;
  ticket := gen_random_uuid()::text || gen_random_uuid()::text;
  update private.web_push_config c set ticket_expires_at=now()+interval '60 seconds'
    where c.singleton returning c.url,c.cron_token_id into request_url,ticket_id;
  if request_url is null then return; end if;
  perform vault.update_secret(ticket_id,ticket);
  perform net.http_post(
      url := request_url,
      headers := jsonb_build_object('Content-Type','application/json','x-reminder-token',ticket),
      body := '{"action":"deliver"}'::jsonb,
      timeout_milliseconds := 55000);
end;
$$;

create or replace function public.web_push_signing_keys(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare keys jsonb;
begin
  if length(p_token) is distinct from 72 then return null; end if;
  update private.web_push_config c
    set ticket_expires_at=null
    from vault.decrypted_secrets k, vault.decrypted_secrets t
    where k.id=c.private_key_id and t.id=c.cron_token_id
      and t.decrypted_secret=p_token and c.ticket_expires_at>now()
    returning jsonb_build_object('publicKey',c.public_key,'privateKey',k.decrypted_secret) into keys;
  return keys;
end;
$$;
