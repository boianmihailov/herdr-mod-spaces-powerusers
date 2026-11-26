// Groups of spaces: what they are and where spaces go. No drawing here.
//
// Kept in shared state under GROUPS, so the sidebar and its popups (copies of
// this mod) see the same groups: { groups: [{ id, name }], of: { [space id]: group id } }.
// A group's place in `groups` is its place in the list; spaces in no group come last.

export const GROUPS = "spaces-powerusers.groups";
// The folding key of the spaces in no group.
export const OTHER = "other";

// Saved groups as they can be used: anything broken or unknown is left out.
export function readGroups(raw) {
  const groups = [];
  const ids = new Set();
  for (const g of Array.isArray(raw?.groups) ? raw.groups : []) {
    if (typeof g?.id !== "string" || typeof g.name !== "string" || ids.has(g.id)) continue;
    ids.add(g.id);
    groups.push({ id: g.id, name: g.name });
  }
  const of = {};
  const given = raw?.of && typeof raw.of === "object" && !Array.isArray(raw.of) ? raw.of : {};
  for (const [space, group] of Object.entries(given)) if (ids.has(group)) of[space] = group;
  return { groups, of };
}

export const cleanName = (name) => String(name ?? "").replace(/\s+/g, " ").trim();
export const named = (state, name) => state.groups.find((g) => g.name.toLowerCase() === cleanName(name).toLowerCase()) ?? null;

export function addGroup(state, name, spaces = []) {
  let n = state.groups.length + 1;
  while (state.groups.some((g) => g.id === `g${n}`)) n++;
  const id = `g${n}`;
  return [{ groups: [...state.groups, { id, name: cleanName(name) }], of: { ...state.of, ...Object.fromEntries(spaces.map((s) => [s, id])) } }, id];
}

export function renameGroup(state, id, name) {
  return { ...state, groups: state.groups.map((g) => (g.id === id ? { ...g, name: cleanName(name) } : g)) };
}

// Its spaces stay, in no group.
export function removeGroup(state, id) {
  return { groups: state.groups.filter((g) => g.id !== id), of: Object.fromEntries(Object.entries(state.of).filter(([, g]) => g !== id)) };
}

// One place up (-1) or down (1).
export function moveGroup(state, id, by) {
  const from = state.groups.findIndex((g) => g.id === id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= state.groups.length) return state;
  const groups = [...state.groups];
  groups.splice(to, 0, groups.splice(from, 1)[0]);
  return { ...state, groups };
}

// Into `group`, or into none with null.
export function assign(state, spaces, group) {
  const of = { ...state.of };
  for (const s of spaces) {
    if (group) of[s] = group;
    else delete of[s];
  }
  return { ...state, of };
}

// A closed space leaves its group. Only spaces seen open while the sidebar ran
// count as closed: at start, and on a machine whose spaces can't be read now, a
// space missing from the list may just not be there yet.
export function forget(state, seen, sp, ready) {
  const open = new Set(sp.map((s) => s.id));
  let changed = false;
  const of = {};
  for (const [id, group] of Object.entries(state.of)) {
    const slash = id.indexOf("/");
    if (seen.has(id) && !open.has(id) && ready.has(slash < 0 ? "" : id.slice(0, slash))) changed = true;
    else of[id] = group;
  }
  return changed ? { ...state, of } : state;
}

// The rows' families (a checkout and the worktrees listed under it) in group
// order: each group as listed, then spaces in none. Within a group, families keep
// their order. Every row gets `group`: its family's (a worktree goes with its checkout).
export function byGroup(rows, state) {
  const rank = new Map(state.groups.map((g, i) => [g.id, i]));
  const families = [];
  for (const r of rows) {
    if (r.tree && families.length) families.at(-1).push(r);
    else families.push([r]);
  }
  return families
    .map((f, n) => {
      const group = rank.has(state.of[f[0].w.id]) ? state.of[f[0].w.id] : null;
      return { f, n, group, at: group ? rank.get(group) : state.groups.length };
    })
    .sort((a, b) => a.at - b.at || a.n - b.n)
    .flatMap(({ f, group }) => f.map((r) => ({ ...r, group })));
}

// Groups proposed from the folder each space's project is in: its repo's (a
// worktree's main checkout) or, outside git, its folder. Spaces already in a group,
// spaces whose project is a home folder or at the top of the disk, and worktrees
// listed under their checkout aren't proposed. `projects`: [{ id, name, machine, dir }].
export function suggest(projects, state, home) {
  const out = new Map();
  const mine = home.replace(/\/+$/, "");
  // A home folder holds everything, so it groups nothing (another machine's: by its usual place).
  const homeLike = (path, machine) => (!machine && path === mine) || path === "/root" || /^\/(home|Users)\/[^/]+$/.test(path);
  for (const p of projects) {
    if (state.of[p.id]) continue;
    const dir = (p.dir ?? "").replace(/\/+$/, "");
    const cut = dir.lastIndexOf("/");
    const parent = dir.slice(0, cut);
    if (cut <= 0 || homeLike(dir, p.machine) || homeLike(parent, p.machine) || /^\/(home|Users)$/.test(parent)) continue;
    const key = JSON.stringify([p.machine ?? null, parent]);
    const at = out.get(key) ?? { name: parent.slice(parent.lastIndexOf("/") + 1), folder: parent, machine: p.machine ?? null, spaces: [] };
    at.spaces.push({ id: p.id, name: p.name });
    out.set(key, at);
  }
  return [...out.values()].sort((a, b) => b.spaces.length - a.spaces.length || a.name.localeCompare(b.name));
}
