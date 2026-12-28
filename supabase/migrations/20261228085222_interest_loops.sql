-- Plans live in the owner's revision-guarded journey alongside their interests.
-- The exact step chosen, rather than a text match or the stage, links a focus.
alter table public.intentions add column if not exists loop_step_id uuid;
create index if not exists intention_loop_step on public.intentions(user_id,interest_id,loop_step_id) where loop_step_id is not null;
create unique index if not exists unique_interest_loop
  on public.journey_entries(user_id,(entry#>>'{meta,target_id}'),(entry#>>'{meta,loop,number}'))
  where kind='preferences' and entry->>'title'='Interest loop';

create or replace function public.validate_interest_loop() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare plan jsonb := new.entry#>'{meta,loop}'; steps jsonb := plan->'steps';
begin
  if new.kind <> 'preferences' or new.entry->>'title' is distinct from 'Interest loop' then return new; end if;
  if not exists (select from public.journey_entries e where e.user_id=new.user_id and e.kind='interest'
    and e.id=(new.entry#>>'{meta,target_id}')::uuid)
    or coalesce(plan->>'number','') !~ '^[1-9][0-9]{0,8}$'
    or length(trim(coalesce(plan->>'goal',''))) not between 1 and 500
    or coalesce(jsonb_array_length(steps),0) not between 3 and 5
    or (select count(distinct (s->>'id')::uuid) from jsonb_array_elements(steps) s) <> jsonb_array_length(steps)
    or exists(select from jsonb_array_elements(steps) s where
      coalesce(s->>'source','') not in ('chloe','own','blank') or
      jsonb_typeof(s->'text') is distinct from 'string' or length(s->>'text')>500 or
      ((s->>'source'='blank') <> (trim(s->>'text')=''))) then
    raise exception 'Choose an interest, a goal and three to five steps.' using errcode='23514';
  end if;
  return new;
end;$$;
revoke all on function public.validate_interest_loop() from public, anon, authenticated;
drop trigger if exists validate_interest_loop on public.journey_entries;
create trigger validate_interest_loop before insert or update of entry,kind on public.journey_entries
  for each row execute function public.validate_interest_loop();

-- First unfinished plan is the only active one per interest. If a person edits
-- "I did" to "A little", the cursor moves back without losing subsequent plans.
create or replace view public.interest_loops with (security_invoker=true) as
with plans as (
  select e.id,e.user_id,i.id interest_id,i.entry->>'title' interest,
    (e.entry#>>'{meta,loop,number}')::int loop_number,e.entry#>>'{meta,loop,goal}' goal,
    e.entry#>'{meta,loop,steps}' steps
  from public.journey_entries e
  join public.journey_entries i on i.user_id=e.user_id and i.id::text=e.entry#>>'{meta,target_id}' and i.kind='interest'
  where e.kind='preferences' and e.entry->>'title'='Interest loop'
), progress as (
  select p.*,
    (select min(ordinality)::int from jsonb_array_elements(p.steps) with ordinality as x(step,ordinality)
     where not exists(
      select from public.intentions f join public.check_ins c on c.intention_id=f.id and c.user_id=f.user_id
      where f.user_id=p.user_id and f.interest_id=p.interest_id and f.loop_step_id=(x.step->>'id')::uuid and c.outcome='yes'
    )) current_step
  from plans p
)
select progress.*, current_step is null as finished,
  coalesce(loop_number=min(loop_number) filter(where current_step is not null)
    over (partition by user_id,interest_id),false) and current_step is not null as active
from progress;
revoke all on public.interest_loops from public,anon,authenticated;
grant select on public.interest_loops to authenticated, service_role;

-- Preserve the existing revision check, ownership and archive on replacement.
create or replace function public.replace_daily_focus(p_id uuid,p_revision integer,p_focus jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
declare focus public.intentions; reflection public.check_ins; event_id uuid:=gen_random_uuid(); replacement public.intentions;
begin
 select * into focus from public.intentions where id=p_id and user_id=(select auth.uid()) and revision=p_revision for update;
 if focus.id is null then raise exception 'Your focus changed. Reload before replacing it.' using errcode='40001'; end if;
 if focus.day<>(now() at time zone (select timezone from public.profiles where id=auth.uid()))::date then raise exception 'Only today can be replaced.'; end if;
 select * into reflection from public.check_ins where intention_id=focus.id and user_id=auth.uid();
 if reflection.intention_id is not null then
   insert into public.journey_entries(id,user_id,kind,entry) values(event_id,auth.uid(),'event',jsonb_build_object('id',event_id,'kind','event','title',focus.action,'body',reflection.reflection,'state','replaced','source','Earlier focus','source_ids',jsonb_build_array(focus.id),'created_at',now(),'updated_at',now(),'meta',jsonb_build_object('focus',to_jsonb(focus),'reflection',to_jsonb(reflection))));
   delete from public.check_ins where intention_id=focus.id and user_id=auth.uid();
 end if;
 replacement:=jsonb_populate_record(focus,p_focus);
 update public.intentions set loop_step_id=(p_focus->>'loop_step_id')::uuid,action=replacement.action,value=replacement.value,person=replacement.person,interest=replacement.interest,interest_id=replacement.interest_id,value_id=replacement.value_id,source=replacement.source,level=replacement.level,type=replacement.type,mission_id=replacement.mission_id,mission_step=replacement.mission_step,someday_item_id=replacement.someday_item_id,place=replacement.place,when_context=replacement.when_context,for_me=replacement.for_me,for_whom=replacement.for_whom where id=focus.id returning * into replacement;
 return to_jsonb(replacement);
end;$$;
revoke execute on function public.replace_daily_focus(uuid,integer,jsonb) from public,anon;
grant execute on function public.replace_daily_focus(uuid,integer,jsonb) to authenticated;
