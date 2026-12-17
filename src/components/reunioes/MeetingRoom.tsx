import { fallbackText } from './provider';
import { groupAgenda } from './agenda';
import { meetingGuidance } from '../../../supabase/functions/_shared/meeting-guidance';
import { formatMeetingMessage } from './MeetingMessage';
import { LiveSummary, currentMessage } from './LiveSummary';
import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  Check,
  ChevronRight,
  ClipboardList,
  Clock,
  Copy,
  NotebookPen,
  RotateCcw,
  Plus,
  Sparkles,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { supabase } from '@/integrations/supabase/client';
import { command, labels, type Draft, type Index, type Room, type Topic, type Note } from './room';
import './meeting-room.css';

type Person = { full_name: string; user_id: string };
type Props = {
  initial: Room;
  meeting: { id: string; title: string; date: string };
  uid: string;
  sid: string;
  onEdit: () => void;
};
type Run = (op: string, payload?: object) => Promise<Room | undefined>;
const clock = (s: string) =>
  new Date(s).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });
const emptyNote: Note = { body: '', name: '', version: 0, finished: false };
function deviceId() {
  try {
    const key = 'ipnc.meeting.device';
    const id = localStorage.getItem(key) || crypto.randomUUID();
    localStorage.setItem(key, id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}
function Notes({
  meeting,
  onStart,
  busy,
  offline,
  room,
  device,
  uid,
  sid,
  mid,
  merge,
  onPending,
}: {
  meeting: Props['meeting'];
  room: Room;
  device: string;
  uid: string;
  sid: string;
  mid: string;
  merge: (d: Room) => void;
  onPending: (p: boolean) => void;
  onStart: () => void;
  busy: boolean;
  offline: boolean;
}) {
  const key = uid + ':' + device;
  const remote = room.notes[key] || emptyNote;
  const [note, set] = useState(remote);
  const [dirty, mark] = useState(false);
  const [saving, save] = useState(false);
  const [error, fail] = useState('');
  const last = useRef(note);
  const editable = room.phase === 'live' || room.phase === 'prepare';
  const update = (change: Partial<Note>) => {
    last.current = { ...last.current, finished: false, ...change };
    set(last.current);
    mark(true);
    onPending(true);
    fail('');
  };
  useEffect(() => {
    if (!dirty && !saving && remote.version > last.current.version) {
      last.current = remote;
      set(remote);
    }
  }, [remote, dirty, saving]);
  useEffect(() => {
    if (!dirty || saving || !editable || error) return;
    const timer = setTimeout(async () => {
      const sent = last.current;
      save(true);
      try {
        const result = await command(sid, mid, 'note', { ...sent, device });
        merge(result);
        const clean = last.current === sent;
        last.current = { ...last.current, version: result.notes[key].version };
        set(last.current);
        mark(!clean);
        onPending(!clean);
      } catch (e) {
        fail(
          e instanceof Error && e.message === 'conflict'
            ? 'Outra aba alterou este bloco. Copie seu texto antes de atualizar.'
            : 'Não foi possível salvar. Confira sua conexão.',
        );
      } finally {
        save(false);
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [dirty, saving, editable, note, error]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    const guard = (e: MouseEvent) => {
      if (
        !(e.target as Element).closest('.mr-work') &&
        (e.target as Element).closest('a,nav button,header button') &&
        !confirm('Há anotações sem salvar. Sair mesmo assim?')
      ) {
        e.stopPropagation();
        e.preventDefault();
      }
    };
    window.addEventListener('beforeunload', warn);
    document.addEventListener('click', guard, true);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('click', guard, true);
    };
  }, [dirty]);
  const others = Object.entries(room.notes).filter(([k, n]) => n.body?.trim() && (!editable || k !== key));
  return (
    <section className="mr-panel">
      {editable && (
        <>
          <h2>
            <NotebookPen />
            Minhas anotações
          </h2>

          <small>
            Oriente a IA entre parênteses, como <b>(calcule as datas do trimestre)</b> ou{' '}
            <b>(IA: relacione o tema ao evangelismo)</b>. A diretoria vê as anotações.
          </small>
          <Textarea
            aria-label="Minhas anotações"
            placeholder="Comece a escrever aqui… As anotações ficam visíveis para esta diretoria."
            className="mr-sheet"
            rows={10}
            maxLength={16000}
            value={note.body}
            onChange={(e) => update({ body: e.target.value })}
          />
          <div className="mr-row">
            <small role="status">
              {error || (dirty || saving ? 'Salvando…' : note.version ? 'Salvo' : 'Salvamento automático')}
            </small>
            {error ? (
              <Button variant="outline" onClick={() => fail('')}>
                Tentar novamente
              </Button>
            ) : (
              room.phase === 'live' && (
                <Button
                  variant="outline"
                  disabled={!note.body.trim() || saving || dirty}
                  onClick={() => update({ finished: !note.finished })}
                >
                  {note.finished ? 'Continuar escrevendo' : 'Concluir meu bloco'}
                </Button>
              )
            )}
          </div>
          {room.phase === 'prepare' && (
            <Button className="w-full" disabled={busy || saving || dirty || offline} onClick={onStart}>
              Iniciar reunião <ChevronRight />
            </Button>
          )}
          <LiveSummary
            onRequest={(request) => {
              const body = last.current.body.trimEnd() + '\n\nIA: ' + request;
              if (body.length > 16000) {
                toast.error('Seu bloco atingiu o limite de 16 mil caracteres.');
                return false;
              }
              update({ body });
              return true;
            }}
            meeting={meeting}
            room={room}
            sid={sid}
            mid={mid}
            waiting={dirty || saving || offline || !!error}
          />
          <details>
            <summary>{note.name || 'Identificar meu bloco (opcional)'}</summary>{' '}
            <Input
              aria-label="Seu nome"
              placeholder="Seu nome (opcional)"
              maxLength={80}
              value={note.name}
              onChange={(e) => update({ name: e.target.value })}
            />
          </details>
        </>
      )}
      {!editable && dirty && (
        <>
          <p role="alert">A reunião entrou em revisão. Copie o trecho não salvo e solicite a retomada.</p>
          <Textarea readOnly value={note.body} />
        </>
      )}
      <details open={!editable || undefined}>
        <summary>
          <Users />
          {editable ? 'Outras anotações' : 'Anotações da diretoria'} · {others.length}
        </summary>
        {!others.length && <p className="mr-hint">Nenhum outro bloco preenchido.</p>}
        {others.map(([id, n], i) => (
          <article key={id}>
            <strong>{n.name || 'Bloco ' + (i + 1)}</strong> {n.finished ? '· Concluído' : ''}
            <p className="whitespace-pre-wrap">{n.body}</p>
          </article>
        ))}
      </details>
    </section>
  );
}

function Agenda({
  room,
  run,
  busy,
  previous,
  readOnly,
}: {
  readOnly: boolean;
  room: Room;
  run: Run;
  busy: boolean;
  previous: Topic[];
}) {
  const [title, setTitle] = useState(''),
    [detail, setDetail] = useState('');
  const editable = !readOnly && ['prepare', 'live'].includes(room.phase);
  const pending = previous.filter((p) => !room.topics.some((t) => t.title === p.title));
  const names = { open: 'Em pauta', discussed: 'Discutido', later: 'Adiado' };
  const groups = groupAgenda(room.topics);
  const renderTopic = ({ topic: t, number }: (typeof groups.open)[number]) => (
    <article key={t.id}>
      <div className="flex items-start gap-3">
        <span className="mr-number">{String(number).padStart(2, '0')}</span>
        <div className="min-w-0 flex-1">
          <strong>{t.title}</strong>
          {t.detail && <p className="mr-hint whitespace-pre-wrap">{t.detail}</p>}
          {editable ? (
            <select
              disabled={busy}
              className="mr-state"
              aria-label={'Situação de ' + t.title}
              value={t.state}
              onChange={(e) => {
                const state = e.target.value;
                if (state !== 'remove' || confirm('Remover este assunto?'))
                  void run('topic', { id: t.id, state });
              }}
            >
              {Object.entries(t.state === 'open' ? names : { ...names, open: 'Voltar à pauta' }).map(
                ([v, n]) => (
                  <option key={v} value={v}>
                    {n}
                  </option>
                ),
              )}
              <option value="remove">Remover</option>
            </select>
          ) : (
            <small className="block">{names[t.state]}</small>
          )}
        </div>
      </div>
    </article>
  );
  return (
    <section className="mr-panel">
      <h2>
        <ClipboardList />
        Pauta compartilhada <span className="mr-tag">{groups.open.length}</span>
      </h2>
      {!!room.topics.length && (
        <p className="mr-hint" role="status">
          {groups.open.length
            ? `${groups.open.length} de ${room.topics.length} para discutir`
            : 'Nenhum assunto pendente na pauta.'}
        </p>
      )}
      {groups.open.map(renderTopic)}
      {!room.topics.length && (
        <p className="mr-hint">
          {editable
            ? 'O que precisamos discutir? Todos da diretoria podem incluir assuntos.'
            : 'Nenhum assunto cadastrado.'}
        </p>
      )}
      {editable && (
        <form
          className="space-y-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (title.trim() && (await run('add', { title, detail }))) {
              setTitle('');
              setDetail('');
            }
          }}
        >
          <Input
            aria-label="Novo assunto"
            placeholder="Novo assunto"
            value={title}
            maxLength={300}
            onChange={(e) => setTitle(e.target.value)}
          />
          {(title || detail) && (
            <Textarea
              aria-label="Contexto"
              placeholder="Contexto ou proposta (opcional)"
              value={detail}
              maxLength={3000}
              onChange={(e) => setDetail(e.target.value)}
            />
          )}
          <Button type="submit" variant="outline" className="w-full" disabled={busy || !title.trim()}>
            <Plus />
            Adicionar assunto
          </Button>
        </form>
      )}
      {(['discussed', 'later'] as const).map(
        (state) =>
          groups[state].length > 0 && (
            <details key={state} className="border-t pt-2">
              <summary>
                {state === 'discussed' ? <Check /> : <Clock />}
                {state === 'discussed' ? 'Discutidos' : 'Adiados'} · {groups[state].length}
              </summary>
              {groups[state].map(renderTopic)}
            </details>
          ),
      )}
      {editable && !!pending.length && (
        <details>
          <summary>Adiados na reunião anterior · {pending.length}</summary>
          {pending.map((t) => (
            <Button key={t.id} variant="ghost" disabled={busy} onClick={() => run('add', t)}>
              <Plus />
              {t.title}
            </Button>
          ))}
        </details>
      )}
    </section>
  );
}

const openingFields = {
  goal: 'O que precisamos discutir hoje?',
  place: 'Local',
  chair: 'Quem conduz',
  prayer: 'Devocional, leitura e oração',
  pending: 'Pendências anteriores',
};
const stages = [
  ['prepare', 'Preparação'],
  ['live', 'Reunião'],
  ['review', 'Revisão'],
  ['done', 'Ata'],
] as const;

function OpeningRecord({ room }: { room: Room }) {
  const fields = Object.entries({
    ...openingFields,
    guests: 'Outros presentes',
    present: 'Presentes',
  }).filter(([key]) => room.opening?.[key]?.trim());
  return (
    <section className="mr-panel">
      <h2>
        <BookOpen />
        Abertura da reunião
      </h2>
      {room.started && (
        <p className="mr-hint">
          Início às {clock(room.started)}
          {room.ended && ' · Encerramento às ' + clock(room.ended)}
        </p>
      )}
      {fields.length === 0 && (
        <p className="mr-hint">Nenhuma informação adicional foi registrada na abertura.</p>
      )}
      {fields.map(([key, label]) => (
        <div key={key}>
          <strong>{label}</strong>
          <p className="whitespace-pre-wrap">{room.opening?.[key]}</p>
        </div>
      ))}
    </section>
  );
}

export function MeetingRoom({ initial, meeting, uid, sid, onEdit }: Props) {
  const [room, setRoom] = useState(initial),
    [busy, setBusy] = useState(false),
    [device] = useState(deviceId);
  const [people, setPeople] = useState<Person[]>([]),
    [previous, setPrevious] = useState<Topic[]>([]);
  const [pending, setPending] = useState(false),
    [offline, setOffline] = useState(false);
  const mid = meeting.id,
    phase = room.phase;
  const merge = (data: Room) =>
    setRoom((prev) =>
      data.revision > prev.revision ||
      (data.revision === prev.revision &&
        ((data.preview?.format ?? 0) > (prev.preview?.format ?? 0) ||
          (data.preview?.revision ?? -1) > (prev.preview?.revision ?? -1) ||
          Object.keys(data.readers || {}).length > Object.keys(prev.readers || {}).length))
        ? data
        : prev,
    );
  useEffect(() => {
    if (phase !== 'review') return;
    void supabase
      .from('profiles')
      .select('full_name,user_id')
      .eq('active', true)
      .eq('society_id', sid)
      .order('full_name')
      .then(({ data }) => setPeople(data || []));
  }, [phase, sid]);
  useEffect(() => {
    if (phase === 'prepare')
      void Promise.all([
        command<Index>(sid, null, 'list'),
        supabase
          .from('meetings')
          .select('id')
          .eq('society_id', sid)
          .eq('status', 'fechada')
          .lt('date', meeting.date)
          .order('date', { ascending: false })
          .limit(1),
      ])
        .then(([index, r]) =>
          setPrevious(index[r.data?.[0]?.id || '']?.topics.filter((t) => t.state === 'later') || []),
        )
        .catch(() => setPrevious([]));
  }, [sid, mid]);
  useEffect(() => {
    let active = true;
    const sync = async () => {
      if (document.hidden) return;
      try {
        const d = await command(sid, mid, 'read');
        if (active && d) {
          merge(d);
          setOffline(false);
        } else if (active) setOffline(true);
      } catch {
        if (active) setOffline(true);
      }
    };
    const timer = setInterval(sync, phase === 'done' ? 30000 : 5000);
    window.addEventListener('focus', sync);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('focus', sync);
    };
  }, [phase, sid, mid]);
  const run: Run = async (op, payload = {}) => {
    if (busy) return;
    setBusy(true);
    try {
      const d = await command(sid, mid, op, payload);
      merge(d);
      return d;
    } catch (e) {
      toast.error(
        e instanceof Error && e.message === 'changed'
          ? 'Chegaram alterações. Confira a versão atual antes de continuar.'
          : 'Não foi possível salvar. Confira os dados e tente novamente.',
      );
    } finally {
      setBusy(false);
    }
  };
  const notes = Object.values(room.notes).filter((n) => n.body?.trim());
  const start = () => run('start', { opening: {} });
  const present = Object.values(room.attendance || {}).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const readers = Object.values(room.readers || {}).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const [closing, setClosing] = useState(false);
  // Consultation is local. Only explicit meeting commands change the shared phase.
  const [view, setView] = useState<Room['phase']>(phase);
  const currentIndex = stages.findIndex(([key]) => key === phase);
  const browsing = view !== phase;
  const [showAgenda, setShowAgenda] = useState(false);
  useEffect(() => {
    setView(phase);
    setClosing(false);
    setShowAgenda(false);
  }, [phase]);
  const active = phase === 'live',
    prep = phase === 'prepare';
  return (
    <div className="meetings-workspace mr-work mx-auto max-w-5xl">
      <header className="meeting-cover rounded-2xl p-4 sm:p-6">
        <div className="mr-row">
          <span className="meeting-cover__status rounded-full px-3 py-1 text-xs font-semibold">
            {labels[phase]}
          </span>
          {!browsing && (prep || active) && (
            <button type="button" className="min-h-11 text-sm underline underline-offset-4" onClick={onEdit}>
              Editar título e data
            </button>
          )}
        </div>
        <h1 className="my-2">{meeting.title}</h1>
        <div className="meeting-cover__meta flex flex-wrap items-center gap-2 text-sm">
          <CalendarDays />
          {new Date(meeting.date).toLocaleDateString('pt-BR', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })}
          <Clock />
          {clock(meeting.date)}
          {room.started && <span>· Início {clock(room.started)}</span>}
        </div>
      </header>
      <nav aria-label="Etapas da reunião">
        <ol className="mr-steps">
          {stages.map(([key, title], i) => (
            <li key={key} data-step={view === key ? 'now' : i <= currentIndex ? 'past' : 'next'}>
              <button
                type="button"
                disabled={i > currentIndex}
                aria-current={view === key ? 'step' : undefined}
                onClick={() => {
                  setView(key);
                  setShowAgenda(false);
                  setClosing(false);
                }}
              >
                {i < currentIndex && <Check aria-hidden />}
                {title}
              </button>
            </li>
          ))}
        </ol>
      </nav>
      {browsing && (
        <div className="mr-row mr-back">
          <span>Somente leitura</span>
          <button type="button" onClick={() => setView(phase)}>
            Voltar à {stages[currentIndex][1]} <ChevronRight />
          </button>
        </div>
      )}
      <section className="mr-attendance" aria-live="polite">
        <div className="flex flex-wrap items-center gap-2">
          <Users aria-hidden />
          <strong>Presenças · {present.length}</strong>
          {present.map((name, i) => (
            <span key={i} className="mr-tag">
              {name}
            </span>
          ))}
        </div>
        {(prep || active) && !room.attendance?.[uid] && (
          <p className="mr-hint mt-1">
            Use sua conta individual da diretoria para aparecer aqui. O PIN compartilhado não identifica
            pessoas.
          </p>
        )}
        {readers.length > 0 && (
          <p className="mr-hint mt-1">Leituras após o encerramento · {readers.join(', ')}</p>
        )}
      </section>
      {offline && <p role="alert">Sem atualização. Verifique sua conexão antes de prosseguir.</p>}
      {(active || prep) && !browsing && (
        <nav className="mr-switch" aria-label="Área da reunião">
          <button aria-pressed={!showAgenda} onClick={() => setShowAgenda(false)}>
            Anotações
          </button>
          <button aria-pressed={showAgenda} onClick={() => setShowAgenda(true)}>
            Pauta ({room.topics.filter((t) => t.state === 'open').length})
          </button>
        </nav>
      )}
      <div
        className="mr-grid"
        data-view={view}
        data-mobile={(active || prep) && !browsing ? (showAgenda ? 'agenda' : 'notes') : undefined}
      >
        <div className="space-y-3">
          {view === 'prepare' && !prep && <OpeningRecord room={room} />}
          {(phase === 'review' || phase === 'done') && (
            <div hidden={view !== 'review' && view !== 'done'}>
              <Review
                meeting={meeting}
                key={phase}
                room={room}
                mid={mid}
                sid={sid}
                people={people}
                run={run}
                busy={busy}
                showRevision={view === 'review'}
              />
            </div>
          )}
          <div hidden={!prep && view !== 'live' && (active || !pending)}>
            <Notes
              meeting={meeting}
              room={room}
              device={device}
              uid={uid}
              sid={sid}
              mid={mid}
              merge={merge}
              onPending={setPending}
              onStart={start}
              busy={busy}
              offline={offline}
            />
          </div>
          {active && !browsing && (
            <section className="mr-panel">
              <h2>
                <Sparkles />
                Encerramento
              </h2>
              <p className="mr-hint">
                {notes.length} {notes.length === 1 ? 'bloco preenchido' : 'blocos preenchidos'} ·{' '}
                {notes.filter((n) => n.finished).length} concluídos. Escrever é opcional.
              </p>
              <Button
                className="w-full"
                disabled={busy || pending || offline}
                onClick={() => setClosing(true)}
              >
                Encerrar e revisar
              </Button>
              {closing && (
                <div className="space-y-2 rounded-xl bg-muted p-3" role="alert">
                  <p>
                    Todos os blocos salvos entrarão na revisão, mesmo sem concluir. Já terminaram de escrever?
                  </p>
                  <div className="mr-row">
                    <Button variant="outline" onClick={() => setClosing(false)}>
                      Cancelar
                    </Button>
                    <Button
                      disabled={busy || pending || offline}
                      onClick={() => run('review', { revision: room.revision })}
                    >
                      Confirmar encerramento
                    </Button>
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
        <div className="mr-side space-y-3">
          {room.opening &&
            Object.keys(openingFields).some((key) => room.opening?.[key]?.trim()) &&
            view !== 'prepare' && (
              <section className="mr-panel">
                <details open={!!room.opening.goal}>
                  <summary>
                    <BookOpen />
                    Abertura
                  </summary>
                  {Object.entries(openingFields).map(([k, v]) =>
                    room.opening?.[k] ? (
                      <p className="mt-2" key={k}>
                        <strong>{v}</strong>
                        <br />
                        {room.opening[k]}
                      </p>
                    ) : null,
                  )}
                </details>
              </section>
            )}
          {room.history?.map((record, index) => (
            <details className="mr-panel" key={index}>
              <summary>Ata anterior · versão {index + 1}</summary>
              <p className="whitespace-pre-wrap">{record.minutes}</p>
              {record.message && <p className="whitespace-pre-wrap">{record.message}</p>}
              {[...record.tasks, ...record.events]
                .filter((a) => a.approved)
                .map((a, j) => (
                  <p key={j}>
                    ✓ {a.title} {a.date}
                  </p>
                ))}
            </details>
          ))}
          <Agenda room={room} readOnly={browsing} run={run} busy={busy} previous={previous} />
        </div>
      </div>
    </div>
  );
}

function Review({
  meeting,
  showRevision,
  room,
  mid,
  sid,
  people,
  run,
  busy,
}: {
  meeting: Props['meeting'];
  room: Room;
  mid: string;
  sid: string;
  people: Person[];
  showRevision: boolean;
  run: Run;
  busy: boolean;
}) {
  const [reopening, setReopening] = useState(false);
  const [approving, ask] = useState(false);
  const done = room.phase === 'done';
  const { entries } = meetingGuidance(Object.values(room.notes).map((n) => n.body));
  const hasNotes = entries.some(Boolean);
  const fallback = [
    'Registro da reunião',
    ...Object.entries({ ...openingFields, present: 'Presentes' })
      .map(([k, v]) => (room.opening?.[k] ? v + ' — ' + room.opening[k] : ''))
      .filter(Boolean),
    'Pauta',
    ...room.topics.map((t) => '• ' + t.title + (t.state === 'later' ? ' (adiado)' : '')),
    ...(hasNotes
      ? ['Anotações para revisão', ...entries.filter(Boolean)]
      : ['Não houve anotações. Nenhuma decisão foi registrada.']),
  ].join('\n');
  const initialMessage = currentMessage(room, meeting);
  const [draft, setDraft] = useState<Draft>(
    room.draft || {
      minutes: fallback,
      message: initialMessage,
      messageProvider: initialMessage ? room.preview?.provider : undefined,
      messageFromPreview: !!initialMessage,
      tasks: [],
      events: [],
    },
  );
  const [version, setVersion] = useState(room.revision),
    [generating, generate] = useState(false),
    [dirty, changed] = useState(false);
  const outdated = version !== room.revision;
  const locked = busy || generating;
  const patch = (p: Partial<Draft>) => {
    ask(false);
    setDraft({
      ...draft,
      ...p,
      ...('message' in p ? { messageFromPreview: false, messageProvider: undefined } : {}),
      ...('minutes' in p ? { provider: undefined, fallback: undefined } : {}),
    });
    changed(true);
  };
  function refresh() {
    if (room.draft) {
      setDraft(room.draft);
      setVersion(room.revision);
      changed(false);
    }
  }
  useEffect(() => {
    if (!dirty && outdated && room.draft) refresh();
  }, [room.revision, dirty]);
  const prepare = async () => {
    if ((dirty || room.draft) && !confirm('Substituir a minuta por uma nova consolidação?')) return;
    generate(true);
    try {
      const { data, error } = await supabase.functions.invoke('meeting-review', { body: { mid, sid } });
      if (error || !data?.draft || data.revision !== version) throw Error();
      if (data.draft.message?.trim()) data.draft.message = formatMeetingMessage(data.draft.message, meeting);
      const d = await run('draft', { revision: version, draft: data.draft });
      if (d?.draft) {
        setDraft(d.draft);
        setVersion(d.revision);
        changed(false);
        toast.success('Minuta salva para revisão.');
      }
    } catch {
      toast.error('A IA não respondeu. Tente novamente em 45 segundos ou edite a ata manualmente.');
    } finally {
      generate(false);
    }
  };
  const save = async (approve: boolean) => {
    const d = await run(approve ? 'approve' : 'draft', {
      revision: version,
      draft,
    });
    if (d) {
      setVersion(d.revision);
      changed(false);
      toast.success(approve ? 'Reunião finalizada.' : 'Minuta salva.');
    }
  };
  const invalid =
    [...draft.tasks, ...draft.events].some((x) => x.approved && !x.title.trim()) ||
    draft.events.some((x) => x.approved && !x.date);
  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success('Texto copiado.');
    } catch {
      toast.error('Selecione e copie o texto manualmente.');
    }
  };
  const reopen = (
    <div className="mr-reopen">
      {!reopening ? (
        <Button
          className="w-full"
          disabled={locked || outdated}
          onClick={() => {
            ask(false);
            setReopening(true);
          }}
        >
          <RotateCcw />
          Reabrir reunião
        </Button>
      ) : (
        <>
          <strong>Voltar a escrever?</strong>
          <p>
            {done
              ? 'A ata aprovada ficará no histórico. As tarefas e os eventos já criados serão mantidos.'
              : 'A minuta, a pauta e as anotações serão mantidas.'}
          </p>
          <div className="mr-row">
            <Button variant="outline" disabled={locked} onClick={() => setReopening(false)}>
              Cancelar
            </Button>
            <Button
              disabled={locked || outdated}
              onClick={() => run('reopen', { revision: version, ...(dirty && !done ? { draft } : {}) })}
            >
              Confirmar reabertura
            </Button>
          </div>
        </>
      )}
    </div>
  );
  const origin = (draft.provider || draft.messageProvider) && (
    <p className="mr-hint">
      {draft.provider && <>Ata gerada por {draft.provider}.</>}{' '}
      {draft.provider === 'Gemini' && fallbackText(draft.fallback)}{' '}
      {draft.message && draft.messageProvider && (
        <>
          Mensagem {draft.messageFromPreview ? 'preservada da prévia de' : 'gerada por'}{' '}
          {draft.messageProvider}.
        </>
      )}
    </p>
  );
  if (done && showRevision)
    return (
      <section className="mr-panel">
        <h2>
          <Sparkles />
          Revisão final
        </h2>
        <p className="mr-hint">Conteúdo salvo na aprovação da ata.</p>
        {origin}
        <p className="whitespace-pre-wrap">{draft.minutes}</p>
        {draft.message && (
          <div>
            <h3>Mensagem para WhatsApp</h3>
            <p className="whitespace-pre-wrap">{draft.message}</p>
          </div>
        )}
        {(['tasks', 'events'] as const).map((kind) => (
          <div key={kind}>
            <h3>{kind === 'tasks' ? 'Tarefas' : 'Eventos'}</h3>
            {!draft[kind].length && <p className="mr-hint">Nenhuma proposta registrada.</p>}
            {draft[kind].map((item, i) => (
              <article key={i}>
                <strong>{item.title || 'Sem título'}</strong>
                <p className="mr-hint">
                  {item.approved ? 'Aprovado' : 'Não selecionado'}
                  {item.date && ' · ' + item.date.split('-').reverse().join('/')}
                </p>
              </article>
            ))}
          </div>
        ))}
      </section>
    );
  if (done)
    return (
      <section className="mr-panel">
        <h2>
          <BookOpen />
          Ata aprovada
        </h2>
        {reopen}
        {origin}
        <p className="whitespace-pre-wrap leading-relaxed">{draft.minutes}</p>
        <Button variant="outline" onClick={() => copy(draft.minutes)}>
          <Copy />
          Copiar ata
        </Button>
        {draft.message && (
          <details>
            <summary>Mensagem para WhatsApp</summary>
            <p className="whitespace-pre-wrap">{draft.message}</p>
            <Button variant="outline" onClick={() => copy(draft.message)}>
              <Copy />
              Copiar mensagem
            </Button>
          </details>
        )}
        {[...draft.tasks, ...draft.events]
          .filter((x) => x.approved)
          .map((x, i) => (
            <p key={i}>
              ✓ {x.title} {x.date}
            </p>
          ))}
      </section>
    );
  return (
    <section className="mr-panel">
      <h2>
        <Sparkles />
        Revisar antes de publicar
      </h2>
      {reopen}
      {origin}
      {room.resumed && room.draft && (
        <p className="mr-hint">
          Minuta anterior preservada. Revise o texto ou gere um novo relatório para incluir as novas
          anotações.
        </p>
      )}
      {hasNotes ? (
        <Button disabled={locked || outdated} className="w-full" onClick={prepare}>
          {generating
            ? 'Consolidando…'
            : room.draft
              ? 'Gerar novamente com IA'
              : 'Organizar anotações com IA'}
        </Button>
      ) : (
        <p className="mr-hint">Sem anotações. Você pode finalizar com a pauta ou escrever a ata.</p>
      )}
      <fieldset className="space-y-3 min-w-0" disabled={locked}>
        <label>
          Ata da reunião
          <Textarea rows={12} value={draft.minutes} onChange={(e) => patch({ minutes: e.target.value })} />
        </label>
        <label>
          Mensagem para WhatsApp
          <Textarea rows={4} value={draft.message} onChange={(e) => patch({ message: e.target.value })} />
        </label>
        <p className="mr-hint">
          Somente os itens marcados serão criados para esta diretoria na aprovação. Eventos serão de dia
          inteiro. Nenhuma mensagem será enviada.
        </p>
        {(['tasks', 'events'] as const).map((kind) => (
          <div key={kind}>
            <h3>{kind === 'tasks' ? 'Tarefas' : 'Eventos'}</h3>
            {draft[kind].map((item, i) => {
              const update = (part: Partial<typeof item>) =>
                patch({
                  [kind]: draft[kind].map((x, j) => (i === j ? { ...x, ...part } : x)),
                });
              return (
                <article className="space-y-2" key={i}>
                  <label className="mr-choice">
                    <input
                      type="checkbox"
                      checked={item.approved}
                      onChange={(e) => update({ approved: e.target.checked })}
                    />
                    Criar {kind === 'tasks' ? 'tarefa' : 'evento'} {i + 1}
                  </label>
                  <Input
                    aria-label="Título"
                    value={item.title}
                    onChange={(e) => update({ title: e.target.value })}
                  />
                  <label>
                    {kind === 'tasks' ? 'Prazo opcional' : 'Data do evento'}
                    <Input type="date" value={item.date} onChange={(e) => update({ date: e.target.value })} />
                  </label>
                  {kind === 'tasks' && (
                    <select
                      className="w-full min-h-11 rounded-lg border bg-background"
                      aria-label="Responsável"
                      value={item.assignee || ''}
                      onChange={(e) => update({ assignee: e.target.value })}
                    >
                      <option value="">Sem responsável</option>
                      {people.map((p) => (
                        <option key={p.user_id} value={p.user_id}>
                          {p.full_name}
                        </option>
                      ))}
                    </select>
                  )}
                </article>
              );
            })}
            <Button
              variant="ghost"
              onClick={() =>
                patch({
                  [kind]: [...draft[kind], { approved: false, date: '', title: '' }],
                })
              }
            >
              <Plus />
              Adicionar {kind === 'tasks' ? 'tarefa' : 'evento'}
            </Button>
          </div>
        ))}
      </fieldset>
      {invalid && <p role="alert">Preencha os títulos e as datas dos eventos selecionados.</p>}
      {outdated && (
        <Button variant="outline" onClick={refresh}>
          Carregar minuta atualizada
        </Button>
      )}
      <Button variant="outline" disabled={outdated || locked} onClick={() => save(false)}>
        {dirty ? 'Salvar alterações' : 'Salvar minuta'}
      </Button>
      <Button
        disabled={locked || invalid || outdated || !draft.minutes.trim()}
        className="w-full"
        onClick={() => {
          setReopening(false);
          ask(true);
        }}
      >
        Aprovar e finalizar
      </Button>
      {approving && (
        <div role="alert" className="space-y-2 rounded-xl bg-muted p-3">
          <p>
            A ata será finalizada com {draft.tasks.filter((x) => x.approved).length} tarefa(s) e{' '}
            {draft.events.filter((x) => x.approved).length} evento(s). Confirma?
          </p>
          <div className="mr-row">
            <Button variant="outline" onClick={() => ask(false)}>
              Cancelar
            </Button>
            <Button
              disabled={locked || invalid || outdated || !draft.minutes.trim()}
              onClick={() => save(true)}
            >
              Confirmar aprovação
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
