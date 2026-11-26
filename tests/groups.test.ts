import { test, expect } from "bun:test";
import { readGroups, addGroup, renameGroup, removeGroup, moveGroup, assign, forget, byGroup, suggest, named } from "../mods/spaces-powerusers/groups.js";

const empty = { groups: [], of: {} };
const two = { groups: [{ id: "g1", name: "Acme" }, { id: "g2", name: "Globex" }], of: { a: "g1", b: "g2" } };

test("broken or unknown saved groups read as none", () => {
  for (const raw of [null, 42, "old shape", [], { groups: "x" }, { groups: [null, 3, { id: 1, name: "n" }, { id: "g1" }] }]) {
    expect(readGroups(raw)).toEqual(empty);
  }
  // A space pointing at a group that isn't there is in none; a repeated id counts once.
  expect(readGroups({ groups: [{ id: "g1", name: "Acme" }, { id: "g1", name: "again" }], of: { a: "g1", b: "gone", c: 7 } }))
    .toEqual({ groups: [{ id: "g1", name: "Acme" }], of: { a: "g1" } });
  expect(readGroups({ groups: [{ id: "g1", name: "Acme" }], of: [] })).toEqual({ groups: [{ id: "g1", name: "Acme" }], of: {} });
});

test("new groups get unused ids and tidy names, and can start with spaces in them", () => {
  const [one, id] = addGroup(empty, "  Bright   Solutions ", ["a", "b"]);
  expect(id).toBe("g1");
  expect(one).toEqual({ groups: [{ id: "g1", name: "Bright Solutions" }], of: { a: "g1", b: "g1" } });
  // After a delete, ids still don't collide.
  const [next, id2] = addGroup({ groups: [{ id: "g2", name: "x" }], of: {} }, "y");
  expect([id2, next.groups.map((g) => g.id)]).toEqual(["g3", ["g2", "g3"]]);
  expect(named(one, "bright solutions")?.id).toBe("g1");
});

test("rename, move, delete and assign leave everything else as it was", () => {
  expect(renameGroup(two, "g2", " Omni ").groups).toEqual([{ id: "g1", name: "Acme" }, { id: "g2", name: "Omni" }]);
  expect(moveGroup(two, "g2", -1).groups.map((g) => g.id)).toEqual(["g2", "g1"]);
  expect(moveGroup(two, "g1", -1)).toBe(two);
  expect(moveGroup(two, "g2", 1)).toBe(two);
  expect(removeGroup(two, "g1")).toEqual({ groups: [{ id: "g2", name: "Globex" }], of: { b: "g2" } });
  expect(assign(two, ["a", "c"], "g2").of).toEqual({ a: "g2", b: "g2", c: "g2" });
  expect(assign(two, ["a"], null).of).toEqual({ b: "g2" });
  expect(two.of).toEqual({ a: "g1", b: "g2" });
});

test("a space leaves its group only once it was seen open and its machine's spaces can be read", () => {
  const state = { groups: [{ id: "g1", name: "Acme" }], of: { a: "g1", never: "g1", "cloud/r": "g1" } };
  const ready = new Set([""]);
  // At start nothing was seen: a missing space may just not be listed yet.
  expect(forget(state, new Set(), [], ready)).toBe(state);
  const seen = new Set(["a", "never", "cloud/r"]);
  expect(forget(state, seen, [{ id: "never" }], ready).of).toEqual({ never: "g1", "cloud/r": "g1" });
  expect(forget(state, seen, [{ id: "never" }], new Set(["", "cloud"])).of).toEqual({ never: "g1" });
  expect(forget(state, seen, [{ id: "a" }, { id: "never" }, { id: "cloud/r" }], ready)).toBe(state);
});

const row = (id: string, tree: string | null = null) => ({ w: { id }, tree });
const ids = (rows: any[]) => rows.map((r) => `${r.w.id}:${r.group ?? "-"}`);

test("groups come in their order, then spaces in none; each keeps its spaces' order and worktrees go with their checkout", () => {
  const state = { groups: [{ id: "g1", name: "Acme" }, { id: "g2", name: "Globex" }], of: { b: "g2", main: "g1", d: "g1", wt: "g2" } };
  const rows = [row("a"), row("b"), row("main"), row("wt", "├─"), row("wt2", "└─"), row("c"), row("d")];
  expect(ids(byGroup(rows, state))).toEqual(["main:g1", "wt:g1", "wt2:g1", "d:g1", "b:g2", "a:-", "c:-"]);
  expect(ids(byGroup(rows, empty))).toEqual(["a:-", "b:-", "main:-", "wt:-", "wt2:-", "c:-", "d:-"]);
});

test("suggestions group by the project's parent folder, never a home folder, and skip spaces already in a group", () => {
  const p = (id: string, dir: string, machine: string | null = null) => ({ id, name: id.toUpperCase(), machine, dir });
  const projects = [
    p("website", "/home/me/Initech/website"),
    p("crm", "/home/me/Initech/CRM/"),
    p("shop", "/home/me/Initech/shop"),
    p("amp1", "/home/me/code/Acme/app"),
    p("amp2", "/home/me/code/Acme/portal"),
    p("grouped", "/home/me/code/Acme/legacy"),
    p("home", "/home/me"),
    p("notes", "/home/me/notes"),
    p("top", "/srv"),
    p("vps1", "/home/deploy/sites/a", "vps"),
    p("vps2", "/home/deploy/app", "vps"),
    p("vps3", "/opt/sites/b", "vps"),
  ];
  const out = suggest(projects, { groups: [{ id: "g1", name: "x" }], of: { grouped: "g1" } }, "/home/me/");
  expect(out.map((g) => [g.name, g.folder, g.machine, g.spaces.map((s) => s.id)])).toEqual([
    ["Initech", "/home/me/Initech", null, ["website", "crm", "shop"]],
    ["Acme", "/home/me/code/Acme", null, ["amp1", "amp2"]],
    ["sites", "/home/deploy/sites", "vps", ["vps1"]],
    ["sites", "/opt/sites", "vps", ["vps3"]],
  ]);
  expect(out[0].spaces[1]).toEqual({ id: "crm", name: "CRM" });
});
