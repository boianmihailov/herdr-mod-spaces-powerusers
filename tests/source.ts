// The mod's modules as one script for `new Function`: imports dropped (the test passes
// those names in), exports made plain, in dependency order.
import { readFile } from "node:fs/promises";

const FILES = ["groups.js", "popups.js", "search.js", "main.js"];

export async function modSource() {
  const parts = await Promise.all(FILES.map((f) => readFile(new URL(`../mods/spaces-powerusers/${f}`, import.meta.url), "utf8")));
  return parts
    .map((s) => s.replace(/^import .*;\n/gm, "").replace(/export default class (\w+)/, "class $1").replace(/^export /gm, ""))
    .join("\n");
}
