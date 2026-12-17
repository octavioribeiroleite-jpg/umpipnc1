import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transform } from 'esbuild';
const code = (
  await transform(
    readFileSync('supabase/functions/meeting-review/index.ts', 'utf8')
      .replace(/^import .*meeting-checks.*$/m, () =>
        readFileSync('supabase/functions/_shared/meeting-checks.ts', 'utf8').replace(/^export /gm, ''),
      )
      .replace(/^import .*meeting-model.*$/m, () =>
        readFileSync('supabase/functions/_shared/meeting-model.ts', 'utf8').replace(/^export /gm, ''),
      )
      .replace(/^import .*meeting-guidance.*$/m, () =>
        readFileSync('supabase/functions/_shared/meeting-guidance.ts', 'utf8').replace(/^export /gm, ''),
      ),
    { loader: 'ts', format: 'esm' },
  )
).code.replace(/^import .*;$/gm, '');
function fixture(data) {
  let handler, request;
  const db = {
    rpc: async (rpc, args) => {
      assert.equal(rpc, 'meeting_room');
      assert.deepEqual(args, { op: 'ai', mid: 'm', sid: 's' });
      return { data };
    },
  };
  const fetch = async (url, opts) => {
    request = JSON.parse(opts.body);
    return Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({
              minutes: 'Ata',
              message: 'Resumo novo',
              tasks: [{ title: 'Tarefa', approved: true }],
              events: [{ title: 'Evento', date: 'inválida' }],
            }),
          },
        },
      ],
    });
  };
  new Function('Deno', 'createClient', 'fetch', code)(
    { serve: (f) => (handler = f), env: { get: () => 'fake' } },
    () => db,
    fetch,
  );
  return {
    invoke: (auth = true) =>
      handler(
        new Request('http://localhost', {
          method: 'POST',
          headers: auth ? { Authorization: 'Bearer fixture' } : {},
          body: JSON.stringify({ mid: 'm', sid: 's', notes: 'não enviar' }),
        }),
      ),
    prompt: () => request?.messages[1].content,
  };
}
test('revisão usa só registros autorizados, inclusive blocos incompletos, sem aprovar propostas', async () => {
  const f = fixture({
    revision: 2,
    notes: {
      a: { body: 'primeiro', finished: false },
      b: { body: 'segundo', name: 'autor' },
      c: { body: ' ' },
    },
  });
  const r = await f.invoke();
  assert.equal(r.status, 200);
  assert.deepEqual(JSON.parse(f.prompt()).entries, ['primeiro', 'segundo']);
  assert.doesNotMatch(f.prompt(), /autor|não enviar/);
  const result = await r.json();
  assert.equal(result.revision, 2);
  assert.equal(result.draft.tasks[0].approved, false);
  assert.equal(result.draft.events[0].date, '');
});
test('sem acesso ou anotações, a IA não recebe dados', async () => {
  const f = fixture(null);
  assert.equal((await f.invoke(false)).status, 401);
  assert.equal((await f.invoke()).status, 409);
  assert.equal(f.prompt(), undefined);
  const empty = fixture({ notes: {} });
  assert.equal((await empty.invoke()).status, 422);
  assert.equal(empty.prompt(), undefined);
});
test('Revisão distingue instruções de fatos', async () => {
  const f = fixture({ notes: { a: { body: 'Reunião (em janeiro). (não cite nomes)' } } });
  await f.invoke();
  const { entries, guidance } = JSON.parse(f.prompt());
  assert.deepEqual(entries, ['Reunião (em janeiro).']);
  assert.deepEqual(guidance, [{ block: 0, text: 'não cite nomes', context: 'Reunião (em janeiro).' }]);
});
test('Revisão preserva a prévia atual e identifica ambos os provedores', async () => {
  const preview = {
    format: 4,
    versions: { a: 3 },
    message: '*Encontro* com opções de datas',
    provider: 'Gemini',
  };
  const result = await (
    await fixture({ notes: { a: { version: 3, body: 'Encontro' } }, preview }).invoke()
  ).json();
  assert.equal(result.draft.message, preview.message);
  assert.equal(result.draft.messageProvider, 'Gemini');
  assert.equal(result.draft.provider, 'OpenAI');
  assert.equal(result.draft.messageFromPreview, true);
  for (const notes of [
    { a: { version: 4, body: 'Mudou' } },
    { a: { version: 3, body: 'Encontro' }, b: { version: 1, body: 'Outro bloco' } },
  ]) {
    const changed = await (await fixture({ notes, preview }).invoke()).json();
    assert.equal(changed.draft.message, 'Resumo novo');
    assert.equal(changed.draft.messageFromPreview, false);
  }
});
