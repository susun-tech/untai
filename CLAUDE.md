# CLAUDE.md

Untai is a desktop board for beads (`bd`) issue databases: Electron, React 19, TypeScript and Vite through electron-vite, with UI SDK (`@ui-sdk/react`) and Tailwind 4. It follows the stack and conventions of `susun-tech/susun`. Commands are in `README.md`.

## Rules

- **Only `bd` touches the database.** Everything goes through `src/main/bd.ts`, which runs the user's own `bd`. Never open Dolt directly or use `bd sql`: the schema is bd's and changes between releases.
- **Reads pass `--readonly`; writes have no time limit**, so a slow one is never killed half way. Each project's calls run one at a time (`turns.ts`), writes before any read still waiting.
- **Free text goes to bd on stdin** (`--body-file=-`, `--file=-`), and other values as `--flag=value`, so text that starts with a hyphen isn't read as a flag. Notes and acceptance criteria are flags too: bd has no stdin for them. Ids go through `checkedId`.
- **No drag and drop library.** `src/renderer/src/lib/drag.ts` is our own; a drop target is any element with `data-drop`. Anything a drag does also needs a way without one (the card's menu, Shift and an arrow key).
- **Run `pnpm test:e2e` before pushing a change to the app.** On `main` GitHub runs only the formatting, lint, type and unit checks. For Windows, see below.
- **Never test against a real beads project.** End-to-end tests make their own (`Ledger` in `e2e/app.ts`).
- **An end-to-end test starts the app with `launch()`** (`e2e/app.ts`), which keeps its windows out of sight (`e2e/background.cjs`). Started any other way, they appear on the user's screen. `pnpm test:e2e --headed` shows them. What the app asks in a dialog of the system's goes unshown and is answered by going back; a test that wants another answer gives it with `answer()`.
- **Never open the real app over the user's work.** `pnpm release:try` tries the built one out of sight. Opened any other way, built or installed, it comes to the front, even with `open -g`: do that only if the user agrees to it first.
- State is never shown by colour alone.

## Layout

- `src/main/`: `bd.ts` (running bd), `programs.ts` (finding it), `run.ts` (starting a program), `wsl.ts` (projects inside WSL), `turns.ts` (whose turn it is), `bdOutput.ts` (reading what it prints), `projects.ts` (recent projects, in userData), `watch.ts` (live changes), `updates.ts` and `updater.ts` (the app's updates), `leaving.ts` (what holds up a quit, a closing window or a shutdown), `unsaved.ts` (what is typed and not saved), `windows.ts` (the main window and Settings, whose URL ends in `#settings`, or `#settings/` and the section it opens on), `settings.ts` (what Settings changes, in userData), `menu.ts`, `ipc.ts`.
- `src/shared/`: the types and the `window.api` contract that main, preload and renderer share.
- `src/renderer/src/`: `store/workspace.ts` holds the open project; `features/board/model.ts` is the pure logic for views, columns and epics, and `features/epics/progress.ts` for an epic's chart, which comes from the dates bd keeps on each bead.
- `build/icon.icon`: the Mac app's icon in layers, with colours for macOS's dark and tinted styles. `build/icon.svg` and the two `icon.png` files draw the same logo flat, so change them together.

## How it stays current

`watch.ts` watches `.beads`, and when something in it changes, compares the names and sizes of the files Dolt keeps the data in (under `embeddeddolt`, named by 32 characters). It reads only their sizes, which takes under a millisecond, and does nothing while nothing changes. One change is shown at once, and a run of them every three seconds (`APART`), since each reading back holds up whoever is making them. Every write adds to those files, a sync or an import too, and no read does. Reads do rewrite the files beside them (`manifest`, `journal.idx`), so don't watch those: the app's own reads would set it off, and it would never stop.

A project whose database is on a Dolt server has none of these files. There it goes by `.beads/last-touched`, which bd 1.4 touches for `create`, `update`, `close`, `comment`, `note` and `assign`, and for a plain `bd show` too, but not for `comments add` (which the app uses), `q`, a label, a dependency, a reopening, a deletion or a pull. The window also reloads when it gets the focus.

A change shows at once, then everything is read back. `epoch` in the store drops a read that started before a write.

## Text not saved

The page's `store/unsaved.ts` tells the main process what is typed and saved nowhere, as it changes, and `src/main/unsaved.ts` keeps it, since Windows wants its answer at once when it shuts down. A comment or an edit, a title's too, counts by itself, from `drafts` and `edits` in the store; a field that keeps its text to itself says so with `useTyped`. What is on its way to bd (`whileSending`) is told apart, since the app waits for that. What bd doesn't save is still where it was typed, or goes back there (a title, a bead whose dialog was closed), so nothing is lost if a write fails.

A quit, the main window closing and Windows shutting down all go through `leaving.ts`, one at a time however many come: it asks once if text would be lost, waits for what is being saved, and for the page to say what became of it, and then goes. Go Back, or a change that fails meanwhile, calls all of it off (`stay`). Pressed again while it waits, it offers a way out of a bd that never answers. Update now doesn't ask, since its button has said so (`letTextGo`).

Leaving a project asks there too (`switchProject`), once the next one is known to open and before it is watched: the text goes with the project. So does closing the New bead dialog with something in it (`mayDropBead`).

## Windows

There is no Windows machine here, so `.github/workflows/windows.yml` runs everything on GitHub's: push the change to the `windows` branch, or start it with `gh workflow run windows.yml --ref <branch>`. It runs the checks and end-to-end tests, and builds the installer, installs it, tries it and has it update itself to a newer build (`scripts/update-win.spec.ts`). Started by hand with `-f pictures=true`, it also takes pictures of the desktop with keys pressed through Windows itself (`.github/windows/look.spec.ts`, the `look` artifact); a push doesn't.

- Off macOS the app quits with its main window, so closing that counts as quitting (`leaving.ts`). Windows sends no `before-quit` when it shuts down, only `query-session-end`: the app says no to that while it has to ask or wait, then exits with 1, since after an ordinary quit the updater would start its installer as Windows goes. Tests on other systems send that event themselves.
- Off macOS a second copy hands over to the first (`requestSingleInstanceLock`).
- Windows starts only programs: not a shell script, nor the `.cmd` npm makes. In a test, `standIn()` (`e2e/standIn.ts`) puts a script in a command's place on every system.
- **A project inside WSL** (`\\wsl.localhost\…`) is worked on from inside: `wsl.ts` has `wsl.exe --exec` run the bd and git in there, since bd for Windows can't lock a database across that border. `--exec` passes arguments on as they are, with no shell to read them, and `WSLENV` names the variables that go along. bd is found on the `PATH` of the user's own interactive shell, where nvm and the like put it. Windows reports no changes in there, so a small loop inside says every two seconds how the data stands; it ends when the app closes its input, and `keepWatching` starts it again after WSL was shut down. `e2e/wsl.spec.ts` tests all this where `UNTAI_TEST_WSL` names a Linux that `.github/windows/wsl.sh` has set up, as the Windows workflow does. `UNTAI_WSL` puts another program in the place of `wsl.exe`, such as a script that runs the same in a container.
- A command line stops at 32,767 characters, and git at paths over 260 unless `core.longpaths` is on.

## Updates

`updates.ts` runs electron-updater against this repository's published GitHub releases, as Susun does; `updater.ts` is its state, apart from Electron so it can be unit-tested. Nothing is checked until the user says yes (`updates.json` in userData) or asks (Check for Updates… in the menu, Check now in Settings), nothing downloads until they press Download or turn on automatic downloads (`downloads` in the same file, off by default, since a yes to checking promised that nothing downloads until they say so), and it installs when the app quits, or only at Update now if `installs` is off (on by default). Update now quits the usual way, so it waits for changes still being saved, and one that fails stops it (`cancelInstall`). It is only in the main window, which knows of unsaved text. From then until the app quits the state is `preparing`, and a dialog (`Updating.tsx`) covers the page, since anything typed would be lost.

`createUpdates` starts an automatic download itself, so the library's own `autoDownload` stays off. A failure is said in the main window only if the user asked for the check, the download or the install (`asked`); Settings always says it. If the update fails once the windows have closed to install it, `restartWithout` says so and opens the same version again.

macOS installs whatever its own updater has been given once the app ends, and can't give it back. So the library's `autoInstallOnAppQuit` stays off there, and `createUpdates` gives it the download itself (`handOver`): when it is ready if `installs` is on, when that is turned on later, or at Update now, which waits for macOS with the windows open. macOS may refuse it: that is `failed: 'install'`, and the next check tries again. Elsewhere the library needs that flag on when the download finishes, and reads it again at quit, so `quit` sets it to the choice.

`UNTAI_UPDATES=1` turns it on in an unpackaged app; `e2e/updates.spec.ts` uses it and replaces the library's calls, so it never shows that a real update installs. To try that, build two versions, signed but under another `appId`, `name` and `productName`, with a `generic` `publish` on a local server: under Untai's own names they would share its data.

## Releases

A release is a disk image and a zip, for Apple silicon, built on the user's Mac, and an unsigned installer for Windows, built on GitHub. The app's updater installs from the zip or the installer. Pushing, tagging and publishing each need the user's go-ahead.

1. Set the version in `package.json`, commit, and run `pnpm test:e2e`.
2. `pnpm release:mac` (`scripts/release-mac.mts`, about 8 minutes) builds from that commit into `dist/release/`, signs and notarizes the app and the image, checks both, tries the app (step 3), writes `SHA256SUMS.txt`, and names the files to publish. It needs the Developer ID certificate and a `notarytool` keychain profile, `susun-notary` unless `APPLE_KEYCHAIN_PROFILE` names another.
3. That try is `pnpm release:try` (`scripts/release.spec.ts`), which also runs by itself. It starts the built app with the bare `PATH` the Finder gives and uses it. A finished app takes no `-r`, so it is started paused and `e2e/background.cjs` loaded through its debugger; if that fails, it never starts. It asks GitHub for updates, so it needs the network.
4. Push, wait for GitHub's checks, then push the tag `v<version>`, which starts the Windows workflow. When all of it has passed, take its installer and add it to the checksums: `gh run download <run> -n installer -D dist/release`, then in `dist/release` `shasum -a 256 untai-<version>-setup.exe untai-<version>-setup.exe.blockmap latest.yml >> SHA256SUMS.txt`.
5. Put every file `release:mac` names, and the Windows three, on a GitHub release for the tag, as a draft first. Keep their names. Without the zip and `latest-mac.yml` every installed copy on a Mac fails to update, and without the installer and `latest.yml` every one on Windows; without the image and `SHA256SUMS.txt`, the Homebrew cask can't.
6. The cask in `susun-tech/homebrew-tap` moves to the new release once a day, or at once with `gh workflow run update.yml --repo susun-tech/homebrew-tap`.
