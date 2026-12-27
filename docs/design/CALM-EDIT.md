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
| Äänet | Automix, Duck music, Match loudness, Export with automixer, Preview mix | yes |

Preview mix came 2026-12-25 (owner). It is last, so no button moved, and a stored Äänet toolbar that
was still the old default got it once (`ui/layout-defaults.js`).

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

## The bar beside a selection

`ui/selection-bar-model.js` and `ui/selection-bar.js`, in Editointi only. It offers what acts on exactly
the chosen thing:

- a range: Rehearse the edit, Delete and close the gap, Delete, keep the gap;
- clips: Delete and close the gap, Mute;
- both: More, which opens the same menu as a right-click.

Mute is not offered for a range, because it acts on clips. It stands in the free space under the
lanes, else under the lowest chosen lane, else over the highest, else beside the selection, never over the track headers. It never takes the focus, is
away while the pointer is down on the timeline, and goes when the selection does (Escape). The
transcript already had such a bar over chosen words, so nothing was added there.

On for a new user, off for the others; View > Show commands beside the selection switches it.

## Marks on the clips

Owner, 2026-12-23, of a real, heavily edited episode: it "looks more chaotic than it is". The layout and
the waves were fine; the marks on the clips had been added one at a time, each for a good reason, and
nobody had counted the sum. About 30 name labels repeated five track names, silence was said three or four
ways at once, and the system's accent (orange on the owner's Mac) was in seven places.

**The rule: at rest one state is said once.** What explains more is drawn on the clip in hand, the one
pointed at or selected. It holds in every workspace and for every user: `ui/clip-marks.js`.

| Mark | At rest | On the clip in hand |
|---|---|---|
| Name, take and source range | only a name of its own (not the "Take 1" a recording gives by itself), or another person than the track's | yes |
| Anchor tag | only while View shows the sync drift | yes |
| Crossed-out speaker (muted) | no: the dark body says silent (owner, 2026-12-27; until then always) | yes |
| Open padlock | no | yes |
| Gain line and envelope | no: the wave already has the gain in it | yes |
| Clipping mark | yes: something is wrong | yes |
| Dashed ends and padlock of a closed stretch | no: the dimmed wave says it | pointed at, or the only one selected |
| File mark, groups, fades, missing media | yes | yes |

This changes two earlier decisions: that a closed stretch reads as its own piece at all times (2026-10-21)
and that a changed gain always has its line.

**The accent** is for Play, what is selected and what is being done now. A switch that is on by default
(Follow, in the timeline's corner and in the transcript) has the plain pressed look, the count on
Auto-Silence is grey, and the mark where the user left off is grey.

## The controls and the track headers

Owner, 2026-12-23, of the same screen: the column at the left was "still too busy", its button shapes added
to the confusion, and it "seems to live on the same level as the timeline". Chosen step by step from
pictures of the real app.

- **A level of its own.** The control column is `--surface-raised`, one step up from the track gutter; both
  were nearly the same grey, so the column read as one more track.
- **Soft buttons.** A clip is a rectangle with a bright outline, so a button must not be one. Plain text was
  tried and did not look pressable; a soft fill without an outline does. Joined buttons were tried too, but
  they look like a choice of one, which is what the workspace switch is.
- **One sign per fact at the left edge.** Before: a bus bar, a bus pill, a hue bar, a card with a shadow round
  M and S, and a name pill with a shadow. Now the speaker is the filled name tag, the bus is its row, and M
  and S are two soft buttons. The owner asked of the bus bar what it was, so it did not do its job.
- **16 px more timeline,** since the bars are gone.
