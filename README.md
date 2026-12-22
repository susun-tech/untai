# Untai

A desktop board for [beads](https://github.com/gastownhall/beads) (`bd`) issue databases. _Untai_ is Malay for a strand, as of beads.

Open a folder that uses beads and Untai shows its work as a board, a list or a tree of what is inside what, with its epics in the sidebar. **All epics** lists them with how complete each one is, and sorts by it. Filter a view by priority, type, label, assignee or what is overdue, and sort it. Drag a card to change its status, open one to read and comment, or press `C` to write a new one. **Memories** shows and searches what `bd remember` has saved.

## Requirements

- `bd` 1.4.0 or newer. Untai looks on your `PATH`, then in `~/.local/bin`, `~/go/bin`, `/opt/homebrew/bin` and `/usr/local/bin`. Set `UNTAI_BD` to use another.
- A project set up with `bd init`. Untai is tested with bd's embedded database, its default; server mode is untested.

Untai runs your own `bd` for everything and never opens the Dolt database itself. It pushes and pulls only when you press **Sync**, which runs `bd sync`; until then, **Unsent changes** lists what hasn't gone out. **Sync history** keeps what each sync brought in and sent.

## Keys

| Key                              | Does                             |
| -------------------------------- | -------------------------------- |
| `Cmd/Ctrl+K`                     | Find a bead                      |
| `C`                              | New bead                         |
| `Cmd/Ctrl+Z`                     | Undo the last change             |
| `Shift+←` / `Shift+→`, on a card | Move it a column                 |
| `Escape`                         | Close the bead, or cancel a drag |

## Development

Needs Node 24 and pnpm.

```bash
pnpm install
pnpm dev         # the app, with hot reload
pnpm typecheck
pnpm lint
pnpm test        # unit tests
pnpm test:e2e    # builds, then drives the app against scratch beads projects
pnpm build:mac   # a .dmg in dist/, not notarized
```

## Licence

MIT. The idea owes a lot to [bd board](https://github.com/jeanpfs/bd-board); none of its code is used.
