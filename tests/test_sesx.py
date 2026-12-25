"""Reading an Adobe Audition session (.sesx): the file alone, no project."""

import math
import random
from itertools import pairwise

import pytest

from kuulas import sesx

HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="no" ?>\n<!DOCTYPE sesx>\n'


def fader(kind, volume=1.0, static=1.0, keys=()):
    points = "".join(f'<parameterKeyframe sampleOffset="{at}" type="linear" '
                     f'value="{v}"/>' for at, v in keys)
    if points:
        points = f'<parameterKeyframes>{points}</parameterKeyframes>'
    return (f'<component componentID="Audition.Fader" id="{kind}" name="volume">'
            f'<parameter index="0" name="volume" parameterValue="{volume}">{points}'
            f'</parameter><parameter index="1" name="static gain" '
            f'parameterValue="{static}"/></component>')


def mute(kind, on=False, by_solo=False):
    return (f'<component componentID="Audition.Mute" id="{kind}" name="Mute">'
            f'<parameter index="0" parameterValue="{int(by_solo)}"/>'
            f'<parameter index="1" name="mute" parameterValue="{int(on)}"/></component>')


def pan(kind, value=0, component="Audition.StereoPanner", name="Pan", keys=""):
    return (f'<component componentID="{component}" id="{kind}" name="StereoPanner">'
            f'<parameter index="0" name="{name}" parameterValue="{value}">{keys}'
            '</parameter></component>')


def clip(ident, start, end, *, file=0, source=0, z=0, head=-1, tail=-1, fade_in=0,
         fade_out=0, name="take", looped="false", stretch="", parts=None):
    length = end - start
    if parts is None:
        parts = fader("clipGain") + mute("clipMute") + pan("clipPan")
    return (f'<audioClip crossFadeHeadClipID="{head}" crossFadeTailClipID="{tail}" '
            f'startPoint="{start}" endPoint="{end}" fileID="{file}" id="{ident}" '
            f'looped="{looped}" name="{name}" sourceInPoint="{source}" '
            f'sourceOutPoint="{source + length}" zOrder="{z}">{parts}'
            f'<fadeIn startPoint="0" endPoint="{fade_in}" shape="19" type="log"/>'
            f'<fadeOut startPoint="{length - fade_out}" endPoint="{length}" shape="19" '
            f'type="log"/>{stretch}</audioClip>')


def track(name, clips="", *, solo="false", parts=None, rack="", tag="audioTrack"):
    if parts is None:
        parts = fader("trackFader") + mute("trackMute") + pan("trackPan")
    return (f'<{tag} id="10001" index="1"><trackParameters><name>{name}</name>'
            f'</trackParameters><trackAudioParameters solo="{solo}">{parts}'
            f'</trackAudioParameters>{rack}{clips}</{tag}>')


def document(tracks, files=('0', 'a.wav'), rate="48000", mixing="", xmp=""):
    if isinstance(files, tuple):
        files = f'<file absolutePath="/x/{files[1]}" id="{files[0]}" ' \
                f'relativePath="{files[1]}"/>'
    if xmp:
        xmp = f"<xmpMetadata><![CDATA[{xmp}]]></xmpMetadata>"
    return (f'{HEAD}<sesx version="1.9"><session sampleRate="{rate}" duration="1">'
            f'<tracks>{tracks}</tracks><sessionState ctiPosition="0">{mixing}'
            f'</sessionState>{xmp}</session><files>{files}</files></sesx>')


def read(tmp_path, text):
    path = tmp_path / "s.sesx"
    path.write_text(text, encoding="utf-8-sig")
    return sesx.read(path)


def test_a_session_gives_its_rate_files_tracks_and_clips(tmp_path):
    got = read(tmp_path, document(
        track("Anna &amp; Bo", clip(3, 1000, 5000, source=200, fade_in=30, fade_out=40)),
        rate=" 44100 "))
    assert got.rate == 44100
    assert [(f.id, f.absolute, f.relative) for f in got.files] == [
        ("0", "/x/a.wav", "a.wav")]
    (one,) = got.tracks
    assert (one.name, one.gain_db, one.pan, one.mute, one.solo) == (
        "Anna & Bo", 0.0, 0.0, False, False)
    (piece,) = one.clips
    assert (piece.file, piece.start, piece.end, piece.source, piece.fade_in,
            piece.fade_out, piece.muted, piece.name) == (
        "0", 1000, 5000, 200, 30, 40, False, "take")


def test_levels_multiply_the_fader_and_the_static_gain_and_pan_is_a_fraction(tmp_path):
    on_clip = (fader("clipGain", 0.5, 2.0) + mute("clipMute", on=True)
               + pan("clipPan", -62.5))
    on_track = fader("trackFader", 0.1) + mute("trackMute", on=True) + pan("trackPan", 25)
    got = read(tmp_path, document(
        track("A", clip(0, 0, 100, parts=on_clip), parts=on_track)))
    (one,) = got.tracks
    assert one.gain_db == pytest.approx(-20)
    assert one.pan == 0.25
    assert one.mute
    (piece,) = one.clips
    assert piece.gain_db == pytest.approx(0)
    assert piece.pan == -0.625
    assert piece.muted


def test_a_silent_fader_is_the_floor_not_an_error(tmp_path):
    got = read(tmp_path, document(track(
        "A", clip(0, 0, 100), parts=fader("trackFader", 0) + mute("trackMute"))))
    assert got.tracks[0].gain_db == sesx.FLOOR_DB


def test_a_track_silenced_by_another_ones_solo_is_not_muted_itself(tmp_path):
    """Audition writes 1 in the mute's first parameter on every track that somebody
    else's solo silences: 59 tracks out of 59 in the sessions this was read from."""
    silenced = fader("trackFader") + mute("trackMute", by_solo=True)
    got = read(tmp_path, document(
        track("A", clip(0, 0, 100), solo="true")
        + track("B", clip(0, 0, 100), parts=silenced)))
    assert [(t.solo, t.mute) for t in got.tracks] == [(True, False), (False, False)]


@pytest.mark.parametrize(("value", "db"), [
    (0.65, 0.0), (0.502040803, -5.0109), (0.309090912, -14.4208), (0.240909040, -19.2557),
    (0.714717865, 2.0347), (0.788071036, 4.6325), (1.0, 15.0), (0.0, -120.0)])
def test_keyframe_values_follow_auditions_fader_scale(value, db):
    """The pairs are from real sessions, where the same clip carries both the point and
    the gain it gives."""
    assert sesx.fader_db(value) == pytest.approx(db, abs=2e-3)


def test_volume_points_are_on_the_recordings_clock_and_replace_the_fader(tmp_path):
    keys = [(500, 0.65), (700, 0.5)]
    parts = fader("clipGain", 0.3, 2.0, keys) + mute("clipMute")
    got = read(tmp_path, document(
        track("A", clip(0, 9000, 9400, source=400, parts=parts))))
    (piece,) = got.tracks[0].clips
    assert piece.gain_db == pytest.approx(20 * math.log10(2))
    assert piece.envelope[0] == (500, pytest.approx(0))
    assert piece.envelope[-1] == (700, pytest.approx(sesx.fader_db(0.5)))
    # A straight line on the fader is a curve in dB: the points in between follow it.
    for at, db in piece.envelope:
        place = 0.65 - (at - 500) / 200 * 0.15
        assert db == pytest.approx(sesx.fader_db(place), abs=0.05)
    assert list(piece.envelope) == sorted(piece.envelope)


def test_points_that_say_nothing_leave_no_envelope(tmp_path):
    parts = fader("clipGain", 1.0, 1.0, [(0, 0.65), (4000, 0.65)]) + mute("clipMute")
    got = read(tmp_path, document(track("A", clip(0, 0, 4000, parts=parts))))
    assert got.tracks[0].clips[0].envelope == ()


def test_a_tracks_volume_line_is_on_the_timeline(tmp_path):
    parts = fader("trackFader", 1, 0.5, [(100, 0.65), (900, 0.3)])
    got = read(tmp_path, document(track("A", clip(0, 0, 1000), parts=parts)))
    (one,) = got.tracks
    assert one.gain_db == pytest.approx(20 * math.log10(0.5))
    assert (one.automation[0][0], one.automation[-1][0]) == (100, 900)


def test_a_surround_panner_is_not_read_as_a_pan(tmp_path):
    parts = fader("trackFader") + pan("trackPan", 1.57, "Audition.StereoTo51Panner",
                                      "Pan: Angle")
    got = read(tmp_path, document(track("A", clip(0, 0, 100), parts=parts)))
    assert got.tracks[0].pan == 0


def cue(rows, rate="f48000", kind="Cue"):
    items = "".join(
        f'<rdf:li rdf:parseType="Resource"><xmpDM:startTime>{at}</xmpDM:startTime>'
        + (f"<xmpDM:duration>{length}</xmpDM:duration>" if length else "")
        + (f"<xmpDM:name>{name}</xmpDM:name>" if name else "") + "</rdf:li>"
        for at, length, name in rows)
    return (
        '<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>'
        '<x:xmpmeta xmlns:x="adobe:ns:meta/">'
        '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
        '<rdf:Description xmlns:xmpDM="http://ns.adobe.com/xmp/1.0/DynamicMedia/">'
        '<xmpDM:Tracks><rdf:Bag><rdf:li rdf:parseType="Resource">'
        f"<xmpDM:trackType>{kind}</xmpDM:trackType>"
        f"<xmpDM:frameRate>{rate}</xmpDM:frameRate>"
        f"<xmpDM:markers><rdf:Seq>{items}</rdf:Seq></xmpDM:markers>"
        "</rdf:li></rdf:Bag></xmpDM:Tracks></rdf:Description></rdf:RDF></x:xmpmeta>"
        '<?xpacket end="w"?>')


def test_markers_come_in_seconds_with_their_names_and_lengths(tmp_path):
    got = read(tmp_path, document(track("A", clip(0, 0, 100)), xmp=cue(
        [(96000, 0, "Intro"), (24000, 48000, "Ad &amp; more"), ("soon", 0, "bad"),
         (-5, 0, "before")])))
    assert [(m.start, m.length, m.name) for m in got.markers] == [
        (0.5, 1.0, "Ad & more"), (2.0, 0.0, "Intro")]


@pytest.mark.parametrize(("rate", "seconds"), [
    ("f48000", 2.0), ("f30000s1001", 96000 * 1001 / 30000), ("", 2.0), ("f0", 2.0),
    ("nonsense", 2.0), ("f1s0", 2.0)])
def test_a_marker_track_names_its_own_clock_or_uses_the_sessions(tmp_path, rate, seconds):
    got = read(tmp_path, document(track("A", clip(0, 0, 100)),
                                  xmp=cue([(96000, 0, "x")], rate)))
    assert got.markers[0].start == pytest.approx(seconds)


def test_damaged_marker_data_does_not_stop_the_import(tmp_path):
    got = read(tmp_path, document(track("A", clip(0, 0, 100)), xmp="<rdf:RDF"))
    assert got.markers == ()
    assert len(got.tracks[0].clips) == 1


def test_what_kuulas_cannot_carry_is_counted(tmp_path):
    rack = ('<effectsRack><slot powered="true" slotIndex="0"><component name="Hard '
            'Limiter"/></slot><slot powered="false" slotIndex="1"><component name="Off"/>'
            '</slot><component componentID="Audition.ComponentGroup" id="rackMix" '
            'powered="true"/></effectsRack>')
    eq = ('<component componentID="Audition.EQ" id="trackEQ" name="EQ" powered="true"/>')
    stretched = '<clipStretch stretchRatio="0.98" pitchAdjustment="0"/>'
    same = '<clipStretch stretchRatio="1" pitchAdjustment="0"/>'
    got = read(tmp_path, document(
        track("A", clip(0, 0, 100, stretch=stretched) + clip(1, 200, 300, stretch=same),
              rack=rack, parts=fader("trackFader") + eq)
        + track("Verb", rack=rack, tag="busTrack")
        + track("Master", rack=rack, tag="masterTrack")))
    assert got.effects == ("EQ", "Hard Limiter")
    assert got.stretched == 1
    assert [t.name for t in got.tracks] == ["A"]


def test_a_stretched_clip_reads_its_recording_at_its_own_speed(tmp_path):
    """Audition counts a stretched clip's place in its file in stretched frames: a whole
    file of 381183 frames at 1.0408675 ends at 396761 in the session it was read from."""
    stretched = '<clipStretch stretchRatio="2" pitchAdjustment="0"/>'
    got = read(tmp_path, document(
        track("A", clip(0, 1000, 5000, source=800, stretch=stretched))))
    (piece,) = got.tracks[0].clips
    assert (piece.start, piece.end, piece.source) == (1000, 3000, 400)


@pytest.mark.parametrize("text", [
    "", "<sesx", "<Session/>", HEAD + "<sesx version='1.9'/>", "ver 1",
    document(track("A", clip(0, 0, 100)), rate="0"),
    document(track("A", clip(0, 0, 100)), rate="fast"),
])
def test_a_file_that_is_no_audition_session_is_refused(tmp_path, text):
    with pytest.raises(sesx.SesxError):
        read(tmp_path, text)


def test_a_session_cannot_pull_in_another_file_or_blow_up(tmp_path):
    (tmp_path / "secret.txt").write_text("secret")
    bomb = ('<?xml version="1.0"?><!DOCTYPE sesx [<!ENTITY s SYSTEM "secret.txt">'
            '<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;">]>')
    text = document(track("&s;&b;", clip(0, 0, 100))).replace(HEAD, bomb)
    try:
        got = read(tmp_path, text)
    except sesx.SesxError:
        return
    assert "secret" not in got.tracks[0].name
    assert "aaaa" not in got.tracks[0].name


def test_a_file_too_big_to_be_a_session_is_not_read(tmp_path, monkeypatch):
    monkeypatch.setattr(sesx, "MAX_BYTES", 100)
    with pytest.raises(sesx.SesxError):
        read(tmp_path, document(track("A", clip(0, 0, 100))))


def test_a_clip_with_a_bad_number_is_left_out_and_counted(tmp_path):
    bad = clip(1, 0, 100).replace('startPoint="0" endPoint="100"',
                                  'startPoint="nan" endPoint="100"', 1)
    empty = clip(2, 500, 500)
    got = read(tmp_path, document(track("A", clip(0, 0, 100) + bad + empty)))
    assert len(got.tracks[0].clips) == 1
    assert got.unread == 2


# Where the recordings are.


def test_a_recording_is_found_by_its_relative_path_first(tmp_path):
    (tmp_path / "rec").mkdir()
    wanted = tmp_path / "rec" / "a b.wav"
    wanted.write_bytes(b"x")
    (tmp_path / "a b.wav").write_bytes(b"y")
    file = sesx.File("0", "C:\\old\\a b.wav", "rec\\a b.wav")
    assert sesx.locate(tmp_path / "s.sesx", file) == wanted


def test_a_session_moved_from_windows_finds_its_recordings_beside_it(tmp_path):
    folder = tmp_path / "Ep 1_Recorded"
    folder.mkdir()
    wanted = folder / "Track 1_001.wav"
    wanted.write_bytes(b"x")
    file = sesx.File("0", "C:\\Users\\a\\Ep 1\\Ep 1_Recorded\\Track 1_001.wav",
                     "../../elsewhere/Ep 1_Recorded/Track 1_001.wav")
    assert sesx.locate(tmp_path / "Ep 1.sesx", file) == wanted


def test_the_absolute_path_is_used_when_nothing_is_beside_the_session(tmp_path):
    (tmp_path / "far").mkdir()
    wanted = tmp_path / "far" / "a.wav"
    wanted.write_bytes(b"x")
    home = tmp_path / "home"
    home.mkdir()
    assert sesx.locate(home / "s.sesx", sesx.File("0", str(wanted), "")) == wanted


def test_a_recording_that_is_nowhere_and_a_network_path_are_not_found(tmp_path):
    for absolute, relative in (("C:\\gone.wav", "gone.wav"), ("", ""),
                               ("\\\\server\\share\\a.wav", ""), ("//server/a.wav", ""),
                               ("/x/\0.wav", "\0")):
        file = sesx.File("0", absolute, relative)
        assert sesx.locate(tmp_path / "s.sesx", file) is None


def test_a_file_is_named_by_the_last_part_of_its_path():
    assert sesx.File("0", "C:\\x\\Track 1.wav", "").name == "Track 1.wav"
    assert sesx.File("0", "", "../y/b.wav").name == "b.wav"
    assert sesx.File("7", "", "").name == "7"


# Audition's clips lie on top of each other; Kuulas's never do.


def piece(start, end, *, z=0, ident="0", source=None, **fields):
    return sesx.Clip(id=ident, file="0", start=start, end=end,
                     source=start + 10_000 if source is None else source, z=z, **fields)


def spans(clips):
    return [(c.id, c.start, c.end, c.source) for c in clips]


def test_clips_that_do_not_touch_are_left_alone():
    clips = [piece(100, 200, ident="b"), piece(0, 100, ident="a")]
    assert spans(sesx.lay(clips)) == [("a", 0, 100, 10_000), ("b", 100, 200, 10_100)]


def test_the_clip_on_top_is_heard_and_the_one_under_it_is_cut():
    under, top = piece(0, 100, ident="u"), piece(60, 160, z=1, ident="t")
    assert spans(sesx.lay([under, top])) == [
        ("u", 0, 60, 10_000), ("t", 60, 160, 10_060)]
    top, under = piece(0, 100, z=1, ident="u"), piece(60, 160, ident="t")
    assert spans(sesx.lay([top, under])) == [
        ("u", 0, 100, 10_000), ("t", 100, 160, 10_100)]


def test_a_clip_dropped_in_the_middle_leaves_both_ends_of_the_one_under_it():
    under = piece(0, 1000, ident="u", fade_in=50, fade_out=60)
    left, middle, right = sesx.lay([under, piece(400, 500, z=1, ident="t")])
    assert spans([left, middle, right]) == [
        ("u", 0, 400, 10_000), ("t", 400, 500, 10_400), ("u", 500, 1000, 10_500)]
    assert (left.fade_in, left.fade_out) == (50, 0)
    assert (right.fade_in, right.fade_out) == (0, 60)


def test_a_hidden_clip_goes_and_a_muted_one_never_hides_a_heard_one():
    assert [c.id for c in sesx.lay([piece(10, 20, ident="u"),
                                    piece(0, 100, z=1, ident="t")])] == ["t"]
    heard, muted = piece(0, 100, ident="h"), piece(50, 150, z=9, ident="m", muted=True)
    assert spans(sesx.lay([heard, muted])) == [
        ("h", 0, 100, 10_000), ("m", 100, 150, 10_100)]


def test_a_linked_crossfade_becomes_one_centred_on_a_join():
    """In Audition the two clips overlap by the fade; in Kuulas they meet in its middle
    and each plays half of it past the join. The same frames are heard."""
    left = piece(0, 1000, ident="a", tail="b", fade_out=101)
    right = piece(899, 2000, ident="b", head="a", z=1, fade_in=101)
    a, b = sesx.lay([left, right])
    assert (a.end, b.start) == (949, 949)
    assert b.source == right.source + 50
    assert (a.xfade_out, b.xfade_in) == (100, 100)
    assert (a.fade_out, b.fade_in) == (0, 0)


def test_a_clip_can_crossfade_at_both_ends():
    a = piece(0, 1000, ident="a", tail="b", fade_out=100)
    b = piece(900, 2000, ident="b", head="a", tail="c", fade_in=100, fade_out=200, z=1)
    c = piece(1800, 3000, ident="c", head="b", fade_in=200, z=2)
    got = sesx.lay([c, a, b])
    assert [(x.start, x.end) for x in got] == [(0, 950), (950, 1900), (1900, 3000)]
    assert [(x.xfade_in, x.xfade_out) for x in got] == [(0, 100), (100, 200), (200, 0)]


def test_a_crossfade_as_long_as_a_clip_falls_back_to_a_plain_cut():
    a = piece(0, 1000, ident="a", tail="b", fade_out=1000)
    b = piece(0, 1000, ident="b", head="a", z=1, fade_in=1000)
    got = sesx.lay([a, b])
    assert spans(got) == [("b", 0, 1000, 10_000)]
    assert got[0].xfade_in == 0


def test_laid_clips_never_overlap_whatever_the_pile():
    rng = random.Random(4)  # noqa: S311 - a repeatable pile, no secret
    for _ in range(300):
        pile = [piece(a := rng.randrange(0, 900), a + rng.randrange(1, 400),
                      z=rng.randrange(4), ident=str(i), muted=rng.random() < 0.2)
                for i in range(rng.randrange(1, 9))]
        got = sesx.lay(pile)
        for one, two in pairwise(got):
            assert one.end <= two.start
        by = {c.id: c for c in pile}
        heard = {f for c in pile if not c.muted for f in range(c.start, c.end)}
        assert heard == {f for c in got if not c.muted for f in range(c.start, c.end)}
        for c in got:
            assert c.end > c.start
            assert c.source - by[c.id].source == c.start - by[c.id].start


def test_sounding_overlaps_go_on_tracks_of_their_own(tmp_path):
    """Audition's "Play overlapping clips": all of them are heard, so none may be cut."""
    text = document(track("Mic", clip(0, 0, 100) + clip(1, 50, 150, z=1)
                          + clip(2, 200, 300, z=2)),
                    mixing='<mixingOptionState playOverlappingClips="true"/>')
    got = read(tmp_path, text)
    assert [(t.name, [(c.start, c.end) for c in t.clips]) for t in got.tracks] == [
        ("Mic", [(0, 100), (200, 300)]), ("Mic 2", [(50, 150)])]


def test_a_clip_can_be_moved_to_another_rate():
    one = piece(441, 882, source=44_100, fade_in=44, envelope=((44_100, -3.0),))
    got = sesx.at_rate(one, 48_000, 44_100)
    assert (got.start, got.end, got.source, got.fade_in) == (480, 960, 48_000, 48)
    assert got.envelope == ((48_000, -3.0),)
    assert sesx.at_rate(one, 48_000, 48_000) is one


# Looped clips.


def test_a_looped_clip_repeats_its_recording():
    clips = sesx.unroll(
        piece(1000, 1250, source=80, looped=True, fade_in=5, fade_out=7), 100)
    assert spans(clips) == [("0", 1000, 1020, 80), ("0", 1020, 1120, 0),
                            ("0", 1120, 1220, 0), ("0", 1220, 1250, 0)]
    assert [(c.fade_in, c.fade_out) for c in clips] == [(5, 0), (0, 0), (0, 0), (0, 7)]


def test_a_clip_inside_its_recording_is_one_clip_looped_or_not():
    one = piece(0, 100, source=0, looped=True)
    assert sesx.unroll(one, 100) == [one]
    longer = piece(0, 500, source=0)
    assert spans(sesx.unroll(longer, 100)) == [("0", 0, 100, 0)]
    assert sesx.unroll(piece(0, 50, source=100), 100) == []


def test_a_loop_of_almost_nothing_is_not_repeated_without_end():
    click = piece(0, 10_000_000, source=0, looped=True)
    assert len(sesx.unroll(click, 1)) == sesx.MAX_LOOPS


@pytest.mark.parametrize("gain", [1e6, 1e200])
def test_a_level_nobody_could_set_is_held_down(tmp_path, gain):
    parts = fader("clipGain", gain, gain)
    got = read(tmp_path, document(track("A", clip(0, 0, 100, parts=parts))))
    assert got.tracks[0].clips[0].gain_db == sesx.CEILING_DB


@pytest.mark.parametrize("ratio", ["1e-320", "1e-9", "1e300"])
def test_a_stretch_nobody_could_make_is_a_damaged_clip(tmp_path, ratio):
    stretch = f'<clipStretch stretchRatio="{ratio}" pitchAdjustment="0"/>'
    got = read(tmp_path, document(track("A", clip(0, 0, 100, stretch=stretch))))
    assert got.tracks[0].clips == ()
    assert got.unread == 1


def test_a_volume_point_beyond_any_recording_is_left_out(tmp_path):
    parts = fader("clipGain", 1, 1, [(1e300, 0.1), (5, 0.9), (50, 0.65)])
    got = read(tmp_path, document(track("A", clip(0, 0, 100, parts=parts))))
    points = got.tracks[0].clips[0].envelope
    assert (points[0][0], points[-1][0]) == (5, 50)


def pan_points(*points):
    return "<parameterKeyframes>" + "".join(
        f'<parameterKeyframe sampleOffset="{at}" type="linear" value="{v}"/>'
        for at, v in points) + "</parameterKeyframes>"


def test_a_pan_move_stays_where_it_began_and_is_counted(tmp_path):
    """The steady value beside the points is the playhead's place, not the start's: a real
    session has -50.1 beside points that go from 50.1 to -50.1."""
    moves = pan("clipPan", -50.1, keys=pan_points((900, 0.25), (0, 0.75)))
    still = pan("clipPan", 0, keys=pan_points((0, 0.25), (900, 0.25)))
    got = read(tmp_path, document(track(
        "A", clip(0, 0, 1000, parts=moves) + clip(1, 1000, 2000, parts=still))))
    assert [c.pan for c in got.tracks[0].clips] == [0.5, -0.5]
    assert got.panned == 1
