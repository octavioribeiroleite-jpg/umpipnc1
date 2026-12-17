import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
test('Salas isoladas, sem notas ou com dois aparelhos, validam revisão e aprovação única', async () => {
  const db = new PGlite();
  const a = '11111111-1111-4111-8111-111111111111',
    b = '22222222-2222-4222-8222-222222222222';
  await db.exec(`create schema ipnc_private;create schema auth;create role anon; create role authenticated;
create function auth.uid() returns uuid language sql as $$select current_setting('test.actor')::uuid$$;
create function auth.jwt() returns jsonb language sql as $$select current_setting('test.claims')::jsonb$$;
create function ipnc_private.can_manage_society(uuid) returns boolean language sql as $$select $1=current_setting('test.sid')::uuid$$;
create function ipnc_private.portal_valid(text) returns boolean language sql as $$select true$$;
create table societies(id uuid primary key);insert into societies values ('${a}'),('${b}');
create table profiles(user_id uuid,society_id uuid,active boolean,full_name text);insert into profiles values('${a}','${a}',true,'Ana'),('${b}','${b}',true,'Bia'),('33333333-3333-4333-8333-333333333333','${a}',true,'Carlos');
create table meetings(id uuid primary key default gen_random_uuid(),title text,date timestamptz,moderator_id uuid,society_id uuid,status text default 'aberta',final_minutes text,whatsapp_message text);
create table meeting_participants(meeting_id uuid,user_id uuid);
create table tasks(title text,society_id uuid,meeting_id uuid,created_by uuid,assignee_id uuid,due_date date,status text,priority text);
create table events(title text,society_id uuid,reuniao_id uuid,created_by uuid,start_date timestamptz,all_day boolean,status text,origem text);
grant usage on schema ipnc_private to authenticated;set test.actor='${a}';set test.claims='{}';set test.sid='${a}';`);
  await db.exec(readFileSync('supabase/migrations/20261216122636_meeting_rooms.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/20261216123755_room_calendar_scope.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/20261216124514_room_attendance.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/20261216231402_meeting_writing.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/20261216233314_live_meeting_summary.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/20261217002900_meeting_direction.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/20261217013100_meeting_auto.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/20261217014400_meeting_checks.sql', 'utf8'));
  await db.exec(
    'alter table events enable row level security; create policy calendar on events for select using(true);grant select on events to authenticated,anon;set role authenticated',
  );
  let mid = null;
  const call = async (op, p = {}, sid = a) =>
    (await db.query('select meeting_room($1,$2,$3,$4) r', [mid, sid, op, p])).rows[0].r;
  const preview=async(answer=null,revision=null)=>(await db.query('select meeting_preview($1,$2,$3,$4) r',[mid,a,answer,revision])).rows[0].r;
  for (let n of [0, 2]) {
    mid = (
      await call('create', {
        title: 'Teste',
        date: '2026-12-16T22:00:00Z',
      })
    ).id;
    await db.exec(`set test.sid='${b}'`);
    await assert.rejects(preview());
    await assert.rejects(call('enter'));
    await assert.rejects(call('read'));
    await assert.rejects(call('read', {}, b));
    await assert.rejects(call('add', { title: 'Não' }, b));
    assert.deepEqual(await call('list', {}, b), {});
    await db.exec(`set test.sid='${a}'`);
    await assert.rejects(call('people', { people: [b] }));
    await db.exec(`set test.claims='{"app_metadata":{"ipnc_portal":{"namespace":"diretoria"}}}'`);
    assert.equal((await call('enter')).attendance, undefined);
    await db.exec("set test.claims='{}'");
    const first = await call('enter', { user_id: b });
    assert.deepEqual(first.attendance, { [a]: 'Ana' });
    assert.deepEqual(await call('enter'), first);
    let d = await call('add', { title: 'Pauta' });
    await call('topic', { id: d.topics[0].id, state: 'later' });
    assert.deepEqual(await preview(),{empty:true})
    if (n) {
      d = await call('note', { device: a, body: 'Antes de iniciar', version: 0 });
      assert.equal(d.phase, 'prepare');
      const source=await preview()
      assert.equal(source.title,'Teste')
      assert.equal(new Date(source.date).toISOString(),'2026-12-16T22:00:00.000Z')
      assert.deepEqual(source.entries,['Antes de iniciar'])
      assert.ok((await preview()).retry>0)
      assert.deepEqual(await preview('Velho',source.revision-1),{changed:true})
      await assert.rejects(preview('{}',source.revision))
      const saved=await preview(JSON.stringify({message:'Resumo',provider:'OpenAI'}),source.revision)
      assert.equal(saved.preview.provider,'OpenAI')
      assert.equal(saved.preview.format,4)
      assert.equal(saved.preview.message,'Resumo')
      assert.deepEqual(await preview(),saved)
      assert.equal((await call('read')).revision,source.revision)
      assert.deepEqual((await call('read')).preview,saved.preview)
      assert.equal((await call('read')).notes[a + ':' + a].body, 'Antes de iniciar');
    }
    d = await call('start', { people: [a], opening: { goal: 'Teste' } });
    assert.equal(d.opening.present, 'Ana');
    await db.exec("set test.actor='33333333-3333-4333-8333-333333333333'");
    d = await call('enter');
    assert.equal(d.opening.present, 'Ana, Carlos');
    assert.equal((await call('list'))[mid].attendanceCount, 2);
    await db.exec(`set test.actor='${a}'`);
    for (let device of [a, b].slice(0, n)) {
      d = await call('note', { device, body: 'Texto', version: device === a ? 1 : 0 });
      await assert.rejects(call('note', { device, body: 'Outro', version: 0 }));
    }
    assert.equal(Object.keys(d.notes).length, n);
    await assert.rejects(call('review', { revision: -1 }));
    d = await call('review', { revision: d.revision });
    await assert.rejects(call('note', { device: a, body: 'Alterar', version: 1 }));
    await assert.rejects(preview());
    await call('ai');
    await assert.rejects(call('ai'));
    const draft = {
      minutes: 'Ata',
      message: '',
      tasks: [
        { title: 'Fazer', approved: true },
        { title: 'Não', approved: false },
      ],
      events: [{ title: 'Festa', date: '2026-12-21', approved: true }],
    };
    d = await call('draft', { revision: d.revision, draft });
    await assert.rejects(call('reopen', { revision: -1 }));
    d = await call('reopen', { revision: d.revision, draft: { ...draft, minutes: 'Edição pendente' } });
    assert.equal(d.draft.minutes, 'Edição pendente');
    assert.equal(d.phase, 'live');
    d = await call('review', { revision: d.revision });
    const args = { revision: d.revision, draft };
    assert.equal((await call('approve', args)).phase, 'done');
    await assert.rejects(call('approve', args));
    const after = await call('enter');
    assert.equal(after.draft.minutes, 'Ata');
    assert.deepEqual(after.readers, { [a]: 'Ana' });
    assert.deepEqual(after.attendance, d.attendance);
    await db.exec(`set test.sid='${b}'`);
    await assert.rejects(call('reopen', { revision: after.revision }, b));
    await db.exec(`set test.sid='${a}'`);
    const reopened = await call('reopen', { revision: after.revision });
    assert.deepEqual(reopened.history, [draft]);
    assert.deepEqual(reopened.notes, after.notes);
    assert.deepEqual(reopened.topics, after.topics);
    assert.deepEqual(reopened.draft.tasks, []);
    assert.deepEqual(reopened.draft.events, []);
    d = await call('review', { revision: reopened.revision });
    assert.equal((await call('approve', { draft: d.draft, revision: d.revision })).phase, 'done');
  }
  await db.exec('reset role');
  for (const t of ['tasks', 'events']) assert.equal((await db.query('select * from ' + t)).rows.length, 2);
  await db.exec('set role anon');
  assert.equal((await db.query('select * from events')).rows.length, 0);
  await db.exec(`set role authenticated; set test.sid='${b}'`);
  assert.equal((await db.query('select * from events')).rows.length, 0);
  await db.exec(`set test.sid='${a}'`);
  assert.equal((await db.query('select * from events')).rows.length, 2);
  await db.close();
});
