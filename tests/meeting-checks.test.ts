import test from 'node:test';
import assert from 'node:assert/strict';
import { meetingChecks, checkMeetingText } from '../supabase/functions/_shared/meeting-checks.ts';

test('Calcula recorrência, mantém alternativas e corrige dia da semana', () => {
  const checks = meetingChecks(
    'Conselho 2027',
    'Todo terceiro domingo do mês, liste as datas dos 1 trimestre.\nOficina: 20 de março. Plano B dia 13, plano C dia 19.',
  );
  const output = checkMeetingText('20 de março (sexta-feira). Sexta-feira, 13/03/2027.', checks);
  assert.match(output, /20 de março \(sábado\)/);
  assert.match(output, /sábado, 13\/03\/2027/);
  assert.match(output, /17\/01\/2027, 21\/02\/2027, 21\/03\/2027/);
  assert.match(
    output,
    /Plano A — 20\/03\/2027 \(sábado\).*Plano B — 13\/03\/2027 \(sábado\).*Plano C — 19\/03\/2027 \(sexta-feira\)/,
  );
  assert.equal(checkMeetingText(output, checks), output);
});
test('Sem ano inequívoco não gera datas nem extrapola uma recorrência', () => {
  assert.deepEqual(meetingChecks('Conselho', 'Primeiro sábado do segundo trimestre').recurrenceDates, []);
  assert.deepEqual(meetingChecks('2026 e 2027', 'Primeiro sábado do segundo trimestre').recurrenceDates, []);
  assert.deepEqual(meetingChecks('2027', 'Segundo sábado do quarto trimestre').recurrenceDates, [
    '2º sábado do mês — 09/10/2027, 13/11/2027, 11/12/2027',
  ]);
});
test('Adiado não vira proposta de execução', () => {
  const checks = meetingChecks('Teste', 'Deixar a feira do livro para a próxima reunião.');
  const output = checkMeetingText('Vamos realizar a feira do livro. A oficina continua.', checks);
  assert.doesNotMatch(output, /Vamos realizar/);
  assert.match(output, /próxima reunião/);
  assert.match(output, /oficina continua/);
});
