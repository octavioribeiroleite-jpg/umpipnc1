import { fallbackText } from './provider';
import { ChatHandoff } from './ChatHandoff';
import { meetingGuidance } from '../../../supabase/functions/_shared/meeting-guidance';
import { useCallback, useEffect, useState } from 'react';
import { Copy, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { MeetingMessage, formatMeetingMessage, type MeetingInfo } from './MeetingMessage';
import { supabase } from '@/integrations/supabase/client';
import type { Room } from './room';

function signature(versions: Record<string, number>) {
  return JSON.stringify(
    Object.keys(versions)
      .sort()
      .map((k) => [k, versions[k]]),
  );
}
function notesKey(room: Room) {
  return signature(
    Object.fromEntries(
      Object.entries(room.notes)
        .filter(([, n]) => n.body.trim())
        .map(([k, n]) => [k, n.version]),
    ),
  );
}
export function currentMessage(room: Room, meeting: MeetingInfo) {
  return room.preview?.format === 4 && signature(room.preview.versions) === notesKey(room)
    ? formatMeetingMessage(room.preview.message, meeting)
    : '';
}
export function LiveSummary({
  room,
  sid,
  mid,
  meeting,
  onRequest,
  waiting,
}: {
  room: Room;
  sid: string;
  mid: string;
  meeting: MeetingInfo;
  onRequest: (request: string) => boolean;
  waiting: boolean;
}) {
  const [request, setRequest] = useState('');
  const [local, setLocal] = useState<Room['preview']>();
  const [busy, setBusy] = useState(false);
  const [retryAt, retry] = useState(0);
  const [failed, fail] = useState('');
  const [manual, setManual] = useState(false);
  const preview = local && local.revision >= (room.preview?.revision ?? -1) ? local : room.preview;
  const key = notesKey(room);
  const blocks = Object.keys(room.notes)
    .sort()
    .map((key) => room.notes[key].body)
    .filter((body) => body.trim());
  const { entries, guidance } = meetingGuidance(blocks);
  const empty = !entries.some(Boolean);
  const fresh = preview?.format === 4 && signature(preview.versions) === key;
  const message = !empty && preview ? formatMeetingMessage(preview.message, meeting) : '';
  const update = useCallback(async () => {
    setBusy(true);
    fail('');
    retry(0);
    try {
      const { data, error } = await supabase.functions.invoke('meeting-summary', { body: { mid, sid } });
      if (error) throw error;
      if (data?.preview?.message && data.preview.format === 4) setLocal(data.preview);
      else if (data?.retry || data?.changed || data?.empty || data?.instructionsOnly)
        retry(Date.now() + 1000 * (data.retry || 5));
      else throw Error();
    } catch {
      fail(key);
    } finally {
      setBusy(false);
    }
  }, [mid, sid, key]);
  useEffect(() => {
    if (empty || waiting || fresh || busy || failed === key) return;
    const timer = setTimeout(update, Math.max(5000, retryAt - Date.now()));
    return () => clearTimeout(timer);
  }, [empty, waiting, fresh, busy, failed, key, update, retryAt]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      toast.success('Resumo copiado');
      setManual(false);
    } catch {
      setManual(true);
    }
  }
  return (
    <div className="grid min-w-0 gap-3 border-t pt-4">
      <h2>
        <Sparkles />
        Resumo e direcionamento
      </h2>
      <small role="status">
        {waiting
          ? 'Aguardando o salvamento das anotações…'
          : empty
            ? 'A IA vai organizar a conversa e destacar decisões, pendências e próximos passos.'
            : busy
              ? 'Atualizando resumo e aplicando orientações…'
              : fresh
                ? preview.provider === 'OpenAI'
                  ? 'Atualizado pela OpenAI.'
                  : fallbackText(preview.fallback) + ' Atualizado pelo Gemini.'
                : failed === key
                  ? 'Não foi possível atualizar. Tente novamente.'
                  : retryAt
                    ? 'Novas anotações. Atualização automática em instantes…'
                    : 'O resumo será atualizado automaticamente após uma pausa.'}
      </small>
      <form
        className="grid gap-2 min-w-0"
        onSubmit={(e) => {
          e.preventDefault();
          if (request.trim() && !waiting && onRequest(request.trim())) setRequest('');
        }}
      >
        <label>
          Pedir ajuste à IA
          <input
            className="w-full min-w-0 rounded-md border bg-background px-3"
            maxLength={800}
            placeholder="Ex.: separe a próxima reunião"
            value={request}
            onChange={(e) => setRequest(e.target.value)}
          />
        </label>
        {request.trim() && (
          <>
            <small>O pedido ficará salvo no seu bloco e visível para a diretoria.</small>
            <Button type="submit" disabled={waiting}>
              Aplicar ao resumo
            </Button>
          </>
        )}
      </form>
      {guidance.length > 0 && (
        <details>
          <summary>Orientações identificadas · {guidance.length}</summary>
          <ul className="space-y-2">
            {guidance.map((g, i) => (
              <li key={i}>
                {g.context && <small className="block">{g.context}</small>}
                {g.text}
              </li>
            ))}
          </ul>
          <small>Para marcar um pedido, escreva (IA: seu pedido) logo após o trecho.</small>
        </details>
      )}

      {message && <MeetingMessage message={message} />}
      {manual && message && (
        <textarea
          aria-label="Selecione e copie o resumo"
          readOnly
          rows={6}
          value={message}
          onFocus={(e) => e.currentTarget.select()}
        />
      )}
      {!empty && (
        <div className="mr-row">
          {!fresh && !retryAt && (
            <Button variant="outline" disabled={busy || waiting} onClick={update}>
              {failed === key ? 'Tentar novamente' : 'Atualizar agora'}
            </Button>
          )}
          {message && (
            <Button variant="outline" disabled={waiting || !fresh} onClick={copy}>
              <Copy />
              Copiar para WhatsApp
            </Button>
          )}
        </div>
      )}
      {!empty && (
        <details>
          <summary>Opção manual</summary>
          <ChatHandoff meeting={meeting} blocks={blocks} waiting={waiting} />
        </details>
      )}
    </div>
  );
}
