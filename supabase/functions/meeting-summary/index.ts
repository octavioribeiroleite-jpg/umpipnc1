import { meetingChecks, checkMeetingText } from '../_shared/meeting-checks.ts';
import { meetingModel } from '../_shared/meeting-model.ts';
import { meetingGuidance, meetingCalendar, directionPrompt } from '../_shared/meeting-guidance.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.89.0';
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
};
const send = (body: unknown, status = 200) => Response.json(body, { headers, status });
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers });
  const Authorization = req.headers.get('authorization');
  if (req.method !== 'POST' || !Authorization?.startsWith('Bearer '))
    return send({ error: 'Acesso necessário' }, 401);
  try {
    const { mid, sid } = await req.json();
    if (typeof mid !== 'string' || typeof sid !== 'string') return send({ error: 'Dados inválidos' }, 400);
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization } },
    });
    const { data, error } = await db.rpc('meeting_preview', { mid, sid });
    if (error || !data) return send({ error: 'Reunião indisponível' }, 403);
    if (!data.entries) return send(data);
    const { entries, guidance } = meetingGuidance(data.entries);
    if (!entries.some(Boolean)) return send({ instructionsOnly: true });
    const { title, date } = data;
    const checks = meetingChecks(title, entries.join('\n') + '\n' + guidance.map((g) => g.text).join('\n'));
    const verified =
      checks.deferred.length || checks.recurrenceDates.length || checks.reminders.length ? checks : undefined;
    const content = JSON.stringify({
      verified,
      title,
      entries,
      guidance,
      ...meetingCalendar(title, date, data.entries.join(' ')),
    });
    if (content.length > 150000) return send({ error: 'Registro extenso demais' }, 413);
    const result = await meetingModel(directionPrompt, content);
    result.message = checkMeetingText(result.message, checks);
    const saved = await db.rpc('meeting_preview', {
      mid,
      sid,
      source_revision: data.revision,
      answer: JSON.stringify(result),
    });
    if (saved.error || !saved.data) throw Error();
    return send(saved.data);
  } catch {
    return send({ error: 'Não foi possível atualizar o resumo.' }, 502);
  }
});
