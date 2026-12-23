# CLAUDE.md

Untai is a desktop board for beads (`bd`) issue databases: Electron, React 19, TypeScript and Vite through electron-vite, with UI SDK (`@ui-sdk/react`) and Tailwind 4. It follows the stack and conventions of `susun-tech/susun`. Commands are in `README.md`.

## Rules

- **Only `bd` touches the database.** Everything goes through `src/main/bd.ts`, which runs the user's own `bd`. Never open Dolt directly or use `bd sql`: the schema is bd's and changes between releases.
- **Reads pass `--readonly`; writes have no time limit**, so a slow one is never killed half way. Each project's calls run one at a time (`turns.ts`), writes before any read still waiting.
- **Free text goes to bd on stdin** (`--body-file=-`, `--file=-`), and other values as `--flag=value`, so text that starts with a hyphen isn't read as a flag. Notes and acceptance criteria are flags too: bd has no stdin for them. Ids go through `checkedId`.
- **No drag and drop library.** `src/renderer/src/lib/drag.ts` is our own; a drop target is any element with `data-drop`. Anything a drag does also needs a way without one (the card's menu, Shift and an arrow key).
- **Run `pnpm test:e2e` before pushing a change to the app.** GitHub runs only the formatting, lint, type and unit checks.
- **Never test against a real beads project.** End-to-end tests make their own (`Ledger` in `e2e/app.ts`).
- State is never shown by colour alone.

## Layout

- `src/main/`: `bd.ts` (running bd), `turns.ts` (whose turn it is), `bdOutput.ts` (reading what it prints), `projects.ts` (recent projects, in userData), `watch.ts` (live changes), `ipc.ts`.
- `src/shared/`: the types and the `window.api` contract that main, preload and renderer share.
- `src/renderer/src/`: `store/workspace.ts` holds the open project; `features/board/model.ts` is the pure logic for views, columns and epics.

## How it stays current

bd touches `.beads/last-touched` on each write and never on a read, so `watch.ts` watches that file. The database's own files change on reads too. A `bd dolt pull` isn't seen by the watcher; the window reloads when it gets the focus.

A change shows at once, then everything is read back. `epoch` in the store drops a read that started before a write.

## Releases

A release is one disk image, for Apple silicon, built on the user's Mac: GitHub builds none. Pushing, tagging and publishing each need the user's go-ahead.

1. Set the version in `package.json`, commit, and run `pnpm test:e2e`.
2. `pnpm release:mac` (`scripts/release-mac.mts`, about 8 minutes) builds from that commit into `dist/release/`, signs and notarizes the app and the image, checks both, and writes `SHA256SUMS.txt`. It needs the Developer ID certificate and a `notarytool` keychain profile, `susun-notary` unless `APPLE_KEYCHAIN_PROFILE` names another.
3. Try the app it built. An app opened from the Finder gets a bare `PATH`, but `open` in a terminal passes on the terminal's: `env -i HOME="$HOME" USER="$USER" PATH=/usr/bin:/bin open <app>` is the same as the Finder.
4. Push, wait for GitHub's checks, then push the tag `v<version>`.
5. Put `untai-<version>-arm64.dmg` and `SHA256SUMS.txt` on a GitHub release for the tag, as a draft first. Keep those names: the Homebrew cask is made from them.
6. The cask in `susun-tech/homebrew-tap` moves to the new release once a day, or at once with `gh workflow run update.yml --repo susun-tech/homebrew-tap`.

There is no updater in the app: people update with `brew upgrade` or a new download.
