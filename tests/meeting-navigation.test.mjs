import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import React from 'react';
import { act, create } from 'react-test-renderer';
import { build } from 'esbuild';

const bundled = await build({
  entryPoints: ['src/components/reunioes/MeetingRoom.tsx'],
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
  jsx: 'automatic',
  external: ['react', 'react-dom', 'sonner', 'lucide-react'],
  alias: { '@': path.resolve('src') },
  loader: { '.css': 'empty' },
  plugins: [
    {
      name: 'isolated-room',
      setup(b) {
        b.onResolve({ filter: /integrations\/supabase\/client$/ }, () => ({
          path: 'client',
          namespace: 'fixture',
        }));
        b.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
          contents: 'export const supabase = fakeDb',
        }));
      },
    },
  ],
});
const calls = [];
const fakeDb = {
  rpc: (_, params) => {
    calls.push(params.op);
    throw Error('Unexpected command');
  },
  from: () => {
    const q = { select: () => q, eq: () => q, order: async () => ({ data: [] }) };
    return q;
  },
};
const mod = { exports: {} };
new Function('require', 'module', 'fakeDb', bundled.outputFiles[0].text)(
  createRequire(import.meta.url),
  mod,
  fakeDb,
);
const { MeetingRoom } = mod.exports;
const meeting = { id: 'fixture', title: 'Teste', date: '2026-12-16T22:00:00Z' };
for (const phase of ['review', 'done']) {
  test('Consulta sem mudar a reunião ou perder anotações — ' + phase, async (t) => {
    globalThis.window = new EventTarget();
    let tree;
    t.after(() => {
      act(() => tree?.unmount());
      delete globalThis.window;
    });
    const initial = {
      phase,
      revision: 5,
      opening: { goal: 'Objetivo registrado' },
      topics: [],
      notes: { a: { body: 'Texto salvo' } },
      draft: {
        minutes: 'Ata aprovada',
        message: '',
        tasks: [{ title: 'Proposta', approved: false }],
        events: [],
      },
    };
    await act(async () => {
      tree = create(React.createElement(MeetingRoom, { initial, meeting, sid: 'a', uid: 'a' }));
    });
    const steps = () => tree.root.findByProps({ className: 'mr-steps' }).findAllByType('button');
    const visit = (i) => act(() => steps()[i].props.onClick());
    const visible = () =>
      tree.root
        .findAll(
          (n) =>
            typeof n.type === 'string' &&
            n.children.some((c) => typeof c === 'string') &&
            (() => {
              for (let p = n; p; p = p.parent) if (p.props.hidden) return false;
              return true;
            })(),
        )
        .flatMap((n) => n.children.filter((c) => typeof c === 'string'))
        .join(' ');
    assert.equal(steps()[3].props.disabled, phase === 'review');
    const minutes = () => tree.root.findAllByType('textarea')[0];
    if (phase === 'review')
      act(() => minutes().props.onChange({ target: { value: 'Minuta ainda não salva' } }));
    visit(0);
    assert.match(visible(), /Objetivo registrado/);
    visit(1);
    assert.match(visible(), /Texto salvo/);
    visit(2);
    if (phase === 'review') assert.equal(minutes().props.value, 'Minuta ainda não salva');
    else {
      assert.match(visible(), /Proposta/);
      visit(3);
      assert.match(visible(), /Ata aprovada/);
    }
    const click = (name) =>
      act(() =>
        tree.root
          .findAllByType('button')
          .find((button) => button.children.includes(name))
          .props.onClick(),
      );
    click('Reabrir reunião');
    assert.match(visible(), /Confirmar reabertura/);
    click('Cancelar');
    assert.doesNotMatch(visible(), /Confirmar reabertura/);
    assert.deepEqual(calls, []);
  });
}
