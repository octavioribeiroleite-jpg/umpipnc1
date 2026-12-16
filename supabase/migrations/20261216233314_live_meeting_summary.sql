-- Limit generation across devices without using the final review's rate limit.
alter table ipnc_private.meeting_rooms add column preview_at timestamptz;
create function ipnc_private.meeting_preview(mid uuid,sid uuid,answer text,source_revision int)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  d jsonb; last_request timestamptz; snapshot jsonb; entries jsonb; result jsonb;
begin
  -- Same account, society and PIN checks as opening the meeting.
  if ipnc_private.room_access(mid,sid,'read','{}') is null then raise exception 'access'; end if;
  select doc,preview_at into d,last_request from ipnc_private.meeting_rooms
    where meeting_id=mid and society_id=sid for update;
  if not found or d->>'phase' not in ('prepare','live') then raise exception 'phase'; end if;
  select jsonb_object_agg(key,value->'version'),jsonb_agg(value->>'body' order by key)
    into snapshot,entries from jsonb_each(d->'notes') where btrim(value->>'body')<>'';
  if entries is null then return jsonb_build_object('empty',true); end if;
  if answer is null then
    if (d#>'{preview,versions}')=snapshot then return jsonb_build_object('preview',d->'preview'); end if;
    if last_request>now()-interval '30 seconds' then
      return jsonb_build_object('retry',ceil(extract(epoch from last_request+interval '30 seconds'-now())));
    end if;
    update ipnc_private.meeting_rooms set preview_at=now() where meeting_id=mid;
    return jsonb_build_object('entries',entries,'revision',d->'revision');
  end if;
  if (d->>'revision')::int is distinct from source_revision then return jsonb_build_object('changed',true); end if;
  if last_request is null or length(btrim(answer)) not between 1 and 12000 then raise exception 'invalid'; end if;
  result:=jsonb_build_object('message',answer,'versions',snapshot,'revision',source_revision);
  update ipnc_private.meeting_rooms set doc=jsonb_set(d,'{preview}',result) where meeting_id=mid;
  return jsonb_build_object('preview',result);
end;
$$;
revoke all on function ipnc_private.meeting_preview(uuid,uuid,text,int) from public,anon;
grant execute on function ipnc_private.meeting_preview(uuid,uuid,text,int) to authenticated;
create function public.meeting_preview(mid uuid,sid uuid,answer text default null,source_revision int default null)
returns jsonb language sql security invoker set search_path='' as $$
  select ipnc_private.meeting_preview(mid,sid,answer,source_revision);
$$;
revoke all on function public.meeting_preview(uuid,uuid,text,int) from public,anon;
grant execute on function public.meeting_preview(uuid,uuid,text,int) to authenticated;
