---
id: start
title: The start page
applies-to: []
commands: [app.open, app.new, app.remove_missing_recents, app.clear_recent]
related: [history]
---
The start page lists the projects you opened lately, newest first.

- Import session…: choose a Hindenburg (`.nhsx`) or Adobe Audition (`.sesx`) session and where to save a new Kuulas project. No empty project is needed first. This action refuses an existing project. A message tells what did not come along: recordings that were not found, effects, pan moves, and clips that were stretched in Audition. To add a session to the project you have open, use File > Import session….
- Open one: click it, or hold the modifier key shown on its row and press the row's number, 1 to 9, for the first nine. The chosen row lights up for a moment before it opens, so you can see which one it is. With reduced motion it stays still and just shows the outline.
- Remove from list: point at a row (or select it and press Delete) and use "Remove from list". A message offers Undo.
- A project whose folder was moved or deleted is marked "Not found", greyed and dashed. It cannot be opened; use "Locate…" to point to its new place, or remove it.
- File, Open Recent, "Remove missing projects from the list" removes all such entries at once, after one confirmation. "Clear menu" empties the whole list.

Removing only changes this list. The project folder and its recordings and files are never deleted, moved or changed. A project you removed can be opened again with Open project…

Local transcription uses Whisper, which is more accurate; its model is downloaded on the first use, and the transcript view shows how far the download is. Orukeet is faster and can be chosen instead: its first use opens Orukeet setup if the model is missing. Download it or choose an installed model folder without terminal commands. The same dialog is under Text > Transcribe > Orukeet setup. TinyASR transcribes Finnish only. Its model is small, it needs no setup, and it also works on a computer with little memory.
