import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transform } from 'esbuild';
const code = (
  await transform(
    readFileSync('supabase/functions/meeting-summary/index.ts', 'utf8').replace(
      /^import .*meeting-guidance.*$/m,
      () =>
        readFileSync('supabase/functions/_shared/meeting-guidance.ts', 'utf8').replace(
          'export function',
          'function',
        ),
    ),
    { loader: 'ts', format: 'esm' },
  )
).code.replace(/^import .*;$/gm, '');
function fixture(source) {
  let handler, request;
  const calls = [];
  const db = {
    rpc: async (name, args) => {
      calls.push([name, args]);
      return { data: args.answer ? { preview: { message: args.answer } } : source };
    },
  };
  new Function('Deno', 'createClient', 'fetch', code)(
    { serve: (f) => (handler = f), env: { get: () => 'fixture' } },
    () => db,
    async (_, opts) => {
      request = JSON.parse(opts.body);
      return Response.json({ choices: [{ message: { content: 'Resumo de teste' } }] });
    },
  );
  return {
    calls,
    request: () => request,
    invoke: (auth = true) =>
      handler(
        new Request('http://localhost', {
          method: 'POST',
          headers: auth ? { Authorization: 'Bearer test' } : {},
          body: JSON.stringify({ mid: 'm', sid: 's', notes: 'entrada externa' }),
        }),
      ),
  };
}
test('Prévia envia só anotações salvas e não cria ata, evento ou tarefa', async () => {
  const f = fixture({ entries: ['Primeiro', 'Segundo'], revision: 5, topics: ['Proposta'] });
  const response = await f.invoke();
  assert.equal(response.status, 200);
  assert.deepEqual(JSON.parse(f.request().messages[1].content).entries, ['Primeiro', 'Segundo']);
  assert.deepEqual(f.calls, [
    ['meeting_preview', { mid: 'm', sid: 's' }],
    ['meeting_preview', { mid: 'm', sid: 's', source_revision: 5, answer: 'Resumo de teste' }],
  ]);
});
test('Sem acesso ou sem mudanças não há chamada ao modelo', async () => {
  for (const source of [null, { empty: true }, { retry: 22 }, { preview: { message: 'Salvo' } }]) {
    const f = fixture(source);
    assert.equal((await f.invoke(false)).status, 401);
    assert.equal((await f.invoke()).status, source ? 200 : 403);
    assert.equal(f.request(), undefined);
  }
});
test('Separa orientações por bloco e preserva detalhes da reunião', async () => {
  const f = fixture({
    entries: [
      'Encontro (sábado às 15h). (Destaque a data)',
      '(IA: Sem nomes (inclusive convidados).)',
      'Carona (resuma em',
    ],
    revision: 4,
  });
  assert.equal((await f.invoke()).status, 200);
  assert.deepEqual(JSON.parse(f.request().messages[1].content), {
    entries: ['Encontro (sábado às 15h).', '', 'Carona'],
    guidance: [
      { block: 0, text: 'Destaque a data' },
      { block: 1, text: 'Sem nomes (inclusive convidados).' },
    ],
  });
});
test('Apenas comandos não geram resumo', async () => {
  const f = fixture({ entries: ['(resuma em duas linhas)'] });
  assert.equal((await (await f.invoke()).json()).instructionsOnly, true);
  assert.equal(f.request(), undefined);
});
