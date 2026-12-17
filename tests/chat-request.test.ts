import test from 'node:test';
import assert from 'node:assert/strict';
import { chatRequest } from '../src/components/reunioes/chat-request.ts';

test('Pedido para o chat inclui fatos e orientações locais de cada bloco', () => {
  const text = chatRequest('Reunião fictícia', '2027-01-16T18:00:00Z', [
    'Conselho (IA: criar seção separada)',
    'Encontro (na praça) (destaque a data)',
  ]);
  assert.match(text, /16 de janeiro de 2027.*15:00/);
  assert.match(text, /Bloco 1 — trecho “Conselho” — criar seção separada/);
  assert.match(text, /Bloco 2 — trecho “Encontro \(na praça\)” — destaque a data/);
  assert.doesNotMatch(text, /\(IA:/);
});
