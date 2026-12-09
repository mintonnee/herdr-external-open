// Derives `files-open` and `changes-open` from the Files and Changes mods
// Herdr ships, changing what a click on a file does:
//   files-open    a double-click opens the file in the app the system gives
//                 it (`open`, `xdg-open`, `start`), in place of the panel's
//                 preview
//   changes-open  a click shows the diff in the panel; a double-click opens
//                 it in `git difftool` too
// and adding a right-click menu (the external-open-menu mod) to both.
// On a space of another machine both keep Herdr's own behaviour. Herdr's mods
// are read-only (replaced on every start), so these are clones, made again
// from Herdr's current code on every sync. Each patch names the exact code it
// replaces and refuses to run when Herdr's code no longer has it.

import { readFileSync } from 'node:fs'

export const FILES = 'files-open'
export const CHANGES = 'changes-open'
export const MENU = 'external-open-menu'
const MARK = '// herdr-external-open:'

function replaceOnce(source, anchor, replacement, mod) {
  const at = source.indexOf(anchor)
  if (at < 0 || source.indexOf(anchor, at + 1) >= 0) {
    throw new Error(`Herdr's ${mod} mod changed: the code this patches is not in it once (${anchor.slice(0, 50)}…)`)
  }
  return source.slice(0, at) + replacement + source.slice(at + anchor.length)
}

/** After the module's last top-level import. */
function addHelper(source, helper, mod) {
  const imports = [...source.matchAll(/^import .*;$/gm)]
  const last = imports.at(-1)
  if (!last) throw new Error(`Herdr's ${mod} mod changed: it has no imports`)
  const end = last.index + last[0].length
  return `${source.slice(0, end)}\n${helper}${source.slice(end)}`
}

// Opens the menu: the paths it offers are worked out here, where the panel's
// root is known. The relative path is from the space's folder, else (a file
// outside it) from the panel's root.
const menuHelper = (alias) => `import { openOverlay as ${alias}Overlay, spaces as ${alias}Spaces, exec as ${alias}Exec } from "herdr";

${MARK} a right-click opens the external-open-menu mod. git config
// \`herdr.editor\` (read in the panel's folder, so a repo can set its own)
// adds Open in editor, for this machine's files; a Changes row (change: its
// path, status and fresh, and whether the repo has a HEAD) adds Open in difftool.
function openFileMenu(root, path, on, gone, change = null) {
  if (!root) return;
  const abs = \`\${root.replace(/\\/+$/, "")}/\${path}\`;
  const folder = (${alias}Spaces().find((s) => s.active)?.folder ?? "").replace(/\\/+$/, "");
  const relative = folder && abs.startsWith(folder + "/") ? abs.slice(folder.length + 1) : path;
  const local = !on && !gone;
  const editor = local
    ? ${alias}Exec("git", ["config", "--get", "herdr.editor"], { cwd: root }).then((r) => r.code === 0 ? r.stdout.trim() || null : null, () => null)
    : Promise.resolve(null);
  editor.then((editor) => {
    const opens = (local ? (editor ? 3 : 2) : 0) + (change && !on ? 1 : 0);
    ${alias}Overlay({ mod: "${MENU}", kind: "popup", width: 220, height: (opens + 3) * 31 + (opens ? 9 : 0) + 10,
      props: { path: abs, relative, name: path.split("/").pop(), on: on ?? null, gone, editor, root, change } });
  });
}
`

const FILES_CLICK = '.on_click((_e, cx) => entry.dir ? this.toggle(path, cx) : this.show(path, cx))'

const FILES_HELPER = `import { exec as openerExec, notify as openerNotify, window as openerWindow } from "herdr";

${MARK} a file opens in the app the system gives it. On a space of
// another machine it shows in the panel, as Herdr's Files does.
function openExternally(view, path, cx) {
  if (view.on) { view.show(path, cx); return; }
  const full = \`\${view.root}/\${path}\`, platform = openerWindow()?.platform;
  const [command, args] = platform === "macos" ? ["open", [full]]
    : platform === "windows" ? ["cmd", ["/c", "start", "", full]]
    : ["xdg-open", [full]];
  const fail = (why) => openerNotify({ title: "Cannot open " + path.split("/").pop(), body: why, level: "error" });
  openerExec(command, args).then((r) => { if (r.code !== 0) fail(r.stderr.trim() || \`\${command} exited with \${r.code}\`); }, (e) => fail(String(e)));
}

${MARK} a double-click opens a file outside; a click opens or closes a folder
// (once, so a double-click on one leaves it open). On a space of another
// machine a click previews the file, as in Herdr's Files.
function clickFile(view, path, e, cx) {
  if (view.on) { if (e.click_count === 1) view.show(path, cx); return; }
  if (e.click_count === 2) openExternally(view, path, cx);
}
`

export function patchFiles(source) {
  const out = replaceOnce(source, FILES_CLICK,
    '.on_click((e, cx) => entry.dir ? e.click_count === 1 && this.toggle(path, cx) : clickFile(this, path, e, cx))'
    + '.on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openFileMenu(this.root, path, this.on, false); })', 'files')
  return addHelper(out, FILES_HELPER + menuHelper('menu'), 'files').replaceAll('mods/files/', `mods/${FILES}/`)
}

const CHANGES_CLICK = '.on_click((_e, cx) => this.pick(f.path, cx))'

// mods/external-open-menu/difftool.js, inlined: the menu imports it, and
// changes-open runs the same code.
const DIFFTOOL = readFileSync(new URL('../mods/external-open-menu/difftool.js', import.meta.url), 'utf8')
  .replace(/^\/\/.*\n(?:\/\/.*\n)*/, '').replace(/^export /gm, '')

const CHANGES_HELPER = `${DIFFTOOL}
${MARK} a click shows the file's diff in the panel, as in Herdr's Changes;
// a double-click opens it in \`git difftool\` too (this machine's spaces only).
function openDifftool(view, f, cx) {
  if (view.open !== f.path) view.pick(f.path, cx);
  if (view.on || !view.root) return;
  runDifftool(f, view.hasHead, view.root);
}
`

export function patchChanges(source) {
  const out = replaceOnce(source, CHANGES_CLICK,
    '.on_click((e, cx) => e.click_count === 2 ? openDifftool(this, f, cx) : e.click_count === 1 && this.pick(f.path, cx))'
    + '.on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openFileMenu(this.root, f.path, this.on, f.status === "D",'
    + ' { path: f.path, status: f.status, fresh: Boolean(f.fresh), hasHead: Boolean(this.hasHead) }); })', 'changes')
  return addHelper(out, CHANGES_HELPER + menuHelper('menu'), 'changes').replaceAll('mods/changes/', `mods/${CHANGES}/`)
}

const SWAPS = { files: FILES, changes: CHANGES }

function find(node, id) {
  if (node?.id === id) return node
  for (const child of node?.children ?? []) {
    const found = find(child, id)
    if (found) return found
  }
  return null
}

/**
 * The layout with the right panel's Files and Changes pages drawn by the clones
 * (`isUndo`: by Herdr's own again). The pages keep their ids, so Herdr's tab bar
 * buttons still open them.
 */
export function patchLayout(source, isUndo = false) {
  const layout = structuredClone(source)
  const body = find(layout, 'panel-body')
  if (body?.type !== 'stack' || !Array.isArray(body.children)) {
    throw new Error("the layout has no panel-body stack, so it can't be patched")
  }
  for (const child of body.children) {
    for (const [herdr, clone] of Object.entries(SWAPS)) {
      const [from, to] = isUndo ? [clone, herdr] : [herdr, clone]
      if (child.content?.mod === from) child.content.mod = to
    }
  }
  return layout
}
