// Opens a change in `git difftool`: the external-open-menu mod imports this,
// and the sync puts the same code into changes-open (scripts/patch.mjs), so
// there is one copy to change.
//
// Both sides are files of the mod's own (`--no-index`): the old one from HEAD
// (the index before a first commit), or an empty file of the same name for an
// added, untracked or deleted file, where git would pass /dev/null and a tool
// shows a file called "null". Git deletes nothing of these when the tool
// returns, so the tool need not wait (`code` without `--wait`): git config
// `herdr.difftool` names a tool for the mod alone, else diff.tool.
import { exec as difftoolExec, notify as difftoolNotify } from "herdr";

/** f: a Changes row ({ path, status, fresh }). */
export async function difftoolArgs(f, hasHead, root, tool) {
  const isNew = f.fresh || f.status === "A", isGone = f.status === "D";
  const name = f.path.split("/").pop();
  const made = await difftoolExec("sh", ["-c", 'd=$(mktemp -d) && mkdir "$d/a" "$d/b" && : > "$d/a/$1" && echo "$d"', "sh", name]);
  if (made.code !== 0) throw new Error(made.stderr.trim() || "mktemp failed");
  const dir = made.stdout.trim(), empty = `${dir}/a/${name}`, old = `${dir}/b/${name}`;
  const base = ["difftool", "--no-prompt", ...(tool ? ["--tool", tool] : []), "--no-index", "--"];
  if (isNew) return [...base, empty, f.path];
  const shown = await difftoolExec("sh", ["-c", 'git show "$1" > "$2"', "sh", `${hasHead ? "HEAD" : ""}:${f.path}`, old], { cwd: root });
  if (shown.code !== 0) throw new Error(shown.stderr.trim() || "git show failed");
  return [...base, old, isGone ? empty : f.path];
}

/** Runs git difftool on a change in the repository at root (this machine's). */
export function runDifftool(f, hasHead, root) {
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
    if (!isShown) fail("git difftool failed", r.stderr.trim().split("\n").slice(-2).join("\n") || `exit ${r.code}`);
  })().catch((e) => fail("git difftool failed", String(e)));
}
