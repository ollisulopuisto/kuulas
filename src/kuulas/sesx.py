"""Adobe Audition sessions (.sesx), read only: tracks, clips, levels and markers.

Adobe publishes no description of the format. What is written here was read from 251
sessions that people have put in public repositories, made with Audition 5 to 25, and
checked against the values the same files repeat in another place:

- Times are whole samples at the session's rate, for clips and for the place in the file.
- A clip's volume points are on the recording's clock. Their value is the place on
  Audition's fader (0.65 is 0 dB, 1 is +15 dB), and a straight line on the fader is not
  a straight line in dB: ``fader_db`` and ``_curve``.
- Clips on one track may lie on top of each other, and only the top one is heard. In
  Kuulas they never overlap, so ``lay`` cuts away what cannot be heard. Two clips linked
  by a crossfade become a crossfade at a join.
- A mute's first parameter only says that another track's solo silences this one.
- Markers are in the XMP packet, each kind with its own clock.

The file is somebody else's data: no entity, DTD or network, a limit on its size, and a
clip whose numbers make no sense is left out and counted.
"""

from __future__ import annotations

import math
from bisect import bisect_left, bisect_right
from dataclasses import dataclass, replace
from itertools import pairwise
from pathlib import Path, PurePosixPath

from lxml import etree

#: The biggest real session read so far is 345 kB; a day-long one stays far below this.
MAX_BYTES = 64 * 1024 * 1024
#: Nothing real starts a week into a session; a number like that is damage.
MAX_SECONDS = 7 * 24 * 3600
#: How many times a looped clip may repeat its recording.
MAX_LOOPS = 2000
FLOOR_DB = -120.0
#: Audition's own controls end far below this; a level above it is damage, not a wish.
CEILING_DB = 60.0
#: Audition stretches between about a tenth and ten times.
_STRETCH = (0.01, 100.0)
#: How far a straight line in dB may stray from Audition's own line, in dB.
_CURVE_DB = 0.05
#: Volume points at or under this are silence: following the curve further says nothing.
_QUIET_DB = -60.0

_UNITY = 0.65
_STEREO_PAN = "Audition.StereoPanner"
#: The points of a part's first parameter: a fader's or a panner's place.
_POINTS = "parameter[@index='0']/parameterKeyframes/parameterKeyframe"
_STEEPNESS = -15 / math.log10(2 - 1 / _UNITY)

_RDF = "{http://www.w3.org/1999/02/22-rdf-syntax-ns#}"
_DM = "{http://ns.adobe.com/xmp/1.0/DynamicMedia/}"


class SesxError(ValueError):
    """The file is not a session that can be read."""


@dataclass(frozen=True)
class File:
    id: str
    absolute: str
    relative: str

    @property
    def name(self) -> str:
        for path in (self.absolute, self.relative):
            if parts := _parts(path):
                return parts[-1]
        return self.id


@dataclass(frozen=True)
class Clip:
    """Frames at the session's rate; ``source`` is the place in the recording."""

    id: str
    file: str
    start: int
    end: int
    source: int
    name: str = ""
    gain_db: float = 0.0
    pan: float = 0.0
    muted: bool = False
    fade_in: int = 0
    fade_out: int = 0
    envelope: tuple[tuple[int, float], ...] = ()
    looped: bool = False
    z: int = 0
    #: The clip this one crossfades from and the one it crossfades to, or "".
    head: str = ""
    tail: str = ""
    xfade_in: int = 0
    xfade_out: int = 0


@dataclass(frozen=True)
class Track:
    name: str
    gain_db: float = 0.0
    pan: float = 0.0
    mute: bool = False
    solo: bool = False
    automation: tuple[tuple[int, float], ...] = ()
    clips: tuple[Clip, ...] = ()


@dataclass(frozen=True)
class Marker:
    """In seconds, as its clock need not be the session's."""

    start: float
    length: float
    name: str


@dataclass(frozen=True)
class Sesx:
    rate: int
    files: tuple[File, ...]
    tracks: tuple[Track, ...]
    markers: tuple[Marker, ...]
    #: What Kuulas cannot carry, to tell the user: the effects that were on, how many
    #: clips were time-stretched or pitch-shifted, how many clips and tracks move in the
    #: stereo picture, and how many clips could not be read.
    effects: tuple[str, ...]
    stretched: int
    panned: int
    unread: int


def fader_db(value: float) -> float:
    """dB at a place on Audition's fader (0..1)."""
    place = min(1.0, value) / _UNITY
    if place <= 0:
        return FLOOR_DB
    if place <= 1:
        return max(FLOOR_DB, _STEEPNESS * math.log10(place))
    return -_STEEPNESS * math.log10(2 - place)


def read(path: str | Path) -> Sesx:
    """Read a session file; ``SesxError`` when it is not one."""
    root = _root(Path(path))
    session = root.find("session")
    tracks = session.find("tracks") if session is not None else None
    rate = _number(session.get("sampleRate")) if session is not None else None
    if root.tag != "sesx" or tracks is None or not rate or not 1000 <= rate <= 1_000_000:
        raise SesxError  # some other XML
    rate = round(rate)
    reader = _Reader(rate)
    mixing = session.find("sessionState/mixingOptionState")
    together = mixing is not None and mixing.get("playOverlappingClips") == "true"
    out = []
    for elem in tracks:
        if not isinstance(elem.tag, str):
            continue  # a comment
        reader.note_effects(elem)
        if elem.tag == "audioTrack":
            track = reader.track(elem)
            out.extend(_side_by_side(track) if together else (track,))
    return Sesx(
        rate=rate,
        files=tuple(File(e.get("id", ""), e.get("absolutePath") or "",
                         e.get("relativePath") or "")
                    for e in root.findall("files/file")),
        tracks=tuple(out),
        markers=_markers(session.findtext("xmpMetadata"), rate),
        effects=tuple(sorted(reader.effects, key=str.casefold)),
        stretched=reader.stretched, panned=reader.panned, unread=reader.unread)


def _parser() -> etree.XMLParser:
    return etree.XMLParser(resolve_entities=False, no_network=True, load_dtd=False,
                           huge_tree=False)


def _root(path: Path):
    try:
        with path.open("rb") as f:
            data = f.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES:
            raise SesxError
        return etree.fromstring(data, _parser())
    except (OSError, etree.XMLSyntaxError) as e:
        raise SesxError from e


def _number(text: str | None) -> float | None:
    try:
        value = float(text)
    except (TypeError, ValueError):
        return None
    return value if math.isfinite(value) else None


class _Reader:
    def __init__(self, rate: int):
        self.last = MAX_SECONDS * rate
        self.effects: set[str] = set()
        self.stretched = 0
        self.panned = 0
        self.unread = 0

    def note_effects(self, track) -> None:
        for slot in track.iter("slot"):
            effect = slot.find("component")
            if (effect is not None and slot.get("powered") != "false"
                    and effect.get("powered") != "false"):
                self.effects.add(effect.get("name") or "?")
        for part in track.findall("trackAudioParameters/component"):
            if part.get("id") == "trackEQ" and part.get("powered") == "true":
                self.effects.add("EQ")

    def pan(self, part) -> float:
        place, moves = _pan(part)
        self.panned += moves
        return place

    def track(self, elem) -> Track:
        mixer = elem.find("trackAudioParameters")
        parts = _parts_by_id(mixer)
        gain, automation = _volume(parts.get("trackFader"), self.last)
        clips = []
        for one in elem.findall("audioClip"):
            clip = self.clip(one)
            if clip is None:
                self.unread += 1
            else:
                clips.append(clip)
        return Track(
            name=(elem.findtext("trackParameters/name") or "").strip(),
            gain_db=gain, automation=automation, pan=self.pan(parts.get("trackPan")),
            mute=_muted(parts.get("trackMute")),
            solo=mixer is not None and mixer.get("solo") == "true", clips=tuple(clips))

    def clip(self, elem) -> Clip | None:
        start, end, source = (_number(elem.get(name)) for name in (
            "startPoint", "endPoint", "sourceInPoint"))
        if (start is None or end is None or source is None
                or not 0 <= start < end <= self.last or not 0 <= source <= self.last):
            return None
        parts = _parts_by_id(elem)
        gain, envelope = _volume(parts.get("clipGain"), self.last)
        fade_in, fade_out = elem.find("fadeIn"), elem.find("fadeOut")
        clip = Clip(
            id=elem.get("id", ""), file=elem.get("fileID", ""),
            start=round(start), end=round(end), source=round(source),
            name=(elem.get("name") or "").strip(), gain_db=gain, envelope=envelope,
            pan=self.pan(parts.get("clipPan")), muted=_muted(parts.get("clipMute")),
            fade_in=_length(fade_in), fade_out=_length(fade_out),
            looped=elem.get("looped") == "true",
            z=round(_number(elem.get("zOrder")) or 0),
            head=_link(elem.get("crossFadeHeadClipID")),
            tail=_link(elem.get("crossFadeTailClipID")))
        return self._own_speed(clip, elem.find("clipStretch"))

    def _own_speed(self, clip: Clip, stretch) -> Clip | None:
        """A stretched clip at its recording's own speed, from the same words: Audition
        counts its place in the file, and its points, in stretched samples."""
        ratio = _number(stretch.get("stretchRatio")) if stretch is not None else None
        pitch = _number(stretch.get("pitchAdjustment")) if stretch is not None else None
        if ratio is None or ratio <= 0:
            ratio = 1.0
        if not _STRETCH[0] <= ratio <= _STRETCH[1]:
            return None
        if ratio != 1 or pitch:
            self.stretched += 1
        if ratio == 1:
            return clip
        length = clip.end - clip.start
        length = min(length, round(length / ratio))
        if length <= 0:
            return None
        return replace(
            clip, end=clip.start + length, source=round(clip.source / ratio),
            envelope=tuple((round(at / ratio), db) for at, db in clip.envelope))


def _parts_by_id(elem) -> dict:
    if elem is None:
        return {}
    return {part.get("id"): part for part in elem.findall("component")}


def _value(part, index: str, default: float) -> float:
    if part is None:
        return default
    for one in part.findall("parameter"):
        if one.get("index") == index:
            value = _number(one.get("parameterValue"))
            return default if value is None else value
    return default


def _muted(part) -> bool:
    return _value(part, "1", 0) != 0


def _pan(part) -> tuple[float, bool]:
    """The place in the stereo picture, -1 to 1, and whether it moves from there. Points
    run from 0 to 1; the steady value beside them is only where the playhead was."""
    if part is None:
        return 0.0, False
    # Old versions name the part and give it no componentID.
    if (part.get("componentID") or f"Audition.{part.get('name')}") != _STEREO_PAN:
        return 0.0, False
    points = []
    for key in part.iterfind(_POINTS):
        at, value = _number(key.get("sampleOffset")), _number(key.get("value"))
        if at is not None and value is not None:
            points.append((at, value * 2 - 1))
    points.sort()
    place = points[0][1] if points else _value(part, "0", 0) / 100
    return max(-1.0, min(1.0, place)), len({value for _, value in points}) > 1


def _volume(part, last: float) -> tuple[float, tuple[tuple[int, float], ...]]:
    """A fader's steady gain in dB and its points; points replace the fader's place.
    A point past ``last`` frames is damage."""
    fader, steady = _value(part, "0", 1), _value(part, "1", 1)
    keys = {}
    if part is not None:
        for key in part.iterfind(_POINTS):
            at, value = _number(key.get("sampleOffset")), _number(key.get("value"))
            if at is not None and value is not None and abs(at) <= last:
                keys[round(at)] = max(0.0, min(1.0, value))
    if len(set(keys.values())) > 1:
        return _db(steady), _curve(sorted(keys.items()))
    if keys:  # the points all say one level
        return _add(_db(steady), fader_db(next(iter(keys.values())))), ()
    return _db(fader * steady), ()


def _db(gain: float) -> float:
    if gain <= 0:
        return FLOOR_DB
    return min(CEILING_DB, max(FLOOR_DB, 20 * math.log10(gain)))


def _add(a: float, b: float) -> float:
    total = a + b
    return max(FLOOR_DB, 0.0 if abs(total) < 1e-6 else total)


def _curve(keys) -> tuple[tuple[int, float], ...]:
    """Fader points as dB points. Audition moves the fader evenly from one point to the
    next, which bends in dB, so points are added until straight lines follow it."""
    out = [(keys[0][0], fader_db(keys[0][1]))]
    for (first, a), (last, b) in pairwise(keys):
        todo = [(first, a, last, b)]
        while todo:
            left, low, right, high = todo.pop()
            middle, place = (left + right) // 2, (low + high) / 2
            ends = fader_db(low), fader_db(high)
            bend = abs(fader_db(place) - sum(ends) / 2)
            if bend > _CURVE_DB and right - left > 2 and max(ends) > _QUIET_DB:
                place = low + (high - low) * (middle - left) / (right - left)
                todo += [(middle, place, right, high), (left, low, middle, place)]
            else:
                out.append((right, ends[1]))
    return tuple(out)


def _length(fade) -> int:
    if fade is None:
        return 0
    start, end = _number(fade.get("startPoint")), _number(fade.get("endPoint"))
    if start is None or end is None:
        return 0
    return max(0, round(end - start))


def _link(ident: str | None) -> str:
    return "" if ident in (None, "-1") else ident


def _markers(packet: str | None, rate: int) -> tuple[Marker, ...]:
    """The session's markers, from its XMP packet. A damaged packet has none: markers are
    no reason to refuse the audio."""
    if not packet:
        return ()
    try:
        root = etree.fromstring(packet.strip().encode(), _parser())
    except (etree.XMLSyntaxError, ValueError):
        return ()
    out = []
    for tracks in root.iter(_DM + "Tracks"):
        for track in map(_described, tracks.iterfind(f"{_RDF}Bag/{_RDF}li")):
            clock = _clock(_field(track, "frameRate"), rate)
            rows = track.iterfind(f"{_DM}markers/{_RDF}Seq/{_RDF}li")
            for marker in map(_described, rows):
                start = _number(_field(marker, "startTime"))
                if start is None or not 0 <= start / clock <= MAX_SECONDS:
                    continue
                length = _number(_field(marker, "duration")) or 0
                out.append(Marker(start / clock, max(0.0, length / clock),
                                  (_field(marker, "name") or "").strip()))
    return tuple(sorted(out, key=lambda m: m.start))


def _described(item):
    """RDF writes a record's fields in the list item, or in a Description inside it."""
    inner = item.find(_RDF + "Description")
    return item if inner is None else inner


def _field(item, name: str) -> str | None:
    """... and each field as an element or as an attribute."""
    return item.findtext(_DM + name) or item.get(_DM + name)


def _clock(text: str | None, rate: int) -> float:
    """Ticks a second from XMP's "f48000" or "f30000s1001"."""
    ticks, _, base = (text or "").removeprefix("f").partition("s")
    ticks, base = _number(ticks), _number(base or "1")
    return ticks / base if (ticks or 0) > 0 and (base or 0) > 0 else float(rate)


def _parts(path: str) -> list[str]:
    return [p for p in path.replace("\\", "/").split("/") if p and p != "."]


def locate(session: str | Path, file: File, alone: bool = True) -> Path | None:
    """The recording a session means: beside the session first, as sessions get moved
    with their folder, then where it was. ``alone``: no other file of the session has the
    same name, so the name on its own is enough to know it by."""
    folder = Path(session).parent
    tries = []
    relative = file.relative.replace("\\", "/")
    if relative and not PurePosixPath(relative).is_absolute() and ":" not in relative[:2]:
        tries.append(folder / relative)
    # "…/Ep 1/Ep 1_Recorded/a.wav" beside the session: Ep 1_Recorded/a.wav, then a.wav.
    for path in (file.relative, file.absolute):
        parts = [p for p in _parts(path) if p != ".." and not p.endswith(":")]
        tries += [folder.joinpath(*parts[i:])
                  for i in range(len(parts) - (0 if alone else 1))]
    if file.absolute.startswith("/") and not file.absolute.startswith("//"):
        tries.append(Path(file.absolute))
    for path in tries:
        if _is_file(path):
            return path
    if alone and _parts(file.absolute or file.relative):
        try:
            inside = [d for d in sorted(folder.iterdir()) if d.is_dir()]
        except OSError:
            inside = []
        for path in inside:
            if _is_file(path / file.name):
                return path / file.name
    return None


def _is_file(path: Path) -> bool:
    try:
        return path.is_file()
    except (OSError, ValueError):  # a name no file system takes
        return False


def at_rate(clip: Clip, rate: int, session_rate: int) -> Clip:
    """The clip with its frames counted at ``rate`` instead of the session's."""
    if rate == session_rate:
        return clip
    return replace(
        clip, envelope=points_at_rate(clip.envelope, rate, session_rate),
        **{name: round(getattr(clip, name) * rate / session_rate)
           for name in ("start", "end", "source", "fade_in", "fade_out")})


def points_at_rate(points, rate: int, session_rate: int) -> tuple:
    return tuple((round(at * rate / session_rate), db) for at, db in points)


def unroll(clip: Clip, frames: int) -> list[Clip]:
    """The clip as pieces that lie inside a recording of ``frames``: a looped one starts
    over at its end, any other stops there."""
    out = []
    at, source = clip.start, clip.source
    if clip.looped and frames > 0:
        source %= frames
    while at < clip.end and source < frames and len(out) < MAX_LOOPS:
        end = min(clip.end, at + frames - source)
        out.append(replace(clip, start=at, end=end, source=source))
        at, source = end, 0
        if not clip.looped:
            break
    return [replace(one, **_inner_edges(i > 0, i < len(out) - 1))
            for i, one in enumerate(out)]


def _inner_edges(front: bool, back: bool) -> dict:
    """What a piece of a clip loses at an edge that is not the clip's own."""
    lost = {}
    if front:
        lost |= {"fade_in": 0, "head": "", "xfade_in": 0}
    if back:
        lost |= {"fade_out": 0, "tail": "", "xfade_out": 0}
    return lost


def lay(clips) -> list[Clip]:
    """One track's clips so that none overlap, in order: what Audition plays, no more."""
    clips = _join_crossfades(sorted(clips, key=lambda c: (c.start, c.z)))
    taken: list[tuple[int, int]] = []  # sorted, apart
    out = []
    # The top clip first. A muted clip never hides one that is heard.
    for clip in sorted(clips, key=lambda c: (not c.muted, c.z, c.start), reverse=True):
        lo = bisect_right(taken, clip.start, key=lambda r: r[1])
        hi = bisect_left(taken, clip.end, key=lambda r: r[0])
        at = clip.start
        for start, end in (*taken[lo:hi], (clip.end, clip.end)):
            if start > at:
                out.append(replace(
                    clip, start=at, end=start, source=clip.source + at - clip.start,
                    **_inner_edges(at > clip.start, start < clip.end)))
            at = max(at, end)
        taken[lo:hi] = [(min([clip.start, *(r[0] for r in taken[lo:hi])]),
                         max([clip.end, *(r[1] for r in taken[lo:hi])]))]
    out.sort(key=lambda c: c.start)
    return _drop_lone_crossfades(out)


def _join_crossfades(clips: list[Clip]) -> list[Clip]:
    out = list(clips)
    index = {c.id: i for i, c in enumerate(clips)}
    for i, right in enumerate(clips):
        j = index.get(right.head) if right.head else None
        if j is None or clips[j].tail != right.id:
            continue
        left = clips[j]
        shared = left.end - right.start
        if not (left.start < right.start and shared > 0 and left.end < right.end) or (
                left.muted or right.muted):
            continue
        middle = right.start + shared // 2
        if out[j].start >= middle or middle >= out[i].end:
            continue
        fade = shared - shared % 2
        out[j] = replace(out[j], end=middle, fade_out=0, xfade_out=fade)
        out[i] = replace(out[i], start=middle, fade_in=0, xfade_in=fade,
                         source=out[i].source + middle - out[i].start)
    return out


def _drop_lone_crossfades(clips: list[Clip]) -> list[Clip]:
    """A crossfade whose other side was cut away by a clip on top is only a cut."""
    out = list(clips)
    for i, clip in enumerate(clips):
        if clip.xfade_in and not (i and clips[i - 1].end == clip.start
                                  and clips[i - 1].xfade_out):
            out[i] = replace(out[i], xfade_in=0)
        if clip.xfade_out and not (i + 1 < len(clips) and clips[i + 1].start == clip.end
                                   and clips[i + 1].xfade_in):
            out[i] = replace(out[i], xfade_out=0)
    return out


def _side_by_side(track: Track) -> list[Track]:
    """The track, and as many copies as it takes for every overlapping clip to be heard
    (Audition's "Play overlapping clips"). Crossfades stay where they are."""
    lanes: list[list[Clip]] = []
    for clip in sorted(track.clips, key=lambda c: (c.start, c.z)):
        for lane in lanes:
            last = lane[-1]
            if last.end <= clip.start or (clip.head and clip.head == last.id
                                          and last.tail == clip.id):
                lane.append(clip)
                break
        else:
            lanes.append([clip])
    return [replace(track, name=track.name if i == 0 else f"{track.name} {i + 1}".strip(),
                    clips=tuple(lane)) for i, lane in enumerate(lanes or [[]])]
