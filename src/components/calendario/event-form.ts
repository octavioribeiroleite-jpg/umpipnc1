import { format } from 'date-fns';
import { z } from 'zod';
import type { CalendarEvent, CreateEventInput, UpdateEventInput } from '../../hooks/useEvents';

const defaultColor = '#10b981';
const defaultStartTime = '09:00';
const defaultEndTime = '18:00';
const optionalTime = z.union([z.literal(''), z.iso.time({ precision: -1 })]);

export const eventFormSchema = z.object({
  title: z.string().trim().min(1, 'Informe o título do evento.'),
  description: z.string(),
  start_date: z.iso.date('Informe a data de início.'),
  start_time: optionalTime,
  end_date: z.union([z.literal(''), z.iso.date('Informe a data de término.')]),
  end_time: optionalTime,
  location: z.string(),
  status: z.enum(['confirmado', 'pendente', 'concluido', 'nao_realizado', 'cancelado']),
  all_day: z.boolean(),
  color: z.string(),
}).superRefine((values, context) => {
  if (!values.all_day && !values.start_time) {
    context.addIssue({ code: 'custom', path: ['start_time'], message: 'Informe a hora de início.' });
  }

  if (!values.end_date) return;

  if (values.end_date < values.start_date) {
    context.addIssue({ code: 'custom', path: ['end_date'], message: 'O término deve ser na data de início ou depois.' });
  }

  if (!values.all_day && !values.end_time) {
    context.addIssue({ code: 'custom', path: ['end_time'], message: 'Informe a hora de término.' });
  } else if (!values.all_day && values.end_date === values.start_date && values.end_time < values.start_time) {
    context.addIssue({ code: 'custom', path: ['end_time'], message: 'O término deve ser na hora de início ou depois.' });
  }
});

export type EventFormValues = z.infer<typeof eventFormSchema>;

export function getEventFormValues(event?: CalendarEvent | null, initialDate?: Date | null, lockColor?: string): EventFormValues {
  const start = event ? new Date(event.start_date) : initialDate ?? new Date();
  const end = event?.end_date ? new Date(event.end_date) : null;

  return {
    title: event?.title ?? '',
    description: event?.description ?? '',
    start_date: format(start, 'yyyy-MM-dd'),
    start_time: event && !event.all_day ? format(start, 'HH:mm') : defaultStartTime,
    end_date: end ? format(end, 'yyyy-MM-dd') : '',
    end_time: end && !event?.all_day ? format(end, 'HH:mm') : defaultEndTime,
    location: event?.location ?? '',
    status: event?.status ?? 'confirmado',
    all_day: Boolean(event?.all_day),
    color: lockColor || event?.color || defaultColor,
  };
}

function toEventTimestamp(date: string, time: string, allDay: boolean, previous?: string | null) {
  if (previous) {
    const original = new Date(previous);
    const sameDate = format(original, 'yyyy-MM-dd') === date;
    if (sameDate && (allDay || format(original, 'HH:mm') === time)) {
      return previous;
    }
  }

  return new Date(`${date}T${time}`).toISOString();
}

export function toEventInput(values: EventFormValues, event?: CalendarEvent | null): CreateEventInput | UpdateEventInput {
  const { start_date, start_time, end_date, end_time, ...details } = values;
  const previous = event && Boolean(event.all_day) === details.all_day ? event : null;

  return {
    ...details,
    ...(event && { id: event.id }),
    start_date: toEventTimestamp(start_date, details.all_day ? '00:00' : start_time, details.all_day, previous?.start_date),
    end_date: end_date
      ? toEventTimestamp(end_date, details.all_day ? '23:59:59' : end_time, details.all_day, previous?.end_date)
      : null,
  };
}
