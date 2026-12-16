import { formatStudySummaryForWhatsApp } from '../../../supabase/functions/summarize-study/study-whatsapp';

export type MeetingInfo = { title: string; date: string };

export function formatMeetingMessage(summary: string, meeting: MeetingInfo) {
  const title = meeting.title.replace(/\*/g, '').trim();
  const date = new Date(meeting.date);
  const day = date.toLocaleDateString('pt-BR', { dateStyle: 'long' });
  const time = date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const body = formatStudySummaryForWhatsApp(summary)
    .replace(/^\*?resumo da reunião\*?[:.]?\s*(?:\n|$)/i, '')
    .trim();
  return ['*Resumo – ' + title + '*', '📅 ' + day, '🕒 ' + time, '', body].join('\n').trim();
}

// Keep the actual WhatsApp markers in the DOM, including for manual selection.
export function MeetingMessage({ message }: { message: string }) {
  return (
    <article
      aria-label="Prévia da mensagem"
      className="whitespace-pre-wrap rounded-2xl border border-border border-l-[3px] border-l-primary bg-card p-4 text-base leading-relaxed [overflow-wrap:anywhere] sm:p-5"
    >
      {message.split(/(\*[^*\n]+\*)/g).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part))}
    </article>
  );
}
