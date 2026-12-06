import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('birthday writes verify the EBD admin session and affected row', () => {
  const hook = read('src/hooks/useBirthdays.ts');

  assert.match(hook, /rpc\('ebd_is_admin'/);
  assert.match(hook, /scope\.startsWith\('ebd-admin'\)/);
  assert.match(hook, /update\(data\).*select\('id'\)\.maybeSingle\(\)/s);
  assert.match(hook, /delete\(\).*select\('id'\)\.maybeSingle\(\)/s);
  assert.match(hook, /if \(!updated\) throw new Error/);
  assert.match(hook, /if \(!deleted\) throw new Error/);
});

test('Secretaria reopens PIN confirmation on an expired birthday session', () => {
  const page = read('src/pages/Secretaria.tsx');

  assert.match(page, /isBirthdaySessionExpiredError\(error\)/);
  assert.match(page, /onSessionExpired=\{\(\) => setAiReauthOpen\(true\)\}/);
  assert.match(page, /event\.preventDefault\(\); handleDelete\(\);/);
});

test('the principal birthday inbox is mounted only for management and stays outside the EBD session', () => {
  assert.match(read('src/pages/Aniversariantes.tsx'), /canManage\s*&&\s*<BirthdayNotifications\s*\/>/);
  const secretaria = read('src/pages/Secretaria.tsx');
  assert.doesNotMatch(secretaria, /\bBirthdayNotifications\b/);
  assert.match(secretaria, /<WeekAnnouncementCard\b/);
});

test('the inbox distinguishes loading, failed reads, and a confirmed empty list', () => {
  const runtimeRequire = createRequire(import.meta.url);
  const { outputText } = ts.transpileModule(read('src/components/aniversariantes/BirthdayNotifications.tsx'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  });
  let state = { notifications: [], unreadCount: 0, isLoading: true, isError: false };
  const stubs = {
    '@/hooks/useBirthdayNotifications': { useBirthdayNotifications: () => state },
    '@/components/ui/query-error-state': { QueryErrorState: ({ message }) => message },
    '@/components/ui/badge': { Badge: 'span' },
    '@/components/ui/button': { Button: 'button' },
  };
  const exports = {};
  runInNewContext(outputText, { exports, require: id => stubs[id] ?? runtimeRequire(id) });
  const render = () => renderToStaticMarkup(exports.BirthdayNotifications());
  assert.match(render(), /Carregando notificações/);
  state = { ...state, isLoading: false, isError: true };
  assert.match(render(), /Não foi possível carregar as notificações/);
  assert.doesNotMatch(render(), /Nenhuma notificação/);
  state = { ...state, isError: false };
  assert.match(render(), /Nenhuma notificação/);
});
