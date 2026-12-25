"""The sync overview must stay the per-clip answer, without per-clip rescans.

``sync_state.overview`` runs after every edit (the drift badges). It used to
call ``ops.synced_start`` once per clip, and each call rescanned every clip
for the group's main pieces, re-sorted them, re-derived the displaced pieces
and re-scored every main piece: O(clips^2) on a split-up project. These tests
pin the overview to the brute-force per-clip answer over generated projects
(including displaced main pieces, excerpts, free clips and a second group)
and bound the repeated work structurally, by counting calls, not by timing.
"""

import random

from kuulas import ops, sync_state
from kuulas.clock import frames_to_flicks
from kuulas.model import Clip, Media, Project, SyncGroup, Track

RATE = 8000
LENGTH = 8000
STEP = 9000
BASE = 20000


def brute_overview(p):
    found = []
    for track in p.tracks:
        for clip in track.clips:
            s = sync_state.sync_state(p, clip)
            if s.state != sync_state.IN_SYNC:
                found.append(
                    sync_state.Drift(clip.id, track.id, clip.start,
                                     s.offset, s.state))
    return sorted(found, key=lambda d: (d.start, d.clip_id))


def generated(rng):
    media = []
    tracks = []
    groups = []
    for gi in range(rng.choice([1, 1, 2])):
        main = f"g{gi}main"
        partners = [f"g{gi}p{j}" for j in range(rng.randint(1, 3))]
        origins = {m: rng.choice([0, 2000, -3000]) for m in partners}
        media.append(Media(id=main, name=f"{main}.wav", channels=1,
                           frames=10 * RATE * 60))
        media += [Media(id=m, name=f"{m}.wav", channels=1,
                        frames=10 * RATE * 60) for m in partners]
        media.append(Media(id=f"g{gi}xmain", name="x.wav", channels=1,
                           frames=10 * RATE * 60, excerpt_of=main,
                           excerpt_start_flicks=frames_to_flicks(4000, RATE)))
        media.append(Media(id=f"g{gi}xpart", name="y.wav", channels=1,
                           frames=10 * RATE * 60, excerpt_of=partners[0],
                           excerpt_start_flicks=frames_to_flicks(2000, RATE)))
        groups.append(SyncGroup(
            id=f"g{gi}", main=main,
            members=((main, 0), *sorted(
                (m, frames_to_flicks(o, RATE)) for m, o in origins.items()))))
        pieces = rng.randint(6, 14)
        clock = 0
        clocks = []
        main_clips = []
        for i in range(pieces):
            if rng.random() < 0.35:
                clock = rng.choice([0, 0, -1000, 1500, 3000])
            clocks.append(clock)
            offset = BASE + i * STEP
            main_clips.append(Clip(
                id=f"{main}-{i}", media=main, start=offset + clock,
                offset=offset,
                length=rng.choice([LENGTH, LENGTH, LENGTH, 0, 3 * LENGTH])))
        tracks.append(Track(id=f"t{main}", name=main, clips=tuple(main_clips)))
        for m in partners:
            clips = []
            for i in range(pieces):
                if rng.random() < 0.2:
                    continue
                recorded = BASE + i * STEP
                drift = rng.choice([0, 0, 0, 700, -1200, clocks[i]])
                clips.append(Clip(
                    id=f"{m}-{i}", media=m, start=recorded + drift,
                    offset=recorded - origins[m],
                    length=rng.choice([LENGTH, LENGTH, LENGTH // 2, 0]),
                    free=rng.random() < 0.15))
            tracks.append(Track(id=f"t{m}", name=m, clips=tuple(clips)))
        for x in (f"g{gi}xmain", f"g{gi}xpart"):
            clips = tuple(
                Clip(id=f"{x}-{i}", media=x,
                     start=BASE + i * STEP + rng.choice([0, 900, -900]),
                     offset=i * STEP, length=LENGTH // 2,
                     free=rng.random() < 0.2)
                for i in range(rng.randint(1, 4)))
            tracks.append(Track(id=f"t{x}", name=x, clips=clips))
    media.append(Media(id="music", name="music.wav", channels=2,
                       frames=10 * RATE * 60))
    media.append(Media(id="ghost", name="ghost.wav", channels=1,
                       frames=10 * RATE * 60, excerpt_of="missing-original",
                       excerpt_start_flicks=frames_to_flicks(1000, RATE)))
    tracks.append(Track(id="tmusic", name="music", clips=tuple(
        Clip(id=f"music-{i}", media="music", start=BASE + i * STEP,
             offset=i * STEP, length=LENGTH) for i in range(3))))
    tracks.append(Track(id="tghost", name="ghost", clips=(
        Clip(id="ghost-0", media="ghost", start=BASE, offset=0,
             length=LENGTH),)))
    rng.shuffle(tracks)
    return Project(rate=RATE, media=tuple(media), tracks=tuple(tracks),
                   sync_groups=tuple(groups))


def edge_projects():
    """Hand cases for the per-clip parts of the displaced-piece rule."""
    def project(main_pieces, partner_clips):
        main_clips = tuple(
            Clip(id=f"main-{i}", media="main", start=start, offset=offset,
                 length=LENGTH)
            for i, (start, offset) in enumerate(main_pieces))
        return Project(
            rate=RATE,
            media=(Media(id="main", name="main.wav", channels=1,
                         frames=10 * RATE * 60),
                   Media(id="part", name="part.wav", channels=1,
                         frames=10 * RATE * 60),
                   Media(id="other", name="other.wav", channels=1,
                         frames=10 * RATE * 60)),
            tracks=(Track(id="tmain", name="main", clips=main_clips),
                    Track(id="tpart", name="part", clips=partner_clips[0]),
                    Track(id="tother", name="other", clips=partner_clips[1])),
            sync_groups=(SyncGroup(id="g", main="main",
                                   members=(("main", 0), ("other", 0),
                                            ("part", 0))),))

    # A trailing lone main piece on a shifted clock, one main piece on the
    # kept clock: the sole covering witness is the evaluated partner clip
    # itself, so it cannot testify, and its clock does not outvote either.
    sole_witness = project(
        [(0, 0), (STEP + 3000, STEP)],
        ((Clip(id="part-0", media="part", start=STEP, offset=STEP,
               length=LENGTH),),
         (Clip(id="other-0", media="other", start=0, offset=0,
               length=LENGTH),)))
    # The same trailing piece against three kept-clock pieces, covered only
    # by a free partner clip: free clips do not witness, but the evaluated
    # clip's own kept clock outvotes the lone piece.
    free_candidate = project(
        [(0, 0), (STEP, STEP), (2 * STEP, 2 * STEP),
         (3 * STEP + 3000, 3 * STEP)],
        ((Clip(id="part-0", media="part", start=3 * STEP, offset=3 * STEP,
               length=LENGTH, free=True),),
         (Clip(id="other-0", media="other", start=0, offset=0,
               length=LENGTH),)))
    # Partner pieces the main recording does not cover at all: in a cut gap,
    # past its end, and zero-length inside it. No main piece overlaps them,
    # so the reference choice falls to the nearest pieces and tie-breaks.
    uncovered = project(
        [(0, 0), (2 * STEP, 2 * STEP)],
        ((Clip(id="part-0", media="part", start=STEP, offset=STEP,
               length=LENGTH),
          Clip(id="part-1", media="part", start=5 * STEP, offset=5 * STEP,
               length=LENGTH),
          Clip(id="part-2", media="part", start=1000, offset=1000,
               length=0)),
         (Clip(id="other-0", media="other", start=0, offset=0,
               length=LENGTH),)))
    return [sole_witness, free_candidate, uncovered]


def test_overview_matches_the_per_clip_answer():
    rng = random.Random(20261216)  # noqa: S311 - seeded test data, not crypto
    projects = [generated(rng) for _ in range(40)] + edge_projects()
    for p in projects:
        want = brute_overview(p)
        assert sync_state.overview(p) == want


def test_overview_does_not_rescan_per_clip(monkeypatch):
    # 4 tracks x 300 clips in one sync group, the main tail shifted as one
    # block (two clocks). Per-clip rescans made this O(clips^2): hundreds of
    # thousands of sync_member calls and one displaced-piece derivation per
    # non-main clip. The overview may derive each group's reference once.
    tracks = []
    for ti in range(4):
        clips = []
        for i in range(300):
            start = i * STEP
            if ti == 0 and i >= 150:
                start -= 1000
            clips.append(Clip(id=f"c{ti}-{i}", media=f"m{ti}", start=start,
                              offset=i * STEP, length=LENGTH))
        tracks.append(Track(id=f"t{ti}", name=f"T{ti}", clips=tuple(clips)))
    p = Project(
        rate=RATE,
        media=tuple(Media(id=f"m{i}", name=f"m{i}.wav", channels=1,
                          frames=10 * RATE * 60) for i in range(4)),
        tracks=tuple(tracks),
        sync_groups=(SyncGroup(id="g", main="m0",
                               members=tuple((f"m{i}", 0)
                                             for i in range(4))),))
    calls = {"sync_member": 0, "displaced": 0}
    real_member = Project.sync_member
    real_displaced = ops._independently_displaced

    def counting_member(self, media_id):
        calls["sync_member"] += 1
        return real_member(self, media_id)

    def counting_displaced(*args):
        calls["displaced"] += 1
        return real_displaced(*args)

    monkeypatch.setattr(Project, "sync_member", counting_member)
    monkeypatch.setattr(ops, "_independently_displaced", counting_displaced)
    sync_state.overview(p)
    assert calls["displaced"] <= 4
    assert calls["sync_member"] <= 200


def test_lone_pieces_are_not_all_asked_again_for_every_clip(monkeypatch):
    # Every ripple cut puts the rest of the recording on a clock of its own, so in a long
    # episode every main piece is a lone one: 1,050 of them, asked for each of 3,150
    # clips, held the overview for a second after each cut (2026-12-25).
    tracks = tuple(
        Track(id=f"t{ti}", name=f"T{ti}", clips=tuple(
            Clip(id=f"c{ti}-{i}", media=f"m{ti}", start=i * (STEP - 500),
                 offset=i * STEP, length=LENGTH) for i in range(300)))
        for ti in range(4))
    p = Project(
        rate=RATE,
        media=tuple(Media(id=f"m{i}", name=f"m{i}.wav", channels=1,
                          frames=10 * RATE * 60) for i in range(4)),
        tracks=tracks,
        sync_groups=(SyncGroup(id="g", main="m0",
                               members=tuple((f"m{i}", 0) for i in range(4))),))
    asked = 0
    real = ops._lone_displaced

    def counting(*args):
        nonlocal asked
        asked += 1
        return real(*args)

    monkeypatch.setattr(ops, "_lone_displaced", counting)
    assert sync_state.overview(p) == []
    assert asked <= 2 * 1200  # it was 300 * 900
