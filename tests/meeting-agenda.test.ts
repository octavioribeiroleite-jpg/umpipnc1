import test from 'node:test';
import assert from 'node:assert/strict';
import { groupAgenda } from '../src/components/reunioes/agenda.ts';
import type { Topic } from '../src/components/reunioes/room.ts';

test('A pauta mantém a ordem e a numeração ao discutir, adiar e retomar', () => {
  const topics: Topic[] = ['Primeiro', 'Segundo', 'Terceiro'].map((title) => ({
    id: title,
    title,
    detail: 'Contexto',
    state: 'open',
  }));
  topics[0].state = 'discussed';
  topics[1].state = 'later';
  const groups = groupAgenda(topics);
  assert.deepEqual(
    groups.open.map((t) => t.number),
    [3],
  );
  assert.deepEqual(groups.discussed, [{ topic: topics[0], number: 1 }]);
  assert.deepEqual(groups.later, [{ topic: topics[1], number: 2 }]);
  topics[2].state = 'discussed';
  assert.equal(groupAgenda(topics).open.length, 0);
  topics[0].state = 'open';
  topics[2].state = 'open';
  assert.deepEqual(
    groupAgenda(topics).open.map((t) => t.number),
    [1, 3],
  );
  assert.deepEqual(groupAgenda([]), { open: [], discussed: [], later: [] });
});
