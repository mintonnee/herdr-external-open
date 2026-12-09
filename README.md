# herdr-external-open

[한국어](README.ko.md)

[Herdr](https://herdr.dev)'s Files and Changes panels, with a double-click that leaves the panel:

- **Files**: a double-click on a file opens it in the app your system gives it (`open` on macOS, `xdg-open` on Linux, `start` on Windows) instead of previewing it in the panel. A click on a file does nothing; a click on a folder still folds it open.
- **Changes**: a click on a file shows its diff in the panel, as before; a double-click opens it in `git difftool` too. An added, untracked or deleted file diffs against an empty file of its name, not `/dev/null`.
- **Right-click menu** on a file or folder in either panel: Open (in the app your system gives it), Reveal in Finder (Show in Explorer on Windows, its folder on Linux), Copy path, Copy relative path (from the space's folder) and Copy name; on a Changes row, Open in difftool. On a space of another machine only the copies show; a deleted file in Changes has the copies and Open in difftool.
  With an editor set, Open in editor joins them: `git config --global herdr.editor "code --reuse-window"` (the path goes after the command; a repo's own config wins in it).

Everything else is Herdr's own: the tree, the Git marks, the diff, the commit box. On a space of another machine both panels keep Herdr's behaviour.

## How it works

Herdr's own mods are read-only (it restores them on every start), so the sync derives clones, `files-open` and `changes-open`, from the Files and Changes mods your Herdr ships, changing the clicks and adding a right-click.
The menu is a mod of this repo's own, `external-open-menu`, which the sync copies beside them.
It then points the right panel of a layout at them. The panel pages keep their ids (`files`, `changes`), so Herdr's tab bar buttons open them as before.

Each patch names the exact code it replaces: when a Herdr update changes that code, the sync stops with an error instead of patching it wrong.

## Installation

Needs Node 22 or later ([mise](https://mise.jdx.dev) installs the pinned one) and Herdr.

```sh
git clone https://github.com/mintonnee/herdr-external-open.git
cd herdr-external-open
node scripts/sync.mjs
```

It patches the layout Herdr shows now; `--layout <name>` picks another.
Herdr's own layouts (`main`, `terminals`, `win98`) are refused, as Herdr restores them on every start: use a layout of your own, or clone one first:

```sh
herdr-app do layout.clone '{"name":"main","as":"my-layout"}'
node scripts/sync.mjs --layout my-layout
```

A layout another mod made works too, such as [cc-timeline-mod](https://github.com/mintonnee/cc-timeline-mod)'s `main-timeline`.

Changes needs a diff tool for `git difftool`; without one it says so.
It uses `herdr.difftool` when set, else your `diff.tool`.
Both sides it diffs are files of its own, kept after the tool returns, so its tool need not wait: a `code --wait` (what a terminal `git difftool` needs) leaves one waiting process per diff, each with its own Dock icon on macOS.
For VS Code, give the mod a tool of its own that opens each diff as a tab of the window you have:

```sh
git config --global difftool.vscode-herdr.cmd 'code --reuse-window --diff "$LOCAL" "$REMOTE"'
git config --global herdr.difftool vscode-herdr
```

Any tool `git difftool --tool-help` lists works too (`git config --global herdr.difftool opendiff`).

Run `node scripts/sync.mjs` again after a Herdr update, to clone its new Files and Changes.

`node scripts/sync.mjs --remove` puts the layout back on Herdr's Files and Changes and deletes the clones and the menu.

## Development

```sh
mise install
node --test "tests/**/*.test.*"
```

`scripts/patch.mjs` holds the patches, `mods/external-open-menu/` the menu, `scripts/sync.mjs` installs them. After a sync, `herdr-app check ~/.config/herdr-app/mods/files-open` loads a clone once and reports what's wrong.

## License

[MIT](LICENSE). The clones are made on your machine from the mods your Herdr ships; this repository holds none of Herdr's code.
