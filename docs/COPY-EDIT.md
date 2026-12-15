# Editing UI texts in place (dev only)

Changing a UI text in `src/kuulas/locales/en.json` and `fi.json` (3,600 keys each) means
first finding which key the text comes from, and the same words often appear under several
keys. The copy editor lets you click the text in the running UI instead. The idea comes
from Robin Sloan's "Getting the stank off" (robinsloan.com/lab/stank-strings): edit a text
where it shows, not in a file. The owner asked for it on 2026-12-15.

**Never in the app.** The owner's rule: "ei saa mennä ikinä tuotantoon". Three walls keep it out:

1. `scripts/stage_bundle.py` leaves `src/kuulas/copy_edit.py` and `ui/copy-edit.js` out of
   the bundle (`PACKAGE_SKIP`, `UI_SKIP`). `tests/test_stage_bundle.py` checks that both
   files are missing from a staged bundle. Every .dmg, the artifacts and the releases alike,
   is built through `scripts/build_dmg.sh`, which runs `stage_bundle.py`.
2. `server.py` imports `copy_edit` only if the file is there. Even then, the routes
   (`GET`/`PUT /api/dev/copy-edit`) exist only with `KUULAS_COPY_EDIT=1` in a checkout
   (`pyproject.toml` and `.git` beside `src/`) and never in a frozen app.
3. `app.js` loads `copy-edit.js` with a dynamic import, and only when that route answers.

What the app does contain is a one-line hook in `t()`, `setTracer`. It stays null unless
the editor sets it.

## Use

```sh
KUULAS_COPY_EDIT=1 uv run kuulas open path/to/Project.kuulas
```

1. Press **F8**, or click the "Edit copy (F8)" chip at the bottom left, to turn edit mode
   on. Every element then shows a dashed outline under the pointer.
2. Click a text. A panel lists the catalog keys it can come from:
   - Keys the page really drew this text from are ticked. The page records each key `t()`
     fills from the moment the editor starts.
   - Other keys with the same words are listed unticked.
   - Plural forms are shown as `key [one]` and `key [other]`.
3. Edit the text in either language, then press **Cmd+Enter** (or Save). Each ticked key
   that had the same text in that language gets the new text, so a word used in many
   places changes in all of them. Untick a key to leave it as it is.
4. The catalog files are rewritten in place, keeping key order and formatting, and the page
   reloads. Commit the change with `git` as usual.

A text with placeholders (`{name}`, `{count}`, `{key:play.toggle}`) must keep exactly the
English placeholders, or the save is refused with a message saying which ones are missing
or extra. The editor's own words are English and live in `copy-edit.js`, not in the
catalogs, so that nothing about it ships.

**Esc** closes the panel; **F8** turns edit mode off. While edit mode is on, a click edits
instead of acting, so turn it off to use the app again. In a modal dialog the panel opens
inside the dialog.
