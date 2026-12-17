import { useRef, useState } from 'react';
import { Copy, ExternalLink, MessageSquare } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { chatRequest } from './chat-request';
import type { MeetingInfo } from './MeetingMessage';

export function ChatHandoff({
  meeting,
  blocks,
  waiting,
}: {
  meeting: MeetingInfo;
  blocks: string[];
  waiting: boolean;
}) {
  const [draft, setDraft] = useState<{ original: string; text: string } | null>(null);
  const [status, setStatus] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const source = () => chatRequest(meeting.title, meeting.date, blocks);
  const refresh = () => {
    if (draft && draft.original !== draft.text && !confirm('Substituir suas edições pelas anotações atuais?'))
      return;
    const text = source();
    setDraft({ original: text, text });
    setStatus('');
  };
  async function copy() {
    if (!draft) return;
    try {
      await navigator.clipboard.writeText(draft.text);
      setStatus('Pedido copiado. Cole na conversa que preferir.');
    } catch {
      field.current?.focus();
      field.current?.select();
      setStatus('Selecione e copie o texto acima.');
    }
  }
  if (!draft)
    return (
      <Button variant="outline" disabled={waiting} onClick={refresh}>
        <MessageSquare />
        Levar para o ChatGPT
      </Button>
    );
  return (
    <div className="grid min-w-0 gap-2 border-t pt-3">
      <h3>Continuar no ChatGPT</h3>
      <small>
        Esta cópia inclui as anotações de toda a diretoria. Remova dados sensíveis antes de colar no chat.
        Editar aqui não altera a reunião. Nada é enviado automaticamente.
      </small>
      <Textarea
        ref={field}
        aria-label="Pedido para o ChatGPT"
        rows={10}
        value={draft.text}
        onChange={(e) => {
          setStatus('');
          setDraft({ ...draft, text: e.target.value });
        }}
      />
      {(waiting || source() !== draft.original) && (
        <>
          <small role="status">A reunião mudou desde que você abriu a cópia.</small>
          <Button variant="outline" disabled={waiting} onClick={refresh}>
            Atualizar cópia
          </Button>
        </>
      )}
      <div className="mr-row">
        <Button disabled={!draft.text.trim()} onClick={copy}>
          <Copy />
          Copiar pedido
        </Button>
        <a
          href="https://chatgpt.com/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-primary underline"
        >
          Abrir ChatGPT <ExternalLink />
        </a>
      </div>
      <small role="status">{status}</small>
      <Button variant="ghost" onClick={() => setDraft(null)}>
        Fechar cópia
      </Button>
    </div>
  );
}
