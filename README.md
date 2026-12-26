# csTimer

Professional Speedcubing/Training Timer

# Modifications in This Copy

This repository is a modified copy of [csTimer](https://github.com/cs0x7f/cstimer) by Shuang Chen, distributed under the same GPLv3 license. The changes, made in December 2026, add pause analysis and cross analysis to the Reconstruct tool (described in [ANALYSIS.md](ANALYSIS.md)), plus:

- Smart cubes (GAN): the solve replay and live cube follow the cube's gyroscope, with a reset-orientation button; spacebar start/stop (hold until green) instead of first-move/last-move timing; a battery readout; a solid (non see-through) virtual cube.
- Reconstruct: pre-solve inspection counts as the cross's inspection, the OLL/PLL case of the solve is shown with its picture, your cross is compared with the optimal cross, and the panel can be resized by dragging its top-left corner.

This copy is hosted at https://timer.zachlearns.com. It is not affiliated with or endorsed by cstimer.net; the original is at https://cstimer.net. Everything below the "Start It Locally" section is the upstream README, unchanged.

# Start It Locally

These steps are for macOS with [Homebrew](https://brew.sh). Run every command from the root of this repository.

## 1. Install PHP (once)

```
brew install php
```

## 2. Start the server

```
php -S localhost:8000 -t src
```

Leave that terminal open. Press Ctrl+C in it to stop the server.

## 3. Open the timer

Open http://localhost:8000/ in Chrome.

- Use `localhost`, not `127.0.0.1`. With `127.0.0.1` the page redirects to https and fails to load.
- No build step is needed. The server runs the files in `src/` directly, so after editing a file you only reload the page.
- If the page still shows old behaviour after an edit, do a hard reload (Cmd+Shift+R).
- If port 8000 is taken, use another number in both the command and the URL. Each port has its own separate saved solves and settings.

## 4. Switch the analysis on

1. Click the gear button (top left) to open the options.
2. Click the `tools` tab on the left of the dialog.
3. Tick "Reconstruct: show pause and cross analysis". Set "Reconstruct: pause threshold" if 400ms is not what you want.
4. Click OK.
5. Open the tools panel (the button with three sliders), and choose `Reconstruct` in the `Function` drop-down.

The analysis only has something to show for solves that were recorded move by move, which means solves done with a Bluetooth cube or the virtual cube.

## 5. Get solves into it

A local copy starts empty. It does not share data with cstimer.net.

- Your real solves: on cstimer.net click the export button (next to the gear) and choose "Export to file". Then in the local copy click the same button and choose "Import from file".
- Sample solves: import `test/fixture_session.txt` the same way. It holds seven made-up solves, including one with a long pause, one with an OLL skip and one with slice moves.

Importing a file replaces all solves in the copy you import into. That is harmless in a fresh local copy.

## Run the tests

```
node test/recons_test.js
```

The last line should read `all 13 tests passed`. This needs [Node.js](https://nodejs.org) and nothing else.

## Build the compressed version (optional)

You only need this to check that the project still compiles, or to publish it. It needs Java and GNU sed as well as PHP.

```
brew install php gnu-sed openjdk
PATH="/opt/homebrew/opt/gnu-sed/libexec/gnubin:$PATH" make SHELL=/bin/bash local
```

- The result is in `dist/local/`. Serve it with `python3 -m http.server 8765 -d dist/local` and open http://localhost:8765/.
- Both the `PATH=` prefix and `SHELL=/bin/bash` are required on macOS, because the Makefile relies on GNU `sed` and on bash's `echo`.
- The build changes two tracked files. Undo that before committing: `git checkout -- dist/cache.manifest dist/sw.js`.
- To compile-check without building: `PATH="/opt/homebrew/opt/gnu-sed/libexec/gnubin:$PATH" make SHELL=/bin/bash check`. No output means it passed.

## Publish on GitHub Pages (optional)

This repository is private and has GitHub Actions switched off, so nothing is published. To publish it:

1. Make the repository public (Settings > General > Change visibility).
2. Switch Actions back on: `gh api -X PUT repos/zcroft27/cstimer-analysis/actions/permissions -F enabled=true`.
3. In Settings > Pages, set "Source" to "GitHub Actions".
4. Merge the work into `master` and push it. The workflow in `.github/workflows/pages.yml` builds and publishes on every push to `master`. It can also be started by hand from the Actions tab.

The site then appears at https://zcroft27.github.io/cstimer-analysis/. Online export and account login do not work on domains other than cstimer.net; "Export to file" and "Import from file" still do.

# Versions and Update Policy

Main version: https://cstimer.net/

Latest version: https://cstimer.net/new/

Source version: https://cstimer.net/src/

The [Latest version](https://cstimer.net/new/) and the [Source version](https://cstimer.net/src/) are always kept in sync with the [master](https://github.com/cs0x7f/csTimer/tree/master) branch of this project, while the [Main version](https://cstimer.net/) tracks the [released](https://github.com/cs0x7f/csTimer/tree/released) branch.

New features are first implemented in the [Latest version](https://cstimer.net/new/). After a few days of testing, the [Main version](https://cstimer.net/) is updated if appropriate, depending on user feedback on the new features.

HTTPS is recommended when visiting csTimer. HTTP still works, but some features may not function correctly, e.g. the Stackmat timer or WCA login.

# Using as a Native App

csTimer can work as a native app on mobile devices thanks to [Progressive Web Apps](https://developers.google.com/web/progressive-web-apps/). When you open csTimer in Chrome or another modern browser on a mobile device, it will ask whether to add csTimer to your home screen. You can then use csTimer like a native app, including offline.

# Translation

[![Crowdin](https://badges.crowdin.net/cstimer/localized.svg)](https://crowdin.com/project/cstimer)

If you would like to help translate csTimer into your native language, go to [this page](https://crowdin.com/project/cstimer) and select your language. If your language is not listed, contact me and I will add it.

# Data Storage

Currently, all data (including settings, session data, etc.) is stored in the browser. More specifically, settings are stored in localStorage, while session data (except session metadata) is stored in IndexedDB, or in localStorage if IndexedDB is unavailable.

As a result, all data will be lost if you clear the browser cache. To avoid data loss, use the "export" function to export or import all your data to/from a file, csTimer's server or Google Storage.

# Data Imported to csTimer's Server / Google Storage

Since [8280fda](https://github.com/cs0x7f/cstimer/commit/8280fdab9628c605c9abc1bc4a127e3e84016542), you can download backups other than the most recent one from csTimer's server or Google Storage, which is useful if you uploaded data by mistake. Google Storage keeps the 10 most recent uploads. csTimer's server keeps at least 10 recent uploads; older ones may be deleted due to limited disk space.

# Third-party Deployment

Some features of csTimer may not work properly on domains other than "cstimer.net", especially online export/import, due to callback URL verification. If you want to use csTimer as part of your own website, embedding it via an `<iframe>` is recommended.

# csTimer Module

Since [cb6c4266](https://github.com/cs0x7f/cstimer/commit/cb6c42667dc5e68717b2d5ac8fb0623f87a5f1cd), you can use some csTimer features through the npm package [cstimer_module](https://www.npmjs.com/package/cstimer_module), e.g. generating large amounts of scrambles. For usage details, refer to the npm page. If you run into any problems, please open an issue in this repository.

# Additional Permission for Mobile App Store Distribution

The copyright holders of this Program (cstimer and cstimer_module) hereby grant an additional permission under section 7 of the GNU General Public License, version 3 ("GPLv3"), to convey the Program through mobile application stores (including Apple App Store and Google Play) notwithstanding the requirements of section 6 of GPLv3 regarding Installation Information.

This permission is granted provided that you conspicuously offer the Corresponding Source to all recipients via a public repository and do not further restrict their rights under GPLv3.
