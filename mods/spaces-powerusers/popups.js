// The sidebar's popups: this mod opened again with props { role, ... } (see openRole).
//   space    a space's right-click menu: Herdr's own items, then the space's group
//   group    a group's right-click menu
//   name     a group's name: a new group (holding a space, when one is given) or a rename
//   suggest  groups proposed from the spaces' folders, ticked to create
// Groups live in shared state, so what a popup changes the sidebar shows at once.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { run, props, closeOverlay, openOverlay, theme, keys, spaces, shared, setShared, home } from "herdr";
import { GROUPS, readGroups, addGroup, renameGroup, removeGroup, moveGroup, assign, named, cleanName } from "./groups.js";

export const MOD = "spaces-powerusers";
const load = () => readGroups(shared(GROUPS));
const save = (state) => setShared(GROUPS, state);
const icon = (name) => (name.includes("/") ? name : `mods/workspace-chrome/${name}.svg`);
const ROW = 31;

// A menu opens at the pointer; a menu is as tall as its items, `height` is only the most.
export function openRole(role, extra = {}) {
  const groups = load().groups.length;
  const spec = {
    space: { kind: "popup", width: 230, height: 10 + 9 * 2 + ROW * (6 + groups) },
    group: { kind: "popup", width: 200, height: 10 + 9 + ROW * 5 },
    name: { kind: "dialog", width: 380 },
    suggest: { kind: "dialog", width: 460, height: 560 },
  }[role];
  openOverlay({ mod: MOD, ...spec, props: { role, ...extra } });
}

// The key bound to a command, for the hint on the right (as Herdr's menu shows it).
function shortcut(name, args) {
  const value = args && Object.values(args)[0];
  const k = keys().find((b) => b.section === "global" && (b.action === name || b.action === `${name}:${value}`));
  return k ? k.keys : "";
}

// Herdr's menu look: ↑/↓ move, Enter runs, Esc closes.
// An item is { label, icon, act, hint, line } (line: a rule above it).
class Menu {
  init(_p, cx) {
    this.at = 0;
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  choose(it) {
    closeOverlay(props()?.overlay);
    it?.act();
  }

  render() {
    const t = theme();
    const list = this.items();
    return v_flex()
      .id("menu")
      .track_focus(this.handle)
      .w_full()
      .min_h(0)
      .p(5)
      .bg(t.popover)
      .text_size(12.8)
      .on_key_down((e, cx) => {
        if (e.key === "down") this.at = (this.at + 1) % list.length;
        else if (e.key === "up") this.at = (this.at + list.length - 1) % list.length;
        else if (e.key === "enter") return this.choose(list[this.at]);
        else if (e.key === "escape") closeOverlay(props()?.overlay);
        else return;
        cx.notify();
      })
      .children(list.map((it, i) => v_flex()
        .when(i > 0 && Boolean(it.line), (el) => el.child(div().mx(7).my(4).h(1).bg(t.border)))
        .child(h_flex().id(`mi-${i}`).h(ROW).px(8).gap(9).rounded(7).items_center().justify_between()
          .text_color(t.foreground)
          .when(i === this.at, (el) => el.bg(t.selected))
          .hover((s) => s.bg(t.hover))
          .on_click(() => this.choose(it))
          .child(svg(icon(it.icon)).size(14).flex_none().text_color(t.muted))
          .child(div().flex_1().min_w(0).truncate().child(it.label))
          .child(div().flex_none().text_size(11).text_color(t.dim).child(it.hint ?? "")))));
  }
}

// props { id, git: "main" | "linked" | null, nested }: a worktree listed under its
// checkout goes with the checkout's group, so it has no group items.
export class SpaceMenu extends Menu {
  items() {
    const { id, git, nested } = props() ?? {};
    const state = load();
    const mine = state.groups.find((g) => g.id === state.of[id]) ?? null;
    const worktree = (action) => () => openOverlay({ mod: "worktree", kind: "dialog", ...(action === "open" ? { width: 560, height: 480 } : { width: 440, height: 260 }), props: { space: id, action } });
    const groups = nested ? [] : [
      ...state.groups.filter((g) => g !== mine).map((g) => ({ label: `Move to ${g.name}`, icon: "folder", act: () => save(assign(load(), [id], g.id)) })),
      ...(mine ? [{ label: `Remove from ${mine.name}`, icon: "minus", act: () => save(assign(load(), [id], null)) }] : []),
      { label: "New group…", icon: "folder-plus", act: () => openRole("name", { space: id }) },
    ];
    if (groups.length) groups[0].line = true;
    return [
      { label: "Rename", icon: "square-pen", act: () => run("space.rename", { id }), hint: shortcut("space.rename", { id }) },
      ...(git ? [{ label: "New worktree", icon: "git-branch", act: worktree("new") }, { label: "Open worktree", icon: "git-branch", act: worktree("open") }] : []),
      ...(git === "linked" ? [{ label: "Remove worktree", icon: "git-branch", act: worktree("remove") }] : []),
      ...groups,
      { label: "Close", icon: "x", act: () => run("space.close", { id }), hint: shortcut("space.close", { id }), line: true },
    ];
  }
}

// props { group }
export class GroupMenu extends Menu {
  items() {
    const id = props()?.group;
    const state = load();
    const at = state.groups.findIndex((g) => g.id === id);
    const create = { label: "New group…", icon: "folder-plus", act: () => openRole("name") };
    if (at < 0) return [create];
    return [
      { label: "Rename…", icon: "square-pen", act: () => openRole("name", { group: id }) },
      ...(at > 0 ? [{ label: "Move up", icon: `mods/${MOD}/arrow-up.svg`, act: () => save(moveGroup(load(), id, -1)) }] : []),
      ...(at < state.groups.length - 1 ? [{ label: "Move down", icon: `mods/${MOD}/arrow-down.svg`, act: () => save(moveGroup(load(), id, 1)) }] : []),
      create,
      { label: "Delete group", icon: "x", act: () => save(removeGroup(load(), id)), line: true },
    ];
  }
}

// A dialog's parts, as Herdr's prompt draws them.
function frame(t, handle, title) {
  return v_flex().id("dialog").track_focus(handle)
    .on_key_down((e, cx) => { if (e.key === "escape") { closeOverlay(props()?.overlay); cx.stop_propagation(); } })
    .w_full().min_h(0).p(18).bg(t.popover).text_color(t.foreground)
    .child(h_flex().items_center().child(div().flex_1().text_size(15).font_semibold().child(title))
      .child(div().text_size(11).text_color(t.dim).child("Esc")));
}

function button(t, id, text, primary, action) {
  return h_flex().id(id).h(32).px(14).items_center().rounded(8)
    .border_1().border_color(primary ? t.solid : t.input).bg(primary ? t.solid : t.raised)
    .text_color(primary ? t.solid_foreground : t.foreground).text_size(12.5).font_medium()
    .when(Boolean(action), (el) => el.cursor_pointer().hover((s) => s.opacity(0.88)).on_click(action))
    .when(!action, (el) => el.opacity(0.45))
    .child(text);
}

// props { group } renames it; otherwise a new group, holding props.space when given.
export class NameDialog {
  init(p, cx) {
    this.group = load().groups.find((g) => g.id === p?.group) ?? null;
    this.text = this.group?.name ?? "";
    this.input = InputState.new({ value: this.text });
    if (this.text) this.input.set_selected_range({ start: 0, end: this.text.length });
    this.input.on("change", (_e, cx) => { this.text = this.input.value(); cx.notify(); });
    this.input.on("submit", () => this.submit());
    this.inputFocused = true;
    this.input.on("focus", (_e, cx) => { this.inputFocused = true; cx.notify(); });
    this.input.on("blur", (_e, cx) => { this.inputFocused = false; cx.notify(); });
    this.input.focus();
    cx.timer.after(600, () => this.input.focus());
    this.handle = cx.focus_handle();
  }

  // Why the name can't be saved, or null.
  problem() {
    const name = cleanName(this.text);
    if (!name) return "";
    const same = named(load(), name);
    return same && same.id !== this.group?.id ? `There's a group named ${same.name} already.` : null;
  }

  submit() {
    if (this.problem() !== null) return;
    const p = props() ?? {};
    const name = cleanName(this.text);
    const state = load();
    save(this.group ? renameGroup(state, this.group.id, name) : addGroup(state, name, p.space ? [p.space] : [])[0]);
    closeOverlay(p.overlay);
  }

  render() {
    const t = theme();
    const p = props() ?? {};
    const problem = this.problem();
    const space = p.space && spaces().find((s) => s.id === p.space);
    const hint = problem || (space ? `${space.name} goes into it.` : "");
    return frame(t, this.handle, this.group ? "Rename group" : "New group")
      .child(div().pt(16).pb(7).text_size(11.5).text_color(t.dim).child("Name"))
      .child(Input.new(this.input).h(36).px(10).rounded(9).border_1().border_color(this.inputFocused ? t.accent : t.input).bg(t.background).text_size(12.8).text_color(t.foreground))
      .when(Boolean(hint), (el) => el.child(div().pt(6).text_size(11.5).text_color(problem ? t.blocked : t.dim).child(hint)))
      .child(h_flex().pt(20).gap(8).justify_end()
        .child(button(t, "name-cancel", "Cancel", false, () => closeOverlay(p.overlay)))
        .child(button(t, "name-save", this.group ? "Save" : "Create", true, problem === null ? () => this.submit() : null)));
  }
}

// props { proposals: [{ name, folder, machine, spaces: [{ id, name }] }] } (see suggest()).
// Nothing changes until Create; a folder with one space starts unticked.
export class SuggestDialog {
  init(p, cx) {
    this.proposals = p?.proposals ?? [];
    this.off = new Set(this.proposals.filter((g) => g.spaces.length < 2).flatMap((g) => g.spaces.map((s) => s.id)));
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  picked() {
    return this.proposals.map((g) => ({ ...g, ids: g.spaces.map((s) => s.id).filter((id) => !this.off.has(id)) })).filter((g) => g.ids.length);
  }

  // Into a group of the same name when there is one; a space put in a group meanwhile stays there.
  create() {
    let state = load();
    for (const g of this.picked()) {
      const ids = g.ids.filter((id) => !state.of[id]);
      const same = named(state, g.name);
      if (same) state = assign(state, ids, same.id);
      else if (ids.length) state = addGroup(state, g.name, ids)[0];
    }
    save(state);
    closeOverlay(props()?.overlay);
  }

  toggle(ids, on) {
    for (const id of ids) on ? this.off.delete(id) : this.off.add(id);
  }

  render() {
    const t = theme();
    const state = load();
    const mine = home().replace(/\/+$/, "");
    const shown = (g) => (g.machine ? `${g.machine}:${g.folder}` : g.folder.startsWith(`${mine}/`) ? `~${g.folder.slice(mine.length)}` : g.folder);
    const box = (on) => h_flex().size(14).flex_none().rounded(4).border_1().items_center().justify_center()
      .border_color(on ? t.solid : t.input).bg(on ? t.solid : t.background)
      .when(on === true, (el) => el.child(svg(icon("check")).size(10).text_color(t.solid_foreground)))
      .when(on === "some", (el) => el.child(svg(icon("minus")).size(10).text_color(t.solid_foreground)));
    const picked = this.picked();
    const fresh = picked.filter((g) => !named(state, g.name)).length;
    const list = v_flex().id("suggest-list").flex_1().min_h(0).mt(14).overflow_y_scrollbar()
      .children(this.proposals.map((g, n) => {
        const ids = g.spaces.map((s) => s.id);
        const on = ids.filter((id) => !this.off.has(id)).length;
        const same = named(state, g.name);
        return v_flex().pb(8)
          .child(h_flex().id(`suggest-${n}`).h(30).px(6).gap(8).items_center().rounded(6).cursor_pointer().hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => { this.toggle(ids, on < ids.length); cx.notify(); })
            .child(box(on === ids.length ? true : on ? "some" : false))
            .child(div().flex_none().text_size(12.8).font_semibold().child(g.name))
            .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(same ? `into your ${same.name} · ${shown(g)}` : shown(g))))
          .children(g.spaces.map((s) => h_flex().id(`suggest-${n}-${s.id}`).h(26).pl(28).pr(6).gap(8).items_center().rounded(6).cursor_pointer()
            .hover((st) => st.bg(t.hover))
            .on_click((_e, cx) => { this.toggle([s.id], this.off.has(s.id)); cx.notify(); })
            .child(box(!this.off.has(s.id)))
            .child(div().flex_1().min_w(0).truncate().text_size(12.5).child(s.name))));
      }));
    const label = !picked.length ? "Create" : fresh ? `Create ${fresh} group${fresh === 1 ? "" : "s"}` : "Add to groups";
    return frame(t, this.handle, "Groups from folders")
      .size_full()
      .child(div().pt(10).text_size(12).text_color(t.muted)
        .child(this.proposals.length
          ? "Spaces are proposed by the folder their project is in. Untick any that don't belong: nothing changes until you create the groups."
          : "Nothing to suggest: every space is in a group already, or its project is right in your home folder."))
      .child(list)
      .child(h_flex().pt(14).gap(8).justify_end()
        .child(button(t, "suggest-cancel", this.proposals.length ? "Cancel" : "Close", false, () => closeOverlay(props()?.overlay)))
        .when(this.proposals.length > 0, (el) => el.child(button(t, "suggest-create", label, true, picked.length ? () => this.create() : null))));
  }
}
