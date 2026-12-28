-- Keep free-form labels private, including on account deletion. Count requests,
-- never notes, places, generated answers or user identifiers in public reports.
create table public.missing_ladders (
  user_id uuid not null references auth.users(id) on delete cascade,
  interest text not null check (char_length(interest) between 1 and 80),
  requests bigint not null default 1,
  primary key(user_id, interest)
);
alter table public.missing_ladders enable row level security;
revoke all on public.missing_ladders from public, anon, authenticated;
grant select on public.missing_ladders to service_role;
create function public.note_missing_ladder(p_interest text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  label text := lower(btrim(regexp_replace(p_interest, '[[:space:]]+', ' ', 'g')));
begin
  if auth.uid() is null or label is null or char_length(label) not between 1 and 80 then return; end if;
  if exists (select 1 from public.missions m where m.user_id is null and m.active and
             m.type = 'do' and label = any(m.interests)) then return; end if;
  insert into public.missing_ladders(user_id,interest) values(auth.uid(),label)
    on conflict(user_id,interest) do update set requests=public.missing_ladders.requests+1;
end $$;
revoke all on function public.note_missing_ladder(text) from public, anon;
grant execute on function public.note_missing_ladder(text) to authenticated;
