# Spaces for power users

A [Herdr](https://herdr.dev) mod: the Spaces sidebar for people with many spaces.

- **Groups**: one per client or project family, under headers that fold. Fill them
  from a space's right-click menu or by dragging. "Suggest from folders" proposes
  groups from where your projects live, and you tick what's right. Groups set the saved
  order, so alt+number walks the list as you see it.
- **Sort**: your order, by name, or by last use, within each group. Sorting only
  changes the view.
- **💤** on a space whose agent is asleep, with
  [agent-nap](https://github.com/boianmihailov/herdr-mod-agent-nap), and on a folded
  group that holds one.

![Spaces for power users](preview.png)

![A 💤 on the spaces with an agent asleep, and on the folded Initech group that holds one](asleep.png)

## Add it

Ask your agent in Herdr: *"Add the Herdr mod from https://github.com/boianmihailov/herdr-mod-spaces-powerusers"*. Or by hand:

```sh
git clone https://github.com/boianmihailov/herdr-mod-spaces-powerusers.git herdr-mod-spaces-powerusers
cp -R herdr-mod-spaces-powerusers/mods/spaces-powerusers ~/.config/herdr-app/mods/
herdr-app check ~/.config/herdr-app/mods/spaces-powerusers
herdr-app do layout.clone '{"name":"main","as":"main-powerusers"}'
```

Then, in `~/.config/herdr-app/layouts/main-powerusers.json`, change the block with
`"id": "spaces"` to `"content": { "mod": "spaces-powerusers", "props": { "search": true } }`.
The window follows at once. `search` keeps the "Search or run" field that Herdr's layout
(0.1.19 and later) shows over its spaces on macOS; leave it out in a layout from before 0.1.19. `herdr-app do layout.switch --name main` goes back to Herdr's own sidebar. Your
groups stay saved for when you come back.

Spaces show a colored square with their first letter, or color dots like Herdr's own
sidebar when the layout's Space marks option (Settings › Look, Herdr 0.1.19 and later) is
Color. Layouts cloned from Herdr 0.1.19 or later have that option already. An older clone can add it at the
top of its file:

```json
"options": {
  "space_marks": {
    "kind": "choice", "label": "Space marks", "default": "letter",
    "choices": [{ "value": "letter", "label": "Letter" }, { "value": "color", "label": "Color" }]
  }
}
```

Like Herdr's sidebar, it runs `git` in your spaces' folders and `hc machine` commands.
Built from herdr-app 0.1.18. [RECIPE.md](RECIPE.md) describes exactly what it does.

## Working on it

```sh
ln -s "$PWD/mods/spaces-powerusers" ~/.config/herdr-app/mods/spaces-powerusers
bun test          # the tests
bun run reload    # after an edit: Herdr doesn't see changes behind a link on its own
```

The first commit is Herdr's shipped `spaces` mod, untouched. To take a newer Herdr's
changes, diff its `defaults/mods/spaces/main.js` against that commit and merge the
difference into `main.js`.

## License

Apache-2.0, like Herdr, whose shipped `spaces` sidebar this mod is built from
([LICENSE](LICENSE); the changes are listed at the top of `main.js`). The arrow icons
are from [Lucide](https://lucide.dev), ISC ([LICENSE-Lucide.txt](LICENSE-Lucide.txt)).
