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

test('files-open opens a file outside on a double-click, and keeps folders and its own assets', () => {
  const out = patchFiles(FILES)
  assert.match(out, /entry\.dir \? e\.click_count === 1 && this\.toggle\(path, cx\) : clickFile\(this, path, e, cx\)/)
  assert.match(out, /mods\/files-open\/chevron-down\.svg/)
  assert.ok(out.indexOf('function openExternally') > out.indexOf('import { spaces, exec, window } from "herdr";'))
})

test('a double-click opens a file outside here, a click previews it on another machine', () => {
  const out = patchFiles(FILES)
  const body = out.slice(out.indexOf('function clickFile'), out.indexOf('\n}\n', out.indexOf('function clickFile')) + 2)
  const calls = []
  const clickFile = new Function('openExternally', `${body}; return clickFile`)((_view, path) => calls.push(['open', path]))
  const view = on => ({ on, show: path => calls.push(['show', path]) })
  clickFile(view(null), 'a', { click_count: 1 })
  clickFile(view(null), 'a', { click_count: 2 })
  clickFile(view('box'), 'b', { click_count: 1 })
  clickFile(view('box'), 'b', { click_count: 2 })
  assert.deepEqual(calls, [['open', 'a'], ['show', 'b']])
})

test('changes-open shows the diff on a click and opens git difftool on a double-click', () => {
  const out = patchChanges(CHANGES)
  assert.match(out, /on_click\(\(e, cx\) => e\.click_count === 2 \? openDifftool\(this, f, cx\) : e\.click_count === 1 && this\.pick\(f\.path, cx\)\)/)
  assert.match(out, /function runDifftool/)
  assert.doesNotMatch(out, /^export /m)
  assert.match(out, /"difftool", "--no-prompt"/)
})

test('changes-open diffs files of its own, an empty one for a missing side', async () => {
  const out = patchChanges(CHANGES)
  const body = out.slice(out.indexOf('async function difftoolArgs'), out.indexOf('/** Runs git difftool'))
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

test('a right-click on a file or a change opens the menu', () => {
  assert.match(patchFiles(FILES), /on_mouse_down\("right", \(_e, cx\) => \{ cx\.stop_propagation\(\); openFileMenu\(this\.root, path, this\.on, false\); \}\)/)
  assert.match(patchChanges(CHANGES), /openFileMenu\(this\.root, f\.path, this\.on, f\.status === "D", \{ path: f\.path, status: f\.status/)
})

test('the menu gets the absolute path, the path from the space folder, the name and the editor', async () => {
  const out = patchChanges(CHANGES)
  const body = out.slice(out.indexOf('function openFileMenu'), out.indexOf('\n}\n', out.indexOf('function openFileMenu')) + 2)
  const opened = []
  const make = (folder, editor) => new Function('menuSpaces', 'menuOverlay', 'menuExec', `${body}; return openFileMenu`)(
    () => [{ active: true, folder }], spec => opened.push(spec),
    async () => editor ? { code: 0, stdout: `${editor}\n`, stderr: '' } : { code: 1, stdout: '', stderr: '' })
  const settle = () => new Promise(done => setTimeout(done, 0))
  make('/repo/app')('/repo/', 'app/src/a.ts', null, false)
  await settle()
  assert.deepEqual(opened.at(-1).props, { path: '/repo/app/src/a.ts', relative: 'src/a.ts', name: 'a.ts', on: null, gone: false, editor: null, root: '/repo/', change: null })
  assert.equal(opened.at(-1).mod, 'external-open-menu')
  make('/repo', 'code --reuse-window')('/repo', 'b.txt', null, false)
  await settle()
  assert.equal(opened.at(-1).props.editor, 'code --reuse-window')
  assert.ok(opened.at(-1).height > opened[0].height)
  make('/elsewhere', 'code')('/repo', 'b.txt', 'box', true)
  await settle()
  assert.deepEqual(opened.at(-1).props, { path: '/repo/b.txt', relative: 'b.txt', name: 'b.txt', on: 'box', gone: true, editor: null, root: '/repo', change: null })
  assert.ok(opened.at(-1).height < opened[0].height)
  const change = { path: 'gone.txt', status: 'D', fresh: false, hasHead: true }
  make('/repo')('/repo', 'gone.txt', null, true, change)
  await settle()
  assert.deepEqual(opened.at(-1).props.change, change)
  assert.equal(opened.at(-1).height, (1 + 3) * 31 + 9 + 10)
})
