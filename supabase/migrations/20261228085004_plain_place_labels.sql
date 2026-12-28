begin;
-- Older clients can continue submitting "with my sister" after the backfill.
create function public.normalize_place_label() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.label := btrim(regexp_replace(btrim(new.label), '^with[[:space:]]+', '', 'i'));
  return new;
end;
$$;

lock table public.places in share row exclusive mode;
-- Prefer the already canonical row on collision, retaining references to its id.
with mapped as (
  select id, user_id, label, sort_order, created_at,
    case when btrim(label) ~* '^with[[:space:]]+'
      then btrim(regexp_replace(btrim(label), '^with[[:space:]]+', '', 'i'))
      else label end as plain
  from public.places
), ranked as (
  select id, row_number() over (
    partition by user_id, plain order by (label = plain) desc, sort_order, created_at, id
  ) as position
  from mapped
)
delete from public.places p using ranked r where p.id = r.id and r.position > 1;

update public.places
set label = btrim(regexp_replace(btrim(label), '^with[[:space:]]+', '', 'i'))
where btrim(label) ~* '^with[[:space:]]+';

create trigger normalize_place_label before insert or update of label on public.places
for each row execute function public.normalize_place_label();

commit;
