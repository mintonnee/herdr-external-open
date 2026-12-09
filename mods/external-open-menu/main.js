// The right-click menu of a file or folder in files-open and changes-open.
// Opened as a popup with props { path, relative, name, on, gone, editor, root, change }:
//   path      the absolute path
//   relative  the path from the space's folder
//   name      the last part of the path
//   on        the machine of the space, null for this one
//   gone      the file is deleted (a Changes row), so there is nothing to open
//   editor    git config herdr.editor, a command the path is added to
//             ("code --reuse-window"), or null
//   root      the panel's folder (for Changes, the repository's)
//   change    a Changes row { path, status, fresh, hasHead }, or null
// ↑/↓ move, Enter runs, Esc closes. Opening and revealing are for this
// machine's files only; the copies work everywhere.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, theme, window, exec, notify } from "herdr";
import { runDifftool } from "./difftool.js";

const REVEAL = { macos: "Reveal in Finder", windows: "Show in Explorer" };

/** [label, icon, action] rows, with null for a divider. */
function items(p, platform) {
  const local = !p?.on && !p?.gone;
  const opens = [
    ...(local ? [["Open", "open", "open"]] : []),
    ...(local && p?.editor ? [["Open in editor", "editor", "editor"]] : []),
    ...(p?.change && !p?.on ? [["Open in difftool", "difftool", "difftool"]] : []),
    ...(local ? [[REVEAL[platform] ?? "Open containing folder", "reveal", "reveal"]] : []),
  ];
  return [
    ...(opens.length ? [...opens, null] : []),
    ["Copy path", "copy", "path"],
    ["Copy relative path", "copy", "relative"],
    ["Copy name", "copy", "name"],
  ];
}

/** The command that opens a path (`reveal`: shows it in its folder; `editor`: in that command) on this platform. */
function opener(action, path, platform, editor) {
  if (action === "editor") return platform === "windows" ? ["cmd", ["/c", `${editor} "${path}"`]] : ["sh", ["-c", `${editor} "$1"`, "sh", path]];
  if (platform === "macos") return ["open", action === "reveal" ? ["-R", path] : [path]];
  if (platform === "windows") return action === "reveal" ? ["explorer", [`/select,${path}`]] : ["cmd", ["/c", "start", "", path]];
  return ["xdg-open", [action === "reveal" ? path.replace(/\/[^/]*\/?$/, "") || "/" : path]];
}

export default class ExternalOpenMenu extends View {
  init(_props, cx) {
    this.at = 0;
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  choose(row, cx) {
    const p = props();
    closeOverlay(p.overlay);
    const action = row[2];
    if (action === "difftool") {
      const { hasHead, ...f } = p.change;
      runDifftool(f, hasHead, p.root);
      return;
    }
    if (action !== "open" && action !== "reveal" && action !== "editor") {
      cx.write_to_clipboard(p[action]);
      return;
    }
    const platform = window()?.platform;
    const [command, args] = opener(action, p.path, platform, p.editor);
    const fail = (why) => notify({ title: `Cannot ${action === "reveal" ? "show" : "open"} ${p.name}`, body: why, level: "error" });
    // Explorer exits 1 even when it showed the file.
    exec(command, args).then((r) => { if (r.code !== 0 && command !== "explorer") fail(r.stderr.trim() || `${command} exited with ${r.code}`); }, (e) => fail(String(e)));
  }

  render(cx) {
    const t = theme();
    const list = items(props(), window()?.platform);
    const rows = list.filter(Boolean);
    const at = Math.min(this.at, rows.length - 1);
    let i = -1;
    return v_flex()
      .id("external-open-menu")
      .track_focus(this.handle)
      .w_full()
      .min_h(0)
      .p(5)
      .bg(t.popover)
      .text_size(12.8)
      .on_key_down((e, cx) => {
        if (e.key === "down") this.at = (at + 1) % rows.length;
        else if (e.key === "up") this.at = (at + rows.length - 1) % rows.length;
        else if (e.key === "enter") this.choose(rows[at], cx);
        else if (e.key === "escape") closeOverlay(props().overlay);
        else return;
        cx.notify();
      })
      .children(list.map((row, n) => {
        if (!row) return div().id(`emi-rule-${n}`).mx(7).my(4).h(1).bg(t.border);
        const index = ++i;
        return h_flex()
          .id(`emi-${index}`)
          .h(31)
          .px(8)
          .gap(9)
          .rounded(7)
          .items_center()
          .text_color(t.foreground)
          .when(index === at, (el) => el.bg(t.selected))
          .hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => this.choose(row, cx))
          .child(svg(`mods/external-open-menu/${row[1]}.svg`).size(14).flex_none().text_color(t.muted))
          .child(div().flex_1().child(row[0]));
      }));
  }
}
