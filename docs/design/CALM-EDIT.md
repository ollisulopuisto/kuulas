# A calm Editointi

Owner, 2026-12-22: Kuulas is close to feature complete and "feels kinda overwhelming"; most users
need about ten commands. One workspace should be simple. Plan: WP91 in `docs/PLAN.md`. Clickable
mock: <https://claude.ai/artifact/4oZ4ftdDx1vChidZRHGc3J> (the owner's, private).

## Decisions (owner, 2026-12-22)

- **Editointi is the simple one.** No fourth workspace and no "basic mode" that hides commands.
- **Two groups of buttons.** Some are always there whatever the workspace: "the very basic
  commands always have to be there". The others change with the workspace.
- **The side panel is closed at first** in Editointi.
- **New defaults are for new users.** Nobody's screen changes under them.

## The two groups

The workspace switch is the border between them.

| Group | Buttons | Can the user change it? |
|---|---|---|
| Always there (above the switch) | Play, Record, loop, fast listening; Search, Undo, Redo, Import, Export | no |
| Materiaalit | Transcribe all, Resync, Split | yes |
| Editointi | Delete and close the gap, Split, Mute, Auto-Silence | yes |
| Äänet | Automix, Duck music, Match loudness, Export with automixer | yes |

The lists are a guess until somebody new has been watched using them. The menus, the keys and the
command search are the same in every workspace, and every command is in all of them.

## Why not a basic mode

- Apple's guidelines: menus always show the same items, dimmed when they cannot run; a toolbar is
  sparse and the user can change it.
- McGrenere's study of Word (53 users, 265 functions): 12 functions were used regularly by more
  than three quarters. 45 % wanted unused functions tucked away, only 25 % wanted them gone. In the
  follow-up a ready-made minimal interface was used by one of four and was dropped; a personal
  small one beside the full one worked.
- Audacity 4 (2026): the separate tool modes went and the tools became contextual; a sparse default
  (Modern) came with the old layout (Classic) one choice away. On its forum people asked for
  buttons that existed but were hidden, and long-time users went back because what they knew was
  gone. Hence: always findable, and new defaults for new users only.
- `MENUS.md` had already rejected a basic menu set.

## Visible controls

Counted in Chrome at 1440 × 860 with the same two-track project: every button, field and menu title
that is visible and can be hit. Before: 55. A new user's Editointi now: 39 without the eight menu
titles, which are in the system's bar on a Mac (47 with them). The budget in `GUI-DESIGN.md`
section 16 is 25, so the transcript's heading and the track headers are the next to look at.

## Next

The commands that fit the selection, beside it (WP91 part B): rehearse the cut, delete and close
the gap, mute, and the command search.
