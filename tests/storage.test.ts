// Saved state the sidebar reads on start: anything broken or from an older shape starts empty.
import { test, expect } from "bun:test";
import { readFile } from "node:fs/promises";

async function harness(values: Record<string, string>) {
  const source = (await readFile(new URL("../mods/spaces-powerusers/main.js", import.meta.url), "utf8"))
    .replace(/^import .*;\n/gm, "").replace(/export default class (\w+)/, "class $1").replace(/^export /gm, "");
  const data = new Map(Object.entries(values));
  const globals = {
    View: class {}, props: () => ({}), spaces: () => [], ScrollHandle: { new: () => ({}) },
    localStorage: { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value), removeItem: (key: string) => data.delete(key) },
  };
  const Mod = new Function(...Object.keys(globals), `${source}; return Spaces;`)(...Object.values(globals));
  const view = new Mod();
  view.refreshMachines = () => {};
  view.init({}, { timer: { every() {} } });
  return { view, data };
}

for (const raw of ["{{{not json", "null", "42", '"old shape"', "{}"]) {
  test(`invalid folded machines: ${raw}`, async () => {
    const { view } = await harness({ "machines.folded": raw });
    expect([...view.folded]).toEqual(raw === '"old shape"' ? [...new Set("old shape")] : []);
  });
}

for (const raw of ["{{{not json", "null", "42", '"old shape"', "[]", '{"cloud":null}', '{"cloud":42}']) {
  test(`invalid reconnect state: ${raw}`, async () => {
    const { view } = await harness({ "machines.reconnecting": raw });
    expect(view.reconnecting).toEqual({});
  });
}

for (const raw of ["{{{not json", "null", "42", '"old shape"', "[]"]) {
  test(`invalid last use and sort: ${raw}`, async () => {
    const { view } = await harness({ "spaces.used": raw, "spaces.sort": raw });
    expect([view.used, view.sort]).toEqual([{}, "user"]);
  });
}

test("valid saved state is kept and reconnects are ready to retry", async () => {
  const { view } = await harness({ "machines.reconnecting": '{"cloud":{"busy":true,"removed":true}}', "machines.folded": '["cloud"]', "spaces.used": '{"s1":123}', "spaces.sort": "recent" });
  expect(view.reconnecting).toEqual({ cloud: { busy: false, removed: true } });
  expect([...view.folded]).toEqual(["cloud"]);
  expect([view.used, view.sort]).toEqual([{ s1: 123 }, "recent"]);
});
