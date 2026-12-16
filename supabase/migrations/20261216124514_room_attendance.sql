-- Derive attendance from the authenticated account, never from a client roster.
create function ipnc_private.room_access(mid uuid,sid uuid,op text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  d jsonb;
  person text;
  section text;
  names text;
begin
  if actor is null or sid is null or not coalesce(ipnc_private.can_manage_society(sid),false)
    or ((auth.jwt()->'app_metadata'->'ipnc_portal') is not null and not coalesce(ipnc_private.portal_valid('diretoria'),false))
    then raise exception 'access'; end if;
  if op='create' then
    if nullif(btrim(payload->>'title'),'') is null then raise exception 'title'; end if;
    insert into public.meetings(title,date,moderator_id,society_id)
      values(btrim(payload->>'title'),(payload->>'date')::timestamptz,actor,sid) returning id into mid;
    insert into ipnc_private.meeting_rooms(meeting_id,society_id) values(mid,sid);
    return jsonb_build_object('id',mid);
  end if;
  if op='people' then raise exception 'automatic'; end if;
  if op='list' then
    return coalesce((select jsonb_object_agg(r.meeting_id,jsonb_build_object(
      'phase',r.doc->>'phase','topics',r.doc->'topics',
      'attendanceCount',(select count(*) from jsonb_object_keys(r.doc->'attendance')),
      'count',(select count(*) from jsonb_each(r.doc->'notes') n where btrim(n.value->>'body')<>'')
    )) from ipnc_private.meeting_rooms r join public.meetings a on a.id=r.meeting_id
    where r.society_id=sid and a.society_id=sid),'{}');
  end if;
  if op not in ('enter','start') then
    return ipnc_private.room_command(mid,sid,op,payload);
  end if;
  select r.doc into d from ipnc_private.meeting_rooms r join public.meetings m on m.id=r.meeting_id
    where r.meeting_id=mid and r.society_id=sid and m.society_id=sid for update of r;
  if not found then
    if op='enter' then return null; end if;
    raise exception 'access';
  end if;
  -- A shared PIN cannot identify a person. It still permits starting and taking notes.
  if auth.jwt()->'app_metadata'->'ipnc_portal' is null then
    select nullif(btrim(full_name),'') into person from public.profiles
      where user_id=actor and society_id=sid and active;
  end if;
  section:=case when d->>'phase' in ('prepare','live') then 'attendance' else 'readers' end;
  if person is not null and d->section->actor::text is null then
    d:=jsonb_set(d,array[section],coalesce(d->section,'{}')||jsonb_build_object(actor::text,person));
    if section='attendance' then
      insert into public.meeting_participants(meeting_id,user_id) values(mid,actor) on conflict do nothing;
      d:=jsonb_set(d,'{revision}',to_jsonb((d->>'revision')::int+1));
    end if;
    update ipnc_private.meeting_rooms set doc=d where meeting_id=mid;
  end if;
  if section='attendance' and (op='start' or d->>'phase'='live') then
    select coalesce(string_agg(value,', ' order by value),'') into names from jsonb_each_text(d->'attendance');
    if op='start' then
      payload:=jsonb_build_object('opening',coalesce(payload->'opening','{}')||jsonb_build_object('present',names));
    elsif d#>>'{opening,present}' is distinct from names and person is not null then
      d:=jsonb_set(d,'{opening,present}',to_jsonb(names));
      update ipnc_private.meeting_rooms set doc=d where meeting_id=mid;
    end if;
  end if;
  if op='enter' then return d; end if;
  return ipnc_private.room_command(mid,sid,op,payload);
end;
$$;
revoke all on function ipnc_private.room_access(uuid,uuid,text,jsonb) from public,anon;
grant execute on function ipnc_private.room_access(uuid,uuid,text,jsonb) to authenticated;
revoke execute on function ipnc_private.room_command(uuid,uuid,text,jsonb) from authenticated;
create or replace function public.meeting_room(mid uuid,sid uuid,op text,payload jsonb default '{}')
returns jsonb language sql security invoker set search_path='' as $$
  select ipnc_private.room_access(mid,sid,op,payload);
$$;
