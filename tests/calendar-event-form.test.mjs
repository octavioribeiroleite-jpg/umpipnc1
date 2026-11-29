import assert from 'node:assert/strict';
import test from 'node:test';
import { eventFormSchema, getEventFormValues, toEventInput } from '../src/components/calendario/event-form.ts';

process.env.TZ = 'America/Sao_Paulo';

const event = {
  id: 'event-fixture',
  title: 'Programação',
  start_date: '2026-12-06T01:30:42Z',
  end_date: '2026-12-06T02:15:00Z',
  all_day: false,
  status: 'pendente',
  color: '#3b82f6',
};

test('editing a late-night event shows the local date and preserves unchanged timestamps', () => {
  const form = getEventFormValues(event);
  assert.equal(form.start_date, '2026-12-05');
  assert.equal(form.start_time, '22:30');
  assert.equal(form.end_date, '2026-12-05');
  assert.equal(form.end_time, '23:15');
  assert.equal(form.status, 'pendente');

  const update = toEventInput(eventFormSchema.parse({ ...form, title: 'Programação atualizada' }), event);
  assert.equal(update.start_date, event.start_date);
  assert.equal(update.end_date, event.end_date);
});

test('saving explicit local hours and removing the end date round-trip correctly', () => {
  const form = getEventFormValues(event);
  const update = toEventInput(eventFormSchema.parse({ ...form, start_time: '23:45', end_date: '' }), event);
  assert.equal(update.start_date, '2026-12-06T02:45:00.000Z');
  assert.equal(update.end_date, null);

  const reopened = getEventFormValues({ ...event, ...update });
  assert.equal(reopened.start_date, '2026-12-05');
  assert.equal(reopened.start_time, '23:45');
  assert.equal(reopened.end_date, '');
});

test('all-day events use the selected local date without requiring hours', () => {
  const form = getEventFormValues(null, new Date(2026, 11, 12));
  const input = toEventInput(eventFormSchema.parse({
    ...form,
    title: 'Dia de atividades',
    all_day: true,
    start_time: '',
    end_date: '2026-12-12',
    end_time: '',
  }));

  assert.equal(input.start_date, '2026-12-12T03:00:00.000Z');
  assert.equal(input.end_date, '2026-12-13T02:59:59.000Z');
  assert.equal(getEventFormValues({ ...event, ...input }).end_date, '2026-12-12');
});

test('end dates and times earlier than the start are reported on the affected field', () => {
  const form = getEventFormValues(event);
  const earlierDate = eventFormSchema.safeParse({ ...form, end_date: '2026-12-04' });
  const earlierTime = eventFormSchema.safeParse({ ...form, end_time: '21:00' });
  assert.equal(earlierDate.error?.issues[0]?.path[0], 'end_date');
  assert.equal(earlierTime.error?.issues[0]?.path[0], 'end_time');
});
