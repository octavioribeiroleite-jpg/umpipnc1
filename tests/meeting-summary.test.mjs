import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transform } from 'esbuild';
const code = (
  await transform(
    readFileSync('supabase/functions/meeting-summary/index.ts', 'utf8')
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
function fixture(source, failure = 0, codeName = '') {
  const urls = [];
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
    async (url, opts) => {
      urls.push(url);
      if (failure && urls.length === 1)
        return Response.json({ error: { code: codeName } }, { status: failure });
      request = JSON.parse(opts.body);
      return Response.json({ choices: [{ message: { content: 'Resumo de teste' } }] });
    },
  );
  return {
    calls,
    urls,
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
    [
      'meeting_preview',
      {
        mid: 'm',
        sid: 's',
        source_revision: 5,
        answer: JSON.stringify({ provider: 'OpenAI', message: 'Resumo de teste' }),
      },
    ],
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
      { block: 0, text: 'Destaque a data', context: 'Encontro (sábado às 15h).' },
      { block: 1, text: 'Sem nomes (inclusive convidados).' },
    ],
  });
});
test('Apenas comandos não geram resumo', async () => {
  const f = fixture({ entries: ['(resuma em duas linhas)'] });
  assert.equal((await (await f.invoke()).json()).instructionsOnly, true);
  assert.equal(f.request(), undefined);
});
test('Planejamento usa data local e calendário do ano da gestão sem importar a pauta', async () => {
  const f = fixture({
    entries: ['Oração todo terceiro domingo (calcule o primeiro trimestre).'],
    title: 'Gestão 2027',
    date: '2026-12-17T01:00:00Z',
    topics: ['ignorar'],
    revision: 8,
  });
  assert.equal((await f.invoke()).status, 200);
  const [system, user] = f.request().messages;
  const data = JSON.parse(user.content);
  assert.equal(data.localDate, '2026-12-16');
  assert.equal(data.title, 'Gestão 2027');
  assert.equal(data.topics, undefined);
  assert.deepEqual(Object.keys(data.calendar), ['domingo']);
  assert.deepEqual(
    ['01', '02', '03'].map((m) => data.calendar.domingo['2027-' + m][2]),
    [17, 21, 21],
  );
  assert.equal(data.guidance[0].text, 'calcule o primeiro trimestre');
  for (const section of [
    'Próximos passos',
    'Sugestões',
    'Direcionamento',
    'contexto da passagem',
    'Santa Ceia',
  ])
    assert.ok(system.content.includes(section));
});
test('Cada orientação no mesmo bloco conserva o trecho a que se refere', async () => {
  const f = fixture({
    entries: [
      'Estudo dia 10 (colocar o dia da semana)\nCONSELHO (colocar tópico importante, deixar tópido separado!)\nCafé às 16h (estudar essa hipótese).',
    ],
    revision: 8,
  });
  await f.invoke();
  const [system, user] = f.request().messages;
  assert.deepEqual(
    JSON.parse(user.content).guidance.map((g) => g.context),
    ['Estudo dia 10', 'CONSELHO', 'Café às 16h'],
  );
  assert.match(system.content, /seção própria/);
  assert.match(system.content, /apenas como adiado/);
});
test('Prévia usa OpenAI e separa ajustes dos fatos, inclusive pedidos livres', async () => {
  const f = fixture({
    entries: ['Encontro em maio.\nIA: Prefiro um título próprio para esse encontro.\nChat, mantenha o mês.'],
    revision: 9,
  });
  await f.invoke();
  assert.deepEqual(f.urls, ['https://api.openai.com/v1/chat/completions']);
  assert.equal(f.request().store, false);
  const [, record, requests] = f.request().messages;
  assert.deepEqual(JSON.parse(record.content).entries, ['Encontro em maio.']);
  assert.match(requests.content, /título próprio/);
  assert.match(requests.content, /mantenha o mês/);
});
test('Sem cota da OpenAI, preserva instruções e identifica o Gemini', async () => {
  const f = fixture({ entries: ['Tema (destaque o tema)'], revision: 9 }, 429);
  await f.invoke();
  assert.equal(f.urls.length, 2);
  assert.match(f.urls[1], /generativelanguage.googleapis.com/);
  assert.match(f.request().messages[2].content, /destaque o tema/);
  assert.equal(JSON.parse(f.calls[1][1].answer).provider, 'Gemini');
});
test('Prévia informa motivo da troca sem enviar detalhes da chave', async () => {
  for (const [status, reason] of [
    [401, 'invalid_key'],
    [403, 'access'],
    [429, 'rate_limit'],
    [503, 'service'],
  ]) {
    const f = fixture({ entries: ['Anotação'], revision: 8 }, status);
    await f.invoke();
    assert.equal(JSON.parse(f.calls[1][1].answer).fallback, reason);
  }
});
test('Tenta a versão estável da OpenAI se o modelo fixado não existir', async () => {
  const f = fixture({ entries: ['Tema'], revision: 1 }, 404);
  await f.invoke();
  assert.equal(f.request().model, 'gpt-4.1-mini');
  assert.equal(JSON.parse(f.calls[1][1].answer).provider, 'OpenAI');
});
test('Distingue falta de saldo de limitação temporária e não expõe o erro bruto', async () => {
  const f = fixture({ entries: ['Teste'], revision: 1 }, 429, 'insufficient_quota');
  await f.invoke();
  assert.equal(JSON.parse(f.calls[1][1].answer).fallback, 'quota');
});
