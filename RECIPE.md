# Spaces for power users

Herdr's Spaces sidebar for people with many spaces. Put spaces in groups, one per client
or project family, under headers that fold. Sort the list by your own order, by name or by
last use. Groups also set the saved order, so alt+number and next/previous space walk the
list as you see it. Sorting only changes the view.

![Spaces for power users](preview.png)

## What you see

The sidebar block Herdr ships (the `spaces` mod of herdr-app 0.1.18), with these changes.

- **Header**, 31 px tall, padding 16 px left and 10 px right, 11.5 px text in the theme's
  `dim` color: the label "Spaces", then three 26 × 26 px buttons with 6 px corners and a
  14 px icon: **Groups** (Herdr's `layers` icon), **Sort** (Lucide `arrow-up-down`) and
  Herdr's **+**. A hovered button gets the `hover` background and `foreground` text. The
  sort icon is `dim` in your order and `foreground` while sorted, and its tooltip names
  the sort ("Sort: Your order", "Sort: Name", "Sort: Last used").
- **Groups menu** (from the Groups button): a 200 px panel 4 px below the button, its
  right edge lined up with the button's, padding 4 px, 8 px corners, a 1 px `border`, the
  `popover` background and a large shadow. A title, "Groups", in 11 px `dim`, then 26 px
  rows in 12.5 px `foreground` with a 13 px `muted` icon: "New group…" (`folder-plus`),
  "Suggest from folders…" (`folder`) and, once a group exists, "Fold all"
  (`chevron-right`) and "Unfold all" (`chevron-down`).
- **Sort menu** (from the Sort button): the same kind of panel, 170 px wide, titled "Sort
  spaces by", with Your order, Name and Last used. The current one has a 12 px check in
  `accent`.
- **Group header**, one per group, then "Other" for spaces in no group. Each is 26 px tall
  with 6 px above it (none for the first in a list or machine), padding 8 px, 6 px between
  parts and 6 px corners. It shows an 11 px chevron (down when open, right when folded),
  the name in 11.5 px semibold `muted`, and the number of its spaces in `dim` at the right.
  Folded, a ● in the theme's `blocked` or `done` color comes before the number when an
  agent in the group is blocked or done, and a 10 px 💤 before that when an agent in it is
  asleep (see **Sleeping agents**). It takes the `hover` background under the
  pointer and a 1 px `accent` border while a dragged space is over it.
- **Empty group**: its header, then a 26 px note, "Right-click a space to add it", in
  11.5 px `dim`, indented 28 px.
- **Rows** as Herdr draws them: 30 px tall (28 px for a worktree), an 18 px colored avatar
  with the name's first letter or leading emoji, the name, and the repo, branch and
  ahead/behind only where unusual. When the layout's `space_marks` option is `"color"`
  (read with `layoutOptions()` through `import * as herdr`, so Herdr before 0.1.19 still
  loads the mod), the avatar is instead a 9 px rounded square in the theme's color, in a
  15 px cell. A leading emoji takes the square's place and leaves the name. A worktree
  sits indented under its checkout with a
  branch icon. A space with an agent asleep ends its row with an 11 px 💤 whose tooltip
  is "An agent is asleep here" (or "N agents are asleep here").
- **Search or run**: with props `{ "search": true }`, on macOS with the sidebar open and
  not full screen, a 28 px field over the header opens the palette, as Herdr 0.1.19's layout
  draws it there (`search.js`); its shortcut shows from 210 px wide.
- **Narrow rail** (sidebar under 160 px): Herdr's numbered cells. Each group starts with
  a 32 × 18 px cell holding the first three characters of its name in 9.5 px semibold
  `dim`. Its tooltip is "Name · N spaces", plus " · folded" when folded. A folded group's
  cell shows an 8 px ● in its top right corner when an agent there is blocked or done,
  otherwise a 7 px 💤 when one is asleep.
  The rail has no buttons; the groups and the sort chosen in the wide sidebar apply.

### Popups

All drawn like Herdr's own: menus with 31 px rows, a 14 px `muted` icon, 12.8 px text, the
`selected` background on the keyboard's row, and 1 px `border` rules between sections.
Dialogs have 18 px padding, a 15 px semibold title with "Esc" at its right, and 32 px
buttons: Cancel (`raised`) and the main one (`solid`, dimmed while it can't be used).

- **Space menu** (right-click a space), 230 px wide at the pointer. First Herdr's own items:
  Rename (with its key, e.g. shift-f2), and for a git space New worktree and Open worktree,
  plus Remove worktree for a worktree. Then a rule and "Move to *group*" for each other
  group, "Remove from *its group*" when it's in one, and "New group…". Then a rule and
  Close. A worktree listed under its checkout has no group items, since it goes with
  the checkout.
- **Group menu** (right-click a group's header), 200 px: Rename…, Move up, Move down (each
  only where it can move), New group…, then a rule and Delete group. "Other" has no menu.
- **New group / Rename group** dialog, 380 px: a "Name" field with an `accent` border while
  focused. Under it, in 11.5 px, "*space* goes into it." when opened from a space's menu,
  or, in `blocked`, "There's a group named *X* already." Buttons: Cancel, and Create (new)
  or Save (rename). Enter saves.
- **Groups from folders** dialog, 460 × 560 px: a line saying how spaces are proposed, then
  a scrolling list. Each proposed group is a 30 px row with a 14 px checkbox (a check
  when all its spaces are ticked, a minus when some are), its name in semibold, and its
  folder in `dim` ("~/…" under your home folder; "machine:/path" for another machine). It
  says "into your *X*" when a group of that name exists. Under each group are its spaces,
  one 26 px row each with its own checkbox. Buttons: Cancel, and "Create N groups" (or
  "Add to groups" when every ticked name exists). With nothing to propose, it says why
  and offers Close.

## How it behaves

- **Groups set the saved order.** The saved order holds each group's spaces together,
  groups in their order, then spaces in no group. That order is what dragging changes and
  what `space.next`, `space.prev` and `space.select {index}` (alt+number) follow, so
  keys walk the list as you see it. The rail's numbers are those positions. A new space
  joins no group and lands in Other.
- **Sorts work within each group**; the groups keep their order. *Your order* is the saved
  order (the default). *Name* ignores case and a leading emoji ("🚀 launch" sorts as
  "launch") and compares numbers as numbers ("worker-2" before "worker-10"). *Last used*
  puts the space you're in first, then the rest by the later of when each was last shown
  (when you opened it and when you left it) and when an agent in it last changed state.
  Spaces with neither keep your order. Sorting never changes the saved order, and the
  sort choice is remembered.
- **Folding**: click a header to fold or unfold it. Fold all and Unfold all do every group
  and Other. A folded group still shows the space you're in. Folding is remembered.
- **Filling groups**: right-click a space and pick "Move to *group*", "Remove from
  *group*" or "New group…" (a new group made there holds that space). In your order you
  can also drag: drop a space on another group's row to move it into that group at that
  spot, or on a group's header to move it in. A space only moves within its own machine.
  While sorted, dragging does nothing; the menu still works. A checkout takes its
  worktrees along.
- **Group menu**: rename, move the group up or down, make another group, or delete it.
  Deleting keeps its spaces; they go to Other.
- **Suggest from folders** proposes groups from the folder each space's project sits in:
  the parent of its repo (a worktree's main checkout) or, outside git, of its folder. The
  group is named after that parent folder. Spaces already in a group are never proposed.
  Nor are worktrees listed under their checkout, or a project that is a home folder or
  sits right in one. A folder with one space starts unticked. Nothing changes until you
  press Create. A ticked name that matches a group (case aside) fills that group.
- **Closing a space** takes it out of its group. A space that wasn't open while the
  sidebar ran keeps its group. That covers a machine that's away, and the moment after
  start before the list has loaded.
- **Machines**: with more than one machine, each machine's spaces are grouped under its
  own header. A machine with none of its spaces in a group shows them as Herdr does. An
  empty group shows once, under this computer.
- **Agent statuses** are not on the wide rows (the agents list has them). In the rail, a
  space's cell shows a ● in `blocked` or `done` when its most urgent agent is blocked or
  finished. Otherwise it shows a · in the `working` or `idle` color, or in `unknown`
  with no agent, or an 8 px 💤 when an agent there is asleep. A folded group shows the ● on its header (see above). Under Last used,
  any change of an agent's state moves its space up.
- **Sleeping agents**: an agent is asleep when its terminal is live and carries the
  label `nap.session`, as the [agent-nap](https://github.com/boianmihailov/herdr-mod-agent-nap)
  mod leaves it; its `herdr.space` label says which space (with the machine's prefix for
  another machine's terminal). Without that mod nothing here changes.
- Everything else (click to open, + for a new space, machine headers that fold,
  reconnect and login notes) is Herdr's sidebar, unchanged.

## Built from

- **One mod, `mods/spaces-powerusers/`**: `mod.json` (`"place": "none"`, so it only shows
  where a layout puts it), three modules and Lucide icons (`arrow-up-down`, `arrow-up`,
  `arrow-down`; ISC). It starts as a clone of the shipped sidebar
  (`herdr-app do mod.clone '{"name":"spaces","as":"spaces-powerusers"}'`), kept as the
  repo's first commit so Herdr's later changes can be merged in.
- **`main.js`**: Herdr's sidebar with small hooks. `ordered()` passes its rows (worktrees
  nested) through `byGroup()` before reconciling the saved order with `space.move`, as
  Herdr does for worktrees. `arranged()` sorts each group's run of rows. `grouped()`
  builds each machine's items with `sectioned()`, which adds the headers and returns the
  active row's index for scrolling. The right-click opens this mod's own space menu. A
  drop calls `dropInto()`. `render()` drops closed spaces from groups (`forgetClosed()`).
  New methods sit together at the end: `groupHead()`, `groupsMenu()` (a `Popover` from
  `gpui-base`, like `sortMenu()`), `foldGroup()`, `proposals()`.
- **`groups.js`**: no drawing, no imports. It reads saved groups (`readGroups()`), changes
  them (`addGroup()`, `renameGroup()`, `removeGroup()`, `moveGroup()`, `assign()`,
  `forget()`), orders rows (`byGroup()`) and proposes groups (`suggest()`).
- **`popups.js`**: the menus and dialogs, opened with `openRole(role, props)`, which opens
  this same mod as an overlay: `openOverlay({ mod: "spaces-powerusers", kind, props: {
  role, … } })`. `init()` in `main.js` sees `props().role` and hands the copy to
  `SpaceMenu`, `GroupMenu`, `NameDialog` or `SuggestDialog`, the way Herdr's `win98` mod
  runs its roles. Menus open at the pointer, with `height` as the most they may take.
- **State**:
  - shared `"spaces-powerusers.groups"` = `{ groups: [{ id, name }], of: { spaceId: groupId } }`.
    Order in `groups` is display order. Ids are `g1`, `g2`, … and never reused while
    taken. Anything malformed reads as no groups.
  - this mod's `localStorage`: `groups.folded` (group ids, `"other"` for Other),
    `spaces.sort` (`"user"`, `"name"` or `"recent"`) and `spaces.used`
    (`{ spaceId: ms }`), plus Herdr's own `machines.folded` and
    `machines.reconnecting`. Invalid values read as empty or as `"user"`.
- **`herdr` functions**: `spaces()` (`active`, `machine`, `status`, `tabs[].changed_at`),
  `panes()`, `machines()`, `theme()`, `shared`/`setShared`, `props`, `home()`, `keys()`
  (menu hints), `openOverlay`/`closeOverlay`, and `run()` for `space.select`,
  `space.move`, `space.new`, `space.rename` and `space.close`. It opens Herdr's
  `worktree` dialog (440 × 260 for new and remove, 560 × 480 for open) and its
  `machine-add` dialog for the logout warning.
- **Programs it runs** (all inherited from Herdr's sidebar): `git rev-parse`,
  `git symbolic-ref` and `git rev-list` in each space's folder, on that space's machine;
  `hc machine ls`, and `hc machine rm` / `hc machine add` when you click Connect on a
  rebuilt machine. It watches local repos' git folders. No network access of its own.

## Watch out

- **Popups can't see the sidebar's storage.** A mod copy opened with props has its own
  `localStorage`, so groups must live in shared state. Folding stays in the sidebar's
  storage, since only the sidebar changes it.
- **Sorting must never call `space.move`**; grouping must. The sort is a view over
  `ordered()`. Groups are part of `ordered()`'s target order, which keys rely on.
- **Don't drop group entries for spaces you haven't seen.** At start, and while a machine
  is away, a space can be missing from `spaces()` without being closed. Forgetting it
  then would empty your groups.
- **Herdr knows the folder a terminal started in.** A new space starts in the folder of
  the space you were in, so many spaces sit in a neighbor's folder. That's why folder
  suggestions are a ticked preview, never applied on their own.
- **A rail cell is 32 px wide**: a group's label is three characters, and its ● sits in
  the corner.
- **QuickJS ignores `localeCompare` options**, so name sorting has its own comparator.
- **Herdr reloads a mod when its folder changes.** It doesn't see edits behind a linked
  folder. After editing a linked copy, `touch -h` the link (`bun run reload`).
- **A clone gets none of Herdr's updates.** To take one, diff Herdr's new `spaces` mod
  against the first commit and merge it into `main.js`. The hooks are small on purpose.
- Without a layout using it, the mod never appears: `"place": "none"`.

## Done when

- `bun test` passes, and `herdr-app check ~/.config/herdr-app/mods/spaces-powerusers`
  passes.
- The header shows "Spaces", then the Groups, Sort and + buttons.
- With no groups, the list is exactly Herdr's.
- "New group…" from the Groups menu, named "Acme", shows an Acme header with the note
  "Right-click a space to add it". "Move to Acme" from a space's menu puts that space
  under it, and Other holds the rest.
- `herdr-app ls` lists Acme's spaces first and together, and alt+1 opens Acme's first
  space.
- A second group made with "New group…" from a space's menu holds that space. "Move up"
  on it puts it above Acme, in the list and in `herdr-app ls`.
- Clicking a header folds it (chevron right, the count stays), and the space you're in
  stays visible. Restarting Herdr keeps it folded.
- Under Name, each group is sorted on its own and the groups keep their order.
- In your order, dragging a space onto a row of another group moves it there. Dropping
  one on a header moves it in. Under Name, dragging does nothing.
- A worktree stays under its checkout, in its checkout's group, and its menu has no
  group items.
- "Suggest from folders…" lists spaces by parent folder with folders of one space
  unticked, and Create makes those groups without touching spaces already in one.
- Deleting a group moves its spaces to Other. Closing a space removes it from its group.
- With the sidebar under 160 px, the rail shows each group's three-letter cell before
  its numbered spaces, and a folded group's spaces are hidden.
