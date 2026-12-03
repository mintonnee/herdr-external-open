// Derives `files-open` and `changes-open` from the Files and Changes mods
// Herdr ships, changing only what a click on a file does:
//   files-open    opens the file in the app the system gives it (`open`,
//                 `xdg-open`, `start`), in place of the panel's preview
//   changes-open  opens the file's diff in `git difftool`, beside the
//                 panel's own diff
// On a space of another machine both keep Herdr's own behaviour. Herdr's mods
// are read-only (replaced on every start), so these are clones, made again
// from Herdr's current code on every sync. Each patch names the exact code it
// replaces and refuses to run when Herdr's code no longer has it.

export const FILES = 'files-open'
export const CHANGES = 'changes-open'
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
`

export function patchFiles(source) {
  const out = replaceOnce(source, FILES_CLICK,
    '.on_click((_e, cx) => entry.dir ? this.toggle(path, cx) : openExternally(this, path, cx))', 'files')
  return addHelper(out, FILES_HELPER, 'files').replaceAll('mods/files/', `mods/${FILES}/`)
}

const CHANGES_CLICK = '.on_click((_e, cx) => this.pick(f.path, cx))'

const CHANGES_HELPER = `import { exec as difftoolExec, notify as difftoolNotify } from "herdr";

${MARK} a click shows the file's diff in the panel, as in Herdr's
// Changes, and opens it in \`git difftool\` too (this machine's spaces only).
// Both sides are files of the mod's own (\`--no-index\`): the old one from
// HEAD (the index before a first commit), or an empty file of the same name
// for an added, untracked or deleted file, where git would pass /dev/null and
// a tool shows a file called "null". Git deletes nothing of these when the
// tool returns, so the tool need not wait (\`code\` without \`--wait\`): git
// config \`herdr.difftool\` names a tool for the mod alone, else diff.tool.
async function difftoolArgs(f, hasHead, root, tool) {
  const isNew = f.fresh || f.status === "A", isGone = f.status === "D";
  const name = f.path.split("/").pop();
  const made = await difftoolExec("sh", ["-c", 'd=$(mktemp -d) && mkdir "$d/a" "$d/b" && : > "$d/a/$1" && echo "$d"', "sh", name]);
  if (made.code !== 0) throw new Error(made.stderr.trim() || "mktemp failed");
  const dir = made.stdout.trim(), empty = \`\${dir}/a/\${name}\`, old = \`\${dir}/b/\${name}\`;
  const base = ["difftool", "--no-prompt", ...(tool ? ["--tool", tool] : []), "--no-index", "--"];
  if (isNew) return [...base, empty, f.path];
  const shown = await difftoolExec("sh", ["-c", 'git show "$1" > "$2"', "sh", \`\${hasHead ? "HEAD" : ""}:\${f.path}\`, old], { cwd: root });
  if (shown.code !== 0) throw new Error(shown.stderr.trim() || "git show failed");
  return [...base, old, isGone ? empty : f.path];
}

function openDifftool(view, f, cx) {
  if (view.open !== f.path) view.pick(f.path, cx);
  const root = view.root, hasHead = view.hasHead;
  if (view.on || !root) return;
  const fail = (title, body) => difftoolNotify({ title, body, level: "error", timeout: 8000 });
  (async () => {
    const tool = await difftoolExec("git", ["config", "--get", "diff.tool"], { cwd: root });
    const merge = tool.code === 0 ? tool : await difftoolExec("git", ["config", "--get", "merge.tool"], { cwd: root });
    const own = await difftoolExec("git", ["config", "--get", "herdr.difftool"], { cwd: root });
    if (own.code !== 0 && merge.code !== 0) { fail("Set a diff tool for git difftool", "git config --global diff.tool <tool>, e.g. vscode, opendiff, idea"); return; }
    const args = await difftoolArgs(f, hasHead, root, own.code === 0 ? own.stdout.trim() : null);
    const r = await difftoolExec("git", args, { cwd: root, timeout: 600000 });
    // With --no-index, git's own exit says whether the files differ: 1 is a diff shown.
    const isShown = r.code === 0 || (r.code === 1 && !r.stderr.trim());
    if (!isShown) fail("git difftool failed", r.stderr.trim().split("\\n").slice(-2).join("\\n") || \`exit \${r.code}\`);
  })().catch((e) => fail("git difftool failed", String(e)));
}
`

export function patchChanges(source) {
  const out = replaceOnce(source, CHANGES_CLICK, '.on_click((_e, cx) => openDifftool(this, f, cx))', 'changes')
  return addHelper(out, CHANGES_HELPER, 'changes').replaceAll('mods/changes/', `mods/${CHANGES}/`)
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
