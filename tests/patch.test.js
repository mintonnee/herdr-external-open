import assert from 'node:assert/strict'
import { test } from 'node:test'

import { patchChanges, patchFiles, patchLayout } from '../scripts/patch.mjs'

const FILES = `import { View, div, svg } from "gpui-kit";
import { spaces, exec, window } from "herdr";

const x = svg(\`mods/files/chevron-down.svg\`);
      .on_click((_e, cx) => entry.dir ? this.toggle(path, cx) : this.show(path, cx))
`

const CHANGES = `import { View, div } from "gpui-kit";
import { spaces, exec } from "herdr";
        return h_flex().on_click((_e, cx) => this.pick(f.path, cx))
`

test('files-open opens a file outside, and keeps folders and its own assets', () => {
  const out = patchFiles(FILES)
  assert.match(out, /entry\.dir \? this\.toggle\(path, cx\) : openExternally\(this, path, cx\)/)
  assert.match(out, /mods\/files-open\/chevron-down\.svg/)
  assert.ok(out.indexOf('function openExternally') > out.indexOf('import { spaces, exec, window } from "herdr";'))
})

test('changes-open shows the diff in the panel and in git difftool', () => {
  const out = patchChanges(CHANGES)
  assert.match(out, /on_click\(\(_e, cx\) => openDifftool\(this, f, cx\)\)/)
  assert.match(out, /"difftool", "--no-prompt"/)
})

test('changes-open diffs files of its own, an empty one for a missing side', async () => {
  const out = patchChanges(CHANGES)
  const body = out.slice(out.indexOf('async function difftoolArgs'), out.indexOf('function openDifftool'))
  const calls = []
  const exec = async (command, args) => {
    calls.push(args.slice(-2))
    return { code: 0, stdout: '/tmp/x\n', stderr: '' }
  }
  const difftoolArgs = new Function('difftoolExec', `${body}; return difftoolArgs`)(exec)
  const base = ['difftool', '--no-prompt', '--no-index', '--']
  assert.deepEqual(await difftoolArgs({ path: 'a/b.txt', status: 'M' }, true, '/r', null),
    [...base, '/tmp/x/b/b.txt', 'a/b.txt'])
  assert.deepEqual(calls.at(-1), ['HEAD:a/b.txt', '/tmp/x/b/b.txt'])
  assert.deepEqual(await difftoolArgs({ path: 'a/new.txt', status: 'A', fresh: true }, true, '/r', null),
    [...base, '/tmp/x/a/new.txt', 'a/new.txt'])
  assert.deepEqual(await difftoolArgs({ path: 'gone.txt', status: 'D' }, true, '/r', null),
    [...base, '/tmp/x/b/gone.txt', '/tmp/x/a/gone.txt'])
  await difftoolArgs({ path: 'first.txt', status: 'M' }, false, '/r', null)
  assert.deepEqual(calls.at(-1), [':first.txt', '/tmp/x/b/first.txt'])
  assert.deepEqual((await difftoolArgs({ path: 'c.txt', status: 'M' }, true, '/r', 'vscode-herdr')).slice(0, 4),
    ['difftool', '--no-prompt', '--tool', 'vscode-herdr'])
})

test("a changed Herdr mod is refused rather than patched wrong", () => {
  assert.throws(() => patchFiles('import { x } from "herdr";\n'), /files mod changed/)
  assert.throws(() => patchChanges(CHANGES + CHANGES), /changes mod changed/)
})

const layout = () => ({
  id: 'root', type: 'row',
  children: [{ id: 'panel-body', type: 'stack', children: [
    { id: 'files', type: 'block', content: { mod: 'files' } },
    { id: 'changes', type: 'block', content: { mod: 'changes' } },
    { id: 'timeline', type: 'block', content: { mod: 'agent-timeline' } },
  ] }],
})

test('the panel pages keep their ids and switch to the clones, and back', () => {
  const out = patchLayout(layout())
  assert.deepEqual(out.children[0].children.map(c => [c.id, c.content.mod]),
    [['files', 'files-open'], ['changes', 'changes-open'], ['timeline', 'agent-timeline']])
  assert.deepEqual(patchLayout(out), out)
  assert.deepEqual(patchLayout(out, true), layout())
})

test('a layout without the right panel is refused', () => {
  assert.throws(() => patchLayout({ id: 'root', children: [] }), /no panel-body/)
})
