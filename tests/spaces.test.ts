import { test, expect, spyOn } from "bun:test";
import { readFile } from "node:fs/promises";
import { mkdtempSync, mkdirSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { modSource } from "./source";
const source = await modSource();

type Space = { id: string; name: string; folder: string; machine?: string | null; active?: boolean };
function harness(replies: unknown[] = [], storage = new Map<string, string>(), snapshot: Space[] = [], execGit?: (...args: any[]) => Promise<unknown>, watch?: (repo: string) => Promise<string[]>) {
  const calls: string[][] = [];
  const tasks: Promise<unknown>[] = [];
  const availability = [{ name: null as string | null, layout: "ready" }];
  const moves: { id: string; index: number }[] = [];
  const handlers: Record<string, (...args: any[]) => void> = {};
  const env = { layout: null as unknown, shared: {} as Record<string, unknown>, props: null as unknown, terminals: [] as unknown[], options: {} as Record<string, unknown> };
  const overlays: unknown[] = [];
  const closed: unknown[] = [];
  // The list's scroll position: the requests the view makes are what the sidebar would scroll by.
  const ScrollHandle = { new: () => ({ calls: [] as number[], scroll_to_item(index: number) { this.calls.push(index); } }) };
  const theme = () => new Proxy({}, { get: () => "#000000" });
  const tracked: unknown[] = [];
  const labels: string[] = [];
  const element: any = new Proxy({}, { get: (_, method) => (...args: any[]) => {
    if (String(method).startsWith("on_")) handlers[String(method)] = args.at(-1);
    if (method === "track_scroll") tracked.push(args[0]);
    if (method === "when" && args[0]) args[1](element);
    if (method === "child" && typeof args[0] === "string") labels.push(args[0]);
    return element;
  } });
  const globals = {
    View: class {},
    hc: async (args: string[]) => {
      calls.push(args);
      const reply = replies.shift();
      if (reply instanceof Error) throw reply;
      return reply ?? { code: 0, stdout: "{}", stderr: "" };
    },
    localStorage: { setItem(key: string, value: string) { storage.set(key, value); }, getItem(key: string) { return storage.get(key) ?? null; } },
    spaces: () => snapshot, panes: () => [],
    run: (name: string, args: { id: string; index: number }) => {
      expect(name).toBe("space.move");
      moves.push(args);
    },
    v_flex: () => element, h_flex: () => element, div: () => element, svg: () => element, image: () => element,
    // Shared state, as every mod sees it (the groups live here).
    shared: (key: string) => env.shared[key] ?? null,
    setShared: (key: string, value: unknown) => { env.shared[key] = value; },
    machines: () => availability, exec: execGit, window: () => ({ active: true }), watchFolder: watch,
    ScrollHandle, theme, layout: () => env.layout,
    Popover: { new: () => element },
    props: () => env.props, home: () => "/home/me", terminals: () => env.terminals, agents: () => [],
    openOverlay: (spec: unknown) => { overlays.push(spec); },
    closeOverlay: (id: unknown) => { closed.push(id); },
    keys: () => [],
    // The namespace import: layoutOptions() is Herdr 0.1.19's.
    herdr: { layoutOptions: () => env.options },
    InputState: { new: ({ value }: { value: string }) => ({ value: () => value, set_selected_range() {}, on() {}, focus() {} }) },
    Input: { new: () => element },
  };
  const mod = new Function(...Object.keys(globals), `${source}; return { Spaces, SpaceMenu, GroupMenu, NameDialog, SuggestDialog };`)(...Object.values(globals));
  const Spaces = mod.Spaces;
  const view = new Spaces();
  // What init sets up for the header's sort.
  Object.assign(view, { sort: "user", sortOpen: false, used: {} });
  view.reconnecting = {};
  view.folded = new Set(["cloud"]);
  view.refreshMachines = () => {};
  const cx = { timer: { every() {} }, notify() {}, spawn(fn: (cx: unknown) => Promise<unknown>) { tasks.push(fn(cx)); } };
  return { view, calls, tasks, cx, storage, moves, handlers, snapshot, availability, env, tracked, labels, overlays, closed, mod };
}

test("git grouping reads refs for normal, detached, unborn and bare worktrees", async () => {
  // Git answers with real paths, and the temp folder is behind a link on macOS (/var -> /private/var).
  const root = realpathSync(mkdtempSync(join(tmpdir(), "herdr-spaces-")));
  const git = (cwd: string, ...args: string[]) => {
    const result = Bun.spawnSync(["git", ...args], { cwd, env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "Test", GIT_AUTHOR_EMAIL: "test@example.com", GIT_COMMITTER_NAME: "Test", GIT_COMMITTER_EMAIL: "test@example.com" } });
    if (result.exitCode) throw new Error(result.stderr.toString());
    return result.stdout.toString().trim();
  };
  const execGit = async (_command: string, args: string[], { cwd }: { cwd: string }) => {
    const result = Bun.spawnSync(["git", ...args], { cwd });
    return { code: result.exitCode, stdout: result.stdout.toString(), stderr: result.stderr.toString() };
  };
  const h = harness([], new Map(), [], execGit);
  Object.assign(h.view, { git: {}, checked: {}, unsure: new Set() });
  h.view.watch = () => {};
  const check = async (folder: string) => {
    const key = JSON.stringify([null, folder]);
    await h.view.check(key, h.cx);
    return h.view.git[key];
  };
  try {
    const repo = join(root, "repo");
    mkdirSync(repo);
    git(repo, "init", "-b", "main");
    expect(await check(repo)).toMatchObject({ branch: "main", ahead: 0, behind: 0, linked: false });
    git(repo, "commit", "--allow-empty", "-m", "base");
    git(repo, "branch", "upstream");
    git(repo, "branch", "--set-upstream-to=upstream");
    git(repo, "commit", "--allow-empty", "-m", "ahead");
    git(repo, "checkout", "upstream");
    git(repo, "commit", "--allow-empty", "-m", "behind");
    git(repo, "checkout", "main");
    git(repo, "tag", "main");
    expect(await check(repo)).toMatchObject({ name: "repo", branch: "main", ahead: 1, behind: 1, linked: false });
    const tree = join(root, "tree");
    git(repo, "worktree", "add", "-b", "topic", tree);
    expect(await check(tree)).toMatchObject({ branch: "topic", ahead: 0, behind: 0, linked: true, repo: JSON.stringify([null, join(repo, ".git")]) });
    git(tree, "checkout", "--detach");
    expect(await check(tree)).toMatchObject({ branch: "(detached)", ahead: 0, behind: 0 });
    expect(await check(root)).toBeNull();
    expect(h.view.unsure.has(JSON.stringify([null, root]))).toBe(false);
    const bare = join(root, "bare.git"), bareTree = join(root, "bare-tree");
    git(root, "clone", "--bare", repo, bare);
    expect(await check(bare)).toBeNull();
    git(bare, "worktree", "add", "-b", "bare-topic", bareTree);
    expect(await check(bareTree)).toMatchObject({ name: "bare", branch: "bare-topic", linked: true, repo: JSON.stringify([null, bare]) });
    // A bare repo hidden beside its worktrees (<project>/.bare) is named after its project.
    const project = join(root, "project"), hidden = join(project, ".bare"), projectTree = join(project, "topic");
    git(root, "clone", "--bare", repo, hidden);
    git(hidden, "worktree", "add", "-b", "project-topic", projectTree);
    expect(await check(projectTree)).toMatchObject({ name: "project", branch: "project-topic", linked: true, repo: JSON.stringify([null, hidden]) });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test.each(["--show-toplevel", "--git-common-dir"])("a failed %s keeps worktrees nested until git can answer again", async (failedRead) => {
  let failure: string | null = null;
  const snapshot = [{ id: "main", name: "main", folder: "/repo" }, { id: "tree", name: "tree", folder: "/tree" }];
  const h = harness([], new Map(), snapshot, async (_command: string, args: string[], { cwd }: { cwd: string }) => {
    if (cwd === "/repo" && args.includes(failedRead) && failure) return { code: 128, stdout: "", stderr: failure };
    const stdout = args.includes("--show-toplevel") ? cwd + "\n"
      : args.includes("--git-common-dir") ? "/repo/.git\n"
      : args[0] === "symbolic-ref" ? "refs/heads/main\n" : "0 0\n";
    return { code: 0, stdout, stderr: "" };
  });
  h.view.init({}, h.cx);
  h.view.watch = () => {};
  const main = JSON.stringify([null, "/repo"]);
  const tree = JSON.stringify([null, "/tree"]);
  await h.view.check(main, h.cx);
  await h.view.check(tree, h.cx);
  const nesting = () => h.view.ordered().map((r: any) => [r.w.id, r.tree]);
  expect(nesting()).toEqual([["main", null], ["tree", "└─"]]);
  const cached = h.view.git[main];

  failure = "fatal: unable to create thread: Too many open files";
  await h.view.check(main, h.cx);
  expect(nesting()).toEqual([["main", null], ["tree", "└─"]]);
  expect(h.view.git[main]).toBe(cached);
  expect(h.view.unsure.has(main)).toBe(true);
  expect(h.view.due(Date.now() + 60001, snapshot, []).has(main)).toBe(true);

  failure = null;
  await h.view.check(main, h.cx);
  expect(h.view.unsure.has(main)).toBe(false);
  expect(nesting()).toEqual([["main", null], ["tree", "└─"]]);

  failure = "fatal: not a git repository (or any of the parent directories): .git";
  await h.view.check(main, h.cx);
  expect(h.view.git[main]).toBeNull();
  expect(h.view.unsure.has(main)).toBe(false);
  expect(nesting()).toEqual([["main", null], ["tree", null]]);
});

test("closing spaces forgets old git state but keeps a shown worktree", () => {
  const h = harness();
  Object.assign(h.view, { git: {}, checked: {}, unsure: new Set(), watching: new Map(), at: {}, busy: {}, ready: {} });
  const key = (folder: string) => JSON.stringify([null, folder]);
  for (let i = 0; i < 75; i++) {
    const folder = "/repo-" + i, repo = folder + "/.git";
    h.view.git[key(folder)] = { repo: key(repo) };
    h.view.checked[key(folder)] = 1;
    h.view.unsure.add(key(folder));
    h.view.due(100, [{ id: "current", folder }], []);
    expect(Object.keys(h.view.git)).toEqual([key(folder)]);
    expect([...h.view.unsure]).toEqual([key(folder)]);
    expect(Object.keys(h.view.checked)).toEqual([key(folder)]);
  }
  const repo = "/repo-74/.git";
  h.view.git[key("/worktree")] = { repo: key(repo) };
  h.view.due(100, [{ id: "tree", folder: "/worktree" }], []);
  h.view.due(100, [], []);
  expect(h.view.git).toEqual({});
  expect(h.view.checked).toEqual({});
  expect(h.view.unsure.size).toBe(0);
  expect(h.view.watching.size).toBe(0);
});

test("closing 75 quiet repos cancels each watch, preserving a shown worktree and reopened watch", async () => {
  const pending = new Set<Promise<string[]>>();
  let cancelled = 0;
  const h = harness([], new Map(), [], undefined, () => {
    let settle!: (paths: string[]) => void;
    const promise = Object.assign(new Promise<string[]>(resolve => { settle = resolve; }), {
      cancel() { if (pending.delete(promise)) { cancelled++; settle([]); } },
    });
    pending.add(promise);
    return promise;
  });
  Object.assign(h.view, { git: {}, watching: new Map(), checked: {}, unsure: new Set(), at: {}, busy: {}, ready: {} });
  let refreshes = 0;
  h.view.refreshGit = () => refreshes++;
  const key = (folder: string) => JSON.stringify([null, folder]);
  for (let i = 0; i < 75; i++) {
    const repo = "/repo-" + i + "/.git", folder = "/repo-" + i;
    h.view.git[key(folder)] = { repo: key(repo) };
    h.view.git[key("/worktree")] = { repo: key(repo) };
    h.view.watch(repo, h.cx);
    h.view.watch(repo, h.cx);
    expect(pending.size).toBe(1);
    h.view.due(100, [{ id: "tree", folder: "/worktree" }], []);
    expect(pending.size).toBe(1);
    h.view.due(100, [], []);
    expect(pending.size).toBe(0);
  }
  // Reopen before the old cancelled continuation runs.
  const repo = "/repo-74/.git";
  h.view.git[key("/repo-74")] = { repo: key(repo) };
  h.view.watch(repo, h.cx);
  await Promise.resolve();
  expect(h.view.watching.has(repo)).toBe(true);
  expect(pending.size).toBe(1);
  h.view.due(100, [], []);
  await Promise.all(h.tasks);
  expect(cancelled).toBe(76);
  expect(refreshes).toBe(0);
  expect(h.view.watching.size).toBe(0);
});

const machine = { name: "cloud", id: "old", target: "user@host", session: null, via: false };

test("Connect removes then pairs the same SSH machine, ignoring repeat clicks", async () => {
  const { view, calls, tasks, cx } = harness();
  view.reconnect(machine, cx);
  view.reconnect(machine, cx);
  await Promise.all(tasks);
  expect(calls).toEqual([
    ["machine", "rm", "cloud", "--json"],
    ["machine", "add", "user@host", "--name", "cloud", "--json"],
  ]);
  expect(view.reconnecting).toEqual({});
  expect(view.folded.has("cloud")).toBe(false);
});

test("Connect preserves a via command and nondefault core session", async () => {
  const { view, calls, tasks, cx } = harness();
  view.reconnect({ ...machine, via: true, target: "ssh -p 2222 host", session: "work" }, cx);
  await Promise.all(tasks);
  expect(calls[1]).toEqual([
    "machine", "add", "--via", "ssh -p 2222 host", "--name", "cloud", "--session", "work", "--json",
  ]);
});

test("a failed removal never adds, and a failed add remains retryable without another removal", async () => {
  const failure = { code: 1, stdout: "", stderr: '{"error":{"message":"no connection"}}' };
  const removed = harness([failure]);
  removed.view.reconnect(machine, removed.cx);
  await Promise.all(removed.tasks);
  expect(removed.calls).toHaveLength(1);
  expect(removed.view.reconnecting.cloud.error).toBe("no connection");
  expect(removed.view.reconnecting.cloud.removed).toBe(false);

  const added = harness([{ code: 0 }, failure]);
  added.view.reconnect(machine, added.cx);
  await Promise.all(added.tasks);
  expect(added.view.reconnecting.cloud.machine).toEqual(machine);
  expect(added.view.reconnecting.cloud.busy).toBe(false);
  added.view.reconnect(machine, added.cx);
  await Promise.all(added.tasks);
  expect(added.calls.map(c => c[1])).toEqual(["rm", "add", "add"]);
  expect(added.view.reconnecting).toEqual({});
});

test("temporary reconnects remain temporary", async () => {
  const { view, calls, tasks, cx } = harness();
  view.reconnect({ ...machine, temporary: true }, cx);
  await Promise.all(tasks);
  expect(calls[1]).toContain("--temp");
});

test("failed pairing survives a sidebar restart and retries without removal", async () => {
  const failed = harness([{ code: 0 }, { code: 1, stderr: "core too old" }]);
  failed.view.reconnect(machine, failed.cx);
  await Promise.all(failed.tasks);
  const restarted = harness([], failed.storage);
  restarted.view.init({}, restarted.cx);
  expect(restarted.view.reconnecting.cloud.machine).toEqual(machine);
  expect(restarted.view.reconnecting.cloud.error).toBe("core too old");
  expect(restarted.view.reconnecting.cloud.busy).toBe(false);
  restarted.view.reconnect(machine, restarted.cx);
  await Promise.all(restarted.tasks);
  expect(restarted.calls.map(c => c[1])).toEqual(["add"]);
  const completed = harness([], failed.storage);
  completed.view.init({}, completed.cx);
  expect(completed.view.reconnecting).toEqual({});
});

test("unexpected transport failures clear the busy state", async () => {
  const { view, tasks, cx } = harness([new Error("offline")]);
  view.reconnect(machine, cx);
  await Promise.all(tasks);
  expect(view.reconnecting.cloud.busy).toBe(false);
  expect(view.reconnecting.cloud.error).toBe("offline");
});

function orderedHarness(ids: string[]) {
  const h = harness([], new Map(), ids.map(id => ({ id, name: id, folder: "/" + id })));
  h.view.git = {};
  h.view.shown = new Set(ids);
  h.view.born = {};
  h.view.pressed = null;
  h.view.over = null;
  const git = (id: string, repo: string, linked: boolean) => {
    const s = h.snapshot.find(s => s.id === id)!;
    h.view.git[JSON.stringify([s.machine ?? null, s.folder])] = { repo, linked };
  };
  const flush = () => {
    for (const { id, index } of h.moves.splice(0)) {
      const from = h.snapshot.findIndex(s => s.id === id);
      h.snapshot.splice(index - 1, 0, h.snapshot.splice(from, 1)[0]);
    }
  };
  const rows = () => h.view.ordered();
  const order = () => h.snapshot.map(s => s.id);
  return { ...h, git, flush, rows, order };
}

test("the sidebar reconciles a full batch once, then the core echo is a no-op", () => {
  const h = orderedHarness(["other", "a", "main", "tail", "b"]);
  h.git("main", "repo", false);
  h.git("a", "repo", true);
  h.git("b", "repo", true);
  expect(h.rows().map((r: any) => r.w.id)).toEqual(["other", "main", "a", "b", "tail"]);
  expect(h.moves).toEqual([{ id: "main", index: 2 }, { id: "b", index: 4 }]);
  h.rows();
  expect(h.moves).toHaveLength(2);
  h.flush();
  h.rows();
  expect(h.moves).toEqual([]);
  expect(h.order()).toEqual(["other", "main", "a", "b", "tail"]);
});

test("unshown spaces are preserved and orphan worktrees stay in model order", () => {
  const h = orderedHarness(["new", "orphan", "a", "main"]);
  h.view.shown.delete("new");
  h.view.born.new = Date.now();
  h.git("orphan", "elsewhere", true);
  h.git("main", "repo", false);
  h.git("a", "repo", true);
  expect(h.rows().map((r: any) => r.w.id)).toEqual(["orphan", "main", "a"]);
  h.flush();
  expect(h.order()).toEqual(["new", "orphan", "main", "a"]);
});

test("machines and duplicate main-checkout spaces keep their own order", () => {
  const h = orderedHarness(["a", "main", "main2", "remote-a", "remote-main"]);
  for (const s of h.snapshot) if (s.id.startsWith("remote-")) s.machine = "cloud";
  h.git("main", "local-repo", false);
  h.git("main2", "local-repo", false);
  h.git("a", "local-repo", true);
  h.git("remote-main", "remote-repo", false);
  h.git("remote-a", "remote-repo", true);
  h.rows();
  h.flush();
  expect(h.order()).toEqual(["main", "a", "main2", "remote-main", "remote-a"]);
  expect(h.rows().filter((r: any) => r.tree).map((r: any) => r.w.id)).toEqual(["a", "remote-a"]);
  expect(h.moves).toEqual([]);
});

test("dragging a main checkout moves the right id and its children follow", () => {
  const h = orderedHarness(["other", "topic", "main", "last"]);
  h.git("main", "repo", false);
  h.git("topic", "repo", true);
  const first = h.rows();
  h.flush();
  // The row was built before reconciliation: neither its old index nor the
  // dragged row's old index may be used to resolve the drop.
  h.view.pressed = "main";
  h.view.over = "last";
  h.view.row(first.find((r: any) => r.w.id === "last"), {});
  h.handlers.on_mouse_up({}, h.cx);
  expect(h.moves).toEqual([{ id: "main", index: 4 }]);
  h.flush();
  h.rows();
  h.flush();
  expect(h.order()).toEqual(["other", "last", "main", "topic"]);
  h.rows();
  expect(h.moves).toEqual([]);
});

test("a machine becoming ready retries a previously rejected batch", () => {
  const h = orderedHarness(["topic", "main"]);
  h.git("main", "repo", false);
  h.git("topic", "repo", true);
  h.availability[0].layout = "unavailable";
  h.rows();
  h.moves.splice(0); // The unavailable machine rejected the moves.
  h.rows();
  expect(h.moves).toEqual([]);
  h.availability[0].layout = "ready";
  h.rows();
  expect(h.moves).toEqual([{ id: "main", index: 1 }]);
  h.flush();
  h.rows();
  expect(h.moves).toEqual([]);
});

test("a lost write retries after settling even without an intermediate ordered render", () => {
  const now = spyOn(Date, "now").mockReturnValue(10000);
  try {
    const h = orderedHarness(["topic", "main"]);
    h.git("main", "repo", false);
    h.git("topic", "repo", true);
    h.rows();
    h.flush();
    // A mirror conflict restores the original same-ID order before rendering.
    h.snapshot.reverse();
    now.mockReturnValue(10999);
    h.rows();
    expect(h.moves).toEqual([]);
    now.mockReturnValue(11000);
    let notified = false;
    h.view.due = () => new Set();
    h.view.checkNew({ notify() { notified = true; } });
    expect(notified).toBe(true);
    h.rows();
    expect(h.moves).toEqual([{ id: "main", index: 1 }]);
    h.rows();
    expect(h.moves).toHaveLength(1);
    h.flush();
    h.rows();
    now.mockReturnValue(12000);
    h.rows();
    expect(h.moves).toEqual([]);
    expect(h.view.ordering).toBeNull();
  } finally {
    now.mockRestore();
  }
});

test("settled retries wait for the affected machine to be ready", () => {
  const now = spyOn(Date, "now").mockReturnValue(10000);
  try {
    const h = orderedHarness(["topic", "main"]);
    h.git("main", "repo", false);
    h.git("topic", "repo", true);
    h.availability[0].layout = "unavailable";
    h.rows();
    h.moves.splice(0);
    now.mockReturnValue(12000);
    expect(h.view.orderingDue(Date.now())).toBe(false);
    h.rows();
    expect(h.moves).toEqual([]);
    h.availability[0].layout = "ready";
    h.rows();
    expect(h.moves).toEqual([{ id: "main", index: 1 }]);
  } finally {
    now.mockRestore();
  }
});

test("no reconciliation without a rendered sidebar", () => {
  const h = orderedHarness(["topic", "main"]);
  h.git("main", "repo", false);
  h.git("topic", "repo", true);
  expect(h.moves).toEqual([]);
  h.rows();
  h.flush();
  expect(h.order()).toEqual(["main", "topic"]);
});

test("git checks run a few spaces at a time, not every space at once", async () => {
  let running = 0, most = 0;
  const execGit = async () => {
    running++;
    most = Math.max(most, running);
    await new Promise((resolve) => setTimeout(resolve, 1));
    running--;
    return { code: 0, stdout: "/repo\n", stderr: "" };
  };
  const h = harness([], new Map(), [], execGit);
  Object.assign(h.view, { git: {}, checked: {}, unsure: new Set(), pending: new Set(), watching: new Map() });
  h.view.watch = () => {};
  const keys = Array.from({ length: 40 }, (_, i) => JSON.stringify([null, `/repo/${i}`]));
  h.view.refreshGit(keys, h.cx);
  await Promise.all(h.tasks);
  expect(Object.values(h.view.git).filter(Boolean)).toHaveLength(40);
  expect(most).toBeLessThanOrEqual(12);
});

// The list scrolls by its direct children, so the active space's place counts machine headers too.
function scrollHarness(spaces: Space[]) {
  const h = harness([], new Map(), spaces);
  Object.assign(h.view, { git: {}, checked: {}, unsure: new Set(), pending: new Set(), watching: new Map(), folded: new Set(), machines: [] });
  h.view.shown = new Set(spaces.map(s => s.id));
  h.view.born = {};
  return h;
}
const withHandle = (h: ReturnType<typeof harness>) => { h.view.scroll = { calls: [] as number[], scroll_to_item(i: number) { this.calls.push(i); } }; return h; };
const spaceList = (ids: string[], active: string, remote: string[] = []): Space[] =>
  ids.map(id => ({ id, name: id, folder: "/" + id, active: id === active, ...(remote.includes(id) ? { machine: "cloud" } : {}) }));

test("the active space is brought into view once, and left alone while it stays put", () => {
  const h = withHandle(scrollHarness(spaceList(["a", "b", "c", "d"], "c")));
  h.view.render();
  expect(h.view.scroll.calls).toEqual([2]);
  expect(h.tracked).toEqual([h.view.scroll]); // the list is the area that handle scrolls
  h.view.render();
  h.view.render();
  expect(h.view.scroll.calls).toEqual([2]);
  h.snapshot.forEach(s => { s.active = s.id === "a"; });
  h.view.render();
  expect(h.view.scroll.calls).toEqual([2, 0]);
});

test("the active space's place counts a remote machine's header and rows", () => {
  const ids = ["a", "b", "r1", "r2"];
  const h = withHandle(scrollHarness(spaceList(ids, "r2", ["r1", "r2"])));
  h.view.render();
  // children: this computer's header, a, b, cloud's header, r1, r2
  expect(h.view.scroll.calls).toEqual([5]);
});

test("a folded machine's active space has no row to reveal", () => {
  const h = withHandle(scrollHarness(spaceList(["a", "r1"], "r1", ["r1"])));
  h.view.folded = new Set(["cloud"]);
  h.view.render();
  expect(h.view.scroll.calls).toEqual([]);
});

test("the narrow rail reveals the same child", () => {
  const h = withHandle(scrollHarness(spaceList(["a", "b", "c"], "c")));
  h.env.layout = { id: "sidebar", size: { px: 100 } };
  h.view.render();
  expect(h.view.scroll.calls).toEqual([2]);
});

test("the list reveals the active space again when its own size changes, and only then", () => {
  const h = withHandle(scrollHarness(spaceList(["a", "b", "c", "d"], "d")));
  let notified = 0;
  h.cx.notify = () => { notified++; };
  h.view.render();
  expect(h.view.scroll.calls).toEqual([3]);
  h.handlers.on_size_change({ width: 200, height: 60 }, h.cx);
  expect(h.view.scroll.calls).toEqual([3, 3]);
  expect(notified).toBe(1);
  h.view.render();
  expect(h.view.scroll.calls).toEqual([3, 3]);
});

test("a size change with no active row drawn asks for nothing", () => {
  const h = withHandle(scrollHarness(spaceList(["a", "r1"], "r1", ["r1"])));
  h.view.folded = new Set(["cloud"]);
  h.view.render();
  h.handlers.on_size_change({ width: 200, height: 60 }, h.cx);
  expect(h.view.scroll.calls).toEqual([]);
});

test("the list reveals the active space again when a machine header shifts its place", () => {
  const h = withHandle(scrollHarness(spaceList(["a", "b", "c", "d"], "b")));
  h.view.render();
  expect(h.view.scroll.calls).toEqual([1]);
  // A machine joins: its header and rows come after this computer's, and now this computer gets a header too,
  // so the same active space sits one child further down.
  h.snapshot.push({ id: "r1", name: "r1", folder: "/r1", machine: "cloud", active: false });
  h.view.shown.add("r1");
  h.view.render();
  expect(h.view.scroll.calls).toEqual([1, 2]);
  h.view.render();
  expect(h.view.scroll.calls).toEqual([1, 2]);
});

test("space avatars keep complete emoji sequences", () => {
  const spaceAvatar = new Function("View", `${source}; return spaceAvatar;`)(class {});
  const england = "🏴\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}";
  const cases = [
    ["🐼 notes", "🐼"],
    ["⚙️ops", "⚙️"],
    ["🧑🏻‍🦳Old", "🧑🏻‍🦳"],
    ["🧑🏻‍🦳", "🧑🏻‍🦳"],
    ["✌🏻 peace", "✌🏻"],
    ["☝🏻 up", "☝🏻"],
    ["⛹🏻‍♀️ play", "⛹🏻‍♀️"],
    ["🖥️ server", "🖥️"],
    ["🖥 desk", "🖥"],
    ["🇦🇹 trip", "🇦🇹"],
    [`${england} trip`, england],
    ["🏳️‍🌈 Pride", "🏳️‍🌈"],
    ["1️⃣ eins", "1️⃣"],
    ["© Corp", "©"],
    ["⚙ops", "⚙"],
    ["☕︎ cafe", "☕"],
    ["plain", "P"],
    ["", "?"],
  ];
  for (const [name, avatar] of cases) expect(spaceAvatar(name)).toBe(avatar);
});

test("space rows keep the full label and omit matching git details after an emoji", () => {
  const h = harness();
  const t = new Proxy({}, { get: () => "#000000" });
  const g = { name: "herdr-app", branch: "topic", ahead: 2, behind: 0 };
  const rowLabels = (name: string, tree: string | null = null) => {
    h.labels.length = 0;
    h.view.row({ w: { id: "s1", name }, i: 0, g, tree }, t);
    return h.labels;
  };
  expect(rowLabels("🐼 Herdr-App")).toEqual(["🐼", "🐼 Herdr-App", "topic", "↑2"]);
  expect(rowLabels("✌🏻 topic")).toEqual(["✌🏻", "✌🏻 topic", "herdr-app", "↑2"]);
  expect(rowLabels("🐼 topic", "└─")).toEqual(["🐼 topic", "↑2"]);
});

test("the layout's Space marks option swaps the letter for Herdr's color dot", () => {
  const h = harness();
  const t = new Proxy({}, { get: () => "#000000" });
  const marks = (name: string, tree: string | null = null) => {
    h.labels.length = 0;
    h.view.row({ w: { id: "s1", name }, i: 0, g: null, tree }, t);
    return h.labels;
  };
  // No option (another layout, an older Herdr): the letter, as before.
  expect(marks("Acme")).toEqual(["A", "Acme"]);
  h.env.options = { space_marks: "letter" };
  expect(marks("🐼 notes")).toEqual(["🐼", "🐼 notes"]);
  // Dots: no letter; a leading emoji is the mark, and the name goes on without it.
  h.env.options = { space_marks: "color" };
  expect(marks("Acme")).toEqual(["Acme"]);
  expect(marks("🐼 notes")).toEqual(["🐼", "notes"]);
  expect(marks("🐼 topic", "└─")).toEqual(["🐼 topic"]);
});

test("a space with an agent the nap mod put to sleep gets a 💤, on its row and in the rail", () => {
  const asleepIn = new Function("View", `${source}; return asleepIn;`)(class {});
  const term = (address: string, space: string, nap = true, state = "live") =>
    ({ address, state, labels: { "herdr.space": space, ...(nap ? { "nap.session": "0b1c2d3e-4f50-4617-8293-a4b5c6d7e8f9" } : {}) } });
  const map = asleepIn([term("t1", "a"), term("t2", "a"), term("t3", "b", false), term("t4", "c", true, "finished"), term("cloud/t1", "r1"), { address: "t9", state: "live" }]);
  expect([...map]).toEqual([["a", 2], ["cloud/r1", 1]]);
  // Woken: Claude Code is back and reports again, its labels not gone yet.
  expect([...asleepIn([term("t1", "a"), term("t2", "a")], [{ address: "t2" }])]).toEqual([["a", 1]]);

  const h = harness();
  const t = new Proxy({}, { get: () => "#000000" });
  h.env.terminals = [term("t1", "s1")];
  h.view.asleep = asleepIn(h.env.terminals);
  h.labels.length = 0;
  h.view.row({ w: { id: "s1", name: "Acme" }, i: 0, g: null, tree: null }, t);
  expect(h.labels).toEqual(["A", "Acme", "💤"]);
  h.labels.length = 0;
  h.view.row({ w: { id: "s2", name: "Globex" }, i: 1, g: null, tree: null }, t);
  expect(h.labels).toEqual(["G", "Globex"]);
  // The rail: the 💤 takes the quiet dot's place; an agent that needs you still shows its ●.
  const rail = (status: string | null) => { h.labels.length = 0; h.view.compact({ w: { id: "s1", name: "Acme", status }, i: 0 }, t); return h.labels; };
  expect(rail(null)).toEqual(["1", "💤"]);
  expect(rail("done")).toEqual(["1", "●"]);
  // A group's header says so only while folded, next to its ● when one needs you.
  const head = (shut: boolean, status: string | null = null) => {
    h.labels.length = 0;
    h.view.groupHead({ id: "g1", name: "Acme" }, [{ w: { id: "s2", status: null } }, { w: { id: "s1", status } }], null, shut, true, t, false);
    return h.labels;
  };
  expect(head(false)).toEqual(["Acme", "2"]);
  expect(head(true)).toEqual(["Acme", "💤", "2"]);
  expect(head(true, "blocked")).toEqual(["Acme", "💤", "●", "2"]);
});

test("sorting by name ignores case and a leading emoji, counts numbers, and keeps worktrees under their checkout", () => {
  const byName = new Function("View", `${source}; return byName;`)(class {});
  expect(["web10", "Beta", "web2", "🚀 alpha", "api"].sort(byName)).toEqual(["🚀 alpha", "api", "Beta", "web2", "web10"]);
  const h = orderedHarness(["web10", "Beta", "main", "topic", "fix", "web2"]);
  h.git("main", "repo", false);
  h.git("topic", "repo", true);
  h.git("fix", "repo", true);
  h.view.sort = "name";
  const rows = h.view.arranged(h.rows());
  expect(rows.map((r: any) => [r.w.id, r.tree])).toEqual([
    ["Beta", null], ["main", null], ["fix", "├─"], ["topic", "└─"], ["web2", null], ["web10", null],
  ]);
  // Only the list changes: the saved order is left as it was.
  expect(h.moves).toEqual([]);
  h.view.sort = "user";
  expect(h.view.arranged(h.rows()).map((r: any) => r.w.id)).toEqual(["web10", "Beta", "main", "topic", "fix", "web2"]);
});

test("last used puts the shown space first, then the one just left, then agent activity; untouched spaces keep their order", () => {
  const h = orderedHarness(["a", "b", "c", "d", "main", "topic", "e"]);
  h.git("main", "repo", false);
  h.git("topic", "repo", true);
  const at = (id: string) => h.snapshot.find(s => s.id === id) as any;
  at("a").active = true;
  h.view.noteUse(h.snapshot, 1000);
  at("a").active = false;
  at("b").active = true;
  h.view.noteUse(h.snapshot, 2000);
  at("c").tabs = [{ id: "t1", changed_at: 1500 }, { id: "t2", changed_at: null }];
  // A worktree's use lifts its checkout's family.
  at("topic").tabs = [{ id: "t3", changed_at: 1200 }];
  expect(JSON.parse(h.storage.get("spaces.used")!)).toEqual({ a: 2000, b: 2000 });
  h.view.sort = "recent";
  expect(h.view.arranged(h.rows()).map((r: any) => r.w.id)).toEqual(["b", "a", "c", "main", "topic", "d", "e"]);
});

test("a closed space's last use is forgotten, unless its machine's spaces can't be read now", () => {
  const h = orderedHarness(["a"]);
  (h.snapshot[0] as any).active = true;
  h.view.used = { gone: 1, "cloud/gone": 1 };
  h.view.noteUse(h.snapshot, 5);
  expect(h.view.used).toEqual({ "cloud/gone": 1, a: 5 });
  h.availability.push({ name: "cloud", layout: "ready" });
  (h.snapshot[0] as any).active = false;
  h.view.noteUse(h.snapshot, 6);
  expect(h.view.used).toEqual({ a: 6 });
});

test("the sort choice is kept between starts", () => {
  const h = harness([], new Map([["spaces.sort", "recent"]]));
  h.view.init({}, h.cx);
  expect(h.view.sort).toBe("recent");
  h.view.sortOpen = true;
  h.view.sortBy("name");
  expect([h.view.sort, h.view.sortOpen, h.storage.get("spaces.sort")]).toEqual(["name", false, "name"]);
  const stale = harness([], new Map([["spaces.sort", "size"]]));
  stale.view.init({}, stale.cx);
  expect(stale.view.sort).toBe("user");
});

test("dragging reorders only while the list shows the saved order", () => {
  const h = orderedHarness(["a", "b"]);
  const drag = () => {
    h.view.pressed = "a";
    h.view.over = "a";
    h.view.row(h.rows().find((r: any) => r.w.id === "b"), {});
    h.handlers.on_mouse_move({}, h.cx);
    h.handlers.on_mouse_up({}, h.cx);
  };
  h.view.sort = "name";
  drag();
  expect(h.moves).toEqual([]);
  h.view.sort = "user";
  drag();
  expect(h.moves).toEqual([{ id: "a", index: 2 }]);
});

// ---- Groups

const G = "spaces-powerusers.groups";
const groupsOf = (h: { env: { shared: Record<string, any> } }) => h.env.shared[G];
const popupCx = { focus_handle: () => ({ focus() {} }), timer: { after() {} } };

test("the saved order keeps a group's spaces together, groups first, a worktree with its checkout", () => {
  const h = orderedHarness(["a", "main", "b", "topic", "c"]);
  h.git("main", "repo", false);
  h.git("topic", "repo", true);
  h.env.shared[G] = { groups: [{ id: "g1", name: "Acme" }], of: { c: "g1", main: "g1", topic: "g2" } };
  expect(h.rows().map((r: any) => [r.w.id, r.group])).toEqual([["main", "g1"], ["topic", "g1"], ["c", "g1"], ["a", null], ["b", null]]);
  h.flush();
  expect(h.order()).toEqual(["main", "topic", "c", "a", "b"]);
  h.rows();
  expect(h.moves).toEqual([]);
});

test("a sort applies within each group, and the groups keep their order", () => {
  const h = orderedHarness(["zeta", "alpha", "omega", "beta"]);
  h.env.shared[G] = { groups: [{ id: "g1", name: "Z" }], of: { zeta: "g1", omega: "g1" } };
  h.view.sort = "name";
  expect(h.view.arranged(h.rows()).map((r: any) => r.w.id)).toEqual(["omega", "zeta", "alpha", "beta"]);
});

test("dropping a space among another group's spaces moves it into that group; a worktree stays with its checkout", () => {
  const h = orderedHarness(["a", "b", "c"]);
  h.env.shared[G] = { groups: [{ id: "g1", name: "Acme" }], of: { a: "g1" } };
  const rows = h.view.lastRows = h.view.arranged(h.rows());
  h.view.pressed = "c";
  h.view.over = "a";
  h.view.row(rows.find((r: any) => r.w.id === "a"), {});
  h.handlers.on_mouse_up({}, h.cx);
  expect(groupsOf(h).of).toEqual({ a: "g1", c: "g1" });
  expect(h.moves).toEqual([{ id: "c", index: 1 }]);

  const w = orderedHarness(["main", "topic", "x"]);
  w.git("main", "repo", false);
  w.git("topic", "repo", true);
  w.env.shared[G] = { groups: [{ id: "g1", name: "Acme" }], of: { x: "g1" } };
  const wrows = w.view.lastRows = w.view.arranged(w.rows());
  w.flush();
  w.view.pressed = "topic";
  w.view.over = "x";
  w.view.row(wrows.find((r: any) => r.w.id === "x"), {});
  w.handlers.on_mouse_up({}, w.cx);
  expect(groupsOf(w).of).toEqual({ x: "g1" });
});

test("a space dropped on a group's header joins it, only while the list shows your order; right-click opens the group's menu", () => {
  const h = orderedHarness(["a", "b"]);
  h.env.shared[G] = { groups: [{ id: "g1", name: "Acme" }], of: { a: "g1" } };
  h.view.lastRows = h.view.arranged(h.rows());
  const drop = () => {
    h.view.groupHead({ id: "g1", name: "Acme" }, [], null, false, true, {}, false);
    h.handlers.on_mouse_move({}, h.cx);
    h.handlers.on_mouse_up({}, h.cx);
  };
  h.view.pressed = "b";
  h.view.over = "b";
  h.view.sort = "name";
  drop();
  expect(groupsOf(h).of).toEqual({ a: "g1" });
  h.view.sort = "user";
  drop();
  expect(groupsOf(h).of).toEqual({ a: "g1", b: "g1" });
  expect([h.view.pressed, h.view.over, h.moves]).toEqual([null, null, []]);
  h.handlers.on_mouse_down({}, h.cx);
  expect(h.overlays).toEqual([{ mod: "spaces-powerusers", kind: "popup", width: 200, height: 174, props: { role: "group", group: "g1" } }]);
});

test("headers name each group and Other; a folded group keeps only its active space, and the reveal counts headers", () => {
  const h = withHandle(scrollHarness(spaceList(["a", "b", "c", "d"], "d")));
  h.env.shared[G] = { groups: [{ id: "g1", name: "Acme" }, { id: "g2", name: "Empty" }], of: { a: "g1", b: "g1" } };
  h.view.render();
  // children: Acme, a, b, Empty, its note, Other, c, d
  expect(h.view.scroll.calls).toEqual([7]);
  expect(h.labels).toEqual(expect.arrayContaining(["Acme", "Empty", "Right-click a space to add it", "Other"]));
  h.view.foldGroup("g1");
  h.view.render();
  expect(h.view.scroll.calls).toEqual([7, 5]);
  h.snapshot.forEach((s) => { s.active = s.id === "b"; });
  h.view.render();
  // Acme (folded) still shows b
  expect(h.view.scroll.calls).toEqual([7, 5, 1]);
  expect(JSON.parse(h.storage.get("groups.folded")!)).toEqual(["g1"]);
});

test("without groups, and on another machine with none of its spaces in one, the list is Herdr's", () => {
  const h = withHandle(scrollHarness(spaceList(["a", "b", "r1", "r2"], "r2", ["r1", "r2"])));
  h.view.render();
  expect(h.view.scroll.calls).toEqual([5]);
  h.env.shared[G] = { groups: [{ id: "g1", name: "Acme" }], of: { a: "g1" } };
  h.view.render();
  // this computer, Acme, a, Other, b, cloud, r1, r2
  expect(h.view.scroll.calls).toEqual([5, 7]);
});

test("a closed space leaves its group; one never seen open here keeps it", () => {
  const h = withHandle(scrollHarness(spaceList(["a", "b"], "a")));
  h.env.shared[G] = { groups: [{ id: "g1", name: "Acme" }], of: { b: "g1", gone: "g1" } };
  h.view.render();
  expect(groupsOf(h).of).toEqual({ b: "g1", gone: "g1" });
  h.snapshot.splice(1, 1);
  h.view.render();
  expect(groupsOf(h).of).toEqual({ gone: "g1" });
});

test("the space menu offers the other groups, leaving its own and a new one; a worktree under its checkout has none", () => {
  const h = harness([], new Map(), [{ id: "a", name: "api", folder: "/a" }]);
  h.env.shared[G] = { groups: [{ id: "g1", name: "Acme" }, { id: "g2", name: "Globex" }], of: { a: "g1" } };
  const menu = (p: object) => {
    h.env.props = p;
    const m = new h.mod.SpaceMenu();
    m.init(p, popupCx);
    return m.items();
  };
  const items = menu({ role: "space", id: "a", git: "main", nested: false });
  expect(items.map((i: any) => i.label)).toEqual(["Rename", "New worktree", "Open worktree", "Move to Globex", "Remove from Acme", "New group…", "Close"]);
  items.find((i: any) => i.label === "Move to Globex").act();
  expect(groupsOf(h).of).toEqual({ a: "g2" });
  items.find((i: any) => i.label === "New group…").act();
  expect(h.overlays.at(-1)).toMatchObject({ mod: "spaces-powerusers", kind: "dialog", props: { role: "name", space: "a" } });
  expect(menu({ role: "space", id: "a", git: "linked", nested: true }).map((i: any) => i.label))
    .toEqual(["Rename", "New worktree", "Open worktree", "Remove worktree", "Close"]);
  // Opening it from the sidebar says what the menu needs to know.
  h.view.menu({ id: "a" }, { linked: true }, "└─");
  expect(h.overlays.at(-1)).toMatchObject({ kind: "popup", props: { role: "space", id: "a", git: "linked", nested: true } });
});

test("the group menu moves a group up and down and deletes it, its spaces staying in none", () => {
  const h = harness();
  h.env.shared[G] = { groups: [{ id: "g1", name: "Acme" }, { id: "g2", name: "Globex" }], of: { a: "g1", b: "g2" } };
  const menu = (group: string) => {
    h.env.props = { role: "group", group };
    const m = new h.mod.GroupMenu();
    m.init(h.env.props, popupCx);
    return m.items();
  };
  const pick = (items: any[], label: string) => items.find((i) => i.label === label).act();
  expect(menu("g1").map((i: any) => i.label)).toEqual(["Rename…", "Move down", "New group…", "Delete group"]);
  pick(menu("g1"), "Move down");
  expect(groupsOf(h).groups.map((g: any) => g.id)).toEqual(["g2", "g1"]);
  expect(menu("g1").map((i: any) => i.label)).toEqual(["Rename…", "Move up", "New group…", "Delete group"]);
  pick(menu("g1"), "Delete group");
  expect(groupsOf(h)).toEqual({ groups: [{ id: "g2", name: "Globex" }], of: { b: "g2" } });
  expect(menu("g1").map((i: any) => i.label)).toEqual(["New group…"]);
});

test("naming a group: no empty or taken names, a new one takes the space it came from, a rename keeps its spaces", () => {
  const h = harness([], new Map(), [{ id: "b", name: "billing", folder: "/b" }]);
  h.env.shared[G] = { groups: [{ id: "g1", name: "Acme" }, { id: "g2", name: "Globex" }], of: { a: "g1" } };
  const dialog = (p: object) => {
    h.env.props = p;
    const d = new h.mod.NameDialog();
    d.init(p, popupCx);
    return d;
  };
  const d = dialog({ role: "name", space: "b", overlay: "o1" });
  expect([d.text, d.problem()]).toEqual(["", ""]);
  d.text = " acme ";
  expect(d.problem()).toBe("There's a group named Acme already.");
  d.submit();
  expect(groupsOf(h).groups).toHaveLength(2);
  d.text = "Hooli  Labs";
  d.submit();
  expect(groupsOf(h)).toEqual({ groups: [{ id: "g1", name: "Acme" }, { id: "g2", name: "Globex" }, { id: "g3", name: "Hooli Labs" }], of: { a: "g1", b: "g3" } });
  expect(h.closed).toEqual(["o1"]);
  const r = dialog({ role: "name", group: "g1", overlay: "o2" });
  expect([r.text, r.problem()]).toEqual(["Acme", null]);
  r.text = "Acme clients";
  r.submit();
  expect(groupsOf(h).groups[0]).toEqual({ id: "g1", name: "Acme clients" });
  expect(groupsOf(h).of.a).toBe("g1");
});

test("suggested groups: single-space folders start unticked, a matching group is reused, a space grouped meanwhile stays", () => {
  const h = harness();
  h.env.shared[G] = { groups: [{ id: "g1", name: "Acme" }], of: { c: "g1" } };
  const p = { role: "suggest", overlay: "o3", proposals: [
    { name: "Initech", folder: "/home/me/Initech", machine: null, spaces: [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "x", name: "X" }] },
    { name: "acme", folder: "/home/me/code/acme", machine: null, spaces: [{ id: "c", name: "C" }, { id: "d", name: "D" }] },
    { name: "umbrella", folder: "/home/me/code/umbrella", machine: null, spaces: [{ id: "e", name: "E" }] },
  ] };
  h.env.props = p;
  const s = new h.mod.SuggestDialog();
  s.init(p, popupCx);
  expect([...s.off]).toEqual(["e"]);
  s.toggle(["x"], false);
  s.create();
  expect(groupsOf(h)).toEqual({ groups: [{ id: "g1", name: "Acme" }, { id: "g2", name: "Initech" }], of: { c: "g1", d: "g1", a: "g2", b: "g2" } });
  expect(h.closed).toEqual(["o3"]);
});

test("the sidebar proposes by each space's project folder: its repo's, else its own; worktrees under a checkout aren't listed", () => {
  const h = orderedHarness(["web", "wt", "docs", "loose", "home"]);
  const folders: Record<string, string> = { web: "/home/me/Clients/web/src", wt: "/home/me/elsewhere/wt", docs: "/home/me/Clients/docs", loose: "/home/me/Other/loose", home: "/home/me" };
  for (const s of h.snapshot) s.folder = folders[s.id];
  const repo = JSON.stringify([null, "/home/me/Clients/web/.git"]);
  h.view.git[JSON.stringify([null, folders.web])] = { repo, linked: false };
  h.view.git[JSON.stringify([null, folders.wt])] = { repo, linked: true };
  h.view.lastRows = h.view.arranged(h.rows());
  expect(h.view.proposals().map((g: any) => [g.name, g.spaces.map((s: any) => s.id)])).toEqual([["Clients", ["web", "docs"]], ["Other", ["loose"]]]);
});

test("Search or run sits over the list only where Herdr's top row leaves it out", () => {
  let w: Record<string, unknown> = { platform: "macos", fullscreen: false };
  const { wantsSearch, formatShortcut } = new Function("View", "window", `${source}; return { wantsSearch, formatShortcut };`)(class {}, () => w);
  expect(wantsSearch(true, false)).toBe(true);
  // Not asked for by the layout, the rail, full screen (the top row has it), or not a Mac.
  expect(wantsSearch(undefined, false)).toBe(false);
  expect(wantsSearch(true, true)).toBe(false);
  w = { platform: "macos", fullscreen: true };
  expect(wantsSearch(true, false)).toBe(false);
  w = { platform: "linux" };
  expect(wantsSearch(true, false)).toBe(false);
  expect(formatShortcut("cmd-shift-p", true)).toBe("⇧⌘P");
  expect(formatShortcut("ctrl-shift-p", false)).toBe("Ctrl ⇧ P");
});
