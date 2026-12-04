// spaces-powerusers: Herdr's shipped `spaces` sidebar (herdr-app 0.1.18, Apache-2.0,
// https://github.com/herdrdev/herdr-app) for people with many spaces.
// Changed from the original: a sort menu (Your order, Name, Last used) with the
// last-use record it sorts by, and dragging only while the list is in your order;
// groups of spaces under foldable headers (groups.js), with this mod's own menus
// and dialogs for them (popups.js), the space menu among them; a 💤 on a space
// whose agent the agent-nap mod put to sleep.

// Workspace spaces: stable colored avatars, worktrees under their checkout,
// grouped by machine when more than one is known. After a space's name, the repo
// its first terminal is in now, only where unusual: branch, ahead/behind. Agent state lives in the agents list, not here
// (a 💤 says an agent there is asleep). Click to
// switch, right-click for its menu, drag to reorder. The header's sort shows the list in your
// order, by name or by last use. Your groups come first, each under a header
// that folds, then the spaces in none; the saved order keeps a group's spaces together.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle, Popover } from "gpui-base";
import { spaces, machines, panes, terminals, agents, run, openOverlay, exec, hc, theme, shared, setShared, watchFolder, window, layout, props, home } from "herdr";
// layoutOptions() came in Herdr 0.1.19: read through the namespace, an older Herdr has none
// (a named import of it would stop the mod from loading there).
import * as herdr from "herdr";
import { GROUPS, OTHER, readGroups, assign, forget, byGroup, suggest } from "./groups.js";
import { wantsSearch, searchRow } from "./search.js";
import { MOD, openRole, SpaceMenu, GroupMenu, NameDialog, SuggestDialog } from "./popups.js";

const ROLES = { space: SpaceMenu, group: GroupMenu, name: NameDialog, suggest: SuggestDialog };

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, not a flag: dragging its edge narrows it too.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

// Where a space is now: its first terminal's live folder, else where it was made.
// `ps`: panes(), read once by the caller (each read copies every pane).
function place(s, ps) {
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  return ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
}
const rowHeight = ({ tree }) => (tree ? 28 : 30);
const RAIL_CELL = 32;
// A space's name and its git tail never shrink below this, so a short one ("api")
// stays readable instead of turning into an ellipsis next to a long branch.
const SIDE_MIN = 48;
const railCell = (el) => h_flex().flex_none().justify_center().child(el);
const where = (s, ps) => JSON.stringify([s.machine ?? null, place(s, ps)]);
const base = (path) => path.replace(/\/+$/, "").split("/").pop();
// A repo's name from its git folder: the folder holding .git, a bare repo's own
// name, or the folder holding a hidden bare repo (<project>/.bare).
const repoName = (common) => {
  if (common.endsWith("/.git")) return base(common.slice(0, -5));
  const own = base(common);
  return own === ".bare" ? base(common.slice(0, -own.length - 1)) : own.replace(/\.git$/, "");
};
// The project folder of that git folder, by the same rules.
const repoDir = (common) => (common.endsWith("/.git") ? common.slice(0, -5) : base(common) === ".bare" ? common.slice(0, -6) : common);
// Changes made outside Herdr (an editor's save, a commit in another app): looked
// for this often, in repos the list shows, while the window is in front.
const FALLBACK = 60000;
// Places looked at together (two git runs each). All at once, a few hundred spaces
// run out of the app's open files (256 when started from the Dock on macOS) or
// past a machine core's 16 running execs, and those spaces wait for FALLBACK.
const AT_ONCE = 6;

// Both runs, finished: a place isn't done while one of its runs still holds a slot.
async function both(a, b) {
  const done = await Promise.allSettled([a, b]);
  const failed = done.find((d) => d.status === "rejected");
  if (failed) throw failed.reason;
  return done.map((d) => d.value);
}

// What a stored color name looks like on an avatar (the same in every mod
// that draws space avatars): one strong color per hue, light and dark alike.
const MARK = { ansi6: "#22a99a", ansi3: "#e3814f", ansi4: "#5b8def", ansi5: "#8b7cf6", ansi2: "#3fae6a", ansi1: "#d9649a" };

// Keep the whole leading emoji in the avatar (same rule in spaces and picker).
// Newer pictographs such as 🖥 may be drawn as emoji without VS16. A trailing
// selector, modifier or joiner can signal that we matched only part of a glyph.
const EMOJI = /^(?:[#*0-9]\uFE0F?\u20E3|\p{Regional_Indicator}{2}|(?:\p{Emoji_Presentation}|(?=[\u{1F000}-\u{1FFFF}])\p{Extended_Pictographic}|\p{Extended_Pictographic}(?=\uFE0F)|\p{Emoji_Modifier_Base}(?=\p{Emoji_Modifier}))\uFE0F?[\p{Emoji_Modifier}\u{E0020}-\u{E007F}]*(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*)(?![\p{Grapheme_Extend}\p{Emoji_Modifier}\u200D])/u;
function spaceAvatar(name) {
  return EMOJI.exec(name)?.[0] ?? ([...name][0]?.toUpperCase() ?? "?");
}

// How a space is marked: a colored square with its first letter, or, when the layout's
// Space marks option is "color" (Settings › Look), a color dot like Herdr's own sidebar.
const dots = () => herdr.layoutOptions?.()?.space_marks === "color";

// How the list can be shown. "user" is the saved order: dragging changes it, and
// space.next and alt+number follow it. The others change only how this list shows it.
const SORTS = [["user", "Your order"], ["name", "Name"], ["recent", "Last used"]];

// A name as people read it: without its leading emoji, case aside.
const plain = (name) => name.slice(EMOJI.exec(name)?.[0].length ?? 0).trim().toLowerCase();
// Numbers inside names count as numbers: "web2" comes before "web10".
function byName(a, b) {
  const x = plain(a).match(/\d+|\D+/g) ?? [], y = plain(b).match(/\d+|\D+/g) ?? [];
  for (let i = 0; i < x.length && i < y.length; i++) {
    if (x[i] === y[i]) continue;
    if (/^\d/.test(x[i]) && /^\d/.test(y[i]) && Number(x[i]) !== Number(y[i])) return Number(x[i]) - Number(y[i]);
    return x[i] < y[i] ? -1 : 1;
  }
  return x.length - y.length;
}

// A space speaks up only when something in it needs you.
export function glyph(status) {
  return status === "blocked" || status === "done" ? "●" : "·";
}

export function tone(t, status) {
  return t[status] ?? t.unknown;
}

// Spaces with an agent asleep, and how many: the agent-nap mod (github.com/boianmihailov/
// herdr-mod-agent-nap) labels a sleeper's terminal nap.session. Labels name the space as its
// machine does, so another machine's space gets that machine's prefix, as in spaces().
// A woken one is an agent again before its labels go: `awake` (agents()) leaves it out.
export function asleepIn(list, awake = []) {
  const out = new Map();
  const woken = new Set(awake.map((a) => a.address));
  for (const t of list) {
    const space = t.labels?.["herdr.space"];
    if (t.state !== "live" || !space || !t.labels?.["nap.session"] || woken.has(t.address)) continue;
    const at = String(t.address).lastIndexOf("/");
    const id = at < 0 ? space : `${t.address.slice(0, at)}/${space}`;
    out.set(id, (out.get(id) ?? 0) + 1);
  }
  return out;
}

export default class Spaces extends View {
  init(_props, cx) {
    // This mod opened again as one of the sidebar's popups.
    const Role = ROLES[props()?.role];
    if (Role) {
      this.role = new Role();
      this.role.init(props(), cx);
      return;
    }
    this.git = {}; // where() -> { name, branch, ahead, behind, repo, linked }, null: not a repo
    this.checked = {}; // where() -> when it was last looked at
    this.unsure = new Set(); // where()s git couldn't answer for (a machine away)
    this.pending = new Set(); // where()s to look at next
    this.busy = {}; // pane -> an agent working or a program in front of its shell
    this.ready = {}; // machine -> its layout was readable at the last look
    this.at = {}; // space -> its where() at the last look
    this.watching = new Map(); // local repos' pending folder watches
    // Spaces made while this runs wait (at most a moment) for their git, so a
    // worktree appears under its repo instead of jumping there.
    this.shown = new Set(spaces().map((s) => s.id));
    this.born = {};
    this.pressed = null;
    this.over = null;
    this.scroll = ScrollHandle.new(); // the list's position: the active space is brought into view through it
    this.activeAt = -1; // the active space's place among the list's children (headers and rows), -1 when not drawn
    this.machines = [];
    try {
      this.reconnecting = JSON.parse(localStorage.getItem("machines.reconnecting") ?? "{}");
      if (!this.reconnecting || typeof this.reconnecting !== "object" || Array.isArray(this.reconnecting)) this.reconnecting = {};
      for (const state of Object.values(this.reconnecting)) state.busy = false;
    } catch { this.reconnecting = {}; }
    try { this.folded = new Set(JSON.parse(localStorage.getItem("machines.folded") ?? "[]")); } catch { this.folded = new Set(); }
    const sort = localStorage.getItem("spaces.sort");
    this.sort = SORTS.some(([key]) => key === sort) ? sort : "user";
    this.sortOpen = false;
    try {
      this.used = JSON.parse(localStorage.getItem("spaces.used") ?? "{}"); // space -> when it was last shown, ms
      if (!this.used || typeof this.used !== "object" || Array.isArray(this.used)) this.used = {};
    } catch { this.used = {}; }
    try { this.groupsFolded = new Set(JSON.parse(localStorage.getItem("groups.folded") ?? "[]")); } catch { this.groupsFolded = new Set(); }
    this.groupsOpen = false;
    this.refreshMachines(cx);
    cx.timer.every(15000, cx => this.refreshMachines(cx));
    // Refresh only when the refs could have changed (see `due`).
    cx.timer.every(250, (cx) => this.checkNew(cx));
  }

  checkNew(cx) {
    const now = Date.now();
    const sp = spaces();
    this.noteUse(sp, now);
    for (const s of sp) if (!this.shown.has(s.id)) this.born[s.id] ??= now;
    const due = this.due(now, sp, panes());
    if (due.size) this.refreshGit(due, cx);
    if (sp.some((s) => !this.shown.has(s.id)) || this.orderingDue(now)) cx.notify();
  }

  // Places whose git could have changed: new ones (a new space, a cd), where a
  // command or an agent's turn just ended (a checkout, a commit, edits), those on
  // a machine that is back, and repos in view whose fallback is due.
  due(now, sp, ps) {
    // Moved there: what it knew of that place may be old.
    const at = {};
    for (const s of sp) at[s.id] = where(s, ps);
    const keys = new Set(Object.values(at).filter((k) => JSON.parse(k)[1]));
    for (const k of Object.keys(this.git)) if (!keys.has(k)) {
      delete this.git[k];
      delete this.checked[k];
      this.unsure.delete(k);
    }
    const repos = new Set(Object.values(this.git).filter(Boolean).map((g) => g.repo));
    for (const [repo, pending] of this.watching) if (!repos.has(JSON.stringify([null, repo]))) {
      this.watching.delete(repo);
      pending.cancel();
    }
    const due = new Set([...keys].filter((k) => !(k in this.git)));
    for (const [id, k] of Object.entries(at)) if (this.at[id] && this.at[id] !== k && keys.has(k)) due.add(k);
    this.at = at;
    const spaceOf = {};
    for (const s of sp) for (const t of s.tabs ?? []) spaceOf[t.id] = s;
    const busy = {};
    for (const p of ps) {
      if (!p.terminal || !spaceOf[p.tab]) continue;
      busy[p.pane] = p.status === "working" || !(p.program?.shell || p.program?.agent);
      if (this.busy[p.pane] && !busy[p.pane]) this.sameRepo(at[spaceOf[p.tab].id], keys).forEach((k) => due.add(k));
    }
    this.busy = busy;
    for (const m of machines()) {
      const ready = m.layout === "ready";
      if (ready && this.ready[m.name] === false) for (const k of keys) if (JSON.parse(k)[0] === m.name) due.add(k);
      this.ready[m.name] = ready;
    }
    if (window().active) {
      for (const k of keys) {
        const asks = this.git[k] || this.unsure.has(k);
        if (asks && !this.folded.has(JSON.parse(k)[0]) && now - (this.checked[k] ?? 0) > FALLBACK) due.add(k);
      }
    }
    return due;
  }

  // `key` and the other places in its repo (a commit there moves their ahead/behind).
  sameRepo(key, keys) {
    const repo = this.git[key]?.repo;
    return [key, ...(repo ? [...keys].filter((k) => this.git[k]?.repo === repo) : [])];
  }

  refreshMachines(cx) {
    cx.spawn(async cx => {
      try { const r = await hc(["machine", "ls", "--json"]); if (r.code === 0) this.machines = (JSON.parse(r.stdout).machines ?? []).filter((m) => !m.temporary); } catch {}
      cx.notify();
    });
  }

  rebuilt(machine) {
    return machine?.state === "unreachable" && /^a different core answers there \("[^"]+"\)$/.test(machine.why ?? "");
  }

  reconnect(machine, cx) {
    const name = machine.name;
    if (this.reconnecting[name]?.busy) return;
    const state = this.reconnecting[name] ??= { machine, removed: false };
    state.busy = true;
    state.error = null;
    localStorage.setItem("machines.reconnecting", JSON.stringify(this.reconnecting));
    cx.notify();
    cx.spawn(async cx => {
      try {
        const ask = async args => {
          const r = await hc([...args, "--json"]);
          if (r.code !== 0) {
            let error;
            try { error = JSON.parse(r.stdout || r.stderr).error?.message; } catch {}
            throw new Error(error || r.stderr || r.stdout || "Couldn't connect.");
          }
        };
        if (!state.removed) {
          await ask(["machine", "rm", name]);
          state.removed = true;
          localStorage.setItem("machines.reconnecting", JSON.stringify(this.reconnecting));
        }
        const args = ["machine", "add"];
        if (machine.via) args.push("--via", machine.target);
        else args.push(machine.target);
        args.push("--name", name);
        if (machine.session) args.push("--session", machine.session);
        if (machine.temporary) args.push("--temp");
        await ask(args);
        this.folded.delete(name);
        localStorage.setItem("machines.folded", JSON.stringify([...this.folded]));
        delete this.reconnecting[name];
      } catch (e) {
        state.error = String(e.message ?? e);
        state.busy = false;
      }
      localStorage.setItem("machines.reconnecting", JSON.stringify(this.reconnecting));
      this.refreshMachines(cx);
      cx.notify();
    });
  }

  // One look at a time, each place once however often it was asked for meanwhile.
  refreshGit(keys, cx) {
    for (const k of keys) this.pending.add(k);
    if (this.refreshing) return;
    this.refreshing = true;
    cx.spawn(async (cx) => {
      while (this.pending.size) {
        const keys = [...this.pending];
        this.pending.clear();
        let next = 0;
        await Promise.all(Array.from({ length: Math.min(AT_ONCE, keys.length) }, async () => {
          while (next < keys.length) await this.check(keys[next++], cx);
        }));
      }
      this.refreshing = false;
      cx.notify();
    });
  }

  // One place's git: branch, ahead/behind, its repo.
  async check(key, cx) {
    const [on, cwd] = JSON.parse(key);
    this.checked[key] = Date.now();
    this.unsure.delete(key);
    try {
      // Ref-only reads avoid scanning the worktree or waking its index watch.
      // Two reads: a folder name may itself contain a newline.
      const [r, common] = await both(
        exec("git", ["rev-parse", "--path-format=absolute", "--show-toplevel"], { cwd, on }),
        exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd, on }),
      );
      if (r.code !== 0 || common.code !== 0) {
        // Only git's own "no" is remembered as no repo; anything else is asked again.
        if (!/not a git repository/i.test(r.code !== 0 ? r.stderr : common.stderr)) {
          this.unsure.add(key);
          this.git[key] ??= null;
        } else this.git[key] = null;
        return;
      }
      // The repo's own .git folder names it; a worktree's top differs from it.
      const top = r.stdout.replace(/\n$/, ""), repo = common.stdout.replace(/\n$/, "");
      const [branch, counts] = await both(
        exec("git", ["symbolic-ref", "-q", "HEAD"], { cwd, on }),
        exec("git", ["rev-list", "--left-right", "--count", "HEAD...@{upstream}"], { cwd, on }),
      );
      const name = repoName(repo);
      const [ahead, behind] = counts.code === 0 ? counts.stdout.trim().split(/\s+/).map(Number) : [0, 0];
      const info = { name, branch: branch.code === 0 ? branch.stdout.trim().replace(/^refs\/heads\//, "") : "(detached)", ahead, behind, repo: JSON.stringify([on, repo]), linked: repo !== `${top}/.git` };
      this.git[key] = info;
      if (!on) this.watch(repo, cx);
    } catch {
      // Couldn't ask (the machine is away): keep what it showed, look again later.
      this.git[key] ??= null;
      this.unsure.add(key);
    }
  }

  watch(repo, cx) {
    if (this.watching.has(repo)) return;
    const pending = watchFolder(repo);
    this.watching.set(repo, pending);
    cx.spawn(async (cx) => {
      let current = pending;
      try {
        for (;;) {
          await current;
          if (this.watching.get(repo) !== current) return;
          const mine = JSON.stringify([null, repo]);
          const keys = Object.keys(this.git).filter((k) => this.git[k]?.repo === mine);
          if (!keys.length) break;
          this.refreshGit(keys, cx);
          current = watchFolder(repo);
          this.watching.set(repo, current);
        }
      } catch {}
      if (this.watching.get(repo) === current) this.watching.delete(repo);
    });
  }

  // Herdr's space menu with the space's group added (popups.js).
  menu(w, g, tree) {
    openRole("space", { id: w.id, git: g ? (g.linked ? "linked" : "main") : null, nested: Boolean(tree) });
  }

  orderingDue(now) {
    return this.ordering && now - this.ordering.at >= 1000
      && this.ordering.machines.every(name => machines().some(m => m.name === name && m.layout === "ready"));
  }

  // Spaces in order, each worktree space moved under its main checkout's, and
  // each group's spaces together (byGroup).
  ordered() {
    const sp = spaces(), ps = panes();
    const ready = (w) => this.shown.has(w.id) || where(w, ps) in this.git || Date.now() - (this.born[w.id] ??= Date.now()) > 1500;
    for (const w of sp) if (!this.shown.has(w.id) && ready(w)) this.shown.add(w.id);
    const list = sp.map((w, i) => ({ w, i, g: this.git[where(w, ps)] ?? null }));
    const mains = new Set(list.filter((r) => r.g && !r.g.linked).map((r) => r.g.repo));
    const nested = (r) => r.g?.linked && mains.has(r.g.repo);
    const nest = [];
    const placed = new Set(); // repos whose worktrees are listed (under the first of its spaces)
    for (const r of list) {
      if (nested(r)) continue;
      nest.push({ ...r, tree: null });
      if (!r.g || r.g.linked || placed.has(r.g.repo)) continue;
      placed.add(r.g.repo);
      const kids = list.filter((k) => nested(k) && k.g.repo === r.g.repo);
      kids.forEach((k, n) => nest.push({ ...k, tree: n === kids.length - 1 ? "└─" : "├─" }));
    }
    const out = byGroup(nest, this.groupState());
    // Simulate the batch so later indexes include earlier moves. An attempted
    // write can lose a sync conflict: allow the echo to settle before retrying.
    const order = sp.map(w => w.id);
    const target = out.map(r => r.w.id);
    const key = JSON.stringify([order, target, machines()]);
    if (order.every((id, i) => id === target[i])) {
      this.ordering = null;
    } else if (this.ordering?.key !== key || this.orderingDue(Date.now())) {
      const moved = new Set();
      this.ordering = { key, at: Date.now(), machines: [] };
      for (let i = 0; i < out.length; i++) {
        const from = order.indexOf(out[i].w.id);
        if (from === i) continue;
        run("space.move", { id: out[i].w.id, index: i + 1 });
        moved.add(out[i].w.machine ?? null);
        order.splice(i, 0, order.splice(from, 1)[0]);
      }
      this.ordering.machines = [...moved];
    }
    return out.filter(r => this.shown.has(r.w.id));
  }

  // When each space was last shown: the time it was opened, and again when it was left.
  noteUse(sp, now) {
    const active = sp.find((s) => s.active)?.id ?? null;
    if (active === this.lastActive) return;
    if (this.lastActive) this.used[this.lastActive] = now;
    if (active) this.used[active] = now;
    this.lastActive = active;
    // Closed spaces are forgotten, except on a machine whose spaces can't be read now.
    const ids = new Set(sp.map((s) => s.id));
    const ready = new Set(machines().filter((m) => m.layout === "ready").map((m) => m.name ?? ""));
    for (const id of Object.keys(this.used)) {
      const slash = id.indexOf("/");
      if (!ids.has(id) && ready.has(slash < 0 ? "" : id.slice(0, slash))) delete this.used[id];
    }
    localStorage.setItem("spaces.used", JSON.stringify(this.used));
  }

  // Last used: shown (the shown space is in use now), or an agent in it changed state.
  lastUsed(w) {
    if (w.active) return Infinity;
    return Math.max(this.used[w.id] ?? 0, ...(w.tabs ?? []).map((c) => c.changed_at ?? 0));
  }

  // The rows in the chosen sort, within each group, each worktree still under its
  // checkout. Only the list changes: the saved order isn't touched.
  arranged(rows) {
    const runs = [];
    for (const r of rows) {
      if (runs.length && runs.at(-1)[0].group === r.group) runs.at(-1).push(r);
      else runs.push([r]);
    }
    return runs.flatMap((run) => this.sortRun(run));
  }

  sortRun(rows) {
    const by = {
      name: (a, b) => byName(a.w.name, b.w.name) || a.i - b.i,
      recent: (a, b) => this.lastUsed(b.w) - this.lastUsed(a.w) || a.i - b.i,
    }[this.sort];
    if (!by) return rows;
    // A checkout and its worktrees move together, the worktrees sorted among themselves.
    const families = [];
    for (const r of rows) {
      const last = families.at(-1);
      if (r.tree && last && last[0].g?.repo === r.g?.repo) last.push(r);
      else families.push([r]);
    }
    const sorted = families.map((f) => [f[0], ...f.slice(1).sort(by)]);
    // A family goes by its checkout's name, or by its most recently used space.
    const lead = (f) => this.sort === "name" ? f[0] : f.reduce((a, b) => (by(a, b) <= 0 ? a : b));
    sorted.sort((a, b) => by(lead(a), lead(b)));
    return sorted.flatMap((f) => f.map((r, n) => (r.tree ? { ...r, tree: n === f.length - 1 ? "└─" : "├─" } : r)));
  }

  // Dragging changes the saved order, so it's only offered while the list shows it.
  canDrag() {
    return this.sort === "user";
  }

  sortBy(key) {
    this.sort = key;
    this.sortOpen = false;
    localStorage.setItem("spaces.sort", key);
  }

  // The rows, under a header per machine once one isn't this computer.
  grouped(t, collapsed) {
    const rows = this.arranged(this.ordered());
    this.lastRows = rows; // what a drop or a suggestion goes by
    const draw = (r) => (collapsed ? this.compact(r, t) : this.row(r, t));
    // Where the active space's row lands among the children this returns: the list scrolls by its direct
    // children, and machine headers, login notes and loading rows count too.
    this.activeAt = -1;
    let before = 0;
    const remote = [...new Set([...rows.map(r => r.w.machine).filter(Boolean), ...this.machines.map(m => m.name), ...Object.keys(this.reconnecting)])].sort();
    const loading = m => {
      const layout = machines().find(k => k.name === m)?.layout;
      return layout === "loading" || (!layout && this.machines.some(k => k.name === m && k.state === "connected"))
        || spaces().some(s => (s.machine ?? null) === m && !this.shown.has(s.id));
    };
    const loadingRow = m => h_flex().id(`machine-loading-${m ?? "local"}`).h(28).flex_none().px(collapsed ? 0 : 8).items_center().when(collapsed, el => el.justify_center()).text_size(12).text_color(t.dim).child(collapsed ? "…" : "Loading…");
    if (!remote.length) {
      if (loading(null) && !rows.length) return [loadingRow(null)];
      const { items, active } = this.sectioned(rows, null, draw, t, collapsed);
      this.activeAt = active;
      return items;
    }
    const machineNames = [null, ...remote];
    return machineNames.flatMap((m) => {
      const mine = rows.filter((r) => (r.w.machine ?? null) === m);
      const repair = this.reconnecting[m];
      const machine = this.machines.find(k => k.name === m) ?? repair?.machine;
      const connected = !m || machine?.state === "connected";
      const rebuilt = this.rebuilt(machine) || !!repair;
      const login = machine?.state === "needs_login" ? `hc machine login ${m}` : null;
      const folded = this.folded.has(m);
      const icon = svg(`mods/workspace-chrome/${m ? "server" : "monitor"}.svg`).size(13).flex_none();
      const badge = div().absolute().right(-3).bottom(-2).size(6).rounded(3).border_1().border_color(t.chrome).bg(connected ? t.ansi2 : t.dim);
      const head = h_flex().id(`machine-${m ?? "local"}`).h(26).flex_none().px(collapsed ? 0 : 8).gap(7).items_center().text_size(11).text_color(t.dim)
        .when(collapsed, el => el.mt(4).w(RAIL_CELL).justify_center().rounded(6).tooltip(login ? `${m} needs a login: run ${login}. Click for Copy.` : m ? `${m} · ${connected ? "connected" : (machine?.state ?? "asleep").replace(/_/g, " ")}` : "This computer"))
        .cursor_pointer().hover(s => s.bg(t.hover))
        .on_click((_e, cx) => {
          if (collapsed && login) { run("app.settings", { section: "machines" }); return; }
          folded ? this.folded.delete(m) : this.folded.add(m);
          localStorage.setItem("machines.folded", JSON.stringify([...this.folded]));
          cx.notify();
        })
        .when(machine?.keeps_running_after_logout === false, el => el.child(div().id(`machine-logout-${m}`)
          .flex_none().text_color(t.blocked).tooltip("Agents stop when you disconnect. Click for the fix.")
          .on_click((_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "machine-add", kind: "dialog", width: 560 }); }).child("⚠")))
        .when(!collapsed, el => el.child(icon))
        .when(collapsed, el => el.child(div().relative().flex_none().child(icon).when(Boolean(m), el => el.child(badge))))
        .when(!collapsed, el => el.child(div().flex_1().truncate().child(m ?? "This computer"))
          .when(!connected && !rebuilt && !login, el => el.child(div().flex_none().child((machine?.state ?? "asleep").replace(/_/g, " "))))
          .when(rebuilt, el => el.child(h_flex().flex_none().gap(3).items_center()
            .child(div().max_w(140).truncate().child(repair?.error || "rebuilt ·"))
            .child(div().id(`machine-connect-${m}`).text_color(repair?.error ? t.blocked : t.muted)
              .hover(s => s.text_color(t.foreground))
              .tooltip(repair?.error || "This machine was rebuilt or replaced. Click to connect to the new one.")
              .on_click((_e, cx) => { cx.stop_propagation(); this.reconnect(machine, cx); })
              .child(repair?.busy ? "Connecting…" : "Connect"))))
          .when(connected, el => el.child(div().id(`machine-add-${m ?? "local"}`).flex_none().px(4).rounded(4).hover(s => s.bg(t.hover).text_color(t.foreground))
            .on_click((_e, cx) => { cx.stop_propagation(); run("space.new", { machine: m ?? "" }); }).child("+")))
          .child(div().size(6).rounded(3).flex_none().bg(connected ? t.ansi2 : t.dim))
          .child(svg(`mods/workspace-chrome/chevron-${folded ? "right" : "down"}.svg`).size(11).flex_none()));
      const empty = h_flex().id(`machine-new-${m ?? "local"}`).h(28).flex_none().px(collapsed ? 0 : 8).gap(7).items_center().rounded(7)
        .text_size(12).text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground))
        .on_click(() => run("space.new", { machine: m ?? "" }))
        .when(collapsed, el => el.w(RAIL_CELL).rounded(6).justify_center().tooltip(`New space on ${m ?? "this computer"}`)
          .child(h_flex().size(18).rounded(5).border_1().border_color(t.dim).items_center().justify_center()
            .child(svg("mods/workspace-chrome/plus.svg").size(10))))
        .when(!collapsed, el => el.child(svg("mods/workspace-chrome/plus.svg").size(12)).child("New space there"));
      if (!collapsed && rebuilt) { before += 1; return [head]; }
      const cell = collapsed ? railCell : (el) => el;
      const guidance = !collapsed && login ? [v_flex().px(8).pb(6).gap(3).flex_none()
        .child(div().text_size(11).text_color(t.blocked).child("needs a login: run"))
        .child(h_flex().gap(5).items_center()
          .child(div().flex_1().min_w(0).truncate().tooltip(login).text_size(11).text_color(t.muted).child(login))
          .child(div().id(`machine-login-copy-${m}`).flex_none().px(5).py(2).rounded(4)
            .text_size(11).text_color(t.foreground).bg(t.raised).cursor_pointer().hover(s => s.bg(t.hover))
            .on_click((_e, cx) => { cx.stop_propagation(); cx.write_to_clipboard(login); this.copiedLogin = login; cx.notify(); })
            .child(this.copiedLogin === login ? "Copied" : "Copy")))] : [];
      const section = folded || !mine.length ? null : this.sectioned(mine, m, draw, t, collapsed);
      const items = [cell(head), ...guidance, ...(folded ? [] : section ? section.items : [loading(m) ? loadingRow(m) : cell(empty)])];
      const first = section ? section.active : -1;
      if (first >= 0) this.activeAt = before + 1 + guidance.length + first;
      before += items.length;
      return items;
    });
  }

  // Only what's unusual, after the name: "herdr \u00b7 spike \u21912 \u21931". The repo or
  // branch goes when the name already says it (a worktree is named after its branch),
  // and master/main go: nearly every space is on one. When the row is full, it
  // and the name both start from their text's width and give way in proportion.
  gitTail(g, tree, name, t) {
    const raw = g.branch ?? "detached";
    const fullName = name.toLowerCase();
    const emoji = EMOJI.exec(name)?.[0];
    const label = emoji ? name.slice(emoji.length).trim().toLowerCase() : fullName;
    const same = (a) => {
      const text = a.toLowerCase();
      return text === fullName || text === label;
    };
    const branch = same(raw) || raw === "master" || raw === "main" ? "" : raw;
    const repo = tree || same(g.name) ? "" : g.name;
    const where = [repo, branch].filter(Boolean).join(" \u00b7 ");
    return h_flex()
      .flex_auto()
      .min_w(where ? SIDE_MIN : 0)
      .gap(5)
      .justify_end()
      .items_center()
      .text_size(11.5)
      .text_color(t.dim)
      .when(Boolean(where), (el) => el.child(div().min_w(0).truncate().child(where)))
      .when(g.ahead > 0, (el) => el.child(div().flex_none().text_color(t.ansi2).child(`\u2191${g.ahead}`)))
      .when(g.behind > 0, (el) => el.child(div().flex_none().text_color(t.ansi1).child(`\u2193${g.behind}`)));
  }

  row({ w, i, g, tree, group }, t) {
    const on = w.active;
    const fromIndex = this.pressed === null ? -1 : spaces().findIndex(s => s.id === this.pressed);
    const colors = shared("space.colors") ?? {};
    const color = colors[w.id] ?? "ansi6";
    const dot = dots();
    // A dot takes the theme's color, as Herdr's does; a letter needs the strong one under it.
    const fill = color.startsWith("#") ? color : dot ? (t[color] ?? MARK[color]) : (MARK[color] ?? t[color]);
    // With dots, a leading emoji is the mark, so the name goes on without it.
    const emoji = dot && !tree ? EMOJI.exec(w.name)?.[0] : null;
    return v_flex()
      .relative()
      .id(`space-${w.id}`)
      .px(8)
      .h(rowHeight({ tree }))
      .flex_none()
      .justify_center()
      .rounded(8)
      .when(on, (el) => el.bg(t.selected))
      .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
      .when(this.pressed === w.id && this.over !== w.id, (el) => el.opacity(0.5))
      .when(this.pressed !== null && this.over === w.id && this.pressed !== w.id, (el) => el.child(
        div().absolute().left(0).right(0).h(2).bg(t.accent)
          .when(fromIndex < i, line => line.bottom(0))
          .when(fromIndex > i, line => line.top(0)),
      ))
      .on_mouse_down("left", () => {
        this.pressed = w.id;
        this.over = w.id;
      })
      .on_mouse_move((_e, cx) => {
        if (!this.canDrag()) return;
        const source = spaces().find(s => s.id === this.pressed);
        const over = source && (source.machine ?? null) === (w.machine ?? null) ? w.id : null;
        if (this.pressed !== null && this.over !== over) {
          this.over = over;
          cx.notify();
        }
      })
      .on_mouse_up("left", (_e, cx) => {
        const from = this.pressed;
        const over = this.over;
        this.pressed = null;
        this.over = null;
        if (from !== null && over === w.id && from !== w.id) {
          this.dropInto(from, group);
          const index = spaces().findIndex(s => s.id === w.id);
          if (index !== -1) run("space.move", { id: from, index: index + 1 });
        } else if (from === w.id) run("space.select", { id: w.id });
        cx.notify();
      })
      .on_mouse_down("right", () => this.menu(w, g, tree))
      .child(
        h_flex()
          .gap(9)
          .items_center()
          .when(Boolean(tree), el => el.pl(22).child(svg("mods/workspace-chrome/branch.svg").size(13).flex_none().text_color(t.dim)))
          .when(!tree && !dot, el => el.child(h_flex().size(18).flex_none().rounded(5).bg(fill).items_center().justify_center().text_size(10.5).font_bold().text_color("#ffffff").child(spaceAvatar(w.name))))
          .when(!tree && dot, el => el.child(h_flex().w(15).flex_none().items_center().justify_center()
            .child(emoji ? div().text_size(13).child(emoji) : div().size(9).rounded(3).bg(fill))))
          .child(div().flex_initial().min_w(SIDE_MIN).truncate().text_color(t.foreground).child(emoji ? w.name.slice(emoji.length).trimStart() : w.name))
          .child(g ? this.gitTail(g, tree, w.name, t) : div().flex_1())
          .when(this.asleep?.has(w.id), el => el.child(div().id(`nap-${w.id}`).flex_none().text_size(11)
            .tooltip(this.asleep.get(w.id) === 1 ? "An agent is asleep here" : `${this.asleep.get(w.id)} agents are asleep here`).child("💤"))),
      );
  }

  compact({ w, i }, t) {
    return railCell(h_flex()
      .id(`space-${w.id}`)
      .relative()
      .w(RAIL_CELL)
      .h(26)
      .rounded(6)
      .justify_center()
      .items_center()
      .when(w.active, (el) => el.bg(t.selected))
      .when(!w.active, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click(() => run("space.select", { id: w.id }))
      .child(div().text_color(w.active ? t.foreground : t.muted).child(String(i + 1)))
      .child(this.asleep?.has(w.id) && glyph(w.status) === "·"
        ? div().absolute().right(2).text_size(8).child("💤")
        : div().absolute().right(5).text_color(tone(t, w.status)).child(glyph(w.status))));
  }

  // The header's buttons: sort, new space.
  tool(id, icon, tip, lit, t) {
    return div().id(id).size(26).flex_none().flex().items_center().justify_center().rounded(6)
      .when(lit, el => el.text_color(t.foreground))
      .hover(s => s.bg(t.hover).text_color(t.foreground)).tooltip(tip)
      .child(svg(icon).size(14));
  }

  sortMenu(t) {
    const label = SORTS.find(([key]) => key === this.sort)[1];
    return Popover.new("space-sort").anchor("top_right").open(this.sortOpen)
      .on_open_change((open, cx) => { this.sortOpen = open; cx.notify(); })
      .trigger(this.tool("space-sort-button", `mods/${MOD}/arrow-up-down.svg`, `Sort: ${label}`, this.sort !== "user", t))
      .content(v_flex().id("space-sort-menu").mt(4).w(170).p(4).gap(1).rounded(8).border_1().border_color(t.border).bg(t.popover).shadow_lg()
        .text_size(12.5).text_color(t.foreground)
        .child(div().px(8).pt(3).pb(4).text_size(11).text_color(t.dim).child("Sort spaces by"))
        .children(SORTS.map(([key, name]) => h_flex().id(`space-sort-${key}`).h(26).px(8).gap(8).items_center().rounded(5).cursor_pointer()
          .hover(s => s.bg(t.hover))
          .on_click((_e, cx) => { this.sortBy(key); cx.notify(); })
          .child(div().flex_1().child(name))
          .when(this.sort === key, el => el.child(svg("mods/workspace-chrome/check.svg").size(12).flex_none().text_color(t.accent))))));
  }

  // ---- Groups (what they are: groups.js; their menus and dialogs: popups.js)

  groupState() {
    return readGroups(shared(GROUPS));
  }

  setGroups(state) {
    setShared(GROUPS, state);
  }

  // A closed space leaves its group (see forget()).
  forgetClosed(sp) {
    this.seen ??= new Set();
    const ready = new Set(machines().filter((m) => m.layout === "ready").map((m) => m.name ?? ""));
    const state = this.groupState();
    const kept = forget(state, this.seen, sp, ready);
    for (const s of sp) this.seen.add(s.id);
    if (kept !== state) this.setGroups(kept);
  }

  // A space dropped among a group's spaces, or on its header, joins it (null: none).
  // A worktree under its checkout goes with the checkout instead.
  dropInto(id, group) {
    const source = this.lastRows?.find((r) => r.w.id === id);
    if (!source || source.tree || (source.group ?? null) === (group ?? null)) return;
    this.setGroups(assign(this.groupState(), [id], group ?? null));
  }

  foldGroup(key) {
    this.groupsFolded ??= new Set();
    if (this.groupsFolded.has(key)) this.groupsFolded.delete(key);
    else this.groupsFolded.add(key);
    localStorage.setItem("groups.folded", JSON.stringify([...this.groupsFolded]));
  }

  // One machine's rows under their groups' headers: the groups in their order, then
  // "Other" for spaces in none. A folded group still shows its active space. Without
  // groups (or, on another machine, with none of its spaces in one), the rows as
  // Herdr draws them. `active`: the active row's place in `items`.
  sectioned(rows, m, draw, t, collapsed) {
    const state = this.groupState();
    if (!state.groups.length || (m !== null && !rows.some((r) => r.group))) return { items: rows.map(draw), active: rows.findIndex((r) => r.w.active) };
    const folded = this.groupsFolded ?? new Set();
    const items = [];
    let active = -1;
    for (const g of [...state.groups, null]) {
      const mine = rows.filter((r) => (r.group ?? null) === (g?.id ?? null));
      // An empty group shows once, on this computer, so there's a header to drop on.
      if (!mine.length && (!g || m !== null)) continue;
      const shut = folded.has(g?.id ?? OTHER);
      items.push(this.groupHead(g, mine, m, shut, items.length === 0, t, collapsed));
      for (const r of shut ? mine.filter((r) => r.w.active) : mine) {
        if (r.w.active) active = items.length;
        items.push(draw(r));
      }
      if (!mine.length && !collapsed) items.push(div().id(`group-empty-${g.id}`).h(26).flex_none().pl(28).flex().items_center()
        .text_size(11.5).text_color(t.dim).child("Right-click a space to add it"));
    }
    return { items, active };
  }

  // A group's header: click folds it, right-click for its menu, drop a space on it
  // to move the space in. Folded, it shows a ● when an agent in it is blocked or done,
  // and a 💤 when one is asleep.
  groupHead(g, rows, m, shut, first, t, collapsed) {
    const key = g?.id ?? OTHER;
    const name = g?.name ?? "Other";
    const target = `group:${m ?? ""}:${key}`;
    const calls = rows.some((r) => r.w.status === "blocked") ? "blocked" : rows.some((r) => r.w.status === "done") ? "done" : null;
    const head = h_flex().id(`group-${m ?? "local"}-${key}`).flex_none().items_center().cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .when(this.pressed !== null && this.over === target, (el) => el.border_1().border_color(t.accent))
      .on_click((_e, cx) => { this.foldGroup(key); cx.notify(); })
      .on_mouse_down("right", () => { if (g) openRole("group", { group: g.id }); })
      .on_mouse_move((_e, cx) => {
        if (!this.canDrag() || this.pressed === null) return;
        const source = spaces().find((s) => s.id === this.pressed);
        const over = source && (source.machine ?? null) === m ? target : null;
        if (this.over !== over) {
          this.over = over;
          cx.notify();
        }
      })
      .on_mouse_up("left", (_e, cx) => {
        if (this.pressed === null || this.over !== target) return;
        this.dropInto(this.pressed, g?.id ?? null);
        this.pressed = null;
        this.over = null;
        cx.notify();
      });
    const alert = shut && Boolean(calls);
    const napping = shut && rows.some((r) => this.asleep?.has(r.w.id));
    if (collapsed) {
      return railCell(head.relative().w(RAIL_CELL).h(18).mt(first ? 2 : 6).rounded(5).justify_center()
        .text_size(9.5).font_semibold().text_color(t.dim)
        .tooltip(`${name} · ${rows.length} space${rows.length === 1 ? "" : "s"}${shut ? " · folded" : ""}`)
        .child([...name].slice(0, 3).join(""))
        .when(alert, (el) => el.child(div().absolute().right(0).top(-3).text_size(8).text_color(tone(t, calls)).child("●")))
        .when(napping && !alert, (el) => el.child(div().absolute().right(-2).top(-4).text_size(7).child("💤"))));
    }
    return head.h(26).mt(first ? 0 : 6).px(8).gap(6).rounded(6).text_size(11.5).text_color(t.dim)
      .child(svg(`mods/workspace-chrome/chevron-${shut ? "right" : "down"}.svg`).size(11).flex_none())
      .child(div().flex_1().min_w(0).truncate().font_semibold().text_color(t.muted).child(name))
      .when(napping, (el) => el.child(div().flex_none().text_size(10).child("💤")))
      .when(alert, (el) => el.child(div().flex_none().text_color(tone(t, calls)).child("●")))
      .child(div().flex_none().child(String(rows.length)));
  }

  // What a suggestion goes by: each listed space's project folder, its repo's when in git.
  proposals() {
    const ps = panes();
    const projects = (this.lastRows ?? []).filter((r) => !r.tree).map(({ w, g }) => ({
      id: w.id, name: w.name, machine: w.machine ?? null, dir: g ? repoDir(JSON.parse(g.repo)[1]) : place(w, ps),
    }));
    return suggest(projects, this.groupState(), home());
  }

  // The header's Groups menu.
  groupsMenu(t) {
    const state = this.groupState();
    const keys = [...state.groups.map((g) => g.id), OTHER];
    const item = (id, icon, label, act) => h_flex().id(`space-groups-${id}`).h(26).px(8).gap(8).items_center().rounded(5).cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { this.groupsOpen = false; act(); cx.notify(); })
      .child(svg(icon.includes("/") ? icon : `mods/workspace-chrome/${icon}.svg`).size(13).flex_none().text_color(t.muted))
      .child(div().flex_1().child(label));
    const setAll = (fold) => () => {
      this.groupsFolded = new Set(fold ? keys : []);
      localStorage.setItem("groups.folded", JSON.stringify([...this.groupsFolded]));
    };
    return Popover.new("space-groups").anchor("top_right").open(this.groupsOpen)
      .on_open_change((open, cx) => { this.groupsOpen = open; cx.notify(); })
      .trigger(this.tool("space-groups-button", "mods/workspace-chrome/layers.svg", "Groups", false, t))
      .content(v_flex().id("space-groups-menu").mt(4).w(200).p(4).gap(1).rounded(8).border_1().border_color(t.border).bg(t.popover).shadow_lg()
        .text_size(12.5).text_color(t.foreground)
        .child(div().px(8).pt(3).pb(4).text_size(11).text_color(t.dim).child("Groups"))
        .child(item("new", "folder-plus", "New group…", () => openRole("name")))
        .child(item("suggest", "folder", "Suggest from folders…", () => openRole("suggest", { proposals: this.proposals() })))
        .when(state.groups.length > 0, (el) => el
          .child(item("fold", "chevron-right", "Fold all", setAll(true)))
          .child(item("unfold", "chevron-down", "Unfold all", setAll(false)))));
  }

  render(cx) {
    if (this.role) return this.role.render(cx);
    const t = theme();
    const collapsed = narrow();
    const palette = ["ansi6", "ansi3", "ansi4", "ansi5", "ansi2", "ansi1"];
    const sp = spaces();
    this.noteUse(sp, Date.now());
    this.forgetClosed(sp);
    const ids = new Set(sp.map(p => p.id));
    const kept = Object.fromEntries(Object.entries(shared("space.colors") ?? {}).filter(([id]) => ids.has(id)));
    let changed = Object.keys(kept).length !== Object.keys(shared("space.colors") ?? {}).length;
    for (const p of sp) {
      if (kept[p.id] || p.name === "~") continue;
      const uses = c => Object.values(kept).filter(v => v === c).length;
      kept[p.id] = palette.reduce((best, c) => uses(c) < uses(best) ? c : best);
      changed = true;
    }
    if (changed) setShared("space.colors", kept);
    this.asleep = asleepIn(terminals(), agents());
    const list = this.grouped(t, collapsed);
    // Bring the active space into view when it, or its place in the list, changes; a row already in view stays put.
    const active = sp.find(p => p.active)?.id;
    if (active !== this.revealed || this.activeAt !== this.revealedAt) {
      this.revealed = active;
      this.revealedAt = this.activeAt;
      if (this.activeAt >= 0) this.scroll.scroll_to_item(this.activeAt);
    }
    return v_flex().size_full().min_h(0).bg(t.chrome).text_size(13)
      .when(wantsSearch(props()?.search, collapsed), el => el.child(searchRow(t, find(layout(), "sidebar")?.size?.px ?? 268)))
      .child(h_flex().h(31).pl(16).pr(10).items_center().justify_between().text_size(11.5).text_color(t.dim)
        .when(collapsed, el => el.pl(0).pr(0).justify_center())
        .when(!collapsed, el => el.child(div().flex_1().min_w(0).truncate().child("Spaces"))
          .child(this.groupsMenu(t))
          .child(this.sortMenu(t)))
        .child(this.tool("space-new", "mods/workspace-chrome/plus.svg", "New space", false, t).on_click(() => run("space.new"))))
      .child(v_flex().flex_1().min_h(0).px(collapsed ? 0 : 8).pb(14).overflow_y_scrollbar().mode("always").track_scroll(this.scroll)
        // A block above (another mod's) growing, or the window resizing, shrinks this list and can push the active space out.
        .on_size_change((_size, cx) => { if (this.activeAt >= 0) { this.scroll.scroll_to_item(this.activeAt); cx.notify(); } })
        .on_mouse_up("left", (_e, cx) => { this.pressed = null; cx.notify(); })
        .children(list));
  }
}
