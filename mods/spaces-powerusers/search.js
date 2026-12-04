// "Search or run" over the list, as Herdr's own layout (0.1.19) draws it on macOS: there the
// window buttons take the sidebar's top row, so the field sits above the spaces. A layout asks
// for it with props { "search": true } on this block. formatShortcut is Herdr's (sheet-side's
// menus.js, Apache-2.0).

import { div, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { keys, run, window } from "herdr";

// Shown only where Herdr's top row leaves it out: macOS, the sidebar open, not full screen.
export function wantsSearch(asked, narrow) {
  const w = window();
  return Boolean(asked) && !narrow && w?.platform === "macos" && !w?.fullscreen;
}

export function searchRow(t, width) {
  const mac = window()?.platform === "macos";
  const hint = formatShortcut(keys().find(k => k.section === "global" && k.action === "app.palette")?.keys, mac);
  return h_flex().flex_none().px(8).pb(2).child(h_flex().id("space-search").h(28).flex_1().min_w(0).items_center().px(9).gap(8).rounded(7)
    .bg(t.hover).text_color(t.dim).hover(s => s.bg(t.selected).text_color(t.foreground)).cursor_pointer()
    .on_click(() => run("app.palette"))
    .child(image("frame/welcome/herdr.png").size(16).rounded(4).flex_none())
    .child(div().flex_1().min_w(0).truncate().text_size(12.5).child("Search or run"))
    .when(Boolean(hint) && width >= 210, el => el.child(div().flex_none().text_size(11).child(hint))));
}

export function formatShortcut(keys, mac) {
  const labels = mac
    ? { control: "⌃", alt: "⌥", shift: "⇧", platform: "⌘", function: "Fn" }
    : { control: "Ctrl", alt: "Alt", shift: "⇧", platform: "Super", function: "Fn" };
  const modifier = new Map([
    ["ctrl", "control"], ["alt", "alt"], ["shift", "shift"], ["fn", "function"],
    ["cmd", "platform"], ["super", "platform"], ["win", "platform"],
    ["secondary", mac ? "platform" : "control"],
  ]);
  const keyLabels = new Map([...Object.entries(labels), ["escape", "Esc"], ["pageup", "Page Up"], ["pagedown", "Page Down"]]);
  const lowerAscii = text => text.replace(/[A-Z]/g, letter => letter.toLowerCase());

  return (keys ?? "").split(/\p{White_Space}+/u).filter(Boolean).map(stroke => {
    const parts = stroke.split("-");
    const held = new Set();
    let key;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const lower = lowerAscii(part);
      const mod = modifier.get(lower);
      if (mod) {
        held.add(mod);
      } else if (i === parts.length - 1) {
        if (/^[A-Z]$/.test(part)) held.add("shift");
        key = lower;
      } else if (parts[i + 1] === "" && stroke.endsWith("-")) {
        key = "-";
        break;
      } else if (parts[i + 1].length > 1 && parts[i + 1].startsWith(">")) {
        key = part;
        i++;
      } else {
        return stroke;
      }
    }
    // A modifier-only stroke presses the first held key in GPUI's priority order.
    if (key === undefined) {
      key = ["shift", "control", "alt", "platform", "function"].find(mod => held.has(mod));
      if (key === undefined) return stroke;
      held.delete(key);
    }
    const first = [...key][0] ?? "";
    const label = keyLabels.get(key) ?? first.toUpperCase() + key.slice(first.length);
    return [...Object.keys(labels).filter(mod => held.has(mod)).map(mod => labels[mod]), label].join(mac ? "" : " ");
  }).join(", ");
}
