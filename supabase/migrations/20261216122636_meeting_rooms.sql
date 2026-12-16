-- Only the RPC accesses room documents. One row lock serializes concurrent devices.
create table ipnc_private.meeting_rooms (
  meeting_id uuid primary key references public.meetings(id) on delete cascade,
  society_id uuid not null references public.societies(id),
  doc jsonb not null default '{"phase":"prepare","topics":[],"notes":{},"revision":0}',
  ai_at timestamptz
);
alter table ipnc_private.meeting_rooms enable row level security;
revoke all on ipnc_private.meeting_rooms from public,anon,authenticated;
create index meeting_rooms_society on ipnc_private.meeting_rooms(society_id);

create function ipnc_private.room_command(mid uuid, sid uuid, op text, payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $room$
declare
  actor uuid := auth.uid();
  d jsonb; phase text; item jsonb; topic jsonb; k text; saved text;
  m public.meetings%rowtype; ai_time timestamptz;
  people uuid[]; assignee uuid;
begin
  if actor is null or sid is null or not coalesce(ipnc_private.can_manage_society(sid),false)
    or ((auth.jwt()->'app_metadata'->'ipnc_portal') is not null and not coalesce(ipnc_private.portal_valid('diretoria'),false))
    then raise exception 'access'; end if;
  if op='list' then
    return coalesce((select jsonb_object_agg(r.meeting_id,jsonb_build_object(
      'phase',r.doc->>'phase','topics',r.doc->'topics','count',(select count(*) from jsonb_each(r.doc->'notes') n where btrim(n.value->>'body')<>'')
    )) from ipnc_private.meeting_rooms r join public.meetings a on a.id=r.meeting_id
    where r.society_id=sid and a.society_id=sid),'{}');
  end if;
  if op='create' then
    if nullif(btrim(payload->>'title'),'') is null then raise exception 'title'; end if;
    insert into public.meetings(title,date,moderator_id,society_id)
      values(btrim(payload->>'title'),(payload->>'date')::timestamptz,actor,sid) returning id into mid;
    insert into ipnc_private.meeting_rooms(meeting_id,society_id) values(mid,sid);
  end if;
  select * into m from public.meetings where id=mid and society_id=sid;
  if not found then raise exception 'access'; end if;
  if op='read' then
    return (select doc from ipnc_private.meeting_rooms where meeting_id=mid and society_id=sid);
  end if;
  select doc,ai_at into d,ai_time from ipnc_private.meeting_rooms where meeting_id=mid and society_id=sid for update;
  if not found then raise exception 'access'; end if;
  phase:=d->>'phase';
  if phase='done' then raise exception 'closed'; end if;
  if op in ('create','people') then
    people:=array(select distinct value::uuid from jsonb_array_elements_text(payload->'people'));
    if cardinality(people)=0 or exists(select 1 from unnest(people) p where not exists
      (select 1 from public.profiles where user_id=p and society_id=sid and active)) then raise exception 'participants'; end if;
    delete from public.meeting_participants where meeting_id=mid and not(user_id=any(people));
    insert into public.meeting_participants(meeting_id,user_id) select mid,unnest(people) on conflict do nothing;
    if op='create' then return jsonb_build_object('id',mid); end if;
  elsif op='add' and phase in ('prepare','live') and nullif(btrim(payload->>'title'),'') is not null then
    topic:=jsonb_build_object('id',gen_random_uuid(),'title',left(btrim(payload->>'title'),300),'detail',left(payload->>'detail',3000),'state','open');
    d:=jsonb_set(d,'{topics}',(d->'topics')||topic);
  elsif op='topic' and payload->>'id' is not null and phase in ('prepare','live') and payload->>'state' in ('open','discussed','later','remove') then
    select coalesce(jsonb_agg(case when t->>'id'=payload->>'id' then t||jsonb_build_object('state',payload->>'state') else t end order by i),'[]')
      into topic from jsonb_array_elements(d->'topics') with ordinality a(t,i)
      where not(t->>'id'=payload->>'id' and payload->>'state'='remove');
    d:=jsonb_set(d,'{topics}',topic);
  elsif op='start' and phase='prepare' then
    d:=d||jsonb_build_object('phase','live','started',now(),'opening',payload->'opening');
  elsif op='note' and phase='live' then
    k:=actor::text||':'||(payload->>'device')::uuid::text;
    if coalesce((d->'notes'->k->>'version')::int,0) is distinct from (payload->>'version')::int then raise exception 'conflict'; end if;
    if length(payload->>'body')>16000 then raise exception 'length'; end if;
    d:=jsonb_set(d,array['notes',k],jsonb_build_object('body',payload->>'body','name',left(payload->>'name',80),'version',(payload->>'version')::int+1,'finished',payload->'finished'));
  elsif op='review' and phase='live' then
    if d->>'revision' is distinct from payload->>'revision' then raise exception 'changed'; end if;
    d:=d||jsonb_build_object('phase','review','ended',now());
  elsif op='resume' and phase='review' then
    d:= (d-'draft')||'{"phase":"live"}'::jsonb;
  elsif op='ai' and phase='review' then
    if ai_time>now()-interval '45 seconds' then raise exception 'wait'; end if;
    update ipnc_private.meeting_rooms set ai_at=now() where meeting_id=mid;
    return d||jsonb_build_object('title',m.title,'date',m.date);
  elsif op in ('draft','approve') and phase='review' then
    if d->>'revision' is distinct from payload->>'revision' then raise exception 'changed'; end if;
    d:=jsonb_set(d,'{draft}',payload->'draft');
    if op='approve' then
      saved:=nullif(btrim(d#>>'{draft,minutes}'),'');
      if saved is null then raise exception 'minutes'; end if;
      for item in select value from jsonb_array_elements(d#>'{draft,tasks}') loop
        if item->>'approved'='true' then
          assignee:=nullif(item->>'assignee','')::uuid;
          if assignee is not null and not exists(select 1 from public.profiles where user_id=assignee and active and society_id=sid) then raise exception 'assignee'; end if;
          insert into public.tasks(title,society_id,meeting_id,created_by,assignee_id,due_date,status,priority)
            values(nullif(btrim(item->>'title'),''),sid,mid,actor,assignee,nullif(item->>'date','')::date,'todo','medium');
        end if;
      end loop;
      for item in select value from jsonb_array_elements(d#>'{draft,events}') loop
        if item->>'approved'='true' then
          insert into public.events(title,society_id,reuniao_id,created_by,start_date,all_day,status,origem)
            values(nullif(btrim(item->>'title'),''),sid,mid,actor,((item->>'date')::date::timestamp at time zone 'America/Sao_Paulo'),true,'confirmado','reuniao');
        end if;
      end loop;
      update public.meetings set status='fechada',final_minutes=saved,whatsapp_message=d#>>'{draft,message}' where id=mid and society_id=sid and status='aberta';
      if not found then raise exception 'changed'; end if;
      d:=d||'{"phase":"done"}'::jsonb;
    end if;
  else raise exception 'phase'; end if;
  d:=jsonb_set(d,'{revision}',to_jsonb((d->>'revision')::int+1));
  if octet_length(d::text)>1500000 then raise exception 'length'; end if;
  update ipnc_private.meeting_rooms set doc=d where meeting_id=mid;
  return d;
end $room$;
revoke all on function ipnc_private.room_command(uuid,uuid,text,jsonb) from public,anon;
grant execute on function ipnc_private.room_command(uuid,uuid,text,jsonb) to authenticated;
create function public.meeting_room(mid uuid,sid uuid,op text,payload jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$
  select ipnc_private.room_command(mid,sid,op,payload);
$$;
revoke all on function public.meeting_room(uuid,uuid,text,jsonb) from public,anon;
grant execute on function public.meeting_room(uuid,uuid,text,jsonb) to authenticated;

-- Keep legacy reads unchanged. A room and its approved minutes share the same scope.
create function ipnc_private.can_open_room(mid uuid, sid uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select not exists(select 1 from ipnc_private.meeting_rooms r where r.meeting_id=mid)
    or (ipnc_private.can_manage_society(sid) and exists(
      select 1 from ipnc_private.meeting_rooms r where r.meeting_id=mid and r.society_id=sid));
$$;
revoke all on function ipnc_private.can_open_room(uuid,uuid) from public,anon;
grant execute on function ipnc_private.can_open_room(uuid,uuid) to authenticated;
create policy room_scope on public.meetings as restrictive for all to authenticated
using (ipnc_private.can_open_room(id,society_id))
with check (ipnc_private.can_open_room(id,society_id));
