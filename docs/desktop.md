# Desktop wrapper (WP15)

`src/kuulas/desktop.py`. `kuulas` (no arguments) opens a pywebview window with
the recent projects; `kuulas open <folder> --window` opens a project directly.
The window runs the normal FastAPI app on a free 127.0.0.1 port in a background
thread (`RunningProject`) and stops it when the window closes. Recent projects:
`recent.json` in the per-user config folder (`~/Library/Application Support/kuulas`,
`%APPDATA%\kuulas`, `~/.config/kuulas`), 20 entries, missing folders dropped on read.

The page finds the bridge with `nativeBridge()` (`ui/importing.js`). With it, the
Import button uses a native dialog and a dropped file arrives as a path (pywebview
gives paths only on the Python side), and the project links the file in place
(`POST /api/import`, `copy: false`). In a plain browser nothing changes: the
file input and upload still work. On macOS the
page also mirrors its menus into the native menu bar (see "The native menu bar" below). The editor's own File > New project… / Open project…
use the bridge (`new_project_in_window`, `open_project_in_window`): a native dialog, then
the project opens in a window of its own; a plain browser asks for a path instead
(`POST /api/project/new`, `/api/project/open`).

## The native menu bar

On macOS the native bar mirrors the in-window bar. This reverses the 2026-10-19
"empty on purpose" decision (owner report 2026-11-18: the native bar should hold the
real menus). With the native bar holding the menu, the window's copy hides and the top
bar slims (owner, 2026-11-19: no duplicate inside the window); `syncWindowMenuHidden`
marks the document root when the wrapper's menu API is there. On Windows, Linux and in
a plain browser the in-window bar stays and is the only menu.

How it works: `ui/native-menu.js` turns the resolved menus (`resolveMenu`) into a plain
spec (`nativeMenuSpec`) and `createNativeMenuSync` pushes it to
`Bridge.set_native_menu` (on focus, `pywebviewready` and whenever menu state changes;
identical specs are not resent). `src/kuulas/native_menu.py` builds the NSMenus after
the app menu, on the main thread. Choosing an item calls
`window.__kuulasNativeRun({id, arg})`, which runs the command through the same registry
as the in-window bar, so enabled state and behaviour cannot drift apart.

One item is in another place than in the window: Settings… is in the Kuulas menu, after
Check for Updates…, as in every Mac app (`macMenus`, the spec's menu with the id `app`).

In English the native bar shows the names in Title Case, as Apple's apps do (Selkeä,
owner 2026-12-12): `ui/title-case.js`, applied by `nativeMenuSpec` when the language is
English. The names stay stored in sentence case, and the window's own menu, the palette,
tooltips and Finnish keep it. A recent project's name is never changed.

The accent colour comes from System Settings: `Bridge.system_accent` reads
`NSColor.controlAccentColor` (`src/kuulas/system_accent.py`) and the page asks again when
the window comes to the front, so a change there shows on the next switch to Kuulas.
Filled buttons get that colour unchanged, with black or white text; every other use of
the accent keeps the teal's lightness (`ui/system-accent.js`).

- pywebview 6.2.1 (cocoa `_recreate_menus`) still builds the app menu, Edit and View.
  They are recognised by their actions (`copy:`, `toggleFullScreen:`), never by title:
  the bar item is untitled and the submenu's title depends on the language. Its Edit
  items (Cut, Copy, Paste, Select All) stay in our Edit menu hidden and hold the keys,
  because WKWebView needs the responder-chain items for text fields. Ours are shown, with
  the key as text; a click runs our command, or `Bridge.native_edit` when a text field
  has the focus. Its Enter Full Screen closes our View. Where pywebview has no such menu,
  ours stays whole. `pywebview_words` gives pywebview's menus the app's language.
- Keys are real key equivalents, so AppKit draws them in its own column, aligned with
  the submenu arrows (#330). A key activation is swallowed (`_key_triggered`): the
  keymap keeps owning keys and nothing fires twice. A combo AppKit cannot draw (the
  position-matched `[ ] ` \` group) keeps the text hint in the title.
- The launcher page pushes no native menu; its window keeps the previous bar. At the
  first start that is pywebview's Edit and View, and Check for Updates… in the app menu.
- The `mac_menus` check of the packaged `--selftest` builds the bar with the real AppKit
  in every DMG build. How it looks still needs a person at a Mac.

## pywebview limits we design around

- Linux needs system web-view packages: GTK with WebKit2 (`python3-gi`,
  `gir1.2-webkit2-4.1`) or Qt. CI uses GTK/WebKit2 4.1.
- Windows needs the WebView2 runtime.
- macOS WKWebView is Safari's engine: pinch arrives as gesture events.
- Native menus are basic (no icons, no key equivalents from pywebview), so ours bind
  their own from the combo the page sends.
- No built-in updater. Signing and notarising the Mac app, and packaging
  (PyInstaller), are separate later chores.
- Dropped-file paths exist only through pywebview's own DOM event API.

## Remembered UI settings (`ui-prefs.json`)

Theme, density, fast-listening speed, drag mode, panel states and the like are kept
in `ui-prefs.json` in the config folder (beside `settings.json`), not in browser
storage: every window is served on a fresh random port, so its localStorage is a
new, empty origin, and pywebview 5+ runs private by default. `ui/prefs.js` loads the
file once at startup (`GET /api/prefs`, `ui_prefs.py`) and writes changes back
(`PUT /api/prefs {"set":{...},"remove":[...]}`, debounced 300 ms and on page hide).
Windows of all projects share the file; last write wins per key. A damaged or
missing file means defaults. If the server read fails the UI falls back to
localStorage. First run after the change imports existing `kuulas.*` localStorage
keys if the file is empty. `webview.start` also gets `private_mode=False` and
`storage_path=<config>/webview` where pywebview accepts them. Other modules that
read localStorage directly (keymap overrides, import and dialog forms, inspector
sections) are not yet moved and still reset per launch.

## Verified and not

Verified (automated, `tests/test_desktop.py`, `ui/tests/native.test.js`): config
folder per OS, recents rules, title, menu model and its translations, the server
thread starting, answering and stopping, no-argument and `--window` routing, the
missing-extra message, bridge detection.

Verified by hand on macOS 15.8.1 (arm64, pywebview 6.2.1), once: `kuulas open
<project> --window` created a 1400x900 on-screen window and the server answered
`/api/state` with 200. Not seen: a screenshot (no screen-recording permission
for the agent), so that the page rendered, and that the window title is right,
were not observed.

Not verified by hand: closing the window (stop on `closed`), the launcher page
and its buttons, the native open/import dialogs, drag-and-drop paths, and the
menu items (zoom, density, export call existing buttons). PR #5's last available
GitHub Actions run passed the macOS and Linux desktop smoke jobs but failed the
test jobs; this work updates the workflow and the reported portability failures.
The Windows run also exposed macOS- and Unix-specific test assumptions. Windows
editor coverage now omits those platform-only integrations and the affected
signal, path, and timing cases; the full suite still runs on macOS and Linux.
Windows desktop smoke passed in the latest run. The revised matrix is running.

## Tester build spike (WP73 part a, 2026-10-19)

Question: can a Briefcase bundle run pywebview with the FastAPI thread, and does a
double-clicked `.kuulas` folder reach the app as an open-files event?

Result: yes, with Briefcase 0.4.6 (no fall-back to PyInstaller needed). A throw-away
app (pywebview 6, fastapi, uvicorn; 126 MB `.app`, 217 MB build folder) was built with
`briefcase create` + `build`, launched with `open -n -a App.app Demo.kuulas`:

- the window opened and the uvicorn thread answered `/api/state` from inside the bundle;
- the open-files event arrived at launch (about 0.4 s after the server started) and a
  second one while running (`open -a App.app Second.kuulas`), as paths, with a package
  type that conforms to nothing registered (`open -a` sends the event whatever the type);
- how: pywebview's `BrowserView.AppDelegate` has no `application:openFiles:`; adding the
  method to that class with `objc.classAddMethod` before `webview.start()` is enough, and
  the delegate then replies `replyToOpenOrPrint_(0)`.

Things the spike found that shape the build:

- Briefcase installs wheels only (`--only-binary`). `proxy_tools`, which pywebview needs,
  has no wheel, so `scripts/build_wheels.sh` builds one and passes it through
  `requirement_installer_args = ["--find-links=..."]`.
- Briefcase refuses a project without a PEP 639 licence definition.
- The Info.plist template supports `CFBundleTypeRole`, `LSHandlerRank`,
  `LSItemContentTypes` and `UTTypeConformsTo` per document type, so no plist patching:
  `LSHandlerRank = "Owner"` is what makes it write the *exported* UTI declaration, and
  `UTTypeConformsTo = ["com.apple.package", ...]` makes the folder a package.
- `BRIEFCASE_HOME` moves Briefcase's template and support-package cache out of `~/Library/Caches`.

## Tester build: dependencies, ffmpeg, UI files (WP73 part b)

- **speechmix and nhsx** are path dependencies on `../podcast/packages/`. The bundle
  installs their wheels instead: `scripts/build_wheels.sh <folder>` clones the podcast
  repo's `origin/main` (read only; the working checkout, dirty or not, is never touched)
  and runs `uv build --wheel` on both. `PODCAST_SRC=<clean checkout>` uses one you made.
- **ffmpeg: bundled.** Checked with `soundfile.available_formats()` (libsndfile 1.2.2):
  it reads WAV, FLAC, OGG, MP3 and AIFF in-process. It does not read m4a, aac, mp4, mov,
  mkv or webm, which the import dialog offers (phone recordings are m4a), and kuulas
  needs `ffprobe` to measure them. Export to MP3, AAC, Opus and Vorbis also runs
  `ffmpeg`. A double-clicked app has a minimal `PATH` (no Homebrew), so a tester's Mac
  would fail on exactly the common files. `scripts/fetch_ffmpeg.sh <folder>` fetches
  static arm64 `ffmpeg` and `ffprobe` (132 MB together, compress to about 50 MB in the
  dmg), a fixed version checked against `scripts/ffmpeg.sha256`; the app puts its own `Resources/bin` first on `PATH` (speechmix's
  `get_binary_path` only looks at `PATH` outside PyInstaller).
- **Licence of the bundled ffmpeg.** The builds are from <https://ffmpeg.martin-riedl.de>
  (release builds, `--enable-gpl --enable-version3`, so GPLv3; they include libmp3lame,
  libopus, libvorbis and the AudioToolbox AAC encoder). They are separate programs
  that kuulas starts as subprocesses, not linked into it, so kuulas's own licence is not
  affected; the GPL requires that the recipient can get the source, which that site and
  <https://ffmpeg.org> provide. The dmg's notice (`docs/TESTERS.md`) names this. If kuulas
  is ever distributed beyond testers, re-check with the ffmpeg build used then.
- **UI files.** `kuulas.paths.find_ui_dir` looks in `kuulas/ui` (wheel), `ui` beside the
  package (the bundle: Briefcase copies each source folder into `Resources/app`) and the
  repo's `ui` (checkout), and takes the first that has an `index.html`.
- **The recorder (WP12a).** `src/kuulas_recorder` is a third Briefcase source folder. It runs
  as its own processes, started as `<the app's executable> -m kuulas_recorder ...`;
  `kuulas.bundle.main` passes those arguments to the recorder before it opens the log.
  `--selftest` records one second from the recorder's fake source. Not yet tried in a built
  app (whether Briefcase's launcher passes `-m` through as arguments is untested; both
  cases are handled).

## Tester build: the app, the file type, the dmg (WP73 parts c to e)

Build (Apple-silicon Mac, uv, network; HEAD of the checkout, nothing else):

```
scripts/build_dmg.sh            # writes dist/Kuulas <version>.dmg and prints size + sha256
```

It exports HEAD with `git archive`, builds the wheels (`build_wheels.sh`), fetches ffmpeg
(`fetch_ffmpeg.sh`), stages a Briefcase project (`stage_bundle.py`), runs
`briefcase create`, copies ffmpeg into `Contents/Resources/bin` before `build` (which
signs ad hoc), runs `Kuulas.app --selftest`, packages the dmg, mounts it and runs
`--selftest` on the app inside. Everything lives in `build/dmg` (git-ignored); the
Briefcase cache is there too (`BRIEFCASE_HOME`), so `rm -rf build` frees all of it.
Measured 2026-10-19 on an M1 Max: the app is 556 MB (scipy 96, llvmlite 125, ffmpeg and
ffprobe 126, Python 93, numpy 39, numba 14), the dmg 165 MB.

**Size (2026-12-24).** With local transcription inside (torch, onnxruntime, PyAV) the app had
grown to 1166 MB and the dmg to 340 MB. Two things bring it down, neither of which takes a
function away:

- `restyle.py` compresses the dmg with LZMA (`ULMO`) instead of zlib: about 240 MB.
- `slim_bundle.py` takes out, before signing, what no running code reads: C++ headers, the
  packages' own test suites, type stubs, `protoc`, a second copy of onnxruntime, Python's
  `test` folder, and the private symbol names of four big libraries: about 210 MB, and about
  300 MB less on disk.

`--selftest` runs the speech detector and an alignment step, so a build that lost something
it needs stops. What is left, compressed: torch about 36 MB, llvmlite 26, ffmpeg 21, ffprobe 21
(the same static library twice), scipy 17, PyAV 16, Python 13, uv 10.

- **Entry point.** `python -m kuulas` (`bundle.py`): the log goes to
  `~/Library/Logs/Kuulas/kuulas.log` (1 MB, 3 kept; also stdout, stderr and
  `faulthandler`), the bundled `bin` is first on `PATH`, `NUMBA_CACHE_DIR` is
  `~/Library/Caches/Kuulas/numba` (numba would otherwise write into the signed bundle),
  Finder's `-psn_` argument is dropped. No arguments opens the launcher (`kuulas desktop`);
  the other `kuulas` commands work with the bundle's executable too, and
  `--selftest`/`--help` print to the terminal instead of the log. The build label is
  baked in (`kuulas/build_label.txt`, read by `build_info.baked_label`) because a bundle has
  no git checkout.
- **File type.** `stage_bundle.render_config` is the one place that defines it:
  bundle id `fi.sulopuisto.kuulas`, document type `kuulas` (role Editor, rank Owner), an
  exported type `fi.sulopuisto.kuulas.project` conforming to `com.apple.package` and
  `public.composite-content`. Checked in the built `Info.plist` (`plutil -p`).
  WP72's `macapp` module was not on main when this was written, so these identifiers exist
  twice once it lands; keep them equal.
- **Open events.** `desktop.install_open_files_hook` adds `application:openFiles:` to
  pywebview's app delegate (see the spike above). `WindowApp` receives the paths
  (`openfiles.project_paths` keeps `.kuulas` folders and folders with a manifest): at
  launch the project replaces the launcher in the first window; later ones open a new window;
  a project already open is brought forward (two servers on one project would fight over its
  lock). The menu bar acts on the window that is in front.
- **Not in the bundle:** `ui/tests`, `biome.json`, the docs. Unsigned and not notarised; the
  testers' steps are `docs/TESTERS.md`.

Verified headlessly: the unit tests (`tests/test_open_files.py`, `test_bundle.py`,
`test_stage_bundle.py`, `test_ui_dir.py`); the whole build from a clean `git archive`;
`--selftest` on the built app and on the app inside the mounted dmg; the built `Info.plist`;
and, with a copy of the built app in a temp folder (registered with Launch Services there
only, unregistered after): `open -n -a Kuulas.app One.kuulas` opened that project (the
log shows the server and project opening), a second `open -a ... Two.kuulas` opened a
second project in the same process, and a repeat of `One.kuulas` opened nothing new.

Not verified (needs a person at the screen): that the windows look right (no screenshot
was possible), opening the dmg and dragging to Applications, the right-click Open step,
that Finder shows a `.kuulas` folder as one file with the icon and that a Finder
double-click opens it (the `open -a` test sends the same Apple event but skips the Finder
type lookup), "Open with", the Dock-icon drop, the microphone prompt, a Mac that is not
this one (a clean user, no Homebrew), macOS older than 15.

## Updates (WP90, Sparkle)

The packaged app updates itself with [Sparkle](https://sparkle-project.org) 2.6.4
(MIT; `src/kuulas/updater.py`). Once a day, and on Check for Updates… (in the Kuulas menu
as soon as the app is up, and in Help), it reads
`https://ollisulopuisto.github.io/kuulas/appcast.xml`. The
`appcast` workflow rewrites that file whenever a release is published, edited or deleted;
only published releases that carry `sparkle.json` are in it, newest build first. Sparkle
downloads the .dmg, checks its EdDSA signature against `SUPublicEDKey` in Info.plist,
replaces Kuulas.app and starts it again.

**The key.** One secret, `SPARKLE_ED_PRIVATE_KEY` (the name Headphoner, Solmu and
Postilaatikko use; `SPARKLE_PRIVATE_KEY` also works), the base64 private key that
Sparkle's `bin/generate_keys -x <file>` exports. Nothing else is needed: before each
build `scripts/sparkle_env.sh` derives the public half (`scripts/sparkle_public_key.py`)
and `stage_bundle.py` writes it into Info.plist, then drops the private key, so the key
that signs and the key that checks cannot drift apart. The build log says "Sparkle:
updates on, public key …"; without the secret it warns and the app updates nothing.
`packaging/sparkle/public-key.txt` is only for a local build without the secret. Keep a
backup of the private key outside GitHub: a lost key means testers must install the
next release by hand.

**Each release.** The draft-release build signs the notarised .dmg and uploads
`sparkle.json` beside it (without the secret it warns and the release stays out of the
feed). Publishing the draft updates the feed within a few minutes: the `appcast` workflow
ends only when the address above gives the new feed.

**The address.** GitHub Pages serves the `appcast` branch (Settings > Pages, or
`gh api -X POST repos/ollisulopuisto/kuulas/pages -f "source[branch]=appcast" -f "source[path]=/"`).
Until 26.12.27.1 the app read the branch through raw.githubusercontent.com, which keeps an old
copy for five minutes and answers 429 when one network asks often (YouThumber, 2026-12-27).
Those versions still read it there, so the branch and its name stay. A push with the workflow's
own token starts no Pages build, so the workflow asks for one. The draft build stops if the
address does not answer: an app with a dead feed could never be updated.

**Test versions** (owner 2026-12-27). A draft is not in the feed and cannot be downloaded without
signing in, so a test version is a release *published as a pre-release*. `make_appcast.py`
marks it with `<sparkle:channel>test</sparkle:channel>` and shows it as "26.12.27.1 test bc6fd10",
since it has the number of the release before it. Sparkle offers such an item only when
`updater.feed_delegate` names the channel: Help > Offer test versions too (`test_updates` in
settings.json, `update_channel.py`), read at every check. A Kuulas without the setting, older ones
included, passes over it. The feed keeps ten releases and, apart from them, three test versions. The
release text of a test version is what is under `[Unreleased]` (`scripts/release_notes.py`). Publish:

- a test version: `gh api -X PATCH repos/ollisulopuisto/kuulas/releases/<id> -F draft=false -F prerelease=true -f make_latest=false`
- a release: the same with `-F prerelease=false -f make_latest=true`

Sparkle never goes back to an older build: with the setting off again, a test version stays until a
newer release is out. The repository is public, so a test version can be found and downloaded by anyone.

**The menu item is never grey.** Its target is ours (`updater.menu_target`), because
Sparkle's controller greys it while a check of its own runs, at every start too. When
Sparkle cannot be asked, an alert says why (`updater._check`).

**What users see.** The window shows the release's text, which is the changelog section
alone; the build facts are in the workflow run's summary. (`make_appcast.py` also drops
the build paragraph that releases up to 26.12.21.2 carry.) Its language is one the app
declares in `CFBundleLocalizations`: the Mac's, or the one from View > Language
(`updater.match_language`).

The framework is in `Contents/Library/Frameworks`, signed by `build_dmg.sh` itself
(Autoupdate, Updater.app, then the framework; hardened runtime and timestamp), because
Briefcase's parallel signing of `Contents/Frameworks` broke it. Not verified yet: a full
update from one release to the next.

## Kuulas.app: double-click a `.kuulas` folder on macOS (WP72 step 1)

A project is a folder. A small launcher app, `Kuulas.app`, makes Finder show a
`Name.kuulas` folder as one file with the kuulas icon, and open it by double-click,
"Open with...", or by dropping it on the app or its Dock icon. It is an AppleScript
droplet built locally with `osacompile`: no PyInstaller, no signing, nothing in
`/Applications`. Code: `src/kuulas/macapp.py` (pure parts, tested in
`tests/test_macapp.py`), `scripts/make_app.py` (entry point).

What it does: for each project it runs the README command in the background,
`uvx --from "<repo>[desktop]" --with-editable "<repo>[desktop]" kuulas open <project>
--window` (one window, one process per project; output in `~/Library/Logs/Kuulas.log`).
Opened with no document it runs `kuulas desktop` (the launcher with recent projects).
The repository path is written into the app when it is built; if the repo moves, the
app says so and asks you to build it again. The `uvx` and `uv` paths are fixed at build
time too (the app starts with almost no `PATH`), so rebuild after moving uv.

Build and register (never needs sudo):

```bash
uv run python scripts/make_app.py --dry-run     # print the plan, change nothing
uv run python scripts/make_app.py               # ~/Applications/Kuulas.app, then register
uv run python scripts/make_app.py --into DIR --no-register   # elsewhere, no Finder registration
```

Rebuilding replaces the app. Registration is `lsregister -f` (Launch Services learns the
type `fi.sulopuisto.kuulas.project`, a package type conforming to `com.apple.package`
and `public.composite-content`, extension `kuulas`; bundle id `fi.sulopuisto.kuulas`).
Undo:

```bash
LSR=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
$LSR -u ~/Applications/Kuulas.app && rm -rf ~/Applications/Kuulas.app
```

If Finder still shows a folder after building, `killall Finder` (or log out) makes it
re-read the types.

**Already open.** Before starting a project, the app asks `macapp.py check` (run with
`uv run --no-project`): it reads the project's `locks/*.json` and, when a lock names
this computer, has a fresh heartbeat (under 2 minutes) and a live pid, it does not
start a second kuulas; it brings that process forward through System Events
(`set frontmost`). macOS asks once whether Kuulas may control System Events; if you
refuse, nothing is brought forward and no second window opens either, the click just
does nothing. A project open on another computer (Dropbox) is not checked: kuulas
itself then warns about the other computer's lock when the window opens.

**Dropbox.** A `.kuulas` folder in Dropbox works the same. Dropbox shows it as a
folder; Finder's file look comes from the type registered on this Mac, so each Mac
needs its own build and registration.

**Limits.** Local build only, not signed or notarised: it cannot be handed to other
people (step 2: py2app/PyInstaller, signing). Launching takes as long as `uvx` takes
(a few seconds; there is no progress, a failure is only in the log). The Dock icon menu
does not list recent projects. Windows and Linux cannot give a folder a file
association; not covered.

Verified by tests: the plist content, quoting of paths with spaces and quotes, which
folders count as projects, the lock rules, the dry-run plan, and on macOS a build into
a temp folder (`plutil -lint`, bundle present, icons). Only by hand: Finder showing the
folder as a file, double-click, "Open with...", dropping on the app and the Dock icon,
the brought-forward window, the System Events permission prompt.

Both apps: the WP72 launcher (`scripts/make_app.py`, in `~/Applications`) and this bundle
declare the same bundle id and type, so a Mac that has both has two apps claiming
`.kuulas`; Finder uses one of them. A test (`tests/test_stage_bundle.py`) keeps the
identifiers equal to `macapp`. Testers have only the bundle; on the owner Mac, unregister
the launcher (`make_app.py` prints how) before trying the dmg.
