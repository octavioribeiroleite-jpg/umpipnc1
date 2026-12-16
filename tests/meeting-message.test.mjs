import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

test('Prévia da reunião preserva os asteriscos do texto copiado, inclusive em resumos antigos', async () => {
  const { outputFiles } = await build({
    entryPoints: ['src/components/reunioes/MeetingMessage.tsx'],
    bundle: true,
    write: false,
    format: 'esm',
    jsx: 'automatic',
  });
  const { formatMeetingMessage, MeetingMessage } = await import(
    'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
  );
  const message = formatMeetingMessage('Resumo da reunião\n\n**Encontro** com *todos*.', {
    title: 'Teste',
    date: '2026-12-16T19:00:00',
  });
  assert.equal(message, '*Resumo – Teste*\n📅 16 de dezembro de 2026\n🕒 19:00\n\n*Encontro* com *todos*.');
  const html = renderToStaticMarkup(createElement(MeetingMessage, { message }));
  assert.match(html, /<strong>\*Encontro\*<\/strong>/);
  assert.equal(html.replace(/<[^>]+>/g, ''), message);
});
