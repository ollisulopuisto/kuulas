## [Unreleased]

- **Local Whisper runs on the Mac's GPU.** On an Apple silicon Mac with macOS 14 or newer, Whisper large-v3-turbo now uses the GPU. In a test with 3 min 13 s of speech on an M2 it took 25 seconds instead of 67, word times included. The first use downloads about 1.6 GB more, and the recording's row says so. If the GPU run fails, the processor does the work as before. The other Whisper sizes still run on the processor.

- **Whisper on the GPU needs about half the memory.** For 8 minutes of speech on an M1 Max, local transcription used at most 3.0 GB instead of 5.7 GB. The words, their times and the speed are the same.

- **Local transcription uses Whisper unless you choose Orukeet.** Since 4 December the menu's Whisper commands had started Orukeet by mistake. If you have only used Orukeet, the next transcription downloads the Whisper model (1.6 GB).

- **Speech that Whisper leaves out on the GPU is filled in.** Whisper sometimes passes over a stretch of clear speech and says nothing about it. When 10 seconds or more of speech has no words, Kuulas does that stretch again on the processor and puts the words in their place. Shorter gaps are not noticed.

- **Kuulas says when it goes over speech that Whisper left out.** The first time, this downloads another model (1.6 GB), and the message says that too.

- **Whisper's word times are set on the Mac's GPU.** After a local Whisper transcription, the step that finds where each word starts used only the processor. On an Apple silicon Mac it now uses the GPU, and the processor takes over if there is none or it fails. In a test with 2.9 minutes of synthetic speech on a busy M1 Max it took 50 and 35 seconds instead of 81 and 71, and the word times were the same.

- **You see when the word times are being corrected, and can cancel it.** After a local Whisper transcription the job now says that it is correcting the word times, the bar keeps moving, and Cancel works then too. The first time, a model is downloaded (1.2 GB).

- **Cancelling a local transcription keeps what is done.** Each recording's transcript is now added as soon as it is ready, so cancelling the next one no longer loses it. If you cancel while the word times are being corrected, the text stays with Whisper's own times, unless the recording had a transcript already. Transcribe a cancelled recording again with Whisper within 14 days, and it goes on from about where it stopped. Orukeet still starts the recording from the beginning.

- **The transcript and the transcription settings scroll separately.** In the transcript panel each now has its own scroll area.

- **A Mastered track comes to the level of the speech in the automix.** The whole track is moved by one gain and nothing else is done to it, so the differences between its clips stay, and a clip you turned down stays down. If its peaks leave no room it comes up only as far as they allow, and the log says how much is missing. Before, it kept its own level. The automixer in the app is now 2026.12.28.4.

- **Settings are sorted by topic.** Settings… now has five panes: General, Appearance, Recording, Listening and Editing, and a line under each setting says what it changes. Theme, density and animation are there too. The search field finds a setting by its name or by what it does, such as "crackles". The window no longer blocks your work: drag it aside and see the change at once. The Colab, automixer and keyboard shortcut buttons are gone from it; those are in the menus as before.

- **Speech tracks can be repaired together.** Under Speech plug-ins in Mix with the automixer, choose for each speech track: On its own (as before), Together, or Not repaired. Tracks marked Together are summed and Earshot, or another plug-in, runs once on the sum. In the mix they are then one voice, with one level and one place in stereo. The choice is saved in the project, and Preview mix follows it. The automixer in the app can do this; if you use an older one of your own, the choice is hidden.

- **Kuulas installs Earshot and keeps it up to date.** Mix with the automixer has a button that installs Earshot, or updates one older than this Kuulas was made with. After a Kuulas update you are told once if a newer Earshot goes with it. The same is in File > More exports. Kuulas never changes it unasked: another version gives another sound, and each track is then repaired again in the next mix.

- **Earshot 26.12.27.2 is needed now.** It keeps short replies on calls that earlier versions left out. With an older one the speech is not repaired until you update it, with the button above.

- **An old Earshot no longer stops a mix you did not choose it for.** The mix is made without speech repair, and the dialog says why.

- **When checking for updates fails, the log says why.** Sparkle's own window only says that something went wrong; the reason is now in Kuulas's log.

- **Undo and redo show where they changed something.** The place flashes once on the timeline: the stretch that came back, or the seam where it was, not the whole recording. If it is outside the view, the timeline moves there. While playing, the view stays with the play cursor and the place gets a still outline.

- **A cut candidate says what you did to it, on its own row.** With Open only on, a decided row used to vanish. Now it reads Deleted, Cut and closed the gap, or Kept for a moment before the gap closes. The next one is ready at once, so you can decide as fast as you press the keys.

- **Animation: off now stops everything.** The turning icon of a running command and the tips card still moved when only Kuulas's own setting (View > Animation) was off.

- **Check for Updates… finds a new version sooner.** The list of versions has moved to an address made for it. The old one could give a list some minutes old, or refuse when asked often.

- **Earshot repairs the speech by default.** On Apple silicon Macs, Mix with the automixer and Preview mix use Earshot until you choose something else in Speech plug-ins. **The first mix takes much longer: one to four times the length of each track.** A track that has not changed is not repaired again. For a quick mix take Earshot away, and Kuulas remembers that. Plug-ins you had chosen before stay as they are, and between 00 and 07 Helsinki time the mix is made without it.

- **Kuulas helps you install Earshot.** If it is missing, the mix is made without it, and Mix with the automixer shows the command for Terminal under Speech plug-ins, with a button that copies it. Come back to Kuulas when it is installed, and it is in use.

- **A clearer overview above the timeline.** It shows who speaks when and where you are, and no longer changes when you select a clip. The visible part is an outline, so the speakers keep their colours inside it. Cut candidates show only while the Candidates tab is open, crosshatched, so they are not taken for the play cursor. The corner marks for "same recording" on the timeline now show only on other tracks, not on every piece of the same track.

- **A calmer status bar.** It says each thing once: how much of the timeline you see (click it to switch between the close and the wide view), at most three keys, the loudness, and the panels. With clips selected it shows how many and how long, "3 clips · 5:38", and the keys for them; point at it for their exact times. Loudness is LUFS only: the separate left and right level meter is gone. The meter stays in its place and is dimmed when nothing plays. The version number moved to the bottom of the View menu.

- **Test versions through Check for Updates….** Turn on Help > Offer test versions too (also in Settings > General), and Kuulas also offers versions that are still being tried out, marked "test" in the update window. It is off unless you choose it. When you turn it off, the test version stays until the next release replaces it.

- **Silent parts of the timeline are quieter to look at.** The wave of a muted clip, and of a stretch Auto-Silence closed, is much fainter, and the crossed-out speaker of a muted clip shows only when you point at the clip or select it. The dark background says silent by itself.

## [v26.12.27.1] - 2026-12-27

- **Recorded clips no longer repeat the speaker's name on the timeline.** A clip shows its name at rest only when it says something the track does not: a name you gave it, or another speaker. Clips recorded in Kuulas showed theirs always, because the automatic "Take 1" was taken for a name of your own. Point at a clip or select it to see its name, take and times.

## [v26.12.26.2] - 2026-12-26

- **Cmd+D goes to the next workspace.** Material, Edit, Sound, and round again, from the timeline, the transcript and the side panel, but not while you type in a field (also View > Workspace > Next workspace). Cmd+7, 8 and 9 still go straight to one. Cmd+D used to clear the selection on the timeline: Escape does that, and Edit > Select > Select none is still there.

- **Earshot can repair the speech in the automixer.** Choose Earshot in Mix with the automixer > Speech plug-ins, as an open alternative to dxRevive. It listens to each track and decides by itself what to repair. It is not part of Kuulas: if it is missing, too old or resting for the night (00 to 07 Helsinki time), the mix says so before anything is exported, with the command that installs it. Allow one to four times each track's length, and over a gigabyte of models the first time. It is off unless you choose it, and has only been tried on synthetic speech so far.

- **A finished MP3 at a low bit rate is no longer refused by mistake.** The check of the finished file took the treble that a small MP3 loses for a fault in the sound.

- **Check for Updates… can always be chosen.** In the Kuulas menu it was greyed out, with no reason given, whenever Kuulas was already looking for an update by itself, as it does right after it starts. Now it says so instead.

## [v26.12.26.1] - 2026-12-26

- **Hear a stretch as the finished mix, without leaving the edit.** Press Shift+E (or Playback > Preview the mix, or Preview mix in the Sound workspace's toolbar): the marked range, the selected clips, or the next half minute if nothing is marked, goes through the automixer with your own settings and then plays in its place, over and over. Press it again to compare with the edit, and once more for the mix. Half a minute of three tracks took 8 seconds in a test; voice plug-ins make it longer. You can go on editing: a small bar tells when a change in that stretch asks for a new mix, and changes elsewhere do not. Esc closes it. Nothing is saved beside your project and no undo step is made. The levels are measured from the stretch alone, so the whole mix can come out a little different.

- **Export mix writes the chapters into the file.** An MP3, M4A or FLAC made with Export mix now holds the chapters from the Markers tab, as the automixer's finished file does, also for an in/out range. The file is opened again and checked before you get it, and the message says how many chapters went in. A chapter without a name does not stop the export: the file is made without chapters, and the message says which one lacks a name.

- **Adobe Audition sessions open in Kuulas.** File > Import session… and the start page now take an Audition session (.sesx) as well as a Hindenburg one. Tracks, clips, volume lines, fades, crossfades, pans, mutes and markers come in as one step you can undo, and the recordings stay where they are, also when the session was made on Windows and moved. Kuulas tells you what it leaves behind: effects, pan moves, and clips that were stretched in time or pitch.

- **The automixer leaves the exported tracks as they are.** When it mixed a folder exported from Kuulas, it wrote its levelled music and mastered tracks over the ones in the folder, so a second mix of the same folder started from changed files. **Export a folder again if you have mixed it before and will mix it once more.**

- **An import says what is missing by name.** Recordings that were not found are now listed, also when you import from the start page, which used to open the project without a word about them.

- **Warnings can be read.** Messages such as "no tracks are selected", low memory before a transcription, or an update that could not be checked vanished in the moment they appeared. They now stay as long as an error does.

- **Importing a session from the Finnish start page works.** The button did nothing on a Mac when Kuulas spoke Finnish.

- **Settings survive a crash.** The language and the log level were written straight over the old file, so a crash or a full disk at that moment could lose both. Every settings file is now written whole or not at all, also when two windows save at once.

- **Colours that were missing are back.** The heading row of the music report was see-through over the rows you scroll, and a few other texts and fields had no colour of their own. The track's "…" card also has its spacing again. A test now checks that every colour a style names exists.

- **Less code to go wrong.** About 14,000 lines that nothing in Kuulas used are gone, more than half of them tests of that code, and with them nine addresses the window never called.

- **The app is built from exactly the package versions the project has locked.** Each one is checked against its checksum before it goes in, and so are the tools that build the app. Until now 12 of them, most for transcription, came in as whatever version was newest that day.

- **A project from someone else can no longer touch your other files.** A second security audit found two ways left: importing a recording from a crafted project could change a WAV elsewhere on your Mac, and restarting a transcription in one could send another audio file to Colab. Both are closed, and so are four ways a crafted project could keep Kuulas from opening it or fill the memory.

- **Cutting a long episode is quicker and does not disturb the sound.** With thousands of clips a cut now takes about a third less time, and the slowest ones a third of what they took. Housekeeping that could stop everything for a moment now waits until nothing plays and you pause.

- **A long episode opens faster and answers faster.** The editor opens in about half the time, and so does each cut in a quick run of cuts. Clicking a clip, filtering the history and pressing Shift, Alt or Cmd also take less work when the episode has many clips.

- **A smaller download.** The dmg goes from 340 MB to roughly 210 MB, and the installed app is about 300 MB smaller. Nothing is taken away: the dmg is compressed better, and developer files that Kuulas never uses are left out.

- **A finished MP3, M4A or FLAC from the automixer, with chapters in it.** Mix with the automixer can also make the file you publish. The chapters from the Markers tab go into it, and it is opened and checked before you get it. If something is wrong, the message says what, and the WAV is there either way. The automixer in the app can do this. If you use one of your own, the choice appears once it is new enough.

- **A project with a link that leads out of its folder is not opened.** Such a link in a project someone sent could make Kuulas write or tidy up in another folder of yours. The message names the link. A project folder you reach through a link of your own, such as one in Dropbox, opens as before.

- **Text in a project can never run as a program in the window.** The window now runs only Kuulas's own script files and talks only to Kuulas, as a second protection behind showing all text as text.

- **No more code names on the screen in English.** When Kuulas started slowly in English, the tips card and a few buttons could show names such as "ui.coreloop.page.1" instead of words.

- **A small window no longer has a hole in the Sound workspace.** In a window narrower than 1100 points, with the transcript hidden, the clock hung alone in a dark empty area beside the timeline, and with the side panel hidden too, half the window was empty. The timeline and the side panel now fill it.

- **Transcribing in Google Colab takes any file name.** A recording with braces in its name, such as "Episode {1+1}.wav", arrived in Colab under another name. The transcriber also opens only Google's own sign-in page by itself, and checks the Orukeet package it installs against its checksum. Not run on a real Colab yet.

## [v26.12.24.2] - 2026-12-24

- **Another account on the same computer cannot reach an open project.** Kuulas's window and `kuulas ctl` now show a secret that only your account can read, for reading as well as for changes. An address copied from the window no longer opens in another browser. `kuulas open` still opens your browser itself, and prints the address of a private file that opens the project.

- **The helper programs are installed only as checked files.** Orukeet, the uhm finder and Colab transcription, with every package they need, now have a fixed version and a checksum, and a file that does not match is refused. The first use of each after the update may fetch some packages again. An installed model stays as it is.

- **An empty Material list says why.** With every recording on the timeline it said "No recording matches", as if a search had failed. A search, a filter, a new project and a list that could not be read now each have their own text and a button that helps. A list that could not be read no longer says it is still looking.

## [v26.12.24.1] - 2026-12-24

- **Find uhms from the audio.** Text > Cut candidates > Find uhms from audio, or the button in the Cut candidates panel, listens to each speaker's recording and lists the uhms as cut candidates, also those the transcript left out. Nothing is cut until you accept it. An uhm that several mics picked up is listed once, on the mic where it is loudest, and the edges of each cut move to a quieter point but never into a word. A recording is listened to once; after that the uhms stay in the list when you find candidates again. Music tracks are skipped. The first use asks before it downloads a model (2.3 GB, 1.2 GB on disk). The audio stays on the computer. Apple silicon Macs only. Tried on 20 minutes of Finnish: 41 candidates in 44 seconds. How many uhms it misses has not been measured.

- **Every take can be put back.** The Material tab now also lists takes that never reached the project, and shows where each take was recorded. **Put the take back** returns it to that place, every microphone together, on new tracks: nothing on the timeline is replaced, and it is one step to undo.

- **Fill in the music report where you read it.** Click a title, artist, composer, publisher or ISRC in the music report and type. It is kept with the recording, for every place that plays it, and undo takes it back. The report now shows the ISRC too.

- **A project from someone else can no longer run a program.** An unfinished Colab transcription in a project carried the command to run, so restarting one in a crafted project ran whatever its sender had written there. Kuulas now takes the command only from your own settings, and the recording from the project itself.

- **A crafted project cannot reach files outside its own folder** by giving a recording a name such as `../../file`: Kuulas does not open it, and says why. Upgrading an old project no longer deletes files through a link to another folder.

- **Another program's page on your computer cannot control Kuulas.** Only Kuulas's own page can; any page served from `localhost` could before.

- **The transcript no longer stays empty now and then when a project opens.** Two parts of Kuulas that read the project at the same moment could spoil each other's answer.

- **A recording found again is heard at once.** When you opened a project whose recording had moved, and the file was found just while Kuulas was still checking the recordings, the clip could stay silent although the file was in place.

- **Enter that confirms composed text no longer runs a command.** With an input method (Japanese or Chinese, for example), the Enter that accepts the composed text also picked a row in the command palette, the command search, the toolbar picker and the plug-in field, and saved the placeholder text.

- **Recordings imported together keep one order** in the project's lists. It depended on which file was read first.

## [v26.12.23.2] - 2026-12-23

- **A calmer timeline.** A clip no longer repeats its track's name. The name, the anchor tag, the open padlock, the gain line, and the padlock and dashed ends of a stretch Auto-Silence closed now show on the clip you point at or select. A muted clip still shows its speaker icon, and a clip with its own name still shows it.

- **Quieter controls beside the timeline.** The column of buttons at the left has its own lighter ground, and its buttons a soft fill instead of an outline, so they no longer look like clips. The cards and bars at the start of each track are gone: the track's name is a tag in the speaker's colour, and the timeline is a little wider.

- **Less colour in the controls.** Follow, the number on Auto-Silence and the mark where you left off are now grey, so the accent colour is left for Play and for what is selected.

## [v26.12.23.1] - 2026-12-23

- **Settings… is in the Kuulas menu on a Mac,** right under Check for Updates…, where every Mac app has it. It was in File. The key is the same: ⌘ and comma. In English it is now called Settings, not Preferences.

- **Simpler keys for six editing commands.** Merge clips is Shift+B, the reverse of B. Clip gain is Shift and the up or down arrow. Resync to the end on all tracks is Shift+Alt+R (Shift+Option on a Mac), automatic sync Alt+R, and the first sync point Alt+Y. The old keys still work. In the transcript, Shift and the arrows select text as before, unless you gave that key to a command yourself.

- **Small text is easier to read.** Number badges, the track controls and the loudness reading were 9 or 10 pixels; now nothing is under 12 (11 in the compact view). Group headings in the search are no longer in capitals.

## [v26.12.22.4] - 2026-12-22

- **Play the mix is a button of its own.** The switch between the edit and the mix is gone from under Play. When the automixer is done, the message offers Play the mix, and the Sound workspace has the same button. It leads back to the edit while the mix plays, and says Mix again when the edit has changed.

- **The tips card starts with the ten things you need.** They take an episode from import to export. The rest is behind tabs, by step of the work: Material, Editing, Clips, Sound and Views. Once the ten are done, the card opens on the page of the workspace you are in.

- **The tips card teaches more of the work.** New pages for cutting from the transcript's words and for sound: which track is music, Auto-Silence, ducking and matching loudness. The page on clips now has fades and both ways to mute, M and Alt+click.

- **The speed slider opens when you point at the fast listening button.** It is now as wide as the column, so the speed is easy to set. The keys work as before.

- **The transcript shows each speaker in the colour of their track.** The colours were one step off, so one speaker had the next one's colour.

- **The basic buttons are always in the same place.** Search, Undo, Redo, Import and Export are now above the workspace switch and stay there in Material, Edit and Sound. The buttons below the switch belong to the workspace, and you can still change them.

- **A calmer Edit workspace for new users.** It starts with four buttons (Delete, Split, Mute and Auto-Silence) and the side panel closed. If you have used Kuulas before, your own buttons and side panel stay as they are; View > Toolbar > Reset toolbar gives you the new buttons.

- **Commands beside the selection.** In the Edit workspace a small bar beside a selected range or clip offers what fits it: rehearse, delete, mute, and More for the rest. New users have it on. If you have used Kuulas before, turn it on with View > Show commands beside the selection.

- **A Side panel button** at the bottom of the window opens and closes the side panel.

## [v26.12.22.1] - 2026-12-22

- **Check for Updates… is in the Kuulas menu.** It is there right after About, also before a project is open. Help has it as before.

- **No more English "Edit" and "View" menus on a Mac.** They stayed after the Finnish menus when a project was open, and were the only menus on the start page. With a project open there is now one Edit and one View menu, and the start page has them in Kuulas's language. Edit > Copy, Cut, Paste and Select All act on the text when you are typing in a field, and on the clips otherwise.

- **The update window speaks Finnish.** It follows the language of your Mac, or the one chosen in View > Language, and shows only what changed, not notes about the build. A language changed in View > Language may reach the update window only at the next start.

## [v26.12.21.2] - 2026-12-21

- **Exact word starts no longer get lost on Colab.** When the fast transcript and the correction both finished while Kuulas was not looking (for example in the background), the correction could be taken in first, find no transcript and be dropped as "changed meanwhile". It now waits for the fast words, recording by recording, also when the results come from another computer over a synced project.

## [v26.12.21.1] - 2026-12-21

- **One rule for the modifiers.** Shift is the bigger version, Alt the finer or alternative one, Shift+Alt the all-tracks one. So split on all tracks is now Shift+Alt+B (was Shift+B) and close the gap on all tracks is Shift+Alt+X (was Alt+Cmd+X, which on a Finnish Windows keyboard is AltGr+X).

- **Free from sync is Alt+U.** It was U; plain U is now unbound, so a stray U no longer frees clips from sync.

- **Editing keys no longer act from the side panel.** With the focus in the inspector, History, Markers, Candidates or the clipboard, X, B, M, Backspace and the other keys that change the project do nothing and say: click the timeline or press Esc first. A misclick beside a name field no longer turns typing into cuts. Copy and select still work there; the Candidates tab keeps its own keys. The timeline and the transcript are unchanged.

- **A shortcut audit table to mark up.** `docs/KEYS-AUDIT.md` lists every command with its key, its menu, the Hindenburg PRO key where one is written down, a suggested how-often class and computed warnings: clashing keys, keys awkward on a Finnish keyboard, editing commands that need Cmd, commands with no key and no menu. It also says which of the October audit's open items are done. No key has changed; mark the changes you want in the table's last column (`node scripts/make_keys_audit.mjs` regenerates it).

- **View > Show Mic Leak.** Off by default. Switched on, the transcript shows the words one mic picked up from another speaker, dimmed and in italics on their own track, instead of folding them under the speaker's word with "+2"; hover one to see whose word it is. Cutting words with it on cuts the words you see. Subtitles and the transcript text always fold the leak.

- **The clock shows in the transcript dock again.** The playhead time beside the transcript was hidden at every window width: it sat in the narrow strip left of the speaker names, which is too narrow for it. It now uses the whole left column in the dock's heading row, so "59:51,908" and "1:02:19,065" show in full. Alku, Loppu and Pituus under it still show only when that strip is wide enough.

- **Subtitles and transcript text say a leaked word once.** The transcript panel already showed a word that several mics picked up once, with "+2"; the SRT, WebVTT, text and Markdown exports still repeated it on every track. They now fold it the same way.

## [v26.12.18.2] - 2026-12-18

- **Opening a project no longer deletes a saved version.** 26.12.18.1 moved a version saved right after opening onto the step below, and where that step already had a version it deleted the moved one, a sent copy's record with it. A send right after opening could also replace the step's own version. Now a version moves only to a free step and nothing is deleted. A version 26.12.18.1 already deleted is still in the project's automatic backups from before that opening (`kuulas restore-backup`).

## [v26.12.18.1] - 2026-12-18

- **A repeated word stays in the transcript when another mic heard it.** Folding mic leak could join a speaker's two "no"s into one when a second mic's copy lay between them, and the second one vanished. A folded group now holds at most one word per track, so both stay (#446).

- **An agent can propose cuts for you to check.** `candidate_mark` (also through `kuulas ctl`) takes a `note` (why) and an `author` (who); the Cut candidates panel shows "Claude: Pilot-fish tangent", and you preview and accept or reject it as any candidate. Marking the same range again with a new note revises it in one undo step. No UI change (#451, docs/SCRIPTING.md).

- **A version saved right after opening a project shows in History.** Saved before the first edit, a named version went on the "opened" line at the top of History, which the Saved versions filter hides, so the toast said it was saved but the list stayed empty. It now goes on the step the project was opened at, and opening the project moves any version saved this way to its step, so the lost ones reappear.

- **Kuulas updates itself.** Once a day the Mac app looks for a newer published release; when there is one it shows what changed and installs it at a click, then starts again. Help > Check for Updates… asks at once. Each update is signed, and Kuulas refuses one whose signature does not match. Draft releases never reach anyone. The release that brings this has to be installed by hand once; from then on it is automatic. The release key is set up and the built app loads the updater; an update from one release to the next has not been tried yet (docs/desktop.md "Updates").

## [v26.12.17.2] - 2026-12-17

- **The workspace switch takes two rows instead of four.** Under Play, "Työtila" and the three names took a row each. Now the caption says which workspace you are in ("Työtila: Editointi") and the three are icons side by side under it: a folder for Materiaalit, scissors for Editointi, faders for Äänet. Hover an icon for its name. The palette's three workspace commands show the same icons.

- **A word that several mics picked up shows once in the transcript.** When one person talks, the other mics hear them too, and if the leak is loud enough the transcript showed the same word on two or three tracks a few milliseconds apart ("tunne." under Tuija, Tuukka and Antto). Now it is shown once, on the track of the person who has the sentence around it, with a small "+2" after it; hover it to see which tracks also picked it up. The audio is not changed. Untried on a real episode.

- **"Seuraa toistoa" is always in the transcript's heading row.** The button appeared only after you scrolled the transcript away during playback. It now stands beside the search field at all times: lit while the transcript follows the playhead, unlit after you scroll away, and a click brings it back. Its word and "Job files" also followed the app's language only after a restart; both now show in Finnish in the Finnish app.

- **Colab transcription uploads about a fifth as much.** Whisper and the word aligner turn the audio into 16 kHz mono on Colab anyway, so a 48 kHz 24-bit track sent several times the bytes they use. The audio now goes up as a 16 kHz mono FLAC; the upload line says "FLACina" and shows the real amount beside the WAV's size. Word times are unchanged. Float WAVs, which went up whole before, are made smaller too. Not yet tried on a real Colab (podcast pin updated).

- **The Play button says "Pysäytä" in full, and the speed shows once.** In the narrow left column the playing button read "Pysä…", and with fast listening on its speed stood twice: on its button ("» 1,65×") and again in a chip that spilled out of its pill and pushed the speed slider away. The button's word now fits (a point smaller in the narrow column), fast listening shows its speed only on its own button, and the slider stays put; the chip appears only for a J / L shuttle speed. The chip is no longer a drag handle: the slider sets the speed.

- **Fewer guide lines while you drag a clip.** Every speech edge within reach of the moved clip drew a line through the lanes, and with Auto-Silence every pause is an edge, so a drag lit a dozen at once. Now each edge of the moved clip shows only its nearest speech edge, and never more than two lines at a time. Snapping is unchanged.

- **The Colab upload line counts what really goes up.** A 16- or 24-bit WAV is sent packed as FLAC, but the line counted the WAV ("241 / 610 MB"). It now says "Uploading Take 1-Tuija.wav as FLAC: 120 of 400 MB (WAV 610 MB)" (podcast pin updated). The line also stood on every file's row of a Colab run although it names one file; it is now on the run's first row only.

## [v26.12.17.1] - 2026-12-17

- **Clip candidates and the sync overview are quicker in long projects.** Finding which tracks a group candidate covers, and which pieces of a sync group a clip is measured against in the drift overview, no longer scan every clip each time; the results are the same (#432, #433). Material search for a common word whose hits fall in muted or gated stretches is also many times faster (#436).

- **A Colab transcript shows up sooner.** With the word-start correction on, Colab used to install the aligner, transcribe and align before anything came back. Now the words are added as soon as Whisper has them, with a notice that their times are provisional, and Colab corrects the starts in a second step in the same session. Meanwhile the transcript list says "Correcting the word times…". The corrected times replace the provisional ones by themselves, and words you corrected in between keep your text. If the correction fails, the transcript keeps Whisper's times. One undo step goes back to them. Not yet tried on a real Colab (podcast pin updated).

- **The side panel names its open tab in full.** The name and key stood beside the six icons and the close button, where only "T.." fitted. They now have the line above the icons, with the close button at its end.

- **Colab transcription with word alignment finishes again.** Correcting the word starts ran on the Colab machine's processor instead of its GPU, so with four one-hour tracks the run stopped at the 3-hour limit for one step ("code 124 in stage align"). The aligner now uses the GPU (podcast pin updated).

- **Waveforms stay when you come back to Kuulas.** After switching to another app and back, the lanes could stay empty until a zoom. WebKit may throw away the waveform canvas while the window is hidden or covered, and Kuulas skipped the redraw because nothing it shows had changed. Coming back to the window (focus, or the window showing again) now always draws the waveforms again from the cached peaks.

- **Kuulas quits again while a transcription runs.** Closing the window or Cmd+Q during a transcription (Colab or local) should ask whether to keep it going in the background, cancel it or stay. On the Mac the question never appeared and the app hung: the close handler runs on the Mac's main thread and waited there for the page, which needed that same thread to answer. The page is now asked from a thread of its own, so the question shows and the close goes through after the answer.

- **Line up speakers by their speech, not only by clip edges.** While you drag a clip, the places where speech starts and ends on the other speech tracks (after Auto-Silence and gates) are snap points too, and so are the moved clip's own speech edges. A thin guide line fades in through the lanes as a moved edge comes within 40 px of one and is full strength when they snap. The ruler shows the pause from the previous speaker's last word to the moved clip's first ("0,42 s"); when the moved speech sits exactly between the speech before and after it, both pauses show with "=". Music and mastered tracks do not count as speakers. Alt still moves without snapping.

- **The side panel's tabs stay still.** The tabs showed their names only when there was room, and the strip measured itself again whenever the selection or the width changed, so the tabs changed width and the line under them jumped. Each tab is now one icon of the same size at every width, the open tab looks like a tab joined to the panel under it, and its name and key ("Tarkastin ⌘1") stand beside the icons. The Candidates count is a small badge on its icon.
- **Play, Record and the playback options are grouped.** Play and Record were two equal squares and the options under them had no order. Play is now the wide main button with Record as a small square beside it; loop, fast listening and the speed slider are one row under them; and after an automix, "Kuuntele: Leikkaus | Miksaus" is its own headed group under a line, added below without hiding the speed slider. The design rules now say that a control keeps its size and place in every state, and how controls are grouped and spaced.

## [v26.12.14.1] - 2026-12-14

- **The left column has room again.** Play and Record, the workspaces and the toolbar shared a 124 px column, so in Finnish "Tee uudelleen" took two lines, the Edit | Mix switch touched its edges and only a few commands showed above the transcript. The column is 152 px now and every toolbar label keeps to one line (a longer one ends in "…"; its tip has the full name). The transcript's clock column, left of the speaker names, shows nothing rather than a clipped "0:" when it has too little room.
- **Editing no longer keeps the processor busy for minutes.** After every edit, the loudness readout in the track headers asked for a new measure, and each measure also rendered the whole mix again, decoding every track a second time over the whole programme. In a 47-minute episode one cut kept a background "Kuulas" process at two cores for minutes, and deleting through the transcript started a new one at every step. The headers now ask for the tracks only, and wait two seconds after the last edit, so a run of deletions makes one measure. Cuts no longer measure at all: a cut, split, move, trim, fade or deleted or muted clip leaves the number as it was, since it changes a track's integrated loudness by tenths at most and the automixer measures the export itself. The number is measured again when the project opens, when material is added, and when a track's or clip's gain, an envelope, automation or a target changes.
- **The orange frame round the timeline is gone.** The timeline takes the keys on every click, and after any edit key the browser treated that as keyboard focus, so a 2 px ring in the accent colour stayed round the whole work area; with an orange accent it was loud. The thin line along the top of the focused panel still shows where the keys go.
- **A range can be painted from the bus row.** A drag that starts in the empty part of a bus row (beside the pill) paints a range like a drag in a lane. The bus row stands for all its members, folded ones too, so a drag along the bus row covers the whole group, and a drag from it into the lanes adds the lanes it crosses. A click there still moves the playhead.
- **A second automix is much faster when only some tracks changed.** The automixer now keeps each processed speech track in its cache (`~/Library/Caches/automixer`, at most 20 GB) and takes it from there when nothing it depends on has changed: the track's own audio, when its speaker talks, the speech settings and the speech plug-in with its settings. Changing one track runs the plug-in again on that track only; changing the speaker balance, the music, a mastered track or the bed level runs it on none, and the plug-in is not even loaded when every track comes from the cache. With de-bleeding on, a change to one microphone also runs the others again, since each is cleaned against the rest. Another export of the same audio still counts as unchanged. Kuulas has no switch for it; deleting that folder empties it, and the automixer's own `--no-cache` or `AUTOMIXER_CACHE=0` turns it off (podcast pin updated).
- **A mastered clip no longer clips in the automix export.** The automixer raised the whole programme to bring the speech to its level (+8.8 dB in one real episode), the clips on a mastered track included, but caught the peaks only on the speech, so a clip between the speech went far past 0 dBFS. A mastered track now keeps its own level and its peaks are caught like the speech's (podcast pin updated).
- **Measure a slow window with Safari's Web Inspector.** Started from Terminal with `KUULAS_WEB_INSPECTOR=1`, the Mac app allows right-click > Inspect Element, so the Timelines tab can record what the page spends its time on. The performance report sees only the program's own threads, not the drawing. Off by default. docs/TESTERS.md has the steps.
- **A performance report records in the background.** Help > Record a performance report… kept its dialog open over the window for the whole recording, so the slow thing could not be edited while it was measured. Start now closes the dialog and says so in a notice; keep working, and a notice tells where the report was saved. Opening the dialog again shows the progress and Stop and save.
- **Rename a saved version from its row or with F2.** Renaming was only in View > History > Rename the picked saved version, and a double-click on the row restores instead. A saved version's row in History now has a pencil (its tooltip names F2), and F2 renames the picked saved version while History has the focus; elsewhere F2 still renames the focused track or the selected clip. The menu item is greyed unless a saved version is picked in History.
- **Loop, fast listening and the speed chip are back under Play and Record.** They sat in a third column of the transport corner, beside Play and Record, and the header column left that column no width, so they were hidden under the overview and sped-up playback showed nowhere. They now take their own rows under the two buttons: loop and the fast-listening button, then the speed slider, or the speed chip while fast listening is on (BUGS 143).
- **Cmd+Alt+click in an Auto-Silence stretch cuts only the clicked track.** It split every speech track at the stretch's nearest border, so the other tracks gained cuts they never asked for. Now only the clicked track's clip is split there; everything that starts from that border on is selected on all tracks, and a clip on another track that crosses the border stays whole and unselected.
- **The open track card has no mute or solo of its own.** It repeated the strip's M and S right beside it as a big M, a big S and a wide "Mute", three mute buttons for one action, and the wide label ran into the pan dial. The card now holds the level and the pan; M and S stay in the strip.
- **The Follow chip and the playhead arrow name their keys on hover.** The chip says Shift+P turns following on or off and Alt+P goes back to the playhead; the arrow names Alt+P. The keys follow the active keymap.
- **Page Up and Page Down scroll the tracks.** When the lanes do not fit the window, Page Up and Page Down (Fn with the up or down arrow on a Mac laptop) scroll them by most of a window, so a strip of the last view stays in sight. They are also in View > Zoom and fit as Scroll tracks up and Scroll tracks down. A two-finger vertical swipe zooms by default, so the lanes had no key of their own; Shift with a two-finger swipe also scrolls them. The transcript keeps its own Page Up and Page Down.
- **The words in a clip run along its bottom edge.** They sat just under the clip's name, over the peaks of the waveform; now the row is at the bottom of the clip, and on a lane too short for both it still stays clear of the name. The Auto-Silence padlock moves up under the name, since the words no longer sit there.
- **I and O take the edges of any dragged area.** They used to take an area's edges only when the area covered every track; on some tracks they marked the playhead, which usually sat at the area's start, so In and Out landed on the same frame and nothing seemed to happen. Now any area gives its start to I and its end to O, and the In-Out range covers every track. A painted area itself still acts only on its own tracks (Delete). While playing, the playhead still wins.
- **The timeline's vertical scroll bar scrolls, and a click on it no longer moves the playhead.** The bar at the right of the lanes was only a picture, so a press fell through to the timeline and seeked. It now takes the press: a press beside the thumb jumps there, dragging the thumb scrolls the lanes, and the wheel over the bar scrolls them too (BUGS 141).
- **The bus header is a small pill, and its row seeks like the rest of the timeline.** The bus row is 32 px instead of 56. At rest the bus shows a pill at the left (fold chevron, letter, name, M, S) like a track's name pill; the rest of the row lets clicks through, so a click there moves the playhead. Level and pan still drop in the card below when you rest on the strip (BUGS 142).
- **Name the exported mix in the Mac's own save dialog.** In the Mac app, File > Export mix (options)… with "Choose the name and folder in the save dialog" ticked now opens the standard save dialog, suggesting the project's name (and the edit's, if it is not the main one). The file gets exactly the name you give it, with the chosen format's extension. If you pick an existing file and confirm Replace, that file is replaced; a recording, an imported file or anything inside the project is never replaced, and the export says so instead. The name field in the options is hidden then, since the save dialog asks for it. Exporting all tracks still asks for a folder, quick exports (Cmd+E) still use the remembered folder and versioned names, and in a browser nothing changes.
- **A flaky recorder test no longer stops the .dmg build.** `test_writer_stall_becomes_silence_not_a_shift` stalled the writer and then sent ten blocks, expecting one gap of silence. If the writer woke from its poll in the middle of those blocks, it freed a slot after some had already dropped, the drop split into two gaps, and the test, which read only the first, failed on slow macOS runners. The test now waits until the earlier blocks are on disk and the writer is stuck on the next one, and checks the one gap's exact place and length. The failure was reproduced by delaying the burst on purpose; the fixed test passes with that delay and under CPU load. No change to the app.
- **Play and the other filled buttons are the Mac's own accent colour.** Kuulas followed the accent chosen in System Settings, but darkened every shade to the teal's lightness, so a yellow accent gave mustard buttons and orange gave rust. The filled buttons (Play, the primary button of a dialog, the record stop button, the count badges) now have exactly the colour of the Mac's own buttons, with black or white text, whichever reads better: black on yellow, orange, green, pink, red, graphite and blue, white on purple. Text in the accent colour, selections and focus rings keep the darker shades, which stay readable on the grey panels. In a browser the buttons stay teal.
- **Searching the transcript is several times faster.** Find (and the material search, which uses the same matching) cleaned up every word of the transcript again for every search. Each cleaned-up word is now remembered, so typing a search in a long transcript answers about seven times faster, and the first search about three times. What matches is unchanged.
- **Kuulas uses the Mac's accent colour.** Buttons, focus rings, selections, the in/out range and the current track's tint now follow the accent colour chosen in System Settings > Appearance instead of always being teal. Each shade keeps the lightness it had, so text stays as readable with every one of the eight accents, and Graphite turns them grey. Change the accent and it shows when you next switch to Kuulas. In a browser the accent stays teal.
- **The English menu bar on the Mac is in Title Case.** "Save a named version" reads "Save a Named Version", as in Apple's own apps. Short words such as "a", "the", "to" and "from" stay small inside a name, and units (1 s, 10 ms) and recent project names are left as they are. The menus inside the window, the command palette, tooltips and the Finnish menus are unchanged.
- **The .dmg build no longer fails when the disk image is still busy.** Right after Finder saves the installer window's layout, Finder or Spotlight can still hold the disk image for a moment, and unmounting it failed with "resource busy". The build now waits and tries again, up to six times, and never forces the unmount.
- **View comes right after Edit in the menu bar.** The bar is now File, Edit, View, Clip, Track, Text, Playback, Help, the order the Mac guidelines give: the standard menus first, then the app's own. Nothing inside the menus changed, and every key still works.
- **The waveforms no longer go missing until you zoom.** When a piece of waveform could not be fetched (for example while a transcription kept the computer busy), Kuulas tried again only when the timeline was drawn again. A still timeline was not redrawn, so the lanes stayed empty until a zoom asked for other pieces. A failed piece now asks for a redraw on its own after five seconds.
- **A failed .dmg build names the step that failed.** When a step of the installer-window layout failed and the clean-up that unmounts the disk image failed after it, the build log showed only the clean-up error ("hdiutil: detach failed"). It now shows the first error and reports the failed clean-up beside it.
- **Every command has an icon.** The command palette (Ctrl/Cmd+K) shows an icon before each command: about a hundred common commands have their own (play, loop, In and Out, zoom, copy, paste, save, solo and so on), and every other command shows its menu group's, drawn dimmer, so export formats share the export arrow and view settings an eye. A command you add to the toolbar gets the same icon, so the icon-only toolbar no longer falls back to text for it. A test checks that every command has an icon.
- **No more English "Edit" and "View" at the end of the Mac menu bar.** Kuulas looked for the window library's own Edit and View menus by the name on the bar item, but the library puts the name only on the menu under it, so they were never found and stayed after Kuulas's menus. Their copy, paste and full-screen items now move into Muokkaa and Näytä as intended, and menus put back later are taken out again.
- **The workspaces moved under Play and Record, and the Mac window lost its top bar.** Material, Edit and Sound are now three rows at the top of the toolbar column. In the Mac app the menu is in the Mac's own menu bar, so the top bar inside the window held only the Kuulas logo; it is gone, and the timeline is that much taller. The "connecting" chip and the waveform gain chip (×2 and so on) are now in the status bar. In a browser the top bar stays, because the menu is there. The workspaces look like a choice, not like more toolbar buttons: a sunken group captioned "Workspace", with a radio dot on each row and the current one highlighted.
- **The track high-pass layer costs a tenth of what it did during playback.** The filter ran sample by sample in Python on the audio thread, about 0.2 ms per track for every 21 ms block. It now runs in compiled code, about 0.02 ms, and its output is the same. Headless measurements of the playback callback are in docs/PLAYBACK-PRIORITY.md. On its own, the callback uses at most 3 % of a block; late blocks came only from other Python work competing for the interpreter, so rewriting the mixer in a compiled language would not help.
- **Whisper's word alignment keeps to the same cores.** After Whisper has the words, a second step lines them up with the audio. It runs in a process of its own and still took every core, so the computer stalled there even after the previous fix. It now gets the same number of cores as the recogniser, two fewer than the computer has.
- **A local transcription no longer takes over the computer.** A job's recordings were already transcribed one at a time, and jobs wait for each other, but the engine ran at full priority on every core, so the computer could barely be used meanwhile. The transcription now runs at background priority (like the analysis) and leaves two cores free. The transcript panel also showed every recording of the job as "Transcribing…" with the same bar and the same "[2/4] …" line, which looked like four transcriptions at once. Now only the recording being transcribed shows that; the ones after it show as waiting and the ones before it as done.
- **The toolbar scrolls instead of squeezing its buttons.** With a tall transcript or a short window, the toolbar's buttons were pressed flatter than their names, so "Redo" and the two-line names ran over the next button. The buttons now keep their height and the toolbar scrolls.
- **Each workspace has its own toolbar.** Material starts with Import, Record, Transcribe all, Resync range and Split; Edit with Split, Mute, Auto-Silence, Transcribe all and Resync range; Sound with Duck the microphones, Duck music, Match loudness, Automix export and Export. Undo and Redo come first in each. Adding, removing, moving or resetting a button changes only the current workspace's toolbar, and each is remembered. The toolbar you had arranged before becomes the Edit workspace's.
- **Three workspaces: Material, Edit and Sound.** Each one is a phase of the work with the screen it needs. **Material** (Ctrl/Cmd+7) is for recording, importing, placing and syncing clips: the Material tab beside the lanes and a small transcript. **Edit** (Ctrl/Cmd+8) is for cutting and muting: the Inspector and a tall transcript. **Sound** (Ctrl/Cmd+9) is for levels, automix and export: the lanes and the Inspector, no transcript. Switch in the top bar, under View > Workspace or in the palette. A workspace never changes what a key or a command does, only what is shown. Each workspace remembers its own layout: the transcript's height or whether it shows, and the side panel's tab, width and whether it shows. A project opens in the workspace it was left in. View > Show transcript hides or shows the transcript in the current workspace. Your earlier side panel and sizes become the Edit workspace's start.
- **The transcript and the side panel can be resized by dragging.** Drag the line between the timeline and the transcript to give the transcript more or less height, and the side panel's left edge to make it wider or narrower. The sizes are remembered, as shares of the window, so a resized window keeps the proportions. A double-click on either line puts the usual size back. The timeline always keeps at least 180 px.
- **The tips chip can be put away.** Hiding the tips card left its "Tips n/5" chip at the bottom of the timeline for good, finished or not. The chip now has an × beside it: it hides the chip, also on later launches. Help > A few keys for editing opens the card again and brings the chip back with it.
- **Selecting an area scrolls the timeline at its edges.** Dragging an area towards the left or right edge of the timeline now scrolls the view, faster the closer to the edge (or past it) the pointer is. Holding the pointer there keeps scrolling, and the area grows with it, so an area longer than the screen can be selected in one drag. Moving back into the middle stops the scroll, and Esc still cancels.
- **The timeline goes on past the last clip.** Scrolling right stopped half a screen after the end of the edit, so there was no room to build something new after a 55-minute show. The timeline now scrolls on into empty time as far as you like, where you can click the playhead, set marks, add markers and drop clips. The overview strip grows to include the part on screen, so its box stays on the map. Following during playback no longer stops at the old end either. Fit and the zoom levels still go by the edit itself.
- **A command's name lives in one place.** The toolbar's short names had a table of their own, and five History steps (Auto-Silence, Duck the microphones, Duck music, Match loudness, Open all gates) had names of their own, which is how Auto-Silence came to have three names. Now the short name sits with the command (beside its name and its tip), and those History steps are named by their command, so History says "Duck the microphones (automation)" and "Duck music under speech" as the menu does. A test fails if a fixed History name or a toolbar name gets a home of its own again; History steps that carry a number or a text ("v3 exported, …") keep their own wording.
- **Auto-Silence has one name.** In Finnish the command was "Hiljennä tauot automaattisesti" in the menu and the palette, "Auto-Silence" on the toolbar and in its options, and "Automaattinen hiljennys" in History. Now it is Auto-Silence everywhere, in both languages. A test keeps each toolbar name a short form of its command's name.
- **Scrolling and pinching no longer stall now and then in the Mac window (#389).** The Mac menu bar was rebuilt in full whenever a menu item became available or unavailable. That happens all the time while you scroll, zoom or play, because Split, for example, depends on what is under the playhead. While the bar was being rebuilt, the window took no scrolling or pinching. Now only the changed items are switched on or off, and the bar is rebuilt only when its items or names change.
- **Pinch zooms the timeline every time in the Mac window (#387).** The Mac window reports a trackpad pinch as gesture events and only sometimes as Ctrl+scroll, and Kuulas listened only to the latter, so pinching zoomed now and then. Focus had nothing to do with it. A pinch over the lanes now always zooms around your fingers, and never twice for one pinch.
- **I and O set the marks from every panel (#384).** They worked only while the timeline had the focus: after a click in the transcript, the inspector, History or the Markers tab, I and O (and Shift+I / Shift+O) did nothing, so they seemed to work only now and then. They now work from any panel, though still not while typing in a text field. I and O also mark the playhead again when a clip is selected. Since 30 November they took a selected clip's start and end instead, and every click on a clip selects it, so pressing I or O often seemed to do nothing. Only a time area dragged across every track still gives its start and end to I and O, and only while playback is stopped: while playing, I and O always mark what you hear.
- **Two builds of one version can no longer look the same.** The version number moves only in a release commit, so a tester build made between releases showed the same "Version 26.12.5.1 (1)" as the release. Now the number in brackets (the build number, in Finder and the About window) is the commit's UTC time, for example "(202612092049)", and the .dmg is named "Kuulas <version>-<commit>.dmg". The status bar label ("v26.12.5.1+abc1234") already named the commit. The local release builder (`scripts/build_release_dmg.sh`) no longer carries its own copy of the podcast pin, which had stayed at an October commit: it reads the pin from the built ref's own dmg workflow.
- **Restarting a transcription can no longer be spoiled by the background check.** Restart (after "changed meanwhile", a failure or an interruption) deletes and rewrites the job's files. Kuulas checks for finished jobs every 50 ms; a check that landed in the middle saw the old result with no marker, recorded the old conflict again, and the new result was then skipped for good. The restart now waits for a check that is running, and the check for the restart.
- **A test that failed now and then on the Mac runners is steady.** "The queue has a cap" started three requests at once; if the first had not yet taken its place when the third arrived, the third was refused and the test waited ten seconds for a second waiter that never came. It now starts them one at a time. The queue itself was right.
- **A new track role, "mastered", for a clip show made of finished audio.** Set it in the track's Role choice in the inspector (or cycle with Alt+Cmd+K: speech, music, mastered). Kuulas then leaves the track alone: no Auto-Silence, no block levelling, no ducking, and the clips are left out of the music report. The one thing it does is Match loudness: a clip that is quieter or louder than the show is raised or lowered to the speech level, but a clip already within 1 LU of it is not touched at all (a gain you set by hand counts), and the message says how many were left as they are. The stem file of such a track is named "... MASTERED". The automixer knows the role too (podcast pin updated): it passes a mastered stem through unprocessed, and Kuulas always exports it as stereo (a mono clip is written as two equal channels); a mono mastered stem is refused with a message naming the track. The automixer's final loudness step moves the whole mix, clips included, to its target (-16 LUFS by default); that is intended, since the clips are already matched to the speech level.
- **A test keeps emoji and marketing words out of the UI texts.** Prompted by a review of the interface against a list of typical generic-UI habits: Kuulas has none of them today (the uppercase labels are group headings and the level/pan captions, the one pulsing ring is the "show me" highlight, which respects reduced motion), and the test makes sure it stays that way.

## [v26.12.5.1] - 2026-12-05

- **Kuulas tells you when a background transcription ends.** When a transcription (a Colab one too) finishes or fails while Kuulas is open, a notice names it; cancelling says nothing. There is no system notification: the message is in Kuulas only.
- **Closing Kuulas while a transcription runs asks what to do with it.** The window stays open and asks: continue in the background and close, cancel the transcription and close, or go back. Cancelling stops the job's worker, which also stops a Colab session. Without a running transcription the window closes as before.

- **The Mac app is built with the library versions the tests ran on.** The build used to ask PyPI for the newest version of every library, so a FastAPI release that did not fit its OpenTelemetry made the packaged app answer every request with an error, and no test had seen that combination. The build now pins the app to `uv.lock`.
- **Reset toolbar is in the toolbar's right-click menu, and asks first.** Right-click a toolbar button (or the empty part of the rail) and pick "Reset toolbar"; a dialog confirms before your own arrangement is replaced by the default one. The command in the palette and the View menu asks the same.
- **The Clipboard tab and the transcribe card take less room.** The level trim, its explanation and "Clear old entries" are folded under a "Settings" line, so the entries start near the top. A clipboard entry's buttons are small icon squares in one row (the name is the tooltip) and its two meta lines are one. In the transcribe card the start button is above the engine choices, so it is in view without scrolling.
- **Local transcription defaults to Orukeet.** A request that names no engine (and the engine picker in the transcript card) now uses Orukeet; Whisper stays one click away.
- **Two new plug-in messages are translated.** The audio library gained a message for a plug-in that crashes while loading ("The plug-in crashed while loading ... It was loaded in a separate process, so the app is fine.") and one for an instrument plug-in used as an effect ("... is an instrument (a synth), not an effect, so it cannot process audio."). Kuulas had no texts for them, which made the message test fail on every pull request; the English and Finnish texts are added.

## [v26.12.3.1] - 2026-12-03

- **Hiding the onboarding card leaves a "Tips" chip in its place; clicking the chip grows the card back** (#365).

## [v26.12.2.2] - 2026-12-02

- **The lane name becomes the open card's header band at every lane height** (#363).

## [v26.12.2.1] - 2026-12-02

- **Ruler corner press moves the playhead to 0:00.** A press left of 0:00 at ruler height jumps the playhead to the start (#346, #361).

## [v26.12.1.1] - 2026-12-01

- **Lane words no longer highlight the word under the playhead.** The moving current-word highlight is gone; the click selection highlight stays (#343, #359).

## [v26.11.30.5] - 2026-11-30

- **First run shows a paged onboarding card.** It walks through the loop, clips, panels and the clipboard (#354).
- **Menus show the click gestures for the forward-select commands.** The gesture is listed next to the command (#355).
- **Native menus carry real key equivalents, aligned with the submenu arrows.** The shortcut column and the arrows line up (#333).
- **Area selection drags paint a time area, never In/Out points.** Dragging on the timeline selects a range instead of moving the in-out marks (#356).
- **Clip headers no longer show transcript words in the label.** The label is the clip name only (#357).

## [v26.11.30.4] - 2026-11-30

- **Clip words thin out instead of vanishing when you zoom out.** Every 2nd, then every 3rd word stays whole; a skipped word leaves an ellipsis marker at its own spot, so the position information survives (#342).

## [v26.11.30.3] - 2026-11-30

- **The Mac app menu says "About Kuulas".** It was spelled "kuulas" after the process name. About still opens the standard macOS panel with the name, icon and version.
- **The clip words stay put again.** Each clip shows its own words at their own spots along the clip; the playhead-following caption band is gone (#341, shipped in this version, entry added retroactively).

## [v26.11.30.2] - 2026-11-30

- **The lane name pill stays in place when the controls card opens.** On name-top lanes the pill no longer jumps when the card drops in below the row (#332).

## [v26.11.30.1] - 2026-11-30

- **Backspace with an in-out range deletes the range and keeps the gap.** Previously it only muted the range; now the audio goes and the silence stays (#320).
- **Ctrl+Tab and Ctrl+Shift+Tab jump between edit stops, silence borders included (Mac).** The stop list now also counts the borders of silent portions (#321).
- **Bus controls open from the strip into a card below the row.** Only the left strip opens the card on hover, the resting row keeps M/S and shows gain and pan as text (#322).
- **Auto-Silence shows a turning ring while it runs.** The button ignores clicks until the run finishes, so a second press no longer starts a second run; the ring is static under reduced motion (#325).
- **Shift+Cmd+click selects a clip and the rest of its track.** From that clip to the end of the track (#326).
- **The transcript caption band shows one fixed line per audible lane.** The current word is highlighted; the line does not wrap (#327).

## [v26.11.29.4] - 2026-11-29

- **Clipping shows as one dot on the clip border.** The timeline is calmer when zoomed out, with fewer dashed edges (#295).
- **Cmd+Alt+click inside an Auto-Silence portion selects from its nearest border.** It splits at that border on speech tracks only, then selects from there. Music and narration tracks are never split (#298).
- **Follow mode keeps the view on the playhead.** Following no longer reads a stale view state or scrolls past the end of the project (#299).
- **The Colab transcription toast says how fresh it is.** It shows the stage and file the Colab tool is in, "last update N min ago", and after 10 quiet minutes a hint to check Colab. Raw library warning lines stay in the log, not the toast (#301).
- **The small audio buffer comes back.** After the buffer was raised to 2048 frames because playback struggled, two minutes of playing with no late block give it back at the next stop. If it struggles again within a minute of playing, it stays at 2048 for the session (#302).
- **Shift+End and Shift+Home select to the end or the start.** From the playhead on the selected tracks; the "all tracks" pair covers every track (#303).
- **Long menu titles no longer wrap their shortcut.** The key column in the native menus moves out to fit the longest title (#305).
- **Reveal in the transcript lands on the right paragraph.** The paragraph offset and the sticky header threshold were wrong when placeholders were present (#312).
- **The track card's pan dial is bigger.** 60 px beside the buttons, with the level on its own full-width row (#313).
- **Colab shows a sign of life during long steps.** The remote tool sends a heartbeat every 30 s, so a slow alignment is not mistaken for a stuck run; Kuulas uses the new colab-transcribe (#304).
- **Track names sit above the control pill on tall lanes.** The track gutter is 60 px instead of 80, and the transcript speaker column follows it (#315).
- **Audio buffer setting in Preferences.** A slider with three stops: Low delay, Auto, Safe (#316).

## [v26.11.29.3] - 2026-11-29

- **Option+digit picks a command palette row.** In the Mod+K palette, Option+2 to Option+9 run rows 2 to 9 (row 1 stays Enter), and each of those rows shows its key as a small pill. Option+digit no longer types symbols such as @ in the palette search (#293).

## [v26.11.29.2] - 2026-11-29

- **Startup no longer fails with "The string did not match the expected pattern".** The clipboard panel's drag handle set an attribute name that browsers reject as a dataset key, so drawing a clipboard row threw, and Kuulas reported it at startup as "clipboard-shared" (#291).

## [v26.11.29.1] - 2026-11-29

- **The Start page buttons show their shortcuts.** Button shortcuts come from the same command map the menus use and are printed on the buttons, so a changed shortcut can no longer disagree with what the button claims (#288).

- **A failed startup names the stage that threw.** Instead of a bare error, a startup failure says which step failed, so a broken launch is easier to report and fix (#289).

- **A flaky benchmark no longer fails at random.** The cut-preview lock benchmark now measures with the outermost CPU samples. Test-only change, no change to the app (#287).

## [v26.11.26.1] - 2026-11-26

- **A flaky recorder test no longer fails at random.** `test_live_start_keeps_the_cached_status_when_the_recheck_cannot_reach_the_recorder` ran with the record session's watcher thread, which also asks the recorder for its status and, when the test made that fail, replaced the cache with idle: the very thing the test says must not happen. The test now runs without the watcher and reads the status once itself. It still fails if `_live_start` replaces the cached status (checked by breaking the code on purpose). No change to the app.

- **Sync mode can sync only some of the pieces.** When a session has two sets of files recorded separately (the same participants twice, so each track holds a piece from each set), they lie at different offsets from the reference and one answer for the whole track cannot be right. Select the pieces of one set (for example Olli 1, Karde 1 and Panu 1) and open Sync mode: only those pieces are measured and moved, the others are dimmed and stay where they are, and a note says how many pieces take part. "Whole tracks instead" starts the review again the old way. With no selection, or every piece selected, nothing changes. Also, a Sync mode answer that is not JSON now says which request failed instead of the browser's own text. Not tried on a real session.

- **The default local transcription engine is decided in one place.** A new transcription request that names no engine (a script, an agent) uses Whisper, as before; a job file written before the engine selector existed, with no engine in it, is still run as Orukeet, as before. The two answers now live together in `kuulas/local_engines.py` and the server route, `Session.transcribe`, the agent tools and the worker all read them, with a test that fails if they drift apart. The page leaves the choice to the server when it names no engine. Nothing changes for jobs you start from the buttons.

## [v26.11.25.2] - 2026-11-25

- **An unreadable server answer now says which request it was.** When the server answered with something that is not JSON, Safari showed its own text, "The string did not match the expected pattern.", with no hint of the cause. The notice now names the request and the HTTP status, so the failing call can be found (for example when Cmd+X leaves nothing on the Clipboard).

## [v26.11.25.1] - 2026-11-25

- On Mac, Part versions uses Shift-Command-H and mute keeps plain M. Option-Command-H and Option-Command-M are left to Hide Others and Minimize All Windows. Explicit saved key overrides and other-platform defaults are unchanged.

## [v26.11.21.1] - 2026-11-21

- Music reports follow the master mix's solo and mute routing. Music silenced by another solo or a muted bus is omitted; a muted-but-soloed music track is included. Background/featured classification uses only audible speech. Reports do not describe independent stem exports. When solo excludes music, the dialog, copied table and CSV/HTML exports carry a visible warning, including empty reports.


## [v26.11.20.1] - 2026-11-20

- **Fresh build of merged main.** Includes the redesigned track headers with hover flyout, live track reordering, block-leveling overview, full-window recording sync review, bus header and bus strip layout updates, and the contextual Help sidebar fix. Version bump only; no other code change.
## [v26.11.8.1] - 2026-11-08

- **Align recordings from a shared sound point.** Mark the same source frame in two recordings to move one clip into sync and record their shared timing in one undoable edit. Existing sync partners stay together, and destination clips follow normal overwrite behavior.

## [v26.11.7.1] - 2026-11-07

- **Voice-chain processing keeps the source.** Background processing stores an alternate media variant, and switching clips between the source and variant is undoable. The Inspector control remains planned.
- **Cross-project pastes use less space.** When source media cannot be linked or reused, Kuulas copies only the referenced ranges and handles, with transcript and recording-time alignment preserved.
- **Editing and playback do less repeated work.** Clip deletion uses a batch pass; scalar gain and block-level cutting avoid repeated setup.
- **The theme toggle is more accessible.** Its accessible name follows the current language.

## [v26.11.6.2] - 2026-11-06

- **Expand clips with less repeated work.** Hoist set construction out of the per-clip loop (PR #160).

## [v26.11.6.1] - 2026-11-06

- **Timeline overlays are faster.** Candidate-band computation avoids repeated work while scrolling and zooming.
- **Project discovery is safer.** Control discovery rejects traversal paths, and interactive notice chips expose accessible labels.

## [v26.11.4.4] - 2026-11-04

- **LLM and API control.** `kuulas ctl` provides authenticated remote control, and `kuulas mcp` exposes a read-only-by-default MCP server with explicit edit permission.
- **Project discovery is safer.** Control instance records include authentication tokens and are only removed by the process that created them.

## [v26.11.4.3] - 2026-11-04

- **Transcription respects memory limits.** Bulk and focused-track jobs route directly to Colab when local memory is low or cannot be checked.
- **Find transcription logs in Finder.** The transcription job view can open its log folder.

## [v26.11.4.2] - 2026-11-04

- **Align recordings by sound.** New windowed correlator feeds the align-by-sound workflow (WP16).
- **Recorder socket verifies the peer UID.** Domain-socket connections check the connecting process (Sentinel hardening).
- **Local Orukeet repairs.** SDK setup from the GUI, runtime install for local jobs, and a PyAV-compatible Podcast runner.
- **Performance.** Faster History JSON deserialization in SQLite and a benchmarked track-membership check.
- **Accessibility.** Command buttons derive their aria-labels.

## [v26.11.3.2] - 2026-11-03

- **Whisper is the default local transcription option.** Uses large-v3-turbo with word timings refined by Podcast’s alignment package. Orukeet remains available as the faster local alternative; Colab continues through the Podcast remote pipeline.
- **Local Whisper is included in the app bundle.** Its alignment runs in a separate worker supported by the macOS launcher.
- **Live recording waveforms render more efficiently.** Waveform columns reuse their allocated storage.

## [v26.11.3.1] - 2026-11-03

- **Colab uploads handle large recordings.** Audio transfer uses chunked uploads to avoid the runtime proxy's size limit.
- **Local Orukeet uses native word timings.** It no longer routes local jobs through the Colab command or adds a separate alignment pass.
- **WAV relinking recognizes equivalent FLAC audio.** Matching compares decoded samples across supported PCM subtypes, including normalized float WAV sources.
- **Editing and navigation improvements.** Move clips with snapping to session markers; Cmd+Alt clip selection keeps the playhead parked; spot selected clips at an entered time; Backspace deletes selected clips.
- **Silent clips are clearer.** Gain overlays are hidden on muted and auto-silenced audio.
- **Automix starts sooner.** The options dialog appears immediately, and stem export planning is faster.
- **Other updates:** transcript narration placeholders, accessible waveform controls, and partitioned Python CI test jobs.

## [v26.11.1.7] - 2026-11-01

- **Live transcript while recording.** The newest seconds of a take are transcribed in the background as it grows, and the record view's search finds words during the take ("did I say this already"). When the take stops, its words become the media's transcript with no cold re-run.
- **The corner stop confirmation fits again.** The two-step stop's words no longer overflow the small corner button.
- **Enter in the live transcript search is safe.** It no longer arms the two-step stop while a take records.
- **Cmd+Alt selection keeps the playhead parked.** Releasing a clip-selection gesture without dragging no longer seeks to the clicked clip.

## [v26.11.1.6] - 2026-11-01

- **Recording controls stay available during a take.** Record becomes Stop, marker flags drag along the ruler, and the Markers tab can set the in point while recording.
- **Grouped clips move together from their labels.** Dragging a grouped clip at its leading edge moves the whole group; the current track header is easier to identify.
- **A stale Colab session retries cleanly.** If Colab says a saved session is not found, Kuulas asks for a fresh session and retries once.
- **Fit a live recording with 0.** The timeline zooms to the recording's growing length.

## [v26.11.1.5] - 2026-11-01

- **A stale Colab session retries cleanly.** When Colab says a saved session is not found, Kuulas asks for a fresh session and retries once.
- **Grouped clips move together from their labels.** Dragging a grouped clip at its leading edge moves the whole group; the current track header is also easier to identify.
- **Fit a live recording with 0.** The timeline zooms to the recording's growing length.

## [v26.11.1.4] - 2026-11-01

- **Colab Whisper uses faster-whisper.** The packaged tool pin installs faster-whisper 1.2.1 with CUDA float16 instead of the optimized Photon/Kestrel runtime that rejected T4 hardware. The T4 path has unit coverage; a real-device run remains unverified.
- **The Inspector groups clips by source file.** File groups are labeled clearly, and bus names can be edited by double-clicking them.

## [v26.11.1.3] - 2026-11-01

- **Colab Whisper uses faster-whisper.** The packaged tool pin now uses the shared podcast revision that installs faster-whisper 1.2.1 with CUDA float16 for Whisper, avoiding the optimized Photon/Kestrel runtime that rejected Colab T4 hardware. The T4 path has unit coverage; a real-device run remains unverified.

## [v26.11.1.2] - 2026-11-01

- **Shuttle playback stops at the programme end.** The final grain is shortened so fast playback does not run beyond the last frame.
- **Live WebSocket requests validate their origin.** Host and Origin checks protect the editor's live API endpoint.
- **Large waveforms render with less overhead.** Tile lookup and column allocation are more efficient.
- **What's New opens at the latest notes.** The dialog starts at the top and keeps its close button visible.

## [v26.11.1.1] - 2026-11-01

- **Move volume-envelope points by dragging.** The grabbed point follows the pointer in time and level, and a whole drag is one undo step. Double-click still adds or removes a point.
- **What's New headings identify Kuulas.** English and Finnish use the same concise, localized title and show the version separately.

## [v26.10.31.3] - 2026-10-31

- **Long-running editor jobs avoid App Nap.** In-process jobs now use the user-initiated activity that allows normal system and display sleep.
- **Help > What's new is wired consistently.** Its command is in the keymap data, and version/date headings use English and Finnish strings.
- Includes the latest editor follow-through: reviewable block levelling, overview cut candidates, transcript history, and recording feedback improvements.

## [v26.10.31.2] - 2026-10-31

- **Review block levelling before applying it.** The result shows its measured level, deviation and proposed gain, plus how many blocks, tracks and speakers the checked rows will affect. Unchecking rows updates the impact summary.
- **CI uses Node 24.** Update the changed-path filter action and test runtime to versions compatible with GitHub's removal of the Node 20 runner.
- **Short-project shuttle tests account for the final partial grain.** A pitch-preserving shuttle may output one minimum-length grain before stopping at the exact project end.

## [v26.10.30.6] - 2026-10-30

- **Recording health stays visible after a take.** Import notices report input overflows and recorder-inserted silence, and remain until dismissed.
- **Long recordings stay easier to follow.** The overview grows with the live take, and the dimmed timeline is not repainted behind the recording dialog.
- **Live waveform drawing scales with the visible window.** A long take no longer requires rescanning all recorded meter samples for every redraw.

## [v26.10.30.5] - 2026-10-30

- **Transcription choices are grouped by provider.** Text > Transcribe offers track/all-recording actions on this computer or in Colab. Colab all-recordings uses the existing upload consent.
- **Set music level supports +1 dB above speech.** The dialog has a linked slider and numeric field, with clearer descriptions of negative, equal and positive offsets.
- **Correct adjacent transcript words together.** A correction can cover a contiguous run of words.
- **Recording loudness failures are diagnosable.** The editor log records one traceback per failing input until the meter recovers; recording continues.

## [v26.10.30.4] - 2026-10-30

- **Toolbar: "Transcribe all" instead of "Transcribe this track".** The default toolbar button now transcribes every recording used on any track (music-only recordings stay untouched) on this computer. The per-track command stays in Text > Transcribe; Colab remains a separate noticed choice.

## [v26.10.30.2] - 2026-10-30

**Release v26.10.30.2:** choose Whisper large-v3-turbo or Parakeet Ultra for Colab transcription; fast shuttle uses pitch-preserving grains above 2× and ruler dragging scrubs at pointer velocity; first high-pass playback plumbing is included. Local Orukeet is unchanged. Mac listening and high-pass real-time profiling remain open.

- **Choose the Colab transcription model in Kuulas.** Settings offer Whisper large-v3-turbo and Parakeet Ultra, plus a custom backend model ID. Existing `turbo` settings migrate to `whisper`; local Orukeet is unchanged. The packaged Colab command is pinned to the shared podcast revision that supports both models. A live Colab transcription was not available during implementation.
- **Fast shuttle and ruler scrubbing may sound smoother.** Forward playback above 2x uses short crossfaded audio grains instead of resampling, and dragging on the timeline ruler sets the scrub speed from drag velocity. Source and tests only: not heard on a Mac, and drags slower than 0.25x still play the old burst.
- **Track high-pass layer (plumbing only).** A track can hold one high-pass layer with bypass, saved with the project and applied in plain 1x playback. There is no UI to add or edit it (only `ops.set_track(fx=...)`), and its callback timing is unprofiled, so it is not user-ready.
- Streaming mastering stays off by default. Unsigned Apple Silicon test build; native playback and timing are unverified.

## [v26.10.30.1] - 2026-10-30

- This tag predates the Colab model selector. Use v26.10.30.2 for the model selection UI and current release build.

## [v26.10.29.2] - 2026-10-29

- **Copied clips are ready to reuse.** Copying a muted clip now creates an audible clipboard entry, while Cut preserves the mute state when the clip is moved.
- Add whole-session mastering export acceptance coverage and constrain the separate native Viewer preview to playback states covered by conformance cases. The Viewer is not included in the Kuulas editor DMG.

## [v26.10.29.1] - 2026-10-29

- **Inspector shows current track values without becoming a second edit surface.** Gain, pan, mute and solo are read-only there; the track controls remain the place to change them.
- **Local Orukeet jobs queue instead of colliding.** Concurrent requests wait for the current model run, remain cancellable, and proceed one at a time across projects.
- **Playback level is wired to the LUFS meter.** Live output RMS is shown independently, and active transcription status remains visible beside the meter and menu controls in narrow windows.

## [v26.10.28.3] - 2026-10-28

- Combine recordings and clipboard in the Materials tab; show selected-track clips in Inspector.
- Add adaptive compact track controls and a pan arc shape cue.
- Refresh keyboard shortcut references after sidebar changes.
- Fix the recorder memory test observation race.
- Prepare a fresh unsigned Apple Silicon DMG containing these merged changes. Native build and download verification remain release steps; this entry is not packaging acceptance.

## [v26.10.28.1] - 2026-10-28

- **Transcription follows moved projects.** The transcription worker receives the verified current path of linked audio, including recordings in a renamed project.
- **Recording controls sit beside Play and Record.** The recording indicator, Stop and Add marker are together in the transport corner, with a compact narrow layout.
- Includes merged recorder and source test coverage, security fixes and editing improvements from main.

## [v26.10.27.4] - 2026-10-28

**Release v26.10.27.4:** live recording progress on new tracks, consistent waveform display, compact recording setup and per-input three-second LUFS; packaged Orukeet certificate trust fix; visible toolbar add picker, drag-away removal and Undo; ordinary menu right-click behavior.

- **New recording tracks show progress before Stop.** Late track assignment keeps buffered waveform peaks, and silent input still advances the recording head. Live waveforms follow the same half/full display and scale as saved clips.
- **A simpler recording window.** Input and channel routing stay visible; pre-roll, playback, cart routing, delay and stop behavior are under More options. Compact Record/Cancel and Marker/Stop controls replace the oversized layout, retaining the existing stop safeguards.
- **Recording inputs show real three-second LUFS.** Each input has a graphical loudness meter, a numeric value and −23/−16 reference marks, plus an independent clipping warning. A low-priority editor worker reads flushed audio through the shared loudness implementation. Setup retains an explicitly labelled peak check before recording starts.
- Includes the merged CodeQL security fixes for model paths, locale HTML, prototype renderers and escaping, and keyboard reference generation.

The standalone v26.10.27.3 build was cancelled; its changes ship here.

- **Orukeet downloads trust certificates inside the app.** The installer now explicitly loads a bundled CA certificate store while retaining certificate and hostname verification. It no longer depends on developer-machine OpenSSL paths. Both DMG build selftests make a small verified HTTPS request to the pinned model weight file and its CDN redirect; ordinary offline selftests check the local trust store.
- **A visible + slot adds toolbar buttons.** Click it to search ready commands and add one without executing it. The same picker is in View > Toolbar > Add a command to the toolbar. Its tooltip explains customization, and choices remain per-user.
- **Drag toolbar buttons away to remove them.** A clear removal preview appears outside the toolbar; release removes, Escape cancels, and Undo restores the button. Dragging inside still reorders. Right-click removal on toolbar buttons remains available; menu-item right-click customization has been removed.

## [v26.10.27.2] - 2026-10-27

**Release v26.10.27.2:** GUI Orukeet install/select/reinstall with verified downloads, progress and cancellation; aligned transcription actions; persistent fast-listening button.

- Keep the graphical level meter visible at rest and during playback, with a clearer short-term LUFS bar and −23/−16 reference marks.

- **Install Orukeet from the editor.** Local transcription opens setup when the model is missing. Install downloads about 1.25 GB with progress, cancellation and retry, or choose an existing model folder. A successful setup continues the requested transcription. Text > Transcribe > Orukeet setup also opens it later, including reinstall. Audio stays local; old models are never overwritten or deleted.
- **The DMG includes its own uv and uvx runtime.** The packaged-app checks run both executables with Finder's minimal PATH, so model setup does not depend on a developer's terminal installation. Licenses are included in the bundle.
- **Downloads are checked before use.** The MLX conversion is pinned to an immutable revision and every file's size and SHA-256; original licenses and attribution come with it. A cancelled, truncated or failed download never replaces the selected model. The downloaded public model was tested with synthetic Finnish speech on this Mac.
- **Transcription actions line up.** Every recording and the aggregate row use shared filename/status/action columns. Compact Orukeet and Colab labels fit their block buttons; the cloud-transfer explanation sits outside them. Narrow layouts stack in consistent rows.
- **Fast listening has a permanent transport button.** The double-arrow speed button next to playback toggles the same command as period, shows the selected speed and its active state, and keeps the existing speed slider/chip controls.
- **Old transcription failures point to the new setup.** A saved faster-whisper dependency error now directs the user to GUI Orukeet setup instead of repeating terminal installation instructions.

## [v26.10.27.1] - 2026-10-27

**Release v26.10.27.1:** local Orukeet, NHSX import from the start page, a three-second LUFS meter, compact track headers and transcript search, clearer toolbar buttons, and corrected Auto-Silence boundary trims.

- **Local transcription uses Orukeet.** The shared podcast tool runs the converted MLX model at `~/.models/orukeet-mlx` in its own environment. The editor no longer asks for faster-whisper. A missing Orukeet model is reported explicitly, without switching to generic Parakeet. Orukeet word timing survives import; a synthetic Finnish speech test succeeded on this Mac.
- **Import NHSX directly from the start screen.** Choose the Hindenburg session and the destination of a new Kuulas project. There is no need to create an empty project first; existing projects are refused by this new-project action. Recordings remain linked in place.
- **The live meter shows short-term LUFS.** It measures the last three seconds with the shared K-weighted BS.1770 pipeline, with labelled −23 and −16 references. The peak-clipping latch remains separate. Loudness calculation runs outside the audio callback with bounded queues and history.
- **More room for waveforms.** Track headers shrink to 260 pixels (240 on narrower windows). Transcript search sits compactly beside its heading, and toolbar buttons have visible surfaces and borders.
- **Dragging an audible Auto-Silence opening also moves its silence boundary.** Shortening the opening previously created a clip while leaving an audible fragment and the old dotted boundary behind. The removed slice now joins the adjacent silence; other clips are left alone.

- **The recorder can be closed twice at once without an error.** When a quit reply closed the recorder from a client thread while another thread closed it too, the second close hit "Bad file descriptor" on the lock file. A second close now waits for the first and does nothing. Three flaky macOS test results are explained and fixed with it: the lock-time test also counted the lock that closing the session takes, and the finished-jobs bound test assumed jobs end in the order they were submitted.

- **Import a Hindenburg session from the window.** File > Import Hindenburg session… brings a `.nhsx` session into the open project: its tracks, clips (with their gain, pan and fades), words and clipboard, in one step you can undo, with the recordings linked where they are. The desktop window opens its own file dialog; in a browser the dialog asks for the full path of the `.nhsx` file. A notice says how many recordings came in and how many were not found next to the session. No key by default. (The command line `kuulas import-nhsx` and the server command already existed; only the window was missing. Not tried with a real session yet.)

## [v26.10.26.5] - 2026-10-26

- **A toolbar you build yourself.** A vertical toolbar sits left of the track headers with ten buttons (undo, redo, import, transcribe, Auto-Silence, split, mute, resync, automix, export). Right-click any menu row and choose "Add to toolbar"; right-click a toolbar button to remove it. Buttons never move unless you move them, and a greyed button stays where it is. View > Toolbar shows or hides it, shows icons only or icons with text, and puts it back to the ten. Drag a button to a new place (a line shows where it lands, Esc cancels), or press Alt+Up or Alt+Down on a focused button to move it one place.

- **A script can edit a project without a window, and there is an example.** `docs/SCRIPTING.md` explains headless use (`Session(folder)`), the HTTP routes and the command catalogue, and `scripts/examples/remove_fillers.py` removes the filler words (um, uh, öö) from a project with the same command the transcript's X key runs, one undo step per cut. `--dry-run` only lists them.

- **A program can list every command kuulas has.** `GET /api/commands` returns the catalogue: each edit and session command with how to call it, its arguments (name, type, whether required, default), a one-line summary, and whether it makes one undo step. An agent can read it, change a session, and the person can then open the session and adjust it. A test fails when a command is missing from it.

- **The toolbar shows how many silent stretches there are.** The Auto-Silence button carries a small count (up to 99+) of the stretches found, and the buttons for transcribe, Auto-Silence, resync and automix have icons of their own. A fixed Search button at the top of the toolbar opens the command search, so not every command needs a button.

- **The transcript's find field is always there.** It no longer waits for Ctrl+F; the cross clears the search.

- **A hint after many hand mutes.** After ten mutes by hand kuulas says once that Auto-Silence finds the silent stretches for you. The count stays in your browser, and the hint never adds or moves a toolbar button.

- **Performance optimizations.** Pre-compiled hesitation regular expressions in filler word candidate detection (`is_filler`) and optimized bus membership lookups when adding buses.

- **Recorder and audio test suite additions.** Added tests for recorder file naming validation, WAV header byte-accuracy, float-to-PCM24 conversion, check_rate audio sample rate validation, and device resolution.

## [v26.10.26.4] - 2026-10-26

- **Scrolling during playback stays where you put it.** Live playback updates no longer turn Follow back on after a manual scroll, overview move or zoom. Actual playback starts/stops and explicit Follow controls still re-engage it.
- **The play cursor no longer retreats while startup audio is queued.** Timing corrections wait until a future-dated audio anchor starts advancing, rather than pulling the cursor backwards during that wait. Covered at normal, fast and reverse speeds.
- **Overview times use a ruler scale at the top.** Up to four round timestamps replace the quarter-position labels. The spacing grows through 1, 5, 10, 15, 20, 30 and 60 minutes; short edits use seconds and long ones whole hours. The labels have their own band above the miniature clips, clear of the timeline ruler below.
- **The headless recorder check shuts down reliably.** The recorder sends its quit acknowledgement before shutdown can close the connection. This fixes the intermittent Linux self-test disconnection without skipping or retrying the check; quitting during a take remains refused.

## [v26.10.26.3] - 2026-10-26

- **Recorded files stay protected during JSON writes.** Project metadata and editor plans now create their temporary files exclusively, so a pre-existing temporary-file symlink cannot redirect a write into another file. Failed serialization leaves the previous file intact and cleans up the writer's own temporary file.
- **Request-derived file paths are checked more strictly.** Recording take names and background-job IDs cannot contain traversal, drive or wildcard syntax. Symlinked take sidecars, editor plans and series records are refused, and project names reject Windows drive/stream punctuation and control characters. A dangling project symlink cannot become a new-project destination. The path-alert audit documents intended project-folder and plug-in selection separately from these confirmed bugs.
- **Windows test checks accept native line endings.** CSS and embedded-help comparisons normalize CRLF on input while retaining every assertion, and the protected-file assertions meet the existing lint limit.

## [v26.10.26.2] - 2026-10-26

- **CI now checks macOS, Windows and Linux.** Windows receives its timezone database in the app environment; codec validation tests no longer depend on whichever ffmpeg encoders the runner happens to have. Backup copies flush through a Windows-compatible writable handle, and the app self-test reports Unix-only recorder and priority checks as unsupported there. The Windows test job omits those platform-specific integrations, detached-transcription worker integration, macOS automixer tests, and the macOS-only DMG build-script test.
- **Windows project locks and Colab cancellation use safe process controls.** Lock checks query process liveness without `os.kill(pid, 0)`, which terminates a process on Windows; Colab subprocesses use Windows process groups for cancellation. Windows permission checks follow the platform's inherited ACL behavior.
- **Colab transcription follows the adjacent podcast checkout in development.** Kuulas accepts Orukeet timing and preserves filler words and repetitions so transcript-based cut candidates can find them. Packaged installs continue to use the public tool.
- **Security: opening a project in a new window no longer puts the request's text on the command line.** The new window now runs inside the project folder and is started with a fixed argument, so a crafted folder name cannot change what runs. The folder is still checked first as before, and the window opens the same project. Found by CodeQL (py/command-line-injection, alert 66).

## [v26.10.25.5] - 2026-10-25

- **Security: a window is only opened for a real project folder.** When a browser asks to open a new project or a series episode in a new window, the folder must now be an absolute path to an existing `*.kuulas` folder; anything else (option-like text, a NUL byte, a relative or missing path) is refused with the usual bad-folder message and nothing is started. Found by CodeQL (py/command-line-injection, alert 58).

## [v26.10.25.4] - 2026-10-25

- **Sync drift marks are hidden by default.** In a half remote session every clip you moved on purpose (the call delay) wore a red "+9 ms" badge or the grey "free" icon, which said nothing you did not know. They are now off. View > Options > "Show sync drift" turns them on, and then a drifting clip shows a small dot and a tint on its label strip (a free one the unlinked rings), with no numbers; the exact offset and the anchor are in the tooltip. Next / Previous drifting clip turn the display on before they jump, and the Markers tab list of drifting clips is as before.
- **Sync: accept or resync the drifting clips in a range.** Clip > Sync back has "Resync the range" and "Accept the offsets in the range". The range is the in and out marks, or the play cursor to the end when there are none. Accept frees every drifting clip in the range from sync at once (nothing moves, one undo step); Resync puts them back to the anchor, after the usual question. Clips already freed are left alone.

## [v26.10.25.3] - 2026-10-25

- **Alt-click directly toggles clip mute without seeking.** Holding Alt (Option on macOS) and clicking a clip toggles its mute status immediately without moving the playhead, stopping playback, or changing the current selection. Hovering over a clip with Alt held highlights it with an accent glow and status bar hint ("Click to mute/unmute clip"), and menus display both M and ⌥-click (or Alt-click).
- **Adjust jump back and play (P) length in Preferences.** Added a slider in Preferences to customize how far backwards P jumps before playing (0.5–10 seconds, 0.5 s steps, default 3.0 s).

## [v26.10.25.2] - 2026-10-25

- **Rename clip with F2 or in Inspector.** Selecting a clip and pressing F2 focuses its name in the Inspector with the text selected. Clearing the name (empty) resets the clip label to automatic.
- **Timeline clip labels show transcript words on recorded takes.** Recorded takes with automatic names (e.g. "Take 1", "Otto 1") no longer treat the take name as a static manual name override. Informative label tiers now show speaker name (from track header when unassigned), take number, and transcript words when wide enough.
- **Fast playback toggle (.) works in every panel.** Pressing period toggles fast listening also when the transcript window or side panels are focused.

## [v26.10.25.1] - 2026-10-25

- **No hand-typed key names in user text.** User-visible text looks up shortcut keys from the active keymap at render time, ensuring user remappings and platform modifiers are reflected accurately and stale key instructions are eliminated.
- **Move tracks: drag a header's handle, or Track > Move track up / down.** A small dotted handle at the left of each track header (shown on hover and on the current track) drags the track to a new place; the commands do the same one step at a time. The clips and their times stay as they are, one undo step. The average-loudness text moved to the level row of the header, so it no longer covers the track's name.
- **Right-click menus for more things, with their keys.** The track and bus header menus now show each command's key, like the timeline menus. The clip menu starts with Split / Delete / Mute / Fade / Group, then Clipboard and Paste, and has Match loudness instead of the nudge and trim steps (those only make sense on a key repeat). The track menu offers Move up / down, Select all on this track and Focus, and either Remove from bus or Group into a bus, not both. New menus: a marker flag or region bar on the ruler (Delete marker, Previous / Next marker; the marker is selected first), a point on a clip's volume line (Delete volume point, Clear volume line, also in the Clip menu), a point of a track's ducking curve (Delete ducking point, Clear ducking curve; also in Track > Auto), a narration placeholder (Take, Edit, Delete), transcript words (right-click a word that is not picked and it becomes the pick; Delete, Cut, Remove, Correct, Mark as a candidate), a Clipboard row (Paste, Preview, Send to the other window, Move), and the ruler has Delete marker and Previous / Next marker. A range also offers Mark as a candidate.
- **A cart clip is trimmed when you stop it early, and played at the level of the voices.** While a take records, a clip played from the cart is put on the timeline for as long as it was actually heard (stopping it, playing another one, or ending the take shortens it; the recorded files are never touched). It plays at about the level of the voices (a three-second figure from the recorder's levels, or the project's reference level when nobody has spoken yet), never above the clip's own peak, and the same gain is stored on the logged clip. The Clipboard has a small trim (dB) for the cart. Not tried with a microphone.
- **Automation snap also for edge trims and clipboard drops.** Hold Cmd (Ctrl) while dragging a clip's edge, or while dropping a clipboard entry on the timeline, and it snaps to the same volume-automation points and closed-stretch edges as a clip move does, with the marks along the top. Not seen on screen.
- **A slim recording bar with Stop and Add marker.** While a take records and the big record view is hidden, the toolbar shows a Stop button (the same stop gesture you chose in the record view) and an Add marker button beside the "Recording" chip. Not seen on screen, not tried with a microphone.
- **Play the other tracks while recording (off by default).** The record setup has "Play the other tracks while recording" and "Recording delay (ms)". With it on, every track the take does not record onto plays from the take's start (use headphones: the microphone hears them otherwise), and the take's head is cut by the delay when it lands, so it lines up with what you heard (the recorded file is never changed). The delay is a number you set by ear for now; measuring it is not built. Known limit: a clip on a recorded-onto track that keeps the mic open still sounds. Not tried with a microphone or real headphones.
- **M acts on the Auto-Silence portion under the cursor, also for a grouped clip and with nothing selected.** Selecting a clip selects its whole group, so M used to mute the entire parent clips; now the portion under the play cursor on the current track (closed or audible) becomes its own clip and is toggled, and the rest of the group is left alone. With no clip selected, M uses the current track's clip under the cursor.
- **Clip borders no longer look like the waveform.** The border is a neutral grey that is at least 1.6 times apart in contrast from every track colour's waveform, in both themes, so a clip's edge and its sound are easy to tell apart.

## [v26.10.24.3] - 2026-10-24

- **M toggles both kinds of Auto-Silence portion.** An audible opening between two closed stretches now becomes its own muted clip, instead of muting the parent. A closed stretch becomes audible. The edited portion is selected, independent of its parent's group, and stays outside later Auto-Silence runs, including after moving it. Undo restores the implicit portion.
- **Drag a dotted boundary to make that portion explicit.** Both audible and closed portions can be trimmed this way. Clicking a boundary without dragging only positions the cursor.
- **Double-click keeps its specialized actions.** It edits envelope points near the gain line, locates missing media, and edits placeholders. It no longer opens Auto-Silence stretches; use M to toggle a portion.

## [v26.10.24.2] - 2026-10-24

- **Follow and Auto-Silence edits stay on the intended target.** Scrolling the transcript unlocks follow through playback updates. M on a clicked implicit region materializes only that region, including inside a clip group or overlap; dragging either border materializes and trims only that region, including borders at the parent clip edges.

## [v26.10.24.1] - 2026-10-24

- **Auto-Silence belongs to the clips it measured.** Moving another clip into the same timeline area no longer silences it. Auto-silenced ranges stay implicit until changed; pressing M or dragging a range edge makes only that portion a real clip. Clip borders use a neutral color distinct from the waveform. During playback, manually scrolling the transcript unlocks follow until Follow is pressed.
- **You can copy the text of a toast.** Select it with the mouse and press Cmd+C (Ctrl+C); that copies the text, not the clips. A toast stays open while the pointer is on it or text in it is selected.
- **Level blocks is a side panel, so you can keep editing while it measures.** It docks over the sidebar like Auto-Silence's panel (opening one closes the other). If you edit the project while it measures, or after it has shown its result, the panel says the result no longer fits, Apply goes off, and Measure again starts over. Close or Esc stops a running measurement.
- **The menus are tidier for a first-time user.** The same eight menus, but the rare commands sit in submenus at the bottom: File > Versions and More exports (the three first-hour exports stay in File), Track > Role and Bus, Text > Placeholders, Playback > Speed (fast, slow and shuttle in one), View > Options (mouse, inactive lanes, pauses, switches) and View > History. Help > Getting started lists the six things to do in the first hour. Nothing was removed, and every key still works.
- **A muted clip now shows a crossed-out speaker after its name.** It looked the same as a stretch Auto-Silence closed (outline only); now the padlock means Auto-Silence and the speaker means you muted it. The legend in the Auto-Silence panel says so.
- **M on a silenced stretch selects the clip it opens.** The stretch became its own clip but the old selection stayed on the left-over piece of the parent, so the next M muted the wrong thing. The new clip is selected, and M again mutes just it.
- **A project open in another window opens read-only, and a banner says who has it.** Inside the desktop app a second window on the same episode used to get a second writer, which could fork the history. Now it is read-only, and a band over the timeline says who holds it and since when ("Read-only: olli has this project open on Studio-Mac since 14.05 GMT+3"). Not seen on screen yet.
- **The menu bar flashes the menu that holds a command when you run it with a key.** Press a Cmd, Ctrl or Alt shortcut and the title of the menu where that command lives lights up for a quarter of a second (also the "…" menu when it sits there), so the keys teach you where things are, as macOS does. Plain keys (Space, J, K, L, the arrows) never flash; it is off when the animation setting is off. Not seen on screen yet.
- **Level blocks shows how far the measuring is.** The dialog has a progress bar and says what it is doing ("Reading track 2 of 3…", then "Finding the loud and the quiet blocks…") while it measures, instead of only "Measuring the speech blocks…". Behind it, analysis tasks that run in the worker can now report their progress to the editor (`analysis_progress.report`), so the other measuring dialogs can get the same. Not seen on screen yet.
- **Clips you play from the cart while recording are put on the timeline.** The record setup has "Clips you play go on": no track, a new track called Questions, or any track that is not being recorded onto (a warning appears when that track already has audio from the play cursor on). While the take records, every Clipboard entry you play (Alt+1 to 7, or a chip's Play) is also placed on that track at the take's place at that moment, as one undo step; this is the one edit that stays possible during a take. Not done: the clip is not trimmed when you stop it early, and its level is not matched to the voices yet. Not seen on screen yet, and not tried with a microphone.
- **A Material tab lists every recording of the project.** Cmd+6 (Ctrl+6) or View > Side panels > Show Material: one row per recording with its length, how much of it the edit plays (a bar: played, only muted or silenced, left out), whether it is a take, and two buttons: Copy to clipboard (the whole recording becomes a clipboard entry you can play, paste or place) and Place on timeline (copies it and pastes it at the play cursor as Paste does). Filters: All, On the timeline, Not on the timeline, Takes; a name search. Recordings never leave the project and nothing here changes one. Not seen on screen yet; takes in the recordings folder that were never put on the timeline are not listed yet.
- **The Clipboard has a cart: seven numbered slots.** Each Clipboard row has a number chip (a number 1 to 7, or a dash); click it to pick the number. Alt+1 to Alt+7 play the entry that holds that number, whatever else is going on, and Shift+Alt+1 to 7 give the picked entry that number (also in Playback > Cart). An empty slot says so. A number is held by one entry only. Seven, not nine, because Option+8 and Option+9 are the bracket keys on a Finnish Mac keyboard. Playing while recording does not put the clip on the timeline yet. Not seen on screen yet.
- **Transcription on Colab reports what it is doing.** Kuulas now asks the Colab tool for its structured events (`--events`): the toast says which step it is on (starting the machine, uploading, transcribing file 2 of 3, fetching the transcripts), a failure shows the tool's own one-line reason instead of its log, and a lost Colab session is recognised by the tool's own code. A tool that does not know the flag is run again without it, once, and remembered. Not tried against a real Colab, and the file name in the step text waits for the podcast side to send it.
- **The recording view stays out of your way.** Press Record and the record view steps aside; the timeline is in front with the take drawn on its tracks, and a track the take needs is made at that moment so it can be drawn. The view follows the take's end while you are watching it (and leaves it alone when you scroll away). Editing is paused while the take records, because a cut or move before it would put it in the wrong place; scrolling, zooming, selecting and adding markers still work, and the chip in the toolbar brings the record view and Stop back. Not seen on screen yet, and not tried with a real microphone.
- **Hold Cmd (Ctrl) while moving a clip to snap to the volume automation.** The clip's edges then also snap to the ends of a ducking ramp (a level change of 3 dB or more), to other clips' envelope level changes and to the edges of auto-silenced stretches; small marks along the top of the lanes show where, and they disappear when you let go. Without the key nothing changes. Not seen on screen yet, and not tried on a real ducked episode.
- **The Clipboard can be put in any order.** Drag an entry onto another row of This project (a line shows where it will land), or use Edit > Clipboard > move entry up / down for the picked one. The first entry is what Paste reads when none is picked; a new copy still goes first. Not while the list is filtered. Not seen on screen yet.
- **The stop notice says how much existing audio a take replaced.** When a take lands over audio already on its track, the notice adds "It replaced Olli 12.0 s. The earlier audio is kept in the project's files; Undo brings it back but removes this take too." The older recording files are never touched. Not seen on screen yet.
- **You see the tracks being recorded.** While a take records, each track it goes to is drawn on the timeline as the sound comes in (the loudest sample per pixel, with a red head where the take is now). A track that does not exist yet is drawn when the take stops; the view does not follow the head by itself. Not seen on screen yet, and not tried with a real microphone.
- **M on an auto-silenced stretch opens just that stretch.** Click a closed stretch (the play cursor lands in it) and press M: that stretch becomes a clip of its own with the mic open, and the rest of the parent clip is untouched. M again mutes just that clip, M once more unmutes it. One undo step. A cursor outside a closed stretch, several selected clips, or a muted clip behave as before. Not seen on screen yet.
- **Add markers while recording.** While a take records, Cmd+Enter (Ctrl+Enter) or the new Add marker button in the record view puts a marker where the take is now, not at the play cursor. The markers stay where they are when the take's clips land on the timeline. Not seen on screen yet.
- **Closing a toast keeps the next ones quiet.** After you press X on a message (a Colab transcription sends a new one every few seconds), new messages no longer pop the toast up again. A button on the status bar shows a dot and the latest text, so you can read the progress at a glance; click it to see the latest message as a toast again. Not seen on screen yet.
- **Focus mode keeps the other tracks readable.** The tracks outside the focus used to shrink to 16 px strips; they now share about 40 % of the room, between 16 and 64 px each, so their waveforms and clip edges can still be read. Not seen on screen yet.
- **Opening a project that is already open brings its window forward, whatever path you reach it by.** A symlink, a Dropbox link or another window's start page used to open it a second time (read-only since the lock fix); now the first window comes to the front. Not seen on screen yet.
- **The in/out selection is easier to see.** The band over the lanes is stronger (about a third more) and has a solid accent edge at both ends, also over a loud waveform. Not seen on screen yet.
- **A lost Colab session no longer fails the transcription.** The Colab tool keeps one session called 'whisper'; when it had died ("Session 'whisper' appears to be lost (404/401)") the job failed in the packaged app. Kuulas now tries once more with a fresh session ("The Colab session was lost. Starting a new one…"). The Colab CLI's update notices ("A new version of Colab CLI…", "To silence this check…") no longer show as progress or in error texts. Not tried against real Colab.
- **File > Export cut list (JSON).** Saves where your audio edit jumps: per speaker track every cut (where it lands on the timeline, how much of the recording was removed, and where on the recording clock), plus the places on the timeline where any track was cut, and the recordings' checksums. It is the data a video rough cut needs to hide jump cuts (the cover-shot rule itself belongs to autoraffkat). Nothing in the project or the recordings changes. Not seen on screen yet.
- **Edit > Clipboard > Copy to other window… (desktop app).** With two episodes open in two windows, it copies what is selected (or sends the picked clipboard entry) onto the other project's clipboard; that window says what arrived and you Paste there as usual (two actions instead of five). With more than two windows a small menu asks which. No key yet. The item sits in the menu greyed out until a second project window is open (checked when you come back to the window). Nothing is written to the other project except its clipboard; the recordings are checked by hash when you paste, as ever. Not seen on screen yet.
- **Menus and tooltips name Mac keys by their glyphs.** On a Mac, Backspace shows as ⌫ (the Mac's Delete key), Delete as ⌦, Enter as ↩, Tab as ⇥ and Esc as ⎋, like the system's own menus; Windows and Linux keep the words. Not seen on screen yet.
- **On a Mac, Ctrl+click is the context menu and never "add to selection".** Adding a clip or track to the selection and trimming one clip use Cmd+click on a Mac and Ctrl+click on Windows and Linux. Not seen on screen yet.
- **The side-panel tabs switch with Cmd+1 to Cmd+5 (Ctrl+1 to Ctrl+5 on Windows and Linux)**, like tabs in a browser; they were Alt+1 to Alt+5. Cmd+1 and Cmd+2 no longer also set the in and out marks: use I and O. Tab hints and tooltips show the new keys. Not seen on screen yet.
- **The padlock on a closed stretch is no longer hidden by the clip name.** It now sits just under the name strip (and the words row), so it shows on every closed stretch that has room; lanes too short for it show the outline alone. Not seen on screen yet.

- **The outline of an Auto-Silence-closed stretch is dimmer than a muted clip's.** Muted clips keep the full outline; stretches the gate closed are drawn at 60 %. Not seen on screen yet.
- **The Transcript shows only what is heard.** Words in muted clips, on muted or silent tracks, soft-cut with Backspace, or closed by Auto-Silence are no longer drawn, struck through or marked: the Transcript is for cutting what is there. The Cut and Delete keys count the words you see. A recording whose words are all muted is still known as transcribed, so it is not offered for transcription again. Searching removed material and putting it back come next.
- **Find shows words the edit does not play.** Under the find bar a line "Not in this edit: 3" opens a list of the matches that were cut, muted, gated (Auto-Silence) or are in a recording placed nowhere, each tagged with its reason (CUT, MUTED, GATED, UNUSED) and the words around it. Muted and gated hits have Show, which moves the playhead there. Text > "Find in removed material" (Shift+Cmd+F) opens the bar with the list open. Cut and unused hits also have Put back…, below.
- **Put back cut words, where they were cut.** In the find bar's "Not in this edit" list, Put back… on a cut or unused hit opens a preview: the sentence that comes back (kept inside what was removed, so nothing plays twice), where it goes, how far everything after it moves, and what each track gets. Enter puts it back as one undo step: a ripple insert at the seam on every track (or the selected tracks), the speakers stay in sync, a music bed is split and opened, and no recording is touched. When the original place is unclear (the pieces around it were moved or cut differently) nothing is guessed: it lists the possible places and offers Put back at the playhead.
- **The History panel's step sides are right after a Restore again.** A step that a Restore skipped is shown as rolled back, not as left behind, on the panel's page as well as the full list. An edit that has ever been restored takes the slower full computation for the panel, so a very long restored history may still feel a little slow on each edit.
- **The side-panel tabs show icons and the full shortcut when names do not fit.** On a narrow panel the inactive tabs become an icon plus "⌥1" (Alt+1 elsewhere), never a bare digit; the active tab keeps its name (at the narrowest width, name only). Every tab has a tooltip "Name (⌥1)". Not seen on screen yet.

## [v26.10.22.1] - 2026-10-22

- **Source (GPL):** Kuulas from this tag; the bundled speechmix, nhsx, silencelearn and automixer from github.com/ollisulopuisto/podcast at the main commit the dmg build checked out (8127aa7 when this release was made); pedalboard from github.com/spotify/pedalboard; ffmpeg from ffmpeg.org. Licences: docs/LICENSES.md.

- **Music report in the app.** File > "Music report..." opens a dialog with a preview table (title, artist, composer, publisher, programme start, duration, background/featured), a summary, warnings for pieces missing a title or artist, and Copy as table, Save CSV and Save HTML (the file name starts with the project name). Nothing in the edit: it says why (no music track, muted, no clips, silenced). No default key. Not seen on screen yet; saving uses the browser download, not a native save dialog.
- **Kuulas is released under the GPL (version 3 or later).** The repository now has a LICENSE file, the notice inside the app says so (the old "test build, do not redistribute" text is gone: it contradicted the GPL-3 library pedalboard that Kuulas loads), and the README says what Kuulas is in two sentences. docs/LICENSES.md lists the licences of everything the dmg ships.
- **The automixer is inside the app.** The dmg now ships the automixer, so a new user can automix without a podcast checkout, uv or ssh: with no command set, Kuulas runs its bundled automixer with the app's own Python (your own `command`, `cwd` and `remote` settings still win; from source it is still `uv run automixer` in the podcast folder). If it cannot start you get a specific message instead of a traceback, and if a chosen plug-in (VST3/AU such as dxRevive) is missing on this Mac it names the plug-in and the folders searched before anything is exported. Plug-ins are not bundled. The dmg grows by about 0.2 MB. Licences: docs/LICENSES.md (pedalboard is GPL-3; its notice now ships in the app as LICENSE.txt). Not verified: a real mix with the bundled automixer and the CI dmg build.
- **Every export honours the selection.** With In/Out marks or a painted range, exports cover that range on the tracks the range applies to (all tracks by default, the painted lanes, or the selected tracks); with selected clips and no marks, only the tracks holding them, from the first clip's start to the last one's end; with nothing selected, the whole mix. The running notice says so ("Exporting the selection only: tracks Anna, Ville, 12.00-18.30") and the file name carries the span and the tracks. The mix options and stems dialogs have "Only export the selection", ticked by default when there is a selection; the automixer dialog's box is "Only the selection". The Music report does the same ("Report of the selection only", a box "Only the selection"; tracks do not matter for it). Cmd+E has no toggle: clear the selection, or use the options dialog, to export everything. Not seen on screen yet.
- **The latest thing you chose is what Backspace and X act on.** When In/Out marks are set and you then select clips, Backspace, X, Alt+X, Cmd+X, close gap and copy act on the selected clips; the marks stay but are dimmed, and the status chip says so ("Backspace/X touch the 3 selected clips (the marks are dimmed)"). Setting or moving the marks makes the range the target again. Loop, play selection, paste and export still use the marks first. Not seen on screen yet.
- **History shows how far a Restore went.** Steps skipped by a Restore fold into one closed row "Rolled back N steps"; the restore row reads "Restored to: <step>", its target carries a "restore point" tag and a bracket in the margin joins them. Undone steps (Redo brings them back) sit above the current step as "Undone N"; steps left behind by an edit after undo fold into "Left behind N". Every kind has an icon and a word, not colour alone. Steps have readable names in your language ("Track settings: Olli · gain -3 dB" instead of set_track), and repeated steps on one thing show as one row ("x4"). Right/Left open and close groups, Enter restores, G goes to the restore point. The All steps | Saved versions switch is one control, and with Saved versions on a line says any step can be restored, with a link back to All steps; each saved version says where it stands (in the current state, undone, rolled back, left behind).
- **Editing keys work wherever you are, and say why when they cannot.** Cut, delete, split, mute, copy and the other editing keys work from any panel (not inside text fields or an open dialog); after an edit from a side panel the keyboard goes back to the timeline. A key with nothing to act on shows a one-line reason ("Nothing to cut: mark a range with I and O, or select clips") instead of a beep. Shift+X (delete on one track, closing its gap) no longer has a key: it is the one that breaks sync; it stays in the menu.
- **Esc steps back one thing at a time and never destroys work.** In order: an Auto-Silence preview (dropped, from any panel), the text field, the selected track headers, the selected clips with the range and in/out marks, focus mode; then the keyboard goes to the timeline. A selected word range in the transcript and typed text in the Clipboard filter go first and stop there. Esc no longer cancels a running export (use the notice's Cancel). Esc does not stop playback.
- **Cmd+S saves a version.** Cmd+S now saves a version named by the time ("Saved 14.32") that you see in History, with a Rename button in the message; if the current step is already saved it says "Already saved at 14.32" and adds nothing. It no longer makes a backup copy: the automatic backup every 10 minutes carries on, and File > "Back up now" makes one by hand. Shift+Cmd+S asks for a name first (a new name on an already saved step renames that version). File > "Open earlier version..." opens History with only the saved versions shown. Not seen on screen yet.
- **History shows your saved versions.** A version saved with "Save a named version" (Shift+Cmd+S) now appears in the History list: bookmark icon, bold name, a kind tag (Sent, Exported, ...) and the original step label under it. A toggle "All steps | Saved versions" at the top of the panel shows only the saved ones (remembered), and a text box filters by step or version name. Rename a version with "Rename saved version" (Go to menu, palette). 
- **The start page: remove entries from the recent list, and a pulse for the number keys.** Each row has "Remove from list" (hover, keyboard focus, or Delete on the focused row) with an Undo toast; it only edits the list and never touches the project folder or its files. A project whose folder was moved or deleted is shown dashed and muted ("Not found: moved or deleted") with "Locate..." (pick the new folder) and Remove; File > Open Recent has "Remove missing projects from the list". Cmd+1 to Cmd+9 now highlight the chosen row for a moment (180 ms, static outline with reduced motion) before opening it. The start page follows the system's reduced-motion setting, not the app's own "Animation off".
- **Alt+Space loops the selection.** It plays the marked range (or the selected clips) over and over from its start; press it again to stop. Shift+Space still plays the range once, as in Hindenburg. Also in the Playback menu.
- **Merge clips is Shift+Cmd+M** (the Hindenburg key; it was Alt+Cmd+J).
- **Export keys:** Cmd+E exports the mix, **Shift+Cmd+E exports the mix with the automixer**, Alt+Cmd+E exports the mix with options. "Export all tracks" and its options have no key any more.
- **A toggles range operations between all tracks and selected tracks** (it was E, which is now free).
- **Follow playhead is a state.** While playing, the view follows the playhead until you steer the view yourself (scroll, zoom, drag or click the overview, fit, view back/forward); then it stays where you put it and a small "Follow" chip (bottom right of the timeline) goes dim, with an arrow at the edge showing where the playhead is and its time. Follow comes back only when you stop or start playback, jump (any explicit go-to-time: Home, End, in/out, markers and the Markers panel, the go-to-time field, a click on a transcript word or search hit, Tab stops, drift and candidate rows), click the playhead itself, click the chip or arrow, or use View > "Show the playhead". Nothing re-engages it by itself. New in the View menu: "Follow playhead" and "Show the playhead" (Shift+P toggles Follow, Alt+P shows the playhead). Not seen on screen yet.
- **Side tabs stay on one row** with their Alt+1 to Alt+5 shortcuts visible on every tab; on a narrow panel the labels shrink (the shortcut stays in the tooltip).
- **The overview bar shows gaps where a track is silent** (no clip, muted clip or track, closed by Auto-Silence, or the Auto-Silence preview's would-close ranges): you see when somebody talks.

## [v26.10.20.38] - 2026-10-21

- **Automix keeps your music levels.** The Automix dialog has a "Music level" choice: **Keep my levels** (the automixer's `--keep-music-level`: music and effects get the same level change as the speech, so the balance you set by ear survives) or **Fit to speech** (the old bed rule, `--bed-under-speech-db`). Keep is the default when the automixer supports the flag and you have not set a bed level; the bed-level field is greyed while levels are kept. The two are never sent together. The toast and log say "Music: kept your level, +12.5 dB like the speech". The series stores the choice. Needs the podcast repo with PR 74 (git pull there); untried with the real automixer.
- **Auto-Silence can learn its Sensitivity from your own muting.** Mute the stretches you consider silence by hand, select clips (muted and unmuted ones), then Track > Auto > "Calculate Auto-Silence values from the selection": the Auto-Silence panel opens with Sensitivity filled in and says what was learned (or why not: too little muted material, nothing muted, missing audio, speech guard), and the live preview shows what it would close. Nothing is committed until Accept. Only Sensitivity is learned (clamped to 3-20 dB; several tracks use the smallest margin); Closeness and the times stay as they were. The maths is the shared `silencelearn` package of the podcast repo, shipped in the dmg. The values are taste values and untried on a real recording: check what it learns on a real episode.
- **The Clipboard has a series shelf.** The panel has four views: This project, Series, Shared (all projects) and Other projects. The Series view is the series music list: Paste here, Copy to this project, Take off shelf, Place on timeline; a project entry gets a Series toggle when the project belongs to a series. Moving an entry to a shelf copies it (the project's stays); a shelf refuses duplicates. Pasting a series entry first links any recording the episode lacks from where the series saw it (after a checksum check); no recording is copied, changed or deleted. New commands in Edit > Clipboard: "Clipboard: series shelf", "Add clipboard entry to series shelf" (no default keys). You can also drag an entry from any of the four views onto a track: the target track is tinted, each clip shows a dashed outline where it will land, the start snaps like moving a clip (Alt: no snapping, stop at a neighbour), and the drop is one paste in the panel's paste mode (Esc cancels). Dragging a single clip out of a multi-clip entry is not built. Not seen on screen yet.

## [v26.10.20.37] - 2026-10-21

- **Relinked clips keep their words.** After Locate / Relink media the new file inherits the old recording's transcript (trimmed if the new file is shorter), in the same undo step, and a missing recording nobody uses any more no longer shows up in File > Locate media. The Inspector shows "Mic kept open" for a clip that Auto-Silence never closes, with a button to let it be gated again.
- **Focus mode.** View > Focus mode: Shift+F makes the selected speaker's lanes tall and shrinks every other lane to a thin strip (greyed like inactive lanes); Alt+Shift+F also solos the speaker (and restores your solo set on leaving); Alt+F dims or hides the other speakers' words in the transcript. Up/Down move the focus by speaker, clicking another track moves it, Esc leaves it (after clearing the selection and marks). View only: saved lane heights and the project do not change. F stays Fit selection. Not seen on screen yet.
- **Silenced stretches are easier to see.** The body of a closed (Auto-Silence) stretch is clearly darker, and each stretch has its own thin dashed amber start and end lines (not draggable, unlike real clip borders). Clips in a group (Edit > Group) get one outline around the whole group.
- **Export defaults to FLAC.** The mix export (the dialog, Cmd+E and the remembered settings of a project that never chose) starts as FLAC 24-bit instead of WAV: lossless, about half the size, and every tool and Slack-style chat accepts it. A format you chose before is still remembered. Track stems (and the stems the automixer reads) stay WAV 24-bit.

## [v26.10.20.36] - 2026-10-21

- **Series: settings shared between episodes.** File > Series: "Save as series defaults..." stores the track layout (roles, speakers, buses, gains), the Auto-Silence options and the automixer's de-bleed values for a series; "New episode from series..." starts the next episode with them; "Apply series settings" pulls them into the open project as one undo step (it adds missing tracks, never removes a track or clip). Nothing is applied by itself. The status bar shows "Series: X - differs" when the episode departs from the series. Series music: "Add selected clips to series music", "Place series music on the timeline", "Put series music on the clipboard" (referenced by checksum, no recording is copied or changed). A series lives in ~/Library/Application Support/kuulas/series; each project keeps its own copy of the values, so it still opens when the series file is missing. Not seen on screen yet; apply writes the de-bleed values into the per-user automixer settings (all projects).

## [v26.10.20.35] - 2026-10-21

- **Silent, closed and missing clips look different.** A filled waveform sounds; an outline-only waveform is silent (muted, or closed by Auto-Silence). A padlock marks a stretch Auto-Silence closed, an open padlock after the name marks a clip that keeps the mic open. The hatching is gone, so clip borders are always visible and draggable inside a closed stretch. The Auto-Silence preview is a teal dashed outline. Lanes outside the current operation are greyed and lightly dimmed (View > Lanes outside the operation: dim, grey or both). A clip whose file is missing draws no waveform, a red outline and a warning sign.
- **Locate / Relink media.** Double-click a missing clip to locate its file; Clip > "Locate / Relink media..." is always in the clip menu, also for a file you edited elsewhere (different checksum). You confirm first with both lengths shown (a warning when they differ); neither file is changed or deleted; one undo step. The new file has no transcript yet.

## [v26.10.20.34] - 2026-10-21

- **Auto-Silence panel is easier to use.** Sensitivity and Closeness have a small number field and a full-width slider on its own line; buttons are normal height. The whole side panel can be hidden (View > Show side panel, or the x on its tab strip) so the timeline gets the width; it comes back by itself when you open Help, Auto-Silence options or a side tab. Remembered.

## [v26.10.20.33] - 2026-10-21

- **Automix only a part, and listen to the result in Kuulas.** The Automix dialog can run on the In/Out range only (result named "... preview mm.ss-mm.ss.wav"). After a render, Playback > "Listen to the rendered mix" (or the Edit | Rendered mix switch) plays the file on the timeline; a banner says which render and range, and you are put back on the edit automatically when you change the edit. Not matched in loudness. Untested with the real automixer on a range: check the render lines up with the timeline (an ad spot makes it longer).

## [v26.10.20.32] - 2026-10-21

- **Auto-Silence has a live preview.** Track > Auto > "Auto-Silence options..." opens a panel (docked over the sidebar, never covering the lanes) instead of a modal dialog: Sensitivity and Dominance have sliders, the other settings are under "More settings". The speech levels are measured once in the background (progress per track, Cancel), after that every change of a setting recalculates the silences in about 0.1 s and the timeline shows them as a preview (teal veil, hatch the other way, dashed edges, "preview" at the lane's edge; committed gates look as before). "Listen" plays the timeline with the previewed silences applied (same 30 ms edges as the real thing), "Accept" commits them as one undo step, Esc or Close discards everything. A per-track summary says how much would be silenced ("Aame: 12:34 of 45:10, 28 %, 41 stretches"). Clips that keep their mic open are left open in the preview too. An edit that touches the speech audio makes it measure again. Not seen in a window yet; known: the recalculation takes about 80-100 ms on a 45-minute, 4-mic project (the rest is inside speechmix).

## [v26.10.20.31] - 2026-10-21

- **The automix toast has a new layout.** Four fixed rows that do not jump in height: a title row (what is running, time left, percent), a full-width progress bar, a phase line ("Processing tracks - Step 3 of 4") and a track line ("Track 1 of 4 Olli - plug-in 3/9" with nine small stage marks, skipped stages shown as skipped). Cancel and Show log stay at the bottom right. It is built from structured progress the server now sends with the job, and falls back to the old single line when that is missing. Design notes and a mock: docs/design/TOAST.md and toast-mock.html. Not seen in the real window yet; narrow widths hide the stage marks.

## [v26.10.20.30] - 2026-10-21

- **A clip can opt out of Auto-Silence.** Select one clip or several and use Track > Auto > "Keep the mic open under the selected clips" (also in the right-click menu of a clip or a marked range): it is a clip property, so the mic stays open under the clip wherever you trim or move it (no more half-silenced clip when you drag the border) and a new Auto-Silence run does not close it. Used again on clips that are already open it lets them be silenced again. One undo step. A right-click on a hatched (closed) stretch also offers "Open this stretch" right there.

## [v26.10.20.29] - 2026-10-21

- **With the automixer's live events the toast stays on the event stream.** The plain text lines the tool still prints (block, loud, beds, ...) used to overwrite the toast message while the analysis ran ("2/4 [automixer] block Aame 43:05.4: +4.6 dB off ..."). Once events are flowing they go to the log only, and the toast shows the step, stage and percent from the events. Without events (an automixer that does not have `--events` yet) nothing changes.

## [v26.10.20.28] - 2026-10-21

- **The dmg build no longer depends on one ffmpeg server.** It failed for hours on 2026-10-21 because the host we download ffmpeg from answered 521. Now the build keeps a cached copy of the last good download (GitHub Actions cache) and, if there is none, a fallback copy kept as an asset of this repository's `ffmpeg-cache` release. Nothing changes in the app.

## [v26.10.20.27] - 2026-10-21

- **The automix toast shows the time left**, for example "... about 12 min left", once the bar is past 5 %. It is estimated from the automixer's own progress only (not the stems export, not the ssh upload or download) and appears after the first few progress updates. The estimate is rough: the automixer's bar moves in jumps.

## [v26.10.20.26] - 2026-10-21

- **Music ducking, second style: "Duck under speech".** The command Track > Auto > "Duck music under speech" now asks for a Style: "Fade in the gaps" (as before) or "Duck under speech" (continuous music that dips while someone speaks). The new style follows the automixer's sidechain law (speech loudness measured over 0.1 s, music lowered by the overshoot over a threshold, default -30 dB at ratio 8) with a short attack and release so it does not pump, measured in the background from the speech as heard on the timeline (gains and gates included, matched to the -19 LUFS speech target), and written as the same editable volume automation on every music track that ducks, in one undo step. Depth, Threshold, Attack and Release are fields in the dialog; the last style used is remembered. The automixer export and "Done in Kuulas" work as for the first style. Built by Codex and finished by Claude; never heard on real speech, so treat the defaults as a first guess and tell me how it sounds.

## [v26.10.20.25] - 2026-10-21

- **The last cut is remembered as a hidden marker.** After a cut, lift-cut or ripple delete, the splice point is remembered. If you then set only OUT (later in time) the IN marker is placed at the splice, and if you set only IN (earlier) the OUT is placed there, so the range extends from the cut you just made. A guessed mark is drawn dashed and lighter; setting both marks yourself overrides it, and Shift+Alt+I (clear marks) forgets it. Undo does not restore it.
- **Double-click on a clip's volume line adds a point** at that spot (on the line's current value); double-click on a point removes it. One undo step. Double-click elsewhere (rename, gate, placeholders) is unchanged. Not seen in a window yet.

## [v26.10.20.24] - 2026-10-21

- **Ready for the automixer's live events.** When the installed automixer supports `--events` (the podcast side is being built), Kuulas asks for it and reads the structured progress it prints: the toast then says which stage is working NOW ("track 2/4 Kari: plugin"), the bar follows the tool's own percentages, and the levels it reports (music bed, speaker balance, mastering) go into log.txt. Event lines never show up as text. With an automixer that does not have the flag nothing changes.
- **Recorder start waits up to 30 s** (it failed the dmg's own check at 10 s on a first start from a freshly mounted image).

## [v26.10.20.23] - 2026-10-21

- **A clipboard clip now mixes INTO the playback instead of taking it over.** While the timeline plays, Play on a clipboard entry adds it as an extra voice: the timeline keeps playing, the cursor does not move, and the entry ends by itself or with its chip's Stop (Space still stops everything). When the timeline is stopped it plays alone as before. It also starts much sooner: in a long project (over 2 minutes) the first preview no longer waits for the level of the whole project to be measured (it uses the default level once, and measures in the background for the next click).
- **The playback cursor no longer jumps back a few pixels.** Two causes: the cursor snapped back when a corrected position arrived slightly behind, and the engine dated the position reports with the time Python happened to run the audio callback. Now a correction slows the cursor briefly (never back, never frozen), and reports use the audio device's own time. Please check by ear and by eye.

## [v26.10.20.22] - 2026-10-21

- **The in/out band and bars are drawn only on the lanes the next cut will touch.** With all tracks in scope nothing changes (the band runs through every lane); after you pick one or more track headers (or press E) the band and the I/O lines appear only on those lanes, so it is clear at a glance what X, mute and delete will act on. The flags in the ruler stay.

## [v26.10.20.21] - 2026-10-21

- **Clicking a clip or a lane no longer narrows X, mute and delete to that one track.** The click makes the track current (inspector, split, paste) as before, but cut, copy, mute range and delete keep acting on all tracks; only a click on a track header (or Cmd+click) selects tracks for them, and Esc or E brings back all tracks. This had changed in v26.10.20.5.

## [v26.10.20.20] - 2026-10-21

- **How much may the automixer adjust the levels:** a new choice in the automix dialog, Speech group: Automatic (up to 6 dB, the default when you have not touched the levels), Fine-tune (up to 2.5 dB, the default when you have adjusted speech track gains or clip gains by hand) and Keep my levels (0 dB). It is sent as `--balance-speakers-max-db` only when it differs from the automixer's own value and only if the installed automixer supports the flag (the dialog says so otherwise). The choice belongs to the project and the run, it is never saved as a global default; log.txt says which value was used and why. Built by Codex; the automixer side is podcast PR #66.

## [v26.10.20.19] - 2026-10-21

- **Duck under speech (music).** Each music track has a "Duck under speech" choice (Inspector; on by default for music, never shown for speech tracks). Track > Auto > "Duck music under speech" measures when anyone speaks and writes the ducking as ordinary, editable volume automation on every music track that has it on (one undo step; drag the points afterwards). The automixer export carries that automation in the music stems and the automix dialog shows "Done in Kuulas" on the Music ducking option, so the export tells the automixer not to duck a second time (`--no-music-duck`); with no ducking written, the automixer keeps its own. Built by Codex; not tried in a window or on real speech. The design and the path to clip-level ducking later are in docs/design/DUCKING.md.

## [v26.10.20.18] - 2026-10-21

- **Run the automixer on another Mac.** Settings > Automixer > "Run on another Mac": the host (ssh alias or user@host), the automixer folder and a work folder on that Mac. Kuulas exports the stems, copies them over (rsync), runs the automixer there over ssh, shows its progress as usual (with upload and download steps) and copies the finished mix and flags file back; the remote work folder is removed afterwards, also when you cancel (Cancel stops the remote process too) or the connection drops. "Test connection" checks key login (never a password prompt), the folder, the automixer command, rsync, free disk space and which options that Mac's automixer supports. The plug-in list comes from that Mac. Needs an ssh key set up and the work folder name without spaces. Tried only against stand-ins, not against a real second Mac.
- **Show log while the automixer runs.** The running toast has a "Show log" button (next to Cancel) that opens an "Automixer log" window with everything the tool has printed so far, live (updates every second, scrolls down unless you scroll up, Copy, Esc closes); File > "Show automixer log..." opens it too, also after the run until the next one starts.
- **Tests that used the wrong clock fixed** (an export-name test failed between 00 and 03 Helsinki time).

## [v26.10.20.17] - 2026-10-21

- **Paste overwrites by default again.** Cmd+V pasted by inserting and pushed the later clips back; the change that made paste overwrite (Alt+Cmd+V inserts; with In/Out marked the paste is fitted to the range) had been left out of the release that announced it. Now in.
- **The automix progress says what is working now.** The automixer prints a stage name when the stage has finished, so "debleed" stayed on screen for minutes while the slow plug-in stage was running. The line now reads, for example, "track 1/4 Olli: debleed skipped (2/9), now plugin", and a stage that is switched off says "skipped".

## [v26.10.20.16] - 2026-10-21

- **The Loop button shows clearly when it is on:** accent fill and outline instead of the faint grey every toggle had.

## [v26.10.20.15] - 2026-10-21

- **The bus gain reaches the automixer too.** The stems now carry the gain of the track's bus as well as the track's own gain and the clip gains, so the balance you set by ear with tracks and buses together is what the automixer starts from. Pan, mute and ducking are still left out.

## [v26.10.20.14] - 2026-10-20

- **The automixer starts from the balance you set.** The track gain of every track (speech tracks as well as music) is now in the stems the automixer gets, together with the clip gains that were already there. The automixer does not equalise the speakers against each other, so a microphone you pulled down by hand in Kuulas stays pulled down in the automix. Bus gain, pan and ducking are still left out. (For an even starting point use Match loudness on the speech tracks first.)

## [v26.10.20.13] - 2026-10-20

- **Level blocks:** Track > Auto > "Level blocks..." measures the speech of each microphone the way the automixer does (stretches whose level is off, with the gain each would get), lists them per speaker with ticks, and applies them as clip gains in one undo step: the clips are split in the pauses between blocks and the gain is added to the pieces (20 ms fades at the new cuts), so you can see and change what the automixer would do. Loud spots stay as they are (optional markers). Running it again after applying changes nothing. The project remembers it, and the automix dialog then shows "Done in Kuulas" on the Block levelling option and the export sends `--no-block-level`. Not tried on real speech yet.
- **Cmd+drag (Ctrl on Windows/Linux) on a clip edge trims only that clip:** shortening leaves a gap and the neighbour is untouched; lengthening stops at the neighbour. The hint line and the ghost show it; Cmd+press on an edge no longer changes the selection.

## [v26.10.20.12] - 2026-10-20

- **Roles for buses.** A bus can be Speech or Music (right-click the bus header > Role, or Track > Bus); setting it gives every track on the bus that role in one undo step, and a track moved onto the bus follows it. A track's role is now a dropdown whose top choice is "Match bus role"; choosing Speech or Music is an override. A track that differs from its bus shows a "!" badge (click to match), and the bus shows "Music *" with a Reapply button when its tracks do not all match. Nothing changes in old projects; the export reads the tracks' roles as before.

## [v26.10.20.11] - 2026-10-20

- **The automix progress line says which step it is at**, for example "3/4 track 2/3 Kari: debleed (2/9)": 1 stems (Kuulas), 2 analysis, 3 the tracks (track i of n and the stage of nine), 4 mastering. The tool does not number its steps; Kuulas does, from the stage words it prints.

## [v26.10.20.10] - 2026-10-20

- **Music track gain now reaches the automixer.** The stems for the automixer used to leave out the track gain, so a contrast set by hand between an effects track and a music track (track gain) was lost in the export. The music tracks' gain is now in their stems; the automixer keeps the balance between music tracks, so the contrast stays. Speech tracks are unchanged (the automixer levels speech itself), and so are bus gain and ducking.

## [v26.10.20.9] - 2026-10-20

- **Progress shows when a stage is switched off.** The automixer reports "Olli: debleed" and "Olli: duck" for every track even when de-bleed or microphone ducking is switched off (nothing is done then). The progress line now says "(skipped: switched off)" for those, so it no longer looks like the stage ran.

## [v26.10.20.8] - 2026-10-20

- **Music level default corrected to +1 dB.** The automixer's real rule puts the loudest 3 seconds of the music 1 dB *above* the speech (not 1 dB below, as Kuulas assumed). The automix dialog now shows +1 as the default for "Music level against the speech (dB), negative is quieter" and sends `--bed-under-speech-db` only when you change it. The podcast repo has the flag in PR #64 (not merged yet): until it is merged and installed, the field has no effect, and the dialog says so.

## [v26.10.20.7] - 2026-10-20

- **Project folders stay small:** automatic backups are now compressed (about 10x smaller; a 112 MB history backs up as roughly 11 MB) and capped at 300 MB in total (the newest 2 and the newest of each of the last 3 days always stay; setting `backup_budget_mb` in the user settings file, 0 = no cap); old uncompressed backups are compressed when a project is opened for writing, each one checked before the plain copy is removed. A backup is skipped when nothing changed or the disk is nearly full. Statistics > Size shows media, history, backups, caches and recordings separately. New `kuulas restore-backup <folder> <backup>` restores from a backup (plain or compressed) after checking it, with a safety copy of the current file.
- **Set the music level by measurement:** Track > Auto > "Set music level...". Kuulas measures the speech (where someone speaks) and the loudest 3 seconds of the music, and sets the music tracks' level a chosen distance under the speech (default -10 dB; the numbers are shown before you apply, one undo step, repeatable). The music tracks keep their balance to each other. The project remembers that the music level was set, for a later export.
- **Automix dialog: music level under speech (dB)** in the Music group (default -1, the automixer's own rule). It is sent only when you change it and only when the installed automixer supports `--bed-under-speech-db`; otherwise the dialog says so and the music stays at its default level. The request to add the flag to the automixer is in docs/PODCAST-MAGIC.md.
- **Automix dialog knows what you did in Kuulas:** if you set the music level with "Set music level...", the Music field is pre-filled with that offset and marked "Done in Kuulas" (Reset puts back the automixer's own -1). A different saved value is kept and the dialog offers the Kuulas one; if the project has changed since, it offers to set the level again. It applies only when the installed automixer supports the flag, is not saved into your automix settings, and is noted in `log.txt`.

## [v26.10.20.6] - 2026-10-20

- **Automixer log kept:** every automix run now writes `<mix> log.txt` beside the mix (version, time, project, the full command and the automixer's output, so lines like "beds: loudest -xx LUFS, speech -yy -> beds +z dB" can be read afterwards); a failed run writes `... FAILED log.txt`. The finished notice has a "Show log" button and shows the beds/mastered lines.
- **A crashed analysis process no longer runs inside the app.** When the separate analysis process died (for instance killed by macOS for memory), the whole analysis was run in the app itself with no memory limit, which could bring back the memory blow-up. Now a crash is an error with back-off (exit code and signal named, a memory kill is flagged in the log); the in-app run is only used when the process cannot be started at all, one at a time, and refused when the app already uses more than 3 GB.

## [v26.10.20.5] - 2026-10-20

- **Memory stays small on long projects.** A 5-track, 90-minute project now needs about 1.1 GB in the editor and under 0.6 GB in the analysis process, however long it is (measured with synthetic projects; before, a long project could take 2-3 GB per process and swap the Mac to death). Playback, peaks, loudness, Auto-Silence and export read the audio in blocks and no longer keep a copy; analysis stops cleanly above a memory ceiling; canvases are size-capped. A mastered export is refused before it starts when it would need more than half the memory (about 55 minutes of stereo on a 24 GB Mac); the automixer itself still loads whole stems (its own code, see ROADMAP).
- **Paste overwrites by default** (Cmd+V): the pasted clip replaces what is under it and nothing downstream moves; Alt+Cmd+V inserts (moves later material along). With In and Out marked, the paste starts at In and is trimmed at Out.
- **Clipboard:** the Play button on a clip turns into a Stop button and a thin progress bar runs along the chip while it plays; the chip buttons are square; fixes a bug where a clip sometimes did not start playing.
- **Track highlight and selection follow the click** (clicking a clip or a track header selects that track; nothing is dimmed when nothing is selected).
- **Alt+1 to Alt+5** switch the side-panel tabs (Inspector, Candidates, Clipboard, Markers, History); View > Side panel.
- **Esc closes the topmost dialog and Enter accepts it** (Cmd+Enter from anywhere in it; in confirmations Enter is the safe choice). Esc/Enter chips show on the buttons.
- **Exports are named after the project**, not "Pääeditio": `05 diet woke litteroitu automixer 2026-10-20 15-33-43.wav`; the edit name is added only when it is not the main edit. Your own saved name templates are left as they are.
- **Automix dialog:** the option groups are clear collapsible cards (chevron, "N changed" badge, Expand all / Collapse all); the plug-in fields suggest installed plug-ins by fuzzy name (type "dxrev"; placeholder "Accentize dxRevive"); the block-levelling hint no longer says it is for Hindenburg only.
- **Dragging a group** outlines every member and the group as a whole.
- **One button style everywhere** (rulebook in docs/design/BUTTONS.md; a test stops new odd buttons) and **one form layout** (labels, fields, help text and footers line up in every dialog and panel; docs/design/FORMS.md).

## [v26.10.20.4] - 2026-10-20

- **Fixes the pile-up of background processes (v26.10.20.2):** the separate analysis processes were started for every loudness request, never finished under load and survived a restart, so dozens piled up and the Mac ran out of memory. Now at most one runs at a time, a newer request replaces the older one, each has a time limit, they exit by themselves when the app is gone, and the leftovers of the previous version are cleaned up when this one starts. The log lists child processes at start and exit.
- **The cursor no longer jumps back when you stop** (most noticeable when listening sped up), and while playing sped up with the pitch kept the cursor no longer runs 10-20 ms ahead of the sound.
- **Cmd+V pastes onto the selected track** (the topmost selected track, else the focused one; a multi-track copy keeps its layout below it). The paste target selector has a new default, "Selected track (else source)".
- **Music tracks are not transcribed:** recordings used only on music tracks are skipped by every transcribe command and the transcript panel says so ("Transcribe anyway" is there, local only). Nothing already transcribed is touched, and no music audio goes to Colab.

## [v26.10.20.3] - 2026-10-20

- **Your settings are remembered.** Preferences such as the fast-listening speed (1.75 stays 1.75), theme, drag mode and the panel choices were forgotten at every start; they are now saved in the config folder (`ui-prefs.json`). A few dialogs and the keymap overrides still use the old per-window storage.
- **Quick mute: press H** to mute a short stretch centred on the cursor (default 0.5 s, 0.25 s each side; Preferences > Quick mute length). Works while playing, honours the track scope, one undo step. Clip > Quick mute.
- **Automixer: every setting in the dialog.** Track > Auto > Automix now has a Processing section: Minimal, Speech, De-bleed and rider, Microphone ducking, Music, Plug-ins and per-track settings, with the tool's defaults shown. Only changed values are sent. "Other arguments" stays for anything else.
- **Start screen: Cmd+1 … Cmd+9 open the 1st … 9th recent project**, and the cards show the key.

## [v26.10.20.2] - 2026-10-20

- **Playback stutter fixes.** Background work no longer competes with playback: while audio plays, analysis, imports, waveform and loudness-curve work and exports pause ("Paused while playing" in the job list) and continue when you stop. Auto-Silence, automix and loudness analysis now run in a separate low-priority process, so they cannot take the audio thread's turn.
- **Cursor and sound stay together.** The cursor is now drawn smoothly from the sound's own timing instead of being polled, so it no longer trails. **Space stops the sound at once** (nothing already queued is heard) and the cursor rests where the sound stopped. Clicking far away while playing no longer plays the old place for a moment (about 0.1 s of silence instead).
- Smaller audio buffer (about 35 ms on the internal speakers); it grows by itself if the machine cannot keep up.
- **Help > Record a performance report…** samples the app for 10, 30 or 60 s and saves a text report (no project or file names) to ~/Library/Logs/Kuulas; Help > Log level sets how much the log says. Send the report if playback is slow.
- Block buttons (Undo, Redo, Restore and so on) are square.

## [v26.10.20.1] - 2026-10-20

- **Auto-Silence is adjustable:** Track > Auto > "Auto-Silence options…". Sensitivity (3 to 20 dB above the noise floor, default 12; lower is gentler), the dominance between mics, shortest pause to close, how long it stays open before and after speech, and a method choice: "Threshold over the noise" (as before) or "Compensated for bleed" (for mics that all hear everyone: it learns how much each mic normally leaks from the others from the stretches you muted by hand at the start, so it needs some hand mutes). **Preview** shows per track how many seconds would close; Apply is one undo step; the options are remembered per project and Alt+Mod+P uses them. The defaults give exactly the old result.
- **Track > Auto > "Open all gates on this track"** clears Auto-Silence's closed stretches on the focused track (one undo step).
- Auto-Silence stretches are drawn with the same hatching as muted clips; the "Mic closed" text is gone (hover explains it).
- The language is looked up lazily (no macOS subprocess at start-up). Hardening: take-plan files are size-limited, project paths from the app bridge are validated, a path starting with a hyphen cannot become a command option.
- Tools for the owner (not in the app): `scripts/spikes/wp85_sweep.py` finds the best Auto-Silence settings against your own hand mutes, `wp85_compare.py` compares Auto-Silence with colab-transcribe's mutes, `wp85_learn_silence.py` measures silencelearn; all read-only.
- Stems export writes `muted_frames` and `gate_frames` per track into `tracks.json` (optional, for the automixer work).

## [v26.10.19.29] - 2026-10-19

- **Fixes the app not starting (v26.10.19.28):** a crash at start-up ("cannot import name HOST") when the app is opened from Finder, caused by the new language setting being read too early. The build's self-test now runs without locale variables, like Finder does, so this is caught before a release.

## [v26.10.19.28] - 2026-10-19

- **Sync never moves anything; groups do.** Dragging a clip no longer drags its sync partners along: sync only lets you see drift and put a clip back (R). Clips move, trim, delete and mute together only when you have grouped them (Clip > Group clips, now Cmd+G; Shift+Cmd+G ungroups).
- **Which tracks a range edit touches:** the old "group editing" switch (E) is replaced by a visible scope. I/O marks and the keyboard act on ALL tracks; painting a range with the mouse in one lane acts on that lane only; clicking track headers (Cmd+click adds, Esc clears) limits cut, copy, lift-cut, close gap and delete to those tracks. **E** toggles "all tracks / selected tracks only" (also in the Edit menu and by clicking the chip in the status bar). Tracks that will not be touched are dimmed, and the status bar says what the next edit touches. It returns to "all tracks" when a project opens.
- **Dragging a clip's edge now overwrites its neighbours** instead of stopping at the first one (a short muted piece in between no longer blocks it); the preview shows what is trimmed or removed. Hold Alt to stop at the neighbour. Undo is one step; media files are never touched.
- **Slow listening:** hold Shift+J (backward) or Shift+L (forward) to play at half speed (0.25x, 0.5x or 0.75x, Playback > Slow listening) only while the key is down. The fast-listening speed nudges moved to `,` (slower) and Alt+`.` (faster).
- **Export:** the options dialog now lets you export the whole mix, the in/out range or chosen tracks, pick MP3 bitrate, WAV/FLAC depth and a loudness target, and says which tracks are silent because of mute or solo. Cmd+E repeats the last scope; File > Export in/out range.
- **Automixer dialog** redesigned: Mix, Output and a collapsed Advanced section, with defaults shown.
- **Timestamps:** type digits like Final Cut (110 is 1:10, 10000 is 1:00:00); **View > Language** switches Finnish and English.
- **Mac commands:** Cmd+N, Cmd+O, Cmd+W (Close project; refuses while recording), Cmd+, (Preferences), File > Open Recent, Cmd+M.
- **Clipboard preview** is never louder than the project (attenuation only, with a safety limiter; View > "Limit the clipboard preview to the project's level").
- **Security:** the local server refuses requests with a foreign Host or Origin header.
- The app icon's mark is larger. The menu opens submenus faster on hover (90 ms).

## [v26.10.19.27] - 2026-10-19

- **Start page:** each recent project is a card with when it was last opened, its tracks, length and size on disk, a marker if its folder is missing, arrow-key navigation, and Open/New in the app's button style.
- **Side panel buttons** are blocks like Play and Record (icon above the label), in one bar at the top of each panel; the duplicated panel title is gone.
- **The speed slider** no longer runs into the track headers.

## [v26.10.19.26] - 2026-10-19

- **The menu bar is shorter:** File, Edit, Clip, Track, Text, Playback, View, Help. Edit is back to the everyday things (undo, clipboard, select, find) with "Sync back" next to Undo; clip editing (split, merge, trim, group, mute, fade, level, sync) is in the new Clip menu; transcribing, the transcript and narration commands and cut candidates are in the new Text menu (Text > Transcribe). Rename is in Track and "Jump to typed time" in Playback. The recording settings are a submenu of Playback.
- **Colab progress is readable:** terminal colour codes no longer show up as boxes in the notice.
- A fresh recording can be given its place on the timeline later: the take file now has room for its position and track (groundwork for restoring a take).

## [v26.10.19.25] - 2026-10-19

- **Recording several channels at once:** the record view lists every input channel of the device; tick the ones you want, give each its own track (or a new one), and each gets its own meter. All takes land at the play cursor in one undo step. If one channel's file fails, the others keep recording and what the failed one had is kept.
- **The recorder no longer lingers:** it exits by itself after 60 s when nothing is recording and no editor is connected (never while a take or listening is on). A newer editor replaces an older idle recorder automatically; an older recorder that is recording is left alone and pre-roll waits.
- **Transcription works in the installed app:** it failed with "Litterointi keskeytyi" because the background worker could not start inside the app. The app's self-test now starts a worker, so a broken build is caught. Programs such as `uvx` and `colab` are found in the usual places even when the app is started from Finder.
- **Colab asks you to sign in to Google first:** Edit > Transcribe > "Sign in to Google for Colab…" opens the Google page, takes the code you copy back, and the transcription only starts after that.
- **Transcript panel:** one row per recording that has no transcript, each with "on this computer" and "on Colab" buttons (and "all N files"); the offer no longer covers the clock and start/end/length; the speaker's colour bar sits at the start of the words.
- **Menus:** the bar is now File, Edit, Track, Playback, View, Help. Playback holds Go to and Markers; Edit holds Transcribe, Transcript and narration, and Cut candidates. Submenus open when you hover over them.
- **Look:** the side panel's tab names are readable, buttons share one outlined style with icons, the inspector's fields line up.
- Take file names and the Recordings list (recover a take after undo) are designed but not built yet.

## [v26.10.19.24] - 2026-10-19

- **Recording pre-roll (default 60 s):** with the record view open, the recorder listens and keeps the last 60 seconds (setting: off / 10 / 30 / 60 / 120 s) in memory only; nothing is written until you press Record, and then the take starts that many seconds earlier. The take lands so the pre-roll ends where you pressed Record. The microphone is released by itself two minutes after the editor stops asking.
- **Transcription runs as a background job:** local and Colab transcriptions continue when you close the window; finished transcripts are added to the project automatically with a notice (one undo step per recording). Interrupted jobs are listed and can be restarted (Transcribe > Restart interrupted transcriptions).
- **Locate media… and Send a copy… (File menu):** point at a folder and missing media is relinked by content; "Send a copy" makes a copy of the project without media, with only the used parts (plus 2 s each side), or with everything.
- **Re-syncing asks first:** re-sync, re-sync all, re-sync to the end and send home show what will move before doing it (setting View > "Confirm before re-syncing"). The sync commands sit next to Undo in the Edit menu.
- **Cleaner window:** the duplicate macOS menus are gone (the app menu, Edit and View remain); the Undo, Redo, Import and Export buttons are gone from the top bar (Undo and Redo are at the top of the History panel); the transcript text lines up with the start of the tracks; the clock and start, end and length sit beside the transcript; a Record button sits next to Play. Note: Cmd+M (minimise) is gone with the Window menu.
- **Rule 17: recorded material is never lost** (written down in the plan; the Recordings list that makes every take recoverable is still to be built).

## [v26.10.19.23] - 2026-10-19

- **Next and previous drifting clip (Markers tab) are F7 and Shift+F7**, not N: N sits between B (split) and M
  (mute) and stays free. (Sync keys may be a little less handy than the everyday ones.)

## [v26.10.19.22] - 2026-10-19

- **Recording a single track (first version):** Transport > Record… opens the record view: choose the input and
  channel, the track to record onto (or a new one), watch the level meter (peak hold, clip light), the time and the
  disk time left, and press Record. **Stopping is two steps by default:** the first Space or click asks "Stop
  recording? Press again" (about 4 seconds; if you do nothing it keeps recording), the second stops. Settings
  (Transport > "Stopping a recording"): one click, or hold 2 seconds. Esc, hiding the view and closing the window do
  not stop a take (a red "Recording" chip brings the view back); the take is written by the separate recorder
  program, so quitting or crashing the editor does not stop it, and reopening the editor reconnects. When you stop,
  the take lands on the track as a clip at the play cursor in one undo step; the files are inside the project in
  `recordings/`. A take that was never imported (a crash) is offered when the project opens, never imported by
  itself. Playback is stopped while recording (use your interface's direct monitoring). A lost microphone, a low
  disk and a dead recorder all keep what was recorded and tell you. **Not tried with a real microphone yet and
  not in the .dmg app:** try it from Terminal with `uv run kuulas open <project>` and allow the microphone for
  Terminal; the checklist is in `docs/RECORDER.md` and `docs/TESTERS.md`. Not built: a level meter before you press
  Record, take markers, several channels (WP12b), pre-roll (WP12c).

## [v26.10.19.21] - 2026-10-19

- **Fixes from your testing:** a file dragged in from Finder now lands where you dropped it, not at the play cursor
  (desktop window); Alt+X (lift-cut) now really deletes the stretch, leaving the gap, instead of muting it (the
  copy still goes to the clipboard; Undo brings it back); Mod+Up and Mod+Down now move the selected clips to the
  track above or below (they did nothing before); pressing Alt+arrow very many times no longer makes the cursor
  jerk backwards (answers to older moves could arrive late and pull it back).
- **Light theme is a mid grey with more contrast:** panels and lanes are soft grey instead of white, text, borders,
  ruler, playhead, selection and waveforms read more clearly; the numbers are pinned by a test. Dark theme
  unchanged. Not seen in every state (transcript highlight, muted and clipping) yet.
- **No default key on the bracket keys or `/`** (your Finnish keyboard): previous and next view are only
  Alt+Cmd+Shift+arrows; next and previous cut candidate are Alt+Down and Alt+Up; next and previous drifting clip
  (Markers tab) are N and Shift+N; Help search is Shift+Cmd+K (Cmd+K is the palette); faster and slower playback
  are Shift+L and Shift+J (the comma stays for slower). Your own key overrides still work.
- **Colab transcription asks for the word-start correction** (`--align`, a setting, on by default); the result
  says whether it ran. The command now works from the podcast repo's main branch without naming a branch.

## [v26.10.19.20] - 2026-10-19

- **The recorder (part one of recording, no screen yet):** `kuulas-recorder` is a separate small program that
  records from a microphone and cannot be taken down by the editor. It writes each channel as a plain 24-bit WAV
  that is a valid, openable file at every moment (its size is updated every second and synced to the disk), keeps
  a journal of everything that happens, restarts itself after a crash into a new file and logs the gap, keeps
  recording if the editor closes, handles an unplugged microphone and a filling disk without losing what was
  recorded, and keeps the machine awake. Tested with a simulated microphone, including killing it mid-take; **not
  yet tried with a real microphone** (the Mac it was built on has none). The record button and view come next.
  Also small tested pieces for it: remaining recording time on the disk, names for takes, the 2-second hold to
  stop, level meters with peak hold.

## [v26.10.19.19] - 2026-10-19

- **Colab transcription follows the podcast session's answer** (the tool's plain-audio mode is still to be built on
  their side): Cancel now asks the tool to stop its Colab session first (SIGINT, up to 30 seconds), then terminates
  it, so a cancelled run does not leave a Colab machine running; the result's `timing` accepts any aligner version
  (`ctc-v1`, `ctc-v2`, …) and an optional count of words the aligner could not place; Google Drive is not mentioned
  or used (the mode sends the audio directly), so the "no Drive" setting is now an extra flag only older versions of
  the tool need and is off by default. The upload notice says the audio goes to a Google Colab machine directly.

## [v26.10.19.18] - 2026-10-19

- **Transcribe on Colab from kuulas (the kuulas side):** Track > Transcribe is now a submenu: "…on this computer",
  "…on Colab (audio is uploaded to Google)…" and the Colab settings. The Colab job runs `colab-transcribe` in a
  plain-audio mode (no `.nhsx`): progress and Cancel in the notice area, the words are stored with one undo step
  per recording and the recording is marked with how its times were made (`timing`: raw Whisper or corrected).
  The first Colab use per session shows a notice that the audio leaves the computer (you can tick "do not ask
  again"); Drive is skipped by default. **It cannot work yet:** the podcast side of that plain-audio mode
  (`--audio … --json … --progress`) does not exist; kuulas was built and tested against a fake tool, and the
  request is with the podcast session. Not seen on screen. Local transcription clears the `timing` marker.

## [v26.10.19.17] - 2026-10-19

- **The big clock is a control:** a single click copies the shown time to the system clipboard ("Copied 0:08,938");
  a double click (or Enter on the focused clock, or Spot on Cmd+J) turns it into a field: type a time and press
  Enter to jump, Esc to cancel. A number with a plus or minus is relative to where you are, like in Final Cut:
  `+100` jumps 100 seconds forward, `-30` thirty back, `+1:30` ninety forward; `ms` works as a suffix. The plus
  and minus you type do not zoom. The same typing sets the in and out marks in the Alku / Loppu / Pituus rows
  (a relative value moves the mark); in those rows a click still jumps to the mark and Alt+click copies the time.
  "Copy the time" is also in the Edit menu. **Spot (Cmd+J) had no handler before and now works.** Not seen on
  screen yet. Not done: the `f` (frames) suffix, since the project is audio at 48000 Hz.

## [v26.10.19.16] - 2026-10-19

- **Help search:** the first item of the Help menu is a text field (also on Cmd+/): type what you want to do and
  it lists the matching commands with where they are in the menus, their key and a line of explanation, then
  matching help topics. Up and Down choose, Enter runs the command, Alt+Enter opens its menu and highlights the
  item so you learn where it lives, Esc closes. It finds commands by their English or Finnish name, by what they
  do and by synonyms ("remove" finds Delete, "volume" finds Gain), and shows why a command is greyed out. The
  command palette now uses the same search. In the desktop window the native Help menu has "Search commands…",
  which opens the same search over the window. Seen working in a browser; not in the real desktop window yet.

## [v26.10.19.15] - 2026-10-19

- **The sync anchor is visible and choosable.** The anchor (the recording the others are kept in sync with) wears
  a small "anchor" tag on its clips' label strip, and hovering a drifting or free clip says "relative to
  <track>". **Shift+Y** (Sync menu: "Make this the sync anchor") makes the selected clip's recording the anchor.
  Nothing moves: what was in sync stays in sync, and Resync from then on goes relative to the new anchor.
  **Y** (Mark in sync, now wired; it needs two or more clips selected) makes the first selected clip the anchor.
- **"Sync selected clips to the anchor"** (R, Sync menu, palette) says what it did: "Synced 2 clips to Zoom. Time
  only, tracks unchanged.", "Nothing to do, already in sync", "Selection contains the anchor, nothing to move" or
  "The selection is not in a sync group". It already worked on a single clip that is not the anchor; the anchor
  itself is never moved. A resync that moves nothing makes no undo step.
- **Resync fixes time, never the track.** A clip dragged to another track remembers where it came from (the
  inspector and the hover say "moved from Anna"); **Shift+U** (Sync menu: "Put back on its original track") sends
  it back at the same time position.
- A clip moved onto the track of its own partner (or the anchor) is still a partner and no longer breaks group
  editing or drift (before, same-track clips were never partners).
- Not seen on screen yet. Sync points 1 and 2 (Alt+Mod+1/2) are still not wired.

## [v26.10.19.14] - 2026-10-19

- **Fixed: File > New project said "A project name cannot be empty" for any name.** On the Mac the save dialog
  hands back one path, which kuulas read as a list of letters (so the name came out empty). The same fault
  hit every other save dialog (exports). New project and Save as now take the name you typed.

## [v26.10.19.13] - 2026-10-19

- **The menus are reorganised** (your notes, WP74). **File:** New project…, Open project…, Import…; Save and
  Save a named version; Export mix (no automixer) on Cmd+E, Export mix (options)… on Shift+Cmd+E (the options
  window asks for the format and folder), Export mix (automixer)…, Export all tracks on Alt+Cmd+E and Export all
  tracks (options)…; Export transcripts as a submenu (subtitles, transcript text, chapters, regions, narration
  script); Statistics…. Holding Shift or Alt on an export item swaps it for its sibling. The per-format export
  commands left the menus (they are in the command palette). **Edit:** grouped into submenus (Delete and cut,
  Paste variants, Clipboard, Trim nudge and move, Split and merge, Groups, Select). **Track:** "Automix" is now
  "Duck the microphones (automation)" with an explanation, in a new Auto submenu with Auto-Silence. **View:**
  submenus Zoom and fit, Buses, Mouse and trackpad; no duplicate Loop. **Transport:** "Jump back and play" and a
  Fast playback submenu. **Go:** each Tab stop once; "Select the track above/below". **Markers:** Clear in and
  out points is Shift+Alt+I. **Cut candidates:** the menu shows Alt+Down/Up, which work on a Finnish keyboard
  (the bracket keys still work). Not seen on screen yet.
- **Auto-Silence, Duck the microphones and Transcribe the track now work from the menu and their keys** (they
  were greyed out and did nothing in the editor window before). Transcribe the track transcribes the focused
  track's recordings, or all speech tracks when none is focused.
- **Finnish terms:** väylä is a bus, ryhmä is a group, leike is a clip everywhere (about 60 strings changed);
  the table is in `docs/GLOSSARY.md` and a test keeps the old words out.

## [v26.10.19.12] - 2026-10-19

- **Tab also stops at markers and regions** (in every Tab scope: words, clip borders, sounds); a region gives its
  start and its end. Not tried on screen yet.
- Merged the other session's work (edit groups and free/drift sync states) with this session's packaging,
  statistics, scroll and automixer changes.

## [v26.10.19.11] - 2026-10-19

- **Edit groups and sync states on the screen (WP19a, R51):** Mod+G switches group editing off and on (the
  "Group editing off" chip stays visible while it is off). Select a clip and its partners, the clips of its sync
  group that play the same stretch of the recording, get a dashed outline: that is what a move will take along.
  Alt+Cmd (Alt+Ctrl) drag moves a clip alone; when it ends up out of sync, a message asks "Keep this clip free from
  sync?" with "Free it" (nothing changes unless you answer). **U** frees the selected clips from sync, or links them
  again: a free clip wears a grey unlinked icon and its offset ("+300 ms · free"), and is nobody's partner. A clip
  that drifted out of sync wears a red badge with its offset. The Markers tab lists the drifting clips, with the
  cause when you rest the pointer on one (read from the history, for example "since: cut, group editing off");
  `]` and `[` step through the list while that tab has the keyboard (the candidates keep `]` and `[` everywhere else),
  and "Resync all" and "Free all" are buttons there and in the Sync menu and the command palette. R, Alt+Mod+R and
  Shift+Alt+Mod+R (resync from the play cursor on) now work and say "Resynced 14 clips · skipped 2 free".
  Alt+Mod+X closes a gap on every track of the sync group. Not tried on screen yet: how the badges and the dashed
  outline look and fit in narrow clips, the message after an Alt+Cmd drag, and the Markers tab list.

## [v26.10.19.10] - 2026-10-19

- **Edits that move time keep the sync group together (engine; the screen comes next):** one rule now decides what
  an edit touches. Cutting and closing a gap, ripple delete, ripple trim, nudging and moving clips, and deleting
  words from the transcript take the whole sync group along (every track of it, or each clip's partners from the
  same stretch of the recording). Gain, pan, mute and Backspace-delete use exactly what you selected. With group
  editing off, only the focused track is edited. Music and other tracks outside the group are left alone when the
  edit started on a grouped track.
- **Free or drifting, never guessed:** a clip can be declared free from sync (pieces you split from it stay free; it
  is nobody's partner). A clip that sits away from where its sync group puts it, and was not declared free, is
  "drifting", with its offset and the edit that caused it read from the history. Nothing resyncs by itself. Resync
  from the playhead skips free clips and says "Resynced 14 clips · skipped 2 free". New: a list of drifting clips.
  The buttons, keys (Mod+G, U, `]` `[`) and badges follow in the next version; not tried on screen yet.

## [v26.10.19.9] - 2026-10-19

- **A downloadable Mac app for testers (unsigned):** `scripts/build_dmg.sh` builds `Kuulas <version>.dmg`
  (about 165 MB): drag Kuulas to Applications, open it once with right-click, Open (it is not signed), and
  double-click `.kuulas` projects. No Python, `uv`, repo or podcast checkout is needed: kuulas, its audio
  libraries and ffmpeg are inside. Each project opened from Finder gets its own window. Read `docs/TESTERS.md`
  for the testers' steps (including where the log is). Needs Apple silicon, `uv` and a network to build. Not
  opened in Finder yet: that is for you. Note: the local `Kuulas.app` launcher from `make_app.py` and this app
  both claim `.kuulas`, so remove the launcher (`lsregister -u`, see `docs/desktop.md`) before trying the dmg.
  ffmpeg in the bundle is a GPLv3 build (separate program; notice in the docs).

## [v26.10.19.8] - 2026-10-19

- **The automixer mix is now saved next to the project** (in the folder that holds the `.kuulas` folder, never
  inside it and not in the remembered export folder, which can sit in a synced folder), named
  "<edit> automixer <time>.wav". The dialog has a "Save the mix in" field if you want another folder.
- **A local `Kuulas.app` and the `.kuulas` file type (macOS, first step):** `uv run python scripts/make_app.py`
  builds `~/Applications/Kuulas.app` and registers the type, so Finder shows a project folder as one file with the
  kuulas icon and double-click, Open with… and dropping a project on the app or the Dock icon open it. A project
  that is already open on this computer is brought forward instead of opened twice (macOS asks once for
  permission to control System Events). Not signed; it needs the repo and `uv`. Undo with the `lsregister -u`
  line in `docs/desktop.md`. Not tried in Finder yet: that is for you.

## [v26.10.19.7] - 2026-10-19

- **Two-finger scroll zooms** (your choice): on a trackpad, moving two fingers up and down now zooms the
  timeline around the pointer, side to side scrolls time, and with the shift key held up and down scrolls the
  tracks. The notched mouse wheel is unchanged, and command or control plus scroll, pinch and alt plus scroll
  work as before. Switch back to plain scrolling in View > "Two-finger scroll: zooms / scrolls". Not tried on a
  real trackpad yet: check that the zoom direction feels right and that shift plus two fingers scrolls tracks
  (some browsers swap the axis).
- **Durations per clip, track and session** (statistics, inspector, status bar): the statistics now show the
  session duration and a table with one row per track: first clip start to last clip end, content (sum of clips),
  muted (muted clips plus the stretches Auto-Silence closed) and audible (the track without its mutes); a track
  that is muted or silenced by solo is flagged. Longest, shortest and average clip are listed. The inspector has
  a labelled Length field for the selected clip, and the status bar shows the total length of the selected
  clips. Lengths use the timeline's h:mm:ss.mmm. The old "audible speech" row is gone. Not seen on screen yet.
- Mix with the automixer: the help and dialog now say that track faders and pan are not applied, any recording
  format works and the project must be 48 kHz.

## [v26.10.19.6] - 2026-10-19

- **Session statistics:** File > "Statistics…" (also in the command palette) shows how big and how worked-on a
  session is: runtime (edit length, audible speech, recordings, time cut out), counts (tracks, clips, recordings
  used and unused, markers, regions, gaps, muted clips), who talked how much (when there is a transcript), and
  the work (number of edits by kind, saved versions, exports, first and last edit, active editing time where a
  break over 10 minutes does not count) and sizes. "Copy as text" and "Save as JSON" are in the dialog, and
  `kuulas stats <project> [--json]` prints the same from the command line without opening a window. Notes: undo
  is not recorded in the history, so there is no undo count; cuts made by transcript word-cutting before this
  version have no recorded length and are counted separately; mutes are not part of "time cut out". Not seen on
  screen yet. Also: building the timeline's word list is much faster on long sessions (about 1.5 s down to about
  0.1 s on a four-hour fixture).

## [v26.10.19.5] - 2026-10-19

- **Mix with the automixer: where the temporary stems go.** By default they go to your system's temporary folder
  (whatever the OS or `$TMPDIR` says), in a private folder of their own that is removed when the mix is done,
  cancelled or failed. The dialog's new "Temporary files folder" field lets you point them at another disk
  (for example an external drive) to save space on the main one; empty means the system folder.
- The automixer run now leaves nothing behind in the export folder (its empty "flags" file is removed; a flags
  file with notes in it is kept beside the mix) and no longer prints a confusing virtual-environment warning.
  First checked against the real automixer (a short test project, mix, progress bar and Cancel all worked).
## [v26.10.19.4] - 2026-10-19

- **Words inside the clips on the timeline** (as in Hindenburg): zoom in until a word is wide enough to read and
  each speech clip shows its words in a thin row under its label, each at its own place. The word under the
  play cursor is brighter and words you selected in the transcript are marked. Turn it off in View > "Words in
  clips" (the View menu now shows a check mark for switches like this). Not seen on screen yet: look at the row
  height, the contrast of the text over the clip and the zoom level where it appears (about 28 px per word).

## [v26.10.19.3] - 2026-10-19

- **Selecting words in the transcript also marks them on the timeline:** the selected words become the in and out
  marks, so you see where the edit would land in the waveform and can drag the marks to fine-tune it before you
  cut. (The transcript pop-up still acts on the words; to cut your fine-tuned range press X on the timeline.)
  Not tried on screen yet.
- Behind the scenes, small tested building blocks for coming features (series templates, chapter lists, filler
  words, safe file names, loudness number formats): nothing to see yet.

## [v26.10.19.2] - 2026-10-19

- **Levels before you export:** each track header shows the track's integrated loudness against the target
  (-19 LUFS for speech, -23 for music), the status bar has a live level meter (left and right, peak hold, marks at
  -18 and -6 dB) with a red clip light that stays on until you click it, and Track menu > "Reset track and bus
  gains to 0 dB" puts every fader back to unity in one undoable step. Not tried on real playback yet.
- **Clipboards belong to the project:** every project keeps its own clipboard history (`clipboard.json` inside the
  project, nothing is pruned any more; "Clear old entries" in the Edit menu keeps the newest 100). Mark an entry
  with the star to share it with all your projects. The Clipboard tab has three views: This project, Shared and
  Other projects (recent projects, or open any project folder, read-only), where you can paste an entry straight
  into the project you are editing. Entries you already had in the old per-user history move into the project they
  came from. The Pin button is gone. Not seen on screen yet.
- **The speech-mix track kind is gone** (separating a mixed-down file is outside kuulas). Tracks are speech or
  music; a project that had a speech-mix track opens it as speech. Alt+Mod+K now toggles speech and music.

## [v26.10.19.1] - 2026-10-19

- **Mix with the automixer from inside kuulas:** File > "Mix with the automixer…" (also in the command palette)
  writes the stems to a temporary folder, runs your automixer on them and saves the mix beside the project
  (`<edit> automixer <time>.wav`). Set the target loudness and an optional ad spot in the dialog; the command and
  its folder are remembered (default `uv run automixer` in `~/Documents/koodi/podcast`). It runs in the
  background with Cancel and a real progress bar (the automixer's `--progress` lines). The automixer gets the stems
  folder, so it reads them from disk and a full episode does not need to fit in memory. Only speech and music
  tracks are mixed: buses are left out of this job (normal exports are unchanged), music is
  exported as stereo, and a project that is not 48000 Hz is refused before anything runs. A missing program, a
  failed run or a run that writes no file each give a clear message. Not tried against the real automixer yet,
  only a fake one.

## [v26.10.18.70] - 2026-10-18

- **The clip you drag shows its waveform:** the ghost of a moved clip now draws its real waveform (with the clip and
  track gain, in the colour of the track it would land on), so waveforms can be lined up by eye. Not seen on
  screen yet; the smart guide lines come later.

## [v26.10.18.69] - 2026-10-18

- **Dragging paints a range by default** (your preference, switchable in View > "Mouse: dragging paints a range /
  moves clips"): drag across a clip or an empty lane to mark a region, then Backspace to mute it or X to delete
  it. Move a clip by dragging its **label strip** (the title row at its top) or with **Cmd** held. The old way
  (drag moves the clip, Shift or Alt paint) is one switch away.
- **A selection of several clips is dragged as it is:** after "Select forward" a plain drag on any selected clip
  moves them all; a single clip you just clicked still paints a range.
- **Moving clips snaps:** the edges of the moved clips snap to other clips' edges, the playhead and the in/out marks
  (within 8 pixels, shown by a thin line); hold **Shift** to move finely (a tenth of the travel) and **Alt** to
  turn snapping off.
- **Giving material back on all tracks at once:** Shift+drag a clip's end edge outwards (with group editing on):
  the clips on the other tracks that end at the same splice grow by the same amount, as far as their recordings
  reach, and everything after moves along, so no track is left with a gap.
- **B (split) shows at once** instead of after the server's answer.
- **Cmd+Backspace** removes the selected clips and leaves every other clip where it is.
- **The right-click menu** lists only what is possible, scrolls if it is still too tall, and shows hints in the
  status bar. **Drag the speed display** (with fast listening on) to change the speed.

## [v26.10.18.68] - 2026-10-18

- **The transport has its own corner:** Play, Silmukka (loop), the timecode and the fast-listening speed now sit
  above the track headers instead of in the menu row, so all 11 menus fit at 1280 px and wider. Next to
  them, **Alku, Loppu and Pituus** (in, out and length of the marked range) are stacked: click one to jump
  there (Pituus zooms to the range), double-click to type an exact time. The length is also drawn on the
  range band in the ruler, and the status bar no longer repeats the marks. Narrow windows (under about 1400 px)
  use a more compact corner. Checked in a browser by the builder, not yet on your screen.
- **No overlapping clips:** moving or nudging a clip onto others now overwrites them: the clips under it are
  trimmed, split around it, or removed when covered; one undo step; nothing is lost (a trimmed clip still
  points at its whole source). Old projects keep their overlaps.

## [v26.10.18.67] - 2026-10-18

- **Hindenburg clipboards come in with the import:** each clip in a session's clipboards (1 to 4) becomes a
  pinned entry in the Clipboard tab, named "Hindenburg clipboard 1: start", with its regions, gains, fades
  and mutes. Not tried on your session yet; importing the same session twice adds the entries twice.
  Hindenburg's markers (including its in and out points) are still not imported.

## [v26.10.18.66] - 2026-10-18

- **The waveform shows the gain:** its height follows the clip gain, the track gain and the clip's gain
  envelope (at 0 dB it looks exactly as before). Parts that would clip after the gains (over -0.1 dBFS) are
  drawn **red**; hovering a clipped clip says how far over it is ("Clipping: +2.1 dB over full scale"), and its
  gain line turns red too. Bus gain is not counted yet. Not yet seen by eye.

## [v26.10.18.65] - 2026-10-18

- **Where you left off:** the play cursor, in/out marks and view are saved in a small `resume.json` inside the
  project folder, so they come with the project through Dropbox to the other Mac; saved at least every 5 s
  while playing, on Cmd+S and when the window closes. On opening you get "Back where you left off: ...", a
  "Left off" flag on the ruler, a pinned row in the Markers panel and Go > "Go to where I left off".
- **Bug reports name the build:** the status bar shows `v26.10.18.65+<commit>` and `--debug` prints it first.
- **X now deletes and closes the gap without touching the clipboard** (Shift+X: this track only); **Cmd+X cuts
  to the clipboard.** X works from any panel except text fields and the transcript. After a cut the in/out
  marks and selection are cleared, and Undo brings the marks back. Esc clears the marks too.
- **Cmd+Alt+click** selects the clip and every clip after it on all tracks.
- **Keys:** 1 and 2 jump to the in and out marks (Cmd+1 and Cmd+2 set them); Shift+Space plays the marked range;
  Cmd+Shift+Space rehearses the edit (3 s before the in point, jump over the range, play on).
- **Clearer timeline:** the active track's lane is tinted with a bar at its left edge and the other lanes
  are veiled; Tab jumps to the next clip border on any track by default; adjusting a clip no longer drags the
  play cursor along; with overlapping clips the shorter one is clicked and drawn on top.
- Not yet seen by eye: everything above that draws on the timeline or in the window.

## [v26.10.18.64] - 2026-10-18

- **Fast listening:** the `.` key toggles pitch-kept sped-up playback; `,` and `/` slow it down and speed it
  up in 0.05× steps between 1.0× and 2.0× (hold to repeat), Alt+0 goes back to normal; a slider and a chip show
  the exact speed (for example 1.35×). Stepless, can be changed while playing, remembered. Not yet heard by
  ear.
- **Scrubbing back with J at speed no longer runs the audio dry:** the engine re-mixed the tracks up to 489
  times in one block; it now mixes once (worst block 56 ms down to 0.9 ms in the benchmark).
- **Cursor keys:** Left/Right now move the cursor a few pixels at the current zoom, like Hindenburg, for fine
  work on cut points; Shift+Left/Right is 1 s, Alt+Left/Right 10 ms. (The old 5 s step is gone.)
- **Tab:** steps through the stops of a scope you cycle with Alt+Tab on the Mac (Shift+T elsewhere): words,
  clip borders, or sounds; the status bar shows "Tab: words" and so on. Tab now also works after clicking a
  track header, and the word stops are always current.
- **Right-click menus** on the timeline: on a clip (cut, copy, paste forms, split, group, merge, select
  forward, trim, level), on a marked range, on empty lane space and on the ruler. Every command is also in the
  menu bar (new Transport, Go, Transcript and Cut candidates menus).
- **Cuts:** after X, Alt+X or closing a gap, the in/out marks, the range and the selection are cleared from
  the screen. Palette: a word from a command's description finds it. "Select forward from selected clips, all
  tracks" no longer picks up long clips that merely overlap.
- Not yet tried by eye: the right-click menus, the status-bar scope indicator, the speed slider.

## [v26.10.18.63] - 2026-10-18

- **Projects can live in Dropbox (and Syncthing, iCloud):** each open copy of kuulas now writes its own small
  lock file in `locks/` instead of everyone rewriting one `lock.json`, so a synced folder no longer grows
  "conflicted copy" files. Opening checks all of them: a fresh lock from another computer refuses the open
  and names it; a lock older than 5 minutes (sync delay allowed) is ignored. The database side files are
  flushed when nothing is being written and on close, and marked "ignored" for Dropbox on macOS.
  **Every computer must run this version:** an older kuulas does not see the new locks. Not tried against a
  real Dropbox yet; keep one computer on a project at a time.
- Fixed: after a jump with the player stopped (Home, End, Tab, markers) the timeline now scrolls to show the
  playhead.
- Finnish: narration is now "juonto" (juontopaikka, juontokäsikirjoitus).

## [v26.10.18.62] - 2026-10-18

- **Track kind tags:** Alt+Cmd+K cycles the focused track between speech, speech mix (several people in one
  file) and music, one undo step. The kind icon in the track header is now a button that does the same, and
  the track inspector has a **Speaker** field: tracks with the same speaker count as one microphone in the
  analysis (blank means the track name). Not yet seen in the real app.
- **Clipboard, finished:** new paste forms "paste on the entry's own tracks" and "overwrite on the current
  track" (Edit menu and palette); at most 50 unpinned entries are kept, pinned ones never drop; **Play** on a
  clipboard entry previews it without touching the project; a copy in one window shows up in the other
  windows; an entry can be pasted into another project (recordings are linked in place when the original file
  is still there and unchanged). Entries get names like "3 clips from Olli, 00:12:04", and the Clipboard tab
  has a filter box and shows source project, tracks and length. Not yet seen in the real app. Still open:
  pasting when the original file is gone (needs excerpts), preview without gate or automation.

## [v26.10.18.61] - 2026-10-18

- **Group, ungroup and merge clips**, all undoable in one step. Group (Alt+Cmd+G) ties the selected clips so
  clicking, dragging, cutting or muting one takes the whole group; Ungroup is Shift+Alt+Cmd+G. Merge
  (Alt+Cmd+J) joins touching clips of the same source and gain into one clip. Edit menu and palette have all
  three. Grouped clips show a small joined-rings badge. Not yet seen in the real app: the badge and
  dragging a grouped clip.

## [v26.10.18.60] - 2026-10-18

- **Mono speech tracks:** a track has a **Mono** switch (inspector checkbox, and a "mono" or "stereo" tag on
  speech tracks). A mono track is mixed to one channel everywhere, (L+R)/2, so a centred voice keeps its
  level, and its exported stem is a one-channel file. Speech from a mono file is mono by default.
- **A stereo speech file comes in as stereo speech** and, after the import, a notice asks "Turn into mono /
  Keep stereo" (naming the tracks); a setting in the import options remembers the answer (always ask,
  always mono, always stereo). **Not for projects imported from Hindenburg:** tick Mono on a track's
  inspector yourself (for example Olli).

## [v26.10.18.59] - 2026-10-18

- **Exports ask where to save** (in the desktop window): "Export all tracks", "Export all tracks as…" and
  "Export mix" open a folder chooser first, starting at the folder you used last time for this project
  (else `<project> exports` next to it). The files still go into a new sub-folder named with the edit and
  the time, so nothing is overwritten. Cancel in the chooser cancels the export. **File > Export all tracks
  to the last folder** (and Alt+click on the "Vie" button) exports without asking.

## [v26.10.18.58] - 2026-10-18

- **Fixed: exported WAV files now open in macOS Quick Look and CoreAudio.** The RIFF size field in the header
  was 0 (and the right number was written as four stray bytes at the end); audio editors tolerated it,
  Apple's player did not. Re-export any WAVs made with earlier versions. Applies to every WAV export
  (stems and mix), and an odd-length data chunk is now padded as the format requires.

## [v26.10.18.57] - 2026-10-18

- **Esc clears the clip selection** (and the lanes of a dragged range) but keeps the in and out marks.
  Inside a text field Esc still leaves the field first; with nothing selected it still returns focus to
  the timeline.

## [v26.10.18.56] - 2026-10-18

- **More export formats through ffmpeg:** WAV (still the default, 24-bit), FLAC, AIFF, MP3, AAC in an M4A
  file (on a Mac with AudioToolbox the hardware-accelerated `aac_at` encoder), Opus and Ogg Vorbis; the list
  shows only what your ffmpeg can encode (`kuulas export-tracks --list-formats`; on this Mac Ogg Vorbis is
  missing because ffmpeg has no libvorbis). File > **Export mix** (one file, new) and File > **Export all
  tracks as…** list the formats; the one-button "Export all tracks" stays WAV. Terminal: `kuulas export-mix
  <project> [--format ID] [--kbps N]`. The mix is one file `<project> exports/<edit> <stamp> v<n>.<ext>`.

## [v26.10.18.55] - 2026-10-18

- **Alt while dragging a range** turns it into the clips it touches: they are highlighted live, and on
  release they become the selection and the in/out marks are set to their span. Without Alt the exact
  range is kept. Alt+drag over a clip starts a range (a plain drag over a clip moves it, Shift+drag
  marks a range). A hint at the top of the band says which key does what. Not seen in a real window yet.

## [v26.10.18.54] - 2026-10-18

- **Dragging a clip moves it, as in Hindenburg:** a plain drag anywhere on a clip's body moves it (it was only
  the top strip). To mark a range over a clip, hold **Shift** and drag; a plain drag on empty lane space
  still marks a range. Edges still trim, the gain line and fade corners still work.

## [v26.10.18.53] - 2026-10-18

- **Selection commands** (Edit > Select, and the palette): select the range on all tracks, the clips a range
  touches, set the range from the selected clips, select everything forward from the playhead or range
  end, add every later clip on each track of the selected clips (also across all tracks), invert
  (Shift+Cmd+A) and select none (Cmd+D). **Cmd+click** toggles one clip in the selection. The status bar
  shows the selection too: "3 clips · 4:12-9:50 · 5:38". Most of the new commands have no key yet:
  use the menu, or map your own in the keymap.

## [v26.10.18.52] - 2026-10-18

- `docs/KEYS.md`: a list of every keyboard shortcut (Mac and Windows/Linux), generated from the keymap
  (`node scripts/make_keys_doc.mjs`; a test fails when it is out of date).
- Building blocks for later, not visible yet: zoom to a range dragged on the ruler, and hover tips.

## [v26.10.18.51] - 2026-10-18

- **Move a clip by dragging its label strip** (the top 20 px of the clip): in time and onto other tracks,
  with a dashed ghost; Esc cancels; one undo step; sync partners follow in time under group editing.
  A drag over the waveform still marks a range.
- **Drag the gain line** of a clip up or down (live, +12 to -30 dB) and **drag the top corners** for fade in and
  out; Esc restores. Handles show on a selected or hovered clip.
- **Fixed:** dragging a clip's edge to trim never started (the drag distance was computed wrongly).
  Edge trims (roll, and ripple with Shift) work now.

## [v26.10.18.50] - 2026-10-18

- **Tab and Shift+Tab** move the playhead to the next / previous word start or transient (in the timeline
  and the transcript; Tab keeps its normal focus move in side panels and text fields). **Shift+T**
  cycles word / transient / both; the choice is remembered. Transients are detected from the focused
  track (or all audible tracks) in the background. Not tried on a real window yet.

## [v26.10.18.49] - 2026-10-18

- Plan change (owner): mouse editing (WP6) and Tab to the next transient or word (WP19i) are part of the first
  playable build now. Building block for the status list settings (rename, add, remove, reorder statuses):
  logic only, not visible yet.

## [v26.10.18.48] - 2026-10-18

- **Export all tracks with one button:** the "Vie" button in the toolbar, File > Export all tracks, or
  Shift+Alt+Cmd+E writes one 24-bit WAV per track (edits, clip gain, fades and mutes applied; no
  track effects, buses or master), all the same length and starting at the same moment, plus a
  `tracks.json` list, into a new folder `<project> exports/<edit> <date time> v<n>/` next to the
  project. It runs in the background with progress and a Cancel button, and "Show in Finder" in the
  desktop window. A muted track, or a track on a muted bus, comes out silent (the notice says
  which). From the terminal: `kuulas export-tracks <project.kuulas> [--out F] [--format wav|flac]
  [--bit-depth 16|24|32]`. For the automixer: music tracks get " MUSIC" in the file name, because
  the automixer reads the role from the name.
- Fixed: a track export ignored a muted bus (the stem came out at full level).
- An end-to-end test now drives the whole editing loop on a synthetic three-speaker episode (import,
  X, Backspace, trims, undo, save and reopen, export).
- Read-only projects cannot export (the export also writes a record into the project).

## [v26.10.18.47] - 2026-10-18

- **Collapse a bus:** a chevron at the left of the bus header, a double-click on the header, or
  Alt+Cmd+Left / Right; View > "Collapse all buses" / "Expand all buses". A collapsed bus shows one thin
  strip per member track (in the speaker's colour). Remembered per project. Only buses with two or
  more tracks collapse.
- **Right-click menus** on a bus header (collapse or expand, rename, mute bus, ungroup) and on a track
  header (rename, mute, solo, group into a new bus, remove from bus).
- Shift+click on a collapsed bus adds the member clips at the clicked time to the selection.

## [v26.10.18.46] - 2026-10-18

- **Drag a clip's edge to trim it** (6 px at each end of a clip): by default the cut moves and nothing
  else does: if a clip touches that edge (a muted one after an active one) it gets shorter while the
  dragged clip gets longer; with nothing next to it the edge just trims or extends. **Shift** while
  dragging makes it a ripple: only that clip changes length and everything after it, on all tracks,
  shifts by the same amount (shrinking removes that stretch on the other tracks too, as X does).
  A ghost shows the new edge, Esc cancels. Not looked at in a real window yet.
- **Playback stalls:** the audio no longer reads files inside the audio callback (a read-ahead cache is
  filled in the background and warmed before play starts), and the audio thread gets Python's
  lock back faster. `--debug` shows `miss` counts and a `gil?` hint. Please run with `--debug` again.
- Building block for nested buses: the bus tree rules (depth, badges A / A1 / A1a, mute and gain
  cascade). Not visible yet.

## [v26.10.18.45] - 2026-10-18

- **Finnish keyboard:** candidates step with **Alt+Down / Alt+Up** (the brackets stay), and the
  previous/next view with **Alt+Cmd+Shift+Left / Right** (Alt+[ and Alt+] stay).
- **Menu bar:** menus that do not fit the window move into a "…" menu instead of hiding behind the
  Play button.
- **Fit tracks to window** fits every track (it resets lanes you had sized by hand); a lane is only
  resized after a real drag of the header's edge; a scroll thumb shows when the lanes do not fit.
- **Transcript:** muting then unmuting a track no longer leaves its words struck through (the server
  merged the two clicks into one step, so the head did not change and the transcript never reloaded).

## [v26.10.18.44] - 2026-10-18

- **Cmd+S works:** it makes a backup copy at once and says so; Shift+Cmd+S makes a named
  checkpoint ("Saved 11.45"; checkpoints are stored but not listed in the History panel yet).
  Every edit was already saved as you made it.
- **Speech waveforms are drawn in dB again by role:** speech and speech mix are dB-shaped (big),
  music is linear (small), by default; before, every track was drawn linear, so changing a role
  only changed the colour.
- **New bus:** every "+ New bus…" path ends with the new bus selected and its name field ready.
  The role choice reads "Speech mix (several people in one file)" so it is not mistaken for a bus.

## [v26.10.18.43] - 2026-10-18

- **Lift-cut (Alt+X):** copies the selection or in/out range to the clipboard and removes it in place,
  keeping the gap (restorable), as one undo step. **Close gap on all tracks** is now **Alt+Mod+X**
  (it ripple-closes the selected range on every track without touching the clipboard).

## [v26.10.18.42] - 2026-10-18

- **Drag to mark a range:** drag across a lane's waveform or empty space to set the in and out marks;
  X, Backspace, Mod+C, play selection and the loop then act on that range. Esc cancels.
- **In and out marks:** a lone mark is drawn now (before, nothing appeared until both were set), and the
  marks can no longer reverse: an out mark before the in mark replaces the in mark, and an in
  mark after the out mark replaces the out mark.

## [v26.10.18.41] - 2026-10-18

- **Track heights:** View > "Fit tracks to window" sizes all lanes to fill the window; "Auto-fit
  tracks" keeps them fitted when the window or the tracks change (the −/+ buttons switch it off).
  Drag the bottom edge of a track header to size one lane (double-click resets it). All remembered
  per project. Not looked at on a real window yet.

## [v26.10.18.40] - 2026-10-18

- **Loop playback:** a Loop button next to Play and View > Loop (key **Mod+U**; Mod+L is Automix)
  loops the in/out marks, else the selected clips. It plays gap-free with the same short crossfade
  as a skip and follows soft cuts; the loop is shaded on the ruler and remembered per project.
  Not heard on a real device yet: please try it with a short in/out range.

## [v26.10.18.39] - 2026-10-18

- Transcript: between two paragraphs of the same speaker that were split by a pause you now see the
  length of the silence ("6,4 s"); clicking it sets the in and out marks to that silence. View menu
  > "Break paragraphs at pauses over": 1.5 s, 3 s (the new default), 6 s or never. Before, every
  pause over 1.5 s started a new paragraph.
- Building blocks for status tracking (ready for review, reviewed, needs fixes): the status list and
  history model, and the chip colours. Not visible in the app yet.

## [v26.10.18.38] - 2026-10-18

- Fixed the "project is open on this machine, read only" trap: a lock left by a kuulas window
  that crashed or was killed on the same computer is taken over at once, instead of after two
  minutes. A lock held by a kuulas that is really still running still opens read-only.
- `kuulas open <project> --debug` (also `kuulas desktop --debug`) prints playback diagnostics once a
  second to the terminal: how long each audio block took, how much of that was reading files or
  mixing, late and failed blocks, the device and the slowest files. For finding out why
  "playback cannot keep up".

## [v26.10.18.37] - 2026-10-18

- A track's role (speech, speech-mix, music) can be changed in the inspector. The import no
  longer calls a stereo file music: only a name with "music", "musiikki" or "jingle" does. (A stereo
  speech recording had come in as music and drawn a small linear waveform.)
- The status bar shows In, Out and Length when in/out marks are set or something is selected.
- The sidebar's five tabs shrink to fit the narrow sidebar instead of running off the edge.

## [v26.10.18.36] - 2026-10-18

- Bus headers have two lines now: name and M on top, the bus level and pan below, always visible
  and large enough to use (they were squeezed onto one line and shown only on hover).
- The transcript shows the words of a silent track as deleted text: a muted track, a track on
  a muted bus, and every track while another one is soloed.

## [v26.10.18.35] - 2026-10-18

- The bus choice in each track's header has "+ New bus…" too: it makes a bus and puts the track
  on it in one step (it was only in the inspector before).

## [v26.10.18.34] - 2026-10-18

- A Finnish script for the onboarding sample project (a 3-minute interview about pruning an apple
  tree, with planted edits to practise on) is in `docs/onboarding/`; it still has to be recorded.
- Building blocks for later features, not visible yet: which range loops (marks, selection or
  clip), fitting track heights to the window, the loudness-against-target colours, and the maths
  for aligning recordings by sound and choosing which media parts travel with a hand-off.

## [v26.10.18.33] - 2026-10-18

- App icons: the kuulas mark on a dark rounded square, as PNGs (16 to 1024 px), `kuulas.ico`
  (Windows) and `kuulas.icns` (macOS), in `src/kuulas/assets/icons/`, made by
  `scripts/make_icons.py` (which is also the single source of the header logo).
- The desktop window shows the mark on the launcher page, sets the Dock icon on macOS (instead
  of Python's rocket) and passes the icon to the window toolkit. The Dock label still says
  "Python" until the app is packaged.

## [v26.10.18.32] - 2026-10-18

- The kuulas logo (a first version) is in the app: in the header next to the name and as the
  browser tab icon. The desktop launcher and dock icon do not show it yet.

## [v26.10.18.31] - 2026-10-18

- **Buses can be made now:** Track menu / palette "Group the selected tracks into a new bus" and
  "New empty bus", and "+ New bus…" at the end of the Bus choice in the inspector. (Nesting and
  clicking a collapsed bus are still to come.)
- Engine: loop playback (not reachable from the UI yet): the engine can loop a range with the
  same 15 ms crossfade as a skip, gap-free, and follows soft cuts. Nothing has been heard on a
  real device.
- Loudness targets: a track can have a target loudness (speech and narration -19, music -23 by
  default); "Match loudness" aims at it unless a target is given (the interface still sends -16
  until the monitoring panel lands). A per-track and mix loudness curve with integrated LUFS and
  true peak is available from the engine (`/api/loudness-curve`); the display comes later.

## [v26.10.18.30] - 2026-10-18

- Zoom keys: **Z** still toggles the close and wide view; **0** now always shows the whole edit;
  **F** fits the selection or the in-out range; **Alt+[** and **Alt+]** step back and forward
  through recent views. Nothing zoom-related sits on a modified Z any more (Cmd+Z and
  Cmd+Shift+Z are undo and redo).
- In and out points: **Shift+I** clears the in point, **Shift+O** the out point, and "Clear in
  and out points" (Markers menu and palette) clears both. The in and out commands are now in
  the Markers menu too.

## [v26.10.18.29] - 2026-10-18

- **P** plays from 3 seconds before the playhead (Hindenburg's key), to hear a spot again.
  The length is fixed at 3 s for now; the setting comes with project settings (WP27).

## [v26.10.18.28] - 2026-10-18

- Cut candidates: in the Candidates tab **Enter keeps** the candidate and **Backspace/Delete
  deletes** it, the same as everywhere else. K no longer does anything special there: J, K and L
  are the shuttle keys in every panel.

## [v26.10.18.27] - 2026-10-18

- Two internal building blocks for later features, not yet visible in the program: the maths for
  "align recordings by sound" (offset, drift, jumps, where to split) and the plan for which parts
  of each recording travel when an edit is sent for review or copied to another project.

## [v26.10.18.26] - 2026-10-18

- `kuulas import-nhsx <session.nhsx>` now needs no project folder: it makes `<session name>.kuulas`
  beside the session file. A missing session or a file given as the folder gives a plain error
  instead of a traceback.

## [v26.10.18.25] - 2026-10-18

- New command `kuulas import-nhsx <session.nhsx> <Name.kuulas>` imports a Hindenburg session into a
  project (tracks, clips, fades, gains, transcript words). Open the result with `kuulas open`.
  Until now the import only existed inside the program with no way to start it.

## [v26.10.18.24] - 2026-10-18

- kuulas remembers each project's view: zoom, scroll, lane height, waveform mode, follow mode, the
  current track, the sidebar tab, the play cursor and the in-out marks come back when you reopen the
  project. It is kept in a per-user file outside the project (no undo steps, the project is untouched).
  View menu and palette: "Reset remembered view".
- The command palette shows a "Recent" group (your last 8 commands, not navigation or undo) when
  the search box is empty.
- Panel sizes are not remembered because panels are not resizable yet.

## [v26.10.18.23] - 2026-10-18

- JKL shuttle: L plays forward and each further L goes faster (1x, 1.5x, 2x, 3x, 5x), J plays
  backwards the same way, K stops (in the Candidates tab K still means "keep"). A speed chip in the top
  bar shows the speed while it is not 1x; click it to return to normal play. Playback runs tape-style
  (pitch follows speed). The "." fast-listening key says it is not built yet. Hold-K slow scrub and
  K-tap 10 ms steps are not built. Not heard by a person (tested against a simulated engine).

## [v26.10.18.22] - 2026-10-18

- Narration placeholders: T puts script text on the current track at the play cursor, with a live
  "14 words, about 6 s" estimate; it shows as a dashed box with the text. Enter or a double-click
  edits it (the length follows the text until you set it by hand). A placeholder moves with ripple
  cuts on its own track. Narration menu ▸ "Record or import a take" replaces it with a real clip in
  place; later material on the sync group shifts by the difference, in one undo step. File menu:
  export the script as text or Markdown (each placeholder with its time, estimate and 20 words of
  context either side). Exports warn how many placeholders were skipped. Shift+Alt+T deletes one.
  Not built: the "to record" row in the transcript, and the browser file picker for takes was not
  tried by a person.

## [v26.10.18.21] - 2026-10-18

- Playback engine: it can now skip stretches while playing ("as if cut") with a 15 ms equal-power
  crossfade at each join, and it can play at tape speeds (0.25x to 5x, forwards or backwards,
  pitch follows speed). The cut-candidate preview (Shift+Space) now uses one play with a skip list
  instead of two plays and a timer. Pitch-kept fast listening (1.1x to 3x) is not built; asking for
  it says "not available yet". NOT yet listened to by a person: how the crossfade sounds on speech,
  and CPU use at high speeds on the Mac (the tests pull audio blocks from a fake output).

## [v26.10.18.20] - 2026-10-18

- Markers, regions and chapters. M adds a marker at the play cursor (a pennant on the ruler),
  Alt+M turns the in-out range into a region (a bar), Shift+Mod+Right/Left jump to the next or
  previous marker, Shift+Alt+M deletes. The new Markers tab lists them (name, time, kind, length)
  with jump, rename, a "Chapter" toggle and delete. Markers move with the audio when you ripple-cut
  or insert across all tracks (a cut that touches only some tracks leaves them alone).
- File menu: export chapters as text (`00:00:18 Title`) or as Podcasting 2.0 JSON, and export the
  regions as separate audio files (one job with progress; names like `01 Region 1.wav`, never
  overwriting an existing file). Two chapters on the same frame refuse to export with a message.
- Older kuulas versions keep the markers but do not move them on a ripple (a wrong position, not
  lost data).

## [v26.10.18.19] - 2026-10-18

- G sets a fade on the clip under the play cursor (the nearer end; the other fade gives way if
  they would overlap). One undo step.
- Track menu and palette: "Match loudness" sets the selected clips (or all clips of the current
  track) to -16 LUFS, shows "Measuring N clips…" while it works, then "Matched N clips · M skipped
  (silent)" with Undo. (The -16 target is fixed for now; there is no project loudness setting yet.)
- File menu and palette: export subtitles (SRT or VTT) and the transcript as text or Markdown.
  Disabled when there is no transcript. In the desktop window these use the browser download, not
  the native save dialog yet.
- Mod+F: a find bar in the transcript. Accent-insensitive ("paiva" finds "päivää"), shows "2 / 5",
  Enter and Shift+Enter step with wrap-around, the transcript and the play cursor follow.
- Fixed a test that failed now and then: two exports one second apart differ in the clock time
  stored in the WAV header; the audio was always identical.
- Building blocks: speaking time, turns and words per minute per speaker; the transcript as text.

## [v26.10.18.18] - 2026-10-18

- Match loudness (backend): a session command brings chosen clips to a target level
  (-16 LUFS by default) by setting each clip's gain, measured in 60 s pieces off the session lock,
  as one undo step; silent clips are skipped and reported. No key or button yet.
- Fade at the play cursor (backend, the G key): sets the fade in or out of the clip under the cursor
  from the cursor position, shortening the other fade if they would overlap.
- Building blocks: finding words in a transcript (accent-insensitive, multi-word) and subtitles
  from a transcript (SRT and VTT with line breaking, speakers and gaps).

## [v26.10.18.17] - 2026-10-18

- Candidates panel: a "Candidates" tab with the counts (N open · N cut · N kept), a "Find
  candidates" button, and the list in time order with kind (silence, filler, retake, marked),
  the quote or reason and the state. `]` and `[` step through (the play cursor and timeline follow);
  open candidates show as faint bands on the affected lanes and a "cut? 2.4 s" flag in the ruler.
  In the tab: Enter deletes the stretch (soft cut, gap kept), the "Cut and close gap" button
  ripples, K keeps it (it never comes back). D marks your own candidate at the in-out range
  or between two presses at the play cursor. Shift+Space previews "as if cut": it plays before the
  stretch, then after it (two plays with a short timer; not yet listened to by a person). Not built:
  the overview strip's candidate ticks, and a help topic.
- Building blocks: nudge steps (1 ms, 10 ms, 100 ms, 1 s), the list of recordings the edit
  does not play (for the clip bin).

## [v26.10.18.16] - 2026-10-18

- Cut candidates (backend, no panel yet): kuulas can propose cuts and remember your decisions.
  It finds long pauses (1.5 s and over, leaving 0.5 s each side), filler words and hesitations in
  English and Finnish (öö, ää, niinku, tota ...), and repeated words or phrases (retakes),
  skipping anything already muted, gated or cut. Each proposal is open, cut or kept; kept ones
  never come back; your own marks stay. Accepting one is a soft cut on that speaker's track (a
  pause: on every track of the group) in one undo step, or a ripple cut if you ask. They are
  stored in the project so decisions survive edits and undo; older kuulas versions keep them
  untouched. Read them at `/api/candidates`. Thresholds are first guesses, not tuned on real
  recordings, and Whisper often drops "um"s, so fillers will be fewer than you expect.

## [v26.10.18.15] - 2026-10-18

- History panel: the History tab lists every step of the edit, newest first, in pages (it can
  hold thousands), with the session markers as dividers ("Opened today 19.30", "Closed yesterday
  22.14"), the current step highlighted, steps you can redo dimmed and abandoned branches dimmed
  and indented. Pick a step with the mouse or Up/Down and press Enter (or double-click) to restore
  it: that adds a new step and nothing is lost. Undo or redo across a session marker says
  "Undid a step from yesterday: <step>". Times are Helsinki time, the tooltip names the zone.
  Not built: hover preview of a step, pinned steps, and step icons.
- The history route can return pages (`/api/history?limit=...&before=...`); undo and redo
  answers say whether they crossed a marker.

## [v26.10.18.14] - 2026-10-18

- Inspector "Source" section: for a selected clip it shows how much of its recording is used
  ("Used 62% · 3 parts"), a small map of the whole recording (used solid, cut hatched, unused
  outlined, this clip boxed), "Part 2 of 3", and a list of the other clips from the same
  recording that you can click to jump to. Collapsed by default.
- X on selected transcript words now copies them to the clipboard before cutting (the toast says
  "in the clipboard", or "NOT copied" if the copy failed while the cut still happened).
- The README is up to date (what works, how to run and test, what has not been verified).
- Building block: measuring how loud a clip is (read in 60 s pieces) and the gain that would
  bring it to a target level.

## [v26.10.18.13] - 2026-10-18

- Transcript panel: the dock under the timeline shows the transcript as one paragraph per
  speaker turn, follows playback, and a click on a word moves the play cursor there. Shift+click,
  a drag or Shift+arrows select words. A pop-up offers "Delete these words on <speaker>"
  (Backspace: mutes only that speaker's track, keeps the gap, one undo), "Cut on all tracks"
  (X: ripple, closes the gap) and "Correct" (one word). While words are selected it says what else
  the cut would remove: "Also removes 3 words from Ville and 1.2 s of Pekka", marks those words,
  and hatches the affected stretch on the timeline. Long transcripts stay fast (an hour of words).
  Note: X in the transcript does not copy to the clipboard yet.
- Importing several files: after a drop or pick a small panel says what happened ("4 files
  imported as 4 tracks, in sync") with "One after another instead" and Undo; failed files are
  listed with the reason. A drag shows a preview where the files will land (below the tracks:
  new tracks at the start; on a lane or the ruler: from that time). Order and track naming
  defaults are remembered. Dropped folders are searched for audio and video files.

## [v26.10.18.12] - 2026-10-18

- Importing several files has options on the server side: place them side by side (by the
  recorders' clocks) or one after another on one track, ordered as given, by file name
  (take2 before take10) or by recording time, tracks named after the file or the person, and a
  start position. The default is exactly what it was. No window for the options yet.
- Two read-only questions the window can ask: what else a transcript cut would remove
  (the crosstalk preview) and where a recording is used (used, cut and unused stretches, "part 2 of
  5"). Both leave the project untouched.

## [v26.10.18.11] - 2026-10-18

- Clipboard with history. Mod+C copies the selection (or the in-out range); X now copies
  and cuts; Mod+V pastes at the play cursor on the same tracks and moves later material
  right (the whole sync group follows when group editing is on); Alt+Mod+V overwrites;
  Shift+Mod+V pastes on the current track. Backspace never touches the clipboard. A
  Clipboard tab in the sidebar lists everything you copied (newest first, with a name like
  "Anna +1 · 0:12"), with pin, rename, delete and "Paste again". The history is saved on
  this computer and works between projects (media are matched by content; missing ones are
  reported). One undo undoes a whole paste. Not tried by a person yet: overwrite and
  current-track paste in the window, and pasting into another project's window.
- Restoring a soft cut joins the pieces back into one clip where nothing differs.

## [v26.10.18.10] - 2026-10-18

- Clips can have a name of your own (kept through splits and trims, one undo step,
  empty means automatic). No window for it yet; F2 renames tracks.
- Building blocks, not yet visible: joining adjacent pieces of a clip back together,
  where a clipboard paste would land (insert or overwrite, mapping tracks), safe file
  names for exported regions (Mac, Windows and Linux rules, Finnish letters kept), and a
  Safari pinch-zoom gesture helper for the future desktop window.

## [v26.10.18.9] - 2026-10-18

- Contextual help: F1 opens a docked help panel for whatever has focus (timeline, a
  clip, a track, a bus, the transcript, history) with search over help topics and
  commands, a "Show me" button that rings the control, and the keys it names read from
  your own keymap (a remapped key shows as remapped). Help menu: "Help for this". `?`
  still opens the shortcuts sheet. Six topics in English and Finnish; more can be added
  as plain files. Welcome and tour screens exist as a sketch in the prototype only.
- Muting and unmuting is now exact: the 30 ms smoothing at the edge of a muted stretch is
  worked out while mixing instead of being written into the neighbouring clips, so
  unmuting (or undoing a soft cut) restores the original sound with no dip. Old projects
  that stored such fades sound as before.

## [v26.10.18.8] - 2026-10-18

- The editing keys work in the editor: B splits at the play cursor (Shift+B on all
  tracks), Backspace or Delete is a soft cut (mutes the selection or the in-out range
  in place, keeps the gap, one undo brings it back), X cuts and closes the gap (Shift+X
  on this track only), N mutes, Shift+M mutes the track, Shift+S solos it, E turns group
  editing on or off (an amber chip shows when it is off), Q and W trim to the play cursor,
  Mod+Left/Right nudge by 10 ms, Mod+A selects all, Shift+Mod+Up/Down change clip gain in
  0.5 dB steps. Each shows a toast with Undo. Copy, paste, fade at the cursor and the
  lift-cut are not built yet.
- Building blocks, not yet visible: clipboard entries and their history (what a copy
  keeps, pinning, pruning, saving as text); the fast-listening speed state (1.5x default,
  1.1 to 3.0 in steps of 0.1); a check that the English and Finnish texts agree
  (`uv run python scripts/check_locale.py`).
- Tests that failed now and then when the computer was busy are steadier.

## [v26.10.18.7] - 2026-10-18

- Auto-Silence's closed stretches now show in the editor: a dim veil over the lane,
  a flat waveform under it, a small tick at each edge and the words "Mic closed" when
  there is room. Double-click a stretch (or run "Open this stretch" from the Track menu
  or the palette) to reopen it as one undo step. View has a "Show gates" switch. The
  switch is global for now, not per lane.
- Building block, not yet visible: a placement plan for importing several files
  (side by side or one after another, by file name or recording time, track names from
  file or person).

## [v26.10.18.6] - 2026-10-18

- Keyboard layer: every key is data, so you can change it. Press `?` for the cheat
  sheet (grouped, searchable, shows your own keys, with import, export and reset of a
  key file); conflicts are reported instead of silently accepted. Keys that exist today:
  Space, Z, Shift+Z, =, -, Mod+Z, Shift+Mod+Z, Mod+I (import), Mod+K, ?, F2, F6,
  Home, End, arrows, I and O. Many more are listed but marked "planned" until the
  commands exist (split, cut, copy and paste, trim, mute, solo, sync, candidates).
- Command palette (Mod+K): a docked panel over the sidebar, no dark overlay, the
  timeline stays live.
- An in-window menu bar (File, Edit, Track, View, Help): items that cannot apply are
  greyed but stay visible with their shortcut, a remapped key shows at once, hovering
  an item shows a hint and its key. While you hold Shift or Alt, items and hints swap
  to what that modifier would do, like the Option key on a Mac. First cut of the look.
- Finnish keyboard: `[` and `]` work by key position; AltGr is not treated as Ctrl+Alt.
- Also: `uv run python scripts/check_isolation.py` and the gate tooling (earlier).

## [v26.10.18.5] - 2026-10-18

- Auto-Silence no longer cuts your clips into pieces. It now records, for each
  track, the stretches where the mic is closed (a "gate"); clips stay whole and the
  gate can be reopened stretch by stretch. Playback and export apply it with a short
  30 ms fade at each edge, and everything that asks "is this audible?" (music report,
  transcript, usage, edit points, onsets) treats gated stretches as silent. Running
  Auto-Silence again replaces the gate instead of piling up. On a busy 4-mic test
  session the state is about a fifth of the size it was with clip pieces.
- Project format version 3. A project becomes unreadable to older kuulas versions
  only once it contains a gate (they would play the closed mics). Projects without a
  gate stay readable by old versions. Old projects open unchanged.
- Not visible in the window yet: the gate bands and the "Open this stretch" action.

## [v26.10.18.4] - 2026-10-18

- Desktop app (first cut): `kuulas` with no arguments opens a native window with
  your recent projects; `kuulas open <project> --window` opens one project in a
  window. Needs the extra: `uv sync --extra desktop`. In the window the Import
  button uses the system file dialog and dropped files are linked in place, not
  uploaded. Not yet checked by a person: how the page looks in the window, closing
  it, the launcher buttons, and anything on Windows or Linux.
- A GitHub Actions workflow (`.github/workflows/ci.yml`) runs the checks on Mac,
  Windows and Linux. It cannot run until you add a repository secret
  `PODCAST_READ_TOKEN` (read access to the podcast repo, which kuulas still needs
  for speechmix and nhsx) and push.

## [v26.10.18.3] - 2026-10-18

- Design only (open `docs/design/prototype/index.html`): a "Cuts explained" screen
  showing Delete, Cut, Lift-cut, Mute, Auto-Silence, Restore and Put back side by
  side with before and after, and a "Nested buses" screen (an "All speech" bus
  holding interviews). Eight bus colours now, with letter badges (A, A1, A1a).
  Nothing of this is built into the editor yet.

## [v26.10.18.2] - 2026-10-18

- The editor is much roomier by default ("comfortable"): lanes 80 px tall,
  larger text, bigger buttons. "Compact" keeps the old dense look; switch in the
  new View menu (bottom right), which also holds Animation (full, subtle, off).
- Calmer at rest: about 22 controls instead of 51. Gain and pan show for the
  current track and on hover; key hints show on hover; the inspector keeps Level
  and Sync open and folds the rest.
- Buses are one-line rows above their tracks (tracks indented), with gaps
  between groups, and a bus with one track merges into the track's own header.
- Clicking anywhere in the lane area, including bus rows and gaps, moves the
  play cursor.
- Clips are named by width ("Anna", "Olli 3", "Olli 3 · 1:20–3:20", then the first
  words); clips from the same recording get corner brackets and ticks in the
  overview.
- Double-click or Shift+Enter on a slider or number field flips between the
  default and your last custom value (one undo step each time; Alt resets).
- Gentle animation cues (after undo, new tracks, and so on) that follow the
  system "reduce motion" setting.
- Layout adapts to window width (checked at 1280, 1440 and 1920).
- Still to build: Compare (A/B), importing several files with options, the
  crosstalk preview in the window, nested buses, the clipboard history, and a
  Track section in the inspector (a merged one-track bus has no pan control
  until then).

## [v26.10.18.1] - 2026-10-18

- Music tags can be corrected: title, artist, composer, publisher and ISRC are
  editable per recording, as one undo step, and the music report shows the
  corrected values. An empty value blanks a tag the file had; removing the edit
  brings the file's own value back. (No window for it yet.)
- Building blocks, not yet visible in the app: the JKL shuttle speeds (L, J, K
  and the slow scrub), the arithmetic for Auto-Silence's merged gate ranges
  (merge short gaps, add, remove, ripple), and level matching for A/B
  comparison (the louder side is turned down by the loudness difference).
- Tooling for the helper agents: a gate every agent must pass before reporting,
  a script that checks each test file passes on its own, and a quota tracker
  for the OpenCode Go plan.

## [v26.10.17.9] - 2026-10-17

- Building blocks, not yet visible in the app: a typed-time parser for the
  "Spot" dialog (`1:02:03,5`, `2:03`, `62.5`, `+120` ms, `-0.5s`; Finnish decimal
  comma works) and a diff that reports which stretches of a recording were cut
  or restored between two history points, whatever the clips' arrangement on
  the timeline.

## [v26.10.17.8] - 2026-10-17

- The editor has a designed look: a calm dark and light theme (follows the
  system, switch with the theme button), speaker colours on clips, status bar
  with key hints, and a Finnish and English interface.
- Buses show as group headers above their tracks, each with its own colour
  stripe and letter badge.
- Clips use one visual language: muted clips are hatched, placeholders have a
  dashed outline, sync is shown with a link mark and offset, damaged media in
  red, and several files on one track alternate in tone with a small file mark.
- Behind it: one central list of every visual signal and colour, so themes can
  be added later as data. See `docs/design/GUI-DESIGN.md`; open
  `docs/design/prototype/index.html` for a clickable prototype of the whole
  intended interface (not all of it is built yet).
- Also in this version: the pre-review gate and quota tracker for the helper
  agents (`scripts/agent_gate.py`, `scripts/go_quota.py`).

## [v26.10.17.7] - 2026-10-17

- The editor window works as a first version: waveforms for each track, track
  and bus headers, and an inspector for the selected clip.
- Zoom with = and -, switch between a close and a wide view with Z, and use the
  overview strip, follow modes and F6 to move between panels.
- Import audio by drag-and-drop or the file picker. If the connection to the
  server drops, the window says "reconnecting…".
- Fixed: `kuulas open` could not serve the live feed without a WebSocket
  library; it is now installed with kuulas.
- Not yet tried by a person: playing audio with Space from the window.
- Undo and redo now return the editor context of the step, and opening or
  closing a project leaves a marker in the history so "undid a step from
  yesterday" can be shown. (WP8, first half; no history panel yet.)

## [v26.10.17.6] - 2026-10-17

- Building block for editing in sync: the rules that find which clips on other
  tracks play the same stretch of a recording, and which tracks or clips a
  time-shifting edit should take along. Not yet used by the edit commands, so
  nothing changes in the app yet.

## [v26.10.17.5] - 2026-10-17

- Building blocks, not yet visible in the app: a chapter-list formatter (plain
  `hh:mm:ss Title` lines or Podcasting 2.0 JSON) and a narration-length
  estimate (words to frames at 2.3 words per second, at least one second).

## [v26.10.17.4] - 2026-10-17

- Tracks now have a kind (speech, speech-mix, music) and a speaker. Tracks of
  the same speaker count as one voice, and a recording of everyone (Zoom or
  phone) counts as "someone is talking" without being ducked itself.
- "Duck music" lowers every music track under speech with the music-bed curve,
  as ordinary track automation you can edit.
- Transient onsets (for the Tab key) are measured once per file in 60 s
  pieces and cached; no whole file is held in memory.
- The History list can be read in pages, and long histories stay fast
  (tested at thousands of steps).
- Music report: a speaker with one muted track no longer loses the others.

## [v26.10.17.3] - 2026-10-17

- A manual transcription test (`uv run --extra transcribe pytest -q
  tests/manual/test_transcribe_smoke.py`) checks that local transcription
  returns words with times in the project's units, using the machine's own
  speech voice. It is not part of the normal test run.
- Installing the transcription extra now keeps `av` below version 19, which
  faster-whisper 1.2.1 does not work with.

## [v26.10.17.2] - 2026-10-17

- Music report: it can now be fetched from the app (`GET /api/music-report`
  as JSON, CSV or HTML), and building it no longer blocks editing. CSV cells
  that start with `=`, `+`, `-` or `@` get a leading apostrophe so Excel does
  not run them as formulas.
- People and interviews can be deleted, as one undo step. Deleting a person
  also removes them from interviews, media and speaker maps, and undo brings
  all of it back.
- A damaged working file can be rebuilt from its original, checked by content
  hash. (The playback engine's "damaged" notice is not yet cleared by a
  rebuild.)
- Decoded audio for playback now counts against the memory budget with the
  other caches.
- The test suite can run where the default Numba cache folder is not writable.

## [v26.10.17.1] - 2026-10-17

- Music report times are whole seconds, and partial seconds round up: a 0.4 s
  sting is reported as one second. The out time is the in time plus the
  duration, so the three columns always agree.

## [v26.10.16.15] - 2026-10-16

- Music report: lists every piece of music the programme actually plays, with
  title, artist, composer, publisher, ISRC, in and out times, duration, and
  whether it plays under speech ("background") or on its own ("featured").
  Music that is muted, ducked away or under a muted speaker does not count.
  Output is a semicolon-separated CSV that Finnish Excel opens correctly, and
  a printable HTML table, in English or Finnish. Pieces with no title or artist
  are flagged in the report.
- Title, artist and the other tags are read from the music files when they are
  imported.
- The tests no longer depend on the machine's language or on the order they
  run in.

## [v26.10.16.14] - 2026-10-16

- Export: mix the whole edit, a selection, or each track as its own aligned
  file (dry or as heard) to WAV, FLAC or MP3, with optional loudness
  mastering. Export names are versioned and never overwrite; an unchanged
  export is skipped and points at the earlier file. Settings are remembered
  per project and each export is a history entry. Cancelling removes partial
  files. Available through `POST /api/export`; there is no export dialog yet.
- Background jobs: transcription runs as cancellable local jobs
  (faster-whisper) that yield to playback and user input, with progress in
  `GET /api/jobs` and on the live channel. A newer transcript is never
  overwritten; the job reports a conflict instead. Colab transcription is not
  available yet.
- Hindenburg sessions (`.nhsx`) can be imported: tracks, regions with gain,
  pan, mute and fades, and the transcription words with speaker labels.
  Missing or unreadable audio is reported per file and the rest still
  imports. Importing only; exporting back to Hindenburg is not built.
- Portable projects: linked media is found again on another machine through
  package-relative paths, media folders and learned path rewrites, and every
  candidate is checked by content hash. Relinking one file fixes the others
  under the same folder. Project data gains path fields (schema v3,
  migrated automatically).
- Projects can now report every used recording range in its original media
  clock, including ranges heard through excerpts.
- Muted and deeply ducked passages are marked inaudible; nearby uses on the
  same track are combined for downstream music reports, series tracking and
  change comparisons.

## [v26.10.16.13] - 2026-10-16

- People and interviews are now part of a project, added, edited and undone
  like any other change.
- Say whose voice is on a mic file, or map a mix's speaker labels to people;
  correcting the map never changes the transcript text.
- Files imported together are offered as one interview, in the same undo
  step as the import.
- Everything a person said can be listed, with recording ranges, in a project
  or across several.
- Series folders store people and interviews as one small file each, so sync
  conflicts stay local and are reported.
- Project format version 2: older projects are upgraded automatically after a
  backup, and older kuulas versions can still open them.

## [v26.10.16.12] - 2026-10-16

- The editor window's text and formatting layer exists (`ui/i18n.js`), so
  nothing built on it needs untranslated text: English and Finnish from the
  same catalog the server uses, plurals by language rules, Finnish decimal
  comma ("−2,5 dB", "12:34,567"), absolute times in Helsinki time with the
  zone named ("19.45 (Helsinki)", "7:45 pm Helsinki"), key names per
  platform and language (⌘ on a Mac, Ctrl elsewhere; "Välilyönti" in
  Finnish), and switching language without a reload.
- `GET /api/locales/<lang>` serves a language's catalog.
- On a Mac the language now follows the system's language list, not the
  Terminal's `LANG`, so a Finnish Mac gets Finnish messages even when
  Terminal says `en_US`. `LC_ALL` and `LC_MESSAGES` still override.
- Checks that keep it so: every key the UI uses must exist in the English
  catalog, and no UI code may put a literal text into a visible property.

## [v26.10.16.11] - 2026-10-16

- `kuulas open <folder>` opens a project (creating it if it does not exist)
  and serves it on this computer only (127.0.0.1, any free port), then opens
  the browser. There is still no editor window: the page says so, in
  English or Finnish by the browser's language. `--port` and `--no-browser`
  are available.
- The HTTP API the editor window will use exists: project state, edits,
  commands, undo/redo, history, restore, importing by path or by upload
  (with a per-file report of what came in, what failed and why), waveform
  tiles the browser caches, transcript words, transcript import, word
  correction and playback control.
- A live channel pushes what happened instead of the UI asking: the heard
  playback position, state-changed notices and audio warnings.
- Restoring an earlier step now adds a new step (it can be undone) instead
  of moving back; correcting a word of a transcript is one undo step.
- Errors reach the UI with a key and a translated text; the text follows
  the browser's language. An edit round trip on the hour-long, 1,204-clip
  project takes about 14 ms (budget 50 ms).

## [v26.10.16.10] - 2026-10-16

- Waveform overviews are computed once per recording at import, at five zoom
  levels; edits never recompute them.
- Auto-Silence and automix no longer re-read audio after an edit: each
  recording's levels are measured once and cached.
- Undo and redo of recent steps are instant (the last 64 states stay decoded).
- One memory budget (2 GB by default) for all caches, spilling to disk;
  cache hit rates are logged.
- Playback reads no longer touch the database or re-check files, so a
  changed or slow drive cannot stall the audio.

## [v26.10.16.9] - 2026-10-16

- Importing is fail-soft. One bad file no longer sinks a batch: each file
  gets its own result with the reason, and empty, unreadable, audio-less
  (video) and hung-decoder files are refused with a clear message.
- Truncated or damaged files import as far as they decode and are marked
  partial ("0:41 of 0:58"). Silent files are flagged; files with more than
  two channels are mixed down to stereo with a warning; a recorder start
  time over 24 h is ignored; RF64 files over 4 GB are read correctly.
- Free disk space is checked before decoding. A full disk or an unplugged
  source drive removes the half-written file and says how much space is
  needed or which drive vanished.

## [v26.10.16.8] - 2026-10-16

Playback exists, though there is still no app to press play in (the HTTP
API comes next). Not yet tried on real speakers: run
`uv run pytest -q tests/hardware -s` on the Mac and on Windows before
relying on it.

- Plays the project through the computer's default output (CoreAudio on a
  Mac, WASAPI on Windows), with the same mix as export. Play from anywhere,
  play a selection and stop at its end, stop, jump while playing; an edit
  made during playback is heard within one buffer (about 21 ms).
- The playhead position reported is what you are hearing, not what was
  just computed, so the display does not run ahead of the sound. Stopping
  leaves the playhead where you heard it.
- Audio problems cost a moment of sound, never the session: a block that
  fails plays as silence and is reported; a stream that dies or freezes
  (headphones unplugged, Bluetooth dropping) is reopened on the current
  output and playback pauses with a message; if playback falls behind, the
  buffer is doubled and a "playback is struggling" message appears instead
  of silent stuttering. A device that cannot play the project's sample
  rate gets converted audio, with a note; exports are unaffected.
- A recording whose stored audio is damaged in one place plays silence
  there, plays normally elsewhere, and is marked damaged with a message
  naming the file and the time. (Rebuilding it from the original is not
  offered yet.)
- Reference renders of eight small test projects now pin down what the
  mixer sounds like; any future playback engine must reproduce them.
- New dependency: soxr (sample-rate conversion for playback only).
- Not yet: following a change of the default output while the old one
  still works (picked up at the next play after half a minute idle).

## [v26.10.16.7] - 2026-10-16

There is still no app to open; this is the layer the app will talk to.

- Opening a project now gives one place that every change goes through:
  edit, undo, redo and jump to any earlier step, each change saved before it
  is acknowledged. Reopening after a crash resumes at the last edit.
- Importing several files at once puts each on its own track (mono as
  speech, stereo as music) as one undo step. Files imported together are
  treated as recorded together: placed by the recorder's own clock when the
  files carry one, and grouped in sync.
- Transcripts can be set and corrected as undoable steps; deleting words
  cuts the same stretch from every track.
- Auto-silence (optionally for chosen tracks), automix, relink and
  consolidate are available as project commands.
- Clicking solo through the tracks is a single undo step, and mute clicks
  on one track merge, instead of one step per click.
- Fixed: importing the same audio twice in one batch could clash while
  both copies were being encoded; the second now waits for the first.

## [v26.10.16.6] - 2026-10-16

- Sync groups now belong to the recordings, not to clips: marking clips in
  sync puts their whole files in the group, every edit of the project sees
  the same groups, and marking or unmarking undoes like any edit. Resync
  works as before.
- Recording times (transcript words, recorder start times, sync offsets)
  are kept on an exact clock that does not depend on the project's sample
  rate, so changing the rate later will not shift a word or a sync point.
- Audio files at an unusual sample rate the exact clock cannot hold (for
  example 37.8 kHz) are refused at import with a message saying to convert
  them first. Every common rate, 8 to 192 kHz, works.
- Projects from earlier development builds keep their sync groups when they
  are upgraded.

## [v26.10.16.5] - 2026-10-16

The project format kuulas will keep (format version 1). There is still no
app to open; this is what the app will save into.

- A project is a `Name.kuulas` folder: one database for every edit and its
  history, the audio beside it, rebuildable caches, and automatic backups.
- Transcripts, media and their names are shared by every edit of a project:
  a transcript correction made in one edit shows in all of them, and can be
  undone, unless someone has changed the same transcript again since (then
  kuulas refuses rather than throwing that change away).
- Every history step records who made it and on which computer, with an id
  that stays unique when a copy of the project comes back from a reviewer.
  Steps can be named (checkpoints).
- Opening a project that is open on another computer (via Dropbox or
  similar) opens it read-only, instead of corrupting it. A project left
  locked by a crash is taken over after two minutes, with a warning.
- Automatic backups every 10 minutes while there are changes: the last 12,
  plus the last one of each day for two weeks, in the project's `backups/`.
- A project made by a newer kuulas opens and keeps everything this version
  does not understand; one that needs a newer kuulas is refused with a
  message saying which version made it.
- Projects made by earlier development builds are upgraded on open, after a
  backup copy of their database.
- `kuulas info <folder>` shows a project's format, sizes, media (linked,
  copied, missing) and backup count.
- Waveform data is a cache: deleting `caches/` is safe; it is rebuilt.

## [v26.10.16.4] - 2026-10-16

- Error messages are in Finnish as well as English. kuulas follows the
  language of the computer (Finnish if it is set to Finnish, English
  otherwise). Edits that cannot be made, missing media, and transcription
  that needs an install all say what went wrong in that language.
- Messages from the speech pipeline (plug-ins, mastering, bleed removal) are
  in Finnish too.
- The app's own screens are still English until the interface is translated.

## [v26.10.16.3] - 2026-10-16

- Analysis of several speech tracks (what decides who is talking, for
  Auto-Silence and automixing) now runs one track per processor core. The
  result is the same as before, only faster on a multi-track project.

## [v26.10.16.2] - 2026-10-16

- Solo now works the way a mixing desk does: soloing a track hears it even
  when it is muted, and soloing another track unsolos the first. Hold the
  additive modifier to solo more than one track. A muted bus still silences
  its tracks, even when they are soloed.

## [v26.10.16.1] - 2026-10-16

First working core of kuulas. There is no app to open yet; this release is the
engine the app will be built on.

- Projects of tracks, clips, buses and a master, changed only through named
  edits: move, trim, split, ripple delete with crossfades, mute, fades, gain
  and pan, automation, sync groups, and selection-wide edits.
- Every edit is saved to disk before it counts, and undo keeps every branch,
  so nothing is lost after a crash or an undo.
- Import of audio files and video (audio track only), kept as lossless FLAC
  where the source allows it, with files identified by content, so renamed or
  moved files are recognised.
- Auto-Silence and automixing, using the podcast pipeline's speech detection.
- Transcript words that follow the audio, and cutting audio by deleting words.
