<p align="center">
  <img src="docs/images/logo.svg" alt="Untai" width="370">
</p>

<p align="center">
  A desktop board for <a href="https://github.com/gastownhall/beads">beads</a> (<code>bd</code>) issue databases.<br>
  Board, list and hierarchy, epics, memories and sync, in one window.
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/board-dark.png">
  <img src="docs/images/board-light.png" alt="Untai showing a shop's beads as a board: Open, In progress, Blocked and Closed columns of cards, with the views in the sidebar">
</picture>

## What "untai" means

_Untai_ (say _oon-tie_) is Malay for a strand, and the word for counting things strung together: _seuntai manik_ is a string of beads. It's what the logo draws, four beads on a cord, the lit one being the bead you're working on.

## Features

### Board, list and hierarchy

- Drag a card to another column to change its status, or move it with **Shift** and an arrow key.
- The same beads as a list, with who wrote each one, who has it, and when it was created and changed, or as a tree of what is inside what.
- Filter by status or by what is waiting on another bead with one click, and by priority, type, label, assignee or what is overdue from the Filter menu. Sort by priority, date, title, author or assignee. In the list, the column headings sort too, and a right-click on them says which columns to show. Each status there folds away with a click on its name.
- Double-click a bead to open it, or select it and press **Enter**. Right-click it to assign it or change its status.
- In the list, tick beads with the box at the start of a row, or with **⌘**-click or **Shift**-click. From then on a click ticks too, until you press **Escape**. Change what is ticked together: who has them, their priority, labels, epic and status. **Copy ids** is for pasting them to an agent. Closing stays one at a time.
- **Mine** is what is assigned to you, by the name bd uses for you or one you pick. **Due soon** is what is late or due within a week.
- **⌘K** finds any bead, and **C** writes a new one.
- Every change can be undone, from its notice or with **⌘Z**. One undo puts back every bead it changed.
- Light and dark, like your system or as you choose in **Settings**, at the bottom left (**⌘,**).
- A change made in a terminal, or by an AI agent, shows up by itself, whichever `bd` command made it.
- Untai asks before it closes, or opens another project, over a comment, an edit or a new bead you haven’t saved. What `bd` can’t save stays where you typed it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/hierarchy-dark.png">
  <img src="docs/images/hierarchy-light.png" alt="The hierarchy: each epic with the beads inside it, and a bead inside an epic with four of its own">
</picture>

### A bead beside the board

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/bead-dark.png">
  <img src="docs/images/bead-light.png" alt="An open bead beside the board: its status, priority, type and assignee, a description with a list, and a comment">
</picture>

- Read a bead's description and its comments, each in a tab, next to the board, or expand it to the whole window.
- **⌘F** finds a word or phrase in it, comments and all.
- Edit its title, description, acceptance criteria, design and notes, and add a comment. Anything longer than a title that you're still writing is kept if you close the bead.
- See what it is waiting on and what it blocks, and open those with a click.
- Change its status, priority, type, assignee, labels or epic.
- If someone else changes a text while you're editing it, you see theirs before yours replaces it.

### Epics

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/epics-dark.png">
  <img src="docs/images/epics-light.png" alt="All epics in a table sorted by completion, from Product catalogue at 75% down to Customer accounts at 0%">
</picture>

- **All epics** shows how complete each one is and how many beads it has, and sorts by either. Click one to open it beside the list. **Show only these**, next to its children, gives them a board, list or hierarchy of their own. The beads with no epic have a row of their own.
- An open epic's **Progress** charts how many beads it had, and how many were started and closed. Point at the chart for an earlier day. Under it is how far along each assignee's and label's beads are.

### Memories

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/memories-dark.png">
  <img src="docs/images/memories-light.png" alt="Four of the project's memories, each with its title and its first line">
</picture>

- Read and search what `bd remember` has saved for the project.

### Sync

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/sync-dark.png">
  <img src="docs/images/sync-light.png" alt="A sync's report: three beads and a memory brought in, two beads sent, and what changed on each">
</picture>

- **Sync** runs `bd sync`, which pulls the others' changes and sends yours. Nothing is sent until you press it, unless your project pushes by itself.
- **Unsent changes** lists what hasn't gone out yet.
- **Sync history** says what each sync brought in and sent, and names a change of yours that a newer one replaced.

## Install

Untai runs on a Mac with Apple silicon, and as a **preview** on Windows. It needs [`bd`](#what-untai-needs) as well.

### Mac

For macOS 13 or later, with [Homebrew](https://brew.sh):

```bash
brew install --cask susun-tech/tap/untai
```

Or download the `.dmg` from the [latest release](https://github.com/susun-tech/untai/releases/latest), open it, and drag Untai to Applications.

### Windows (preview)

For Windows 10 or 11, x64:

1. Download the file that ends in `setup.exe` from the [latest release](https://github.com/susun-tech/untai/releases/latest).
2. Open it. It isn't signed, so Windows warns before it runs: choose **More info**, then **Run anyway**. A PC with Smart App Control on may not run it at all.

It installs for you alone, in `%LOCALAPPDATA%\Programs\untai`. To install it without a window, as from a script, add `/S`:

```powershell
Start-Process (Get-Item untai-*-setup.exe) /S -Wait
```

To check a download first, compare what this prints with the installer's line in the release's `SHA256SUMS.txt`:

```powershell
Get-FileHash untai-*-setup.exe
```

For a project you keep inside WSL, choose **Open folder in WSL…**, which starts in your home folder there. Untai then runs the `bd` and git inside that Linux, so `bd` has to be installed in there, and needn't be on Windows. An open project keeps WSL running.

To remove Untai, uninstall it under **Apps** in Windows Settings. That leaves its settings in `%APPDATA%\Untai`, and your beads where they are, in your projects.

Untai isn't on winget yet. See [Status](#status) for what doesn't work on Windows.

### From source

For an Intel Mac, Linux or anything else, or to make the installer yourself. It takes Git, Node 24 and pnpm 12, and nobody has tried it on Linux.

```bash
git clone https://github.com/susun-tech/untai.git
cd untai
pnpm install
pnpm start         # builds Untai and opens it, with nothing installed
```

`pnpm build:win` makes the Windows installer and `pnpm build:mac` a `.dmg`, each on its own system, in `dist/`.

### What Untai needs

- `bd` 1.4.0 or newer (`brew install beads`, or on Windows `winget install GasTownHall.Beads`). Untai looks on your `PATH`, then in `~/.local/bin`, `~/go/bin`, `/opt/homebrew/bin` and `/usr/local/bin`. On Windows, those last two are the folders that beads’ own installer, winget and npm use. For a project in WSL it looks inside, on the `PATH` your shell sets there. Set `UNTAI_BD` to use another, except in WSL.
- A project set up with `bd init`. Untai is tested with bd's embedded database, its default; server mode is untested.

Untai runs your own `bd` for everything and never opens the database itself.

### Updates

Untai can update itself. The first time you open it, it asks whether it may check GitHub for new versions; nothing is checked before you answer, and nothing downloads until you say so. Tick **Download updates automatically**, there or in Settings, and new versions download by themselves from then on. A downloaded update installs when you quit, or when you choose **Update now**, which restarts Untai. Turn off **Install updates automatically** in Settings, and only **Update now** installs later ones; on a Mac, one already downloaded may still install when you quit. Untai never restarts by itself. **Change preferences…**, beside every offer, opens these settings. **Check for Updates…** in the Untai menu (on Windows, in **Help**, once **Alt** shows the menus) checks at any time, and Settings turns the automatic checks on or off. Version 0.1.0 has no updater: move from it with `brew upgrade` or a new download.

## Status

Untai is new. It's developed on macOS, and untested on Linux.

On Windows it's a preview: its tests and its installer run on GitHub's Windows machines, but nobody has used it on a real one yet. The keys this page gives with **⌘** take **Ctrl** there. What is known not to work:

- Notes and acceptance criteria can't be saved if they are over about 32,000 characters.
- Changing thousands of beads at once fails.
- A project's folder can't be moved or renamed while Untai is open.
- Some selections and switches are hard to see in a high contrast theme.

If something else doesn't work, please [open an issue](https://github.com/susun-tech/untai/issues).

## Development

You'll need Node 24 and pnpm 12. Packaging the Mac app also needs Xcode 26 or later, for its icon.

```bash
pnpm install
pnpm dev           # the app, with hot reload
pnpm typecheck
pnpm lint
pnpm test          # unit tests
pnpm test:e2e      # builds, then drives the app against scratch beads projects, with its windows out of
                   # sight; add --headed to see them
pnpm screenshots   # retakes this page's pictures
pnpm build:mac     # a .dmg in dist/, not notarized
pnpm build:win     # an installer in dist/, not signed; run it on Windows
pnpm release:mac   # a release's .dmg: signed, notarized, checked and tried
```

Untai is built with Electron, React, TypeScript and Vite (electron-vite). [`CLAUDE.md`](CLAUDE.md) describes how it is put together.

The screenshots use _kedai_ (Malay for "shop"), a made-up online shop. Everyone and everything in it is invented.

## License

Untai is licensed under the [MIT License](LICENSE). The idea owes a lot to [bd board](https://github.com/jeanpfs/bd-board); none of its code is used.
