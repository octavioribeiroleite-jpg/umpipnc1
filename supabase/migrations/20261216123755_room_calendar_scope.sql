-- Calendar entries normally have wider visibility. Keep the originating
-- society even if the source meeting is deleted and its FK is cleared.
alter table public.events add column room_society_id uuid;
create function ipnc_private.pin_event_scope() returns trigger
language plpgsql security definer set search_path='' as $$
declare wanted uuid;
begin
  if tg_op='UPDATE' and old.room_society_id is not null then
    wanted:=old.room_society_id;
  elsif new.reuniao_id is not null then
    select society_id into wanted from ipnc_private.meeting_rooms where meeting_id=new.reuniao_id;
  end if;
  if wanted is not null and wanted is distinct from new.society_id then raise exception 'scope'; end if;
  new.room_society_id:=wanted;
  return new;
end;
$$;
revoke all on function ipnc_private.pin_event_scope() from public,anon,authenticated;
create trigger pin_event_scope before insert or update on public.events for each row execute function ipnc_private.pin_event_scope();
create policy hide_room_events on public.events as restrictive for select to anon using(room_society_id is null);
create policy isolate_room_events on public.events as restrictive for all to authenticated
using(room_society_id is null or ipnc_private.can_manage_society(room_society_id))
with check(room_society_id is null or ipnc_private.can_manage_society(room_society_id));

-- Confirm attendance and open the room as one transaction.
create or replace function public.meeting_room(mid uuid,sid uuid,op text,payload jsonb default '{}') returns jsonb
language plpgsql security invoker set search_path='' as $$
begin
  if op='start' and payload ? 'people' then
    perform ipnc_private.room_command(mid,sid,'people',payload);
  end if;
  return ipnc_private.room_command(mid,sid,op,payload);
end;
$$;
