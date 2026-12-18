"""Undo trees and crash safety, in ``project.sqlite`` (docs/FORMAT.md, v1).

Every edit is a node holding the *whole* resulting edit state, written and
fsynced before the edit is acknowledged. So:

* A crash loses nothing that was on screen: reopening resumes at the last
  committed node.
* Undo never destroys: an edit after undo starts a new branch, and every
  earlier state stays reachable with ``goto``.
* Replaying needs no code: states are stored, not recomputed, so a change
  to an edit's code cannot rewrite old history. The op that made a step is
  kept beside it as an audit trail only.

States are stored once each, by the hash of their canonical JSON, so undo,
redo and restore cycles cost nothing.

**Two kinds of state.** *Edit state* (tracks, clips, buses, master) belongs
to one edit; a project can hold several edits, each with its own tree.
*Material* (media rows, sync groups, transcripts, speaker names) is shared
by every edit. ``state`` puts the two together: the edit's tracks plus
every media row, the sync groups and the project rate. A commit whose state
has other sync groups than the material changes the material
(``ops.mark_in_sync``). Material is versioned too (``material_revs``): a
step that changed it records ``material_from`` and ``material_to``, and
undoing that step moves the material back, but only if nobody has changed
it since. Otherwise the undo is refused rather than silently throwing away
the later change.
"""

from __future__ import annotations

import copy
import getpass
import json
import socket
import sqlite3
from collections import OrderedDict
from collections.abc import Callable, Iterator
from dataclasses import replace
from datetime import datetime
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from . import db as dbm
from . import people as peoplem
from .clock import flicks_to_frames, frames_to_flicks
from .memory import BUDGET, MemoryBudget
from .messages import KuulasError, t
from .model import Media, Project, SyncGroup

#: The material root of a new project. Unknown keys a newer version adds
#: are kept, because roots are updated key by key, never rebuilt.
#: ``people``/``interviews``: id -> record (``people.Person``/``Interview``);
#: ``media_person``: media id -> person id; ``speakers``: transcript revision
#: (as text) -> {speaker label: person id}.
EMPTY_MATERIAL: dict[str, Any] = {"transcripts": {}, "speakers": {}, "sync": {},
                                  "people": {}, "interviews": {}, "media_person": {},
                                  "music_info": {}}

MAIN_EDIT = "main"

#: Decoded edit states kept so that undo, redo and goto never decompress
#: (WP36): the last this many distinct states this History has touched.
DECODED_STATES = 64


def _state_bytes(p: Project) -> int:
    """A rough size for the memory budget: a Project is a few small objects
    per clip, track and envelope point. The budget needs the right order of
    magnitude, not the byte."""
    clips = sum(len(t.clips) for t in p.tracks)
    return 2048 + 600 * clips + 1200 * len(p.tracks)


class HistoryError(KuulasError, RuntimeError):
    """The history cannot make this move; nothing changed."""


def helsinki_now() -> str:
    """Current time in Helsinki formatted as 'DD.MM. HH.MM Helsinki'."""
    now = datetime.now(ZoneInfo("Europe/Helsinki"))
    return now.strftime("%d.%m. %H.%M Helsinki")


def _parse_context(raw: str | dict | None) -> dict | None:
    if raw is None:
        return None
    if isinstance(raw, dict):
        return raw
    try:
        return json.loads(raw)
    except (json.JSONDecodeError, TypeError):
        return None


class UndoInfo(dict):
    """Context and session-marker info returned by undo, redo, and restore."""

    def __init__(
        self,
        context: dict | None = None,
        *,
        marker: str | None = None,
        step: dict | None = None,
    ):
        super().__init__(context or {})
        self.context = context
        self.marker = marker
        self.step = step

    def __bool__(self) -> bool:
        return True


def edit_dict(p: Project) -> dict:
    """The part of ``p`` that belongs to one edit: everything but material."""
    d = p.to_dict()
    del d["media"], d["rate"], d["sync_groups"]
    return d


def sync_root(groups: tuple[SyncGroup, ...]) -> dict:
    """Sync groups as the material root holds them (docs/FORMAT.md):
    ``{group: {"main": media, "members": {media: origin_flicks}}}``."""
    out = {}
    for g in groups:
        d = g.to_dict()
        out[d.pop("id")] = d
    return out


def sync_groups(root: dict) -> tuple[SyncGroup, ...]:
    return tuple(SyncGroup.from_dict({**g, "id": gid})
                 for gid, g in sorted(root.get("sync", {}).items()))


def edit_blob(p: Project) -> tuple[str, bytes]:
    """``(hash, stored bytes)`` of ``p``'s edit state, as History keeps it."""
    return dbm.pack(edit_dict(p))


def default_author(db) -> str:
    """The person's name from the project settings, else the login name."""
    settings = json.loads(dbm.meta(db, "settings") or "{}")
    if settings.get("author"):
        return str(settings["author"])
    try:
        return getpass.getuser()
    except (OSError, KeyError):
        # No login name (a service account, some containers): unnamed.
        return ""


def media_from_row(row: dict, rate: int) -> Media:
    frames = row["source_frames"]
    if row["source_rate"] != rate:
        frames = flicks_to_frames(frames_to_flicks(frames, row["source_rate"]), rate)
    extra = json.loads(row["extra"] or "{}")
    variant_of = extra.pop("variant_of", None)
    variant = extra.pop("variant", "")
    return Media(id=row["id"], name=row["name"], channels=row["channels"],
                 frames=frames, sha256=row["sha256"],
                 time_ref_flicks=row["time_ref_flicks"], excerpt_of=row["excerpt_of"],
                 excerpt_start_flicks=row["excerpt_start_flicks"] or 0,
                 variant_of=variant_of, variant=variant, extra=extra)


def _rows(cursor) -> list[dict]:
    names = [c[0] for c in cursor.description]
    return [dict(zip(names, r, strict=True)) for r in cursor.fetchall()]


class History:
    """One edit's undo tree, and the project's material.

    ``path`` is the ``project.sqlite`` file. ``edit`` picks which edit's
    tree this object moves in. ``read_only``: opened while another machine
    holds the lock (``package``); every write is refused.
    """

    def __init__(self, path: str | Path, initial: Project | None = None, *,
                 edit: str = MAIN_EDIT, author: str | None = None,
                 machine: str | None = None, read_only: bool = False,
                 locked_by: str | None = None, budget: MemoryBudget | None = None):
        self.path = Path(path)
        self.budget = BUDGET if budget is None else budget
        #: Hashes of the decoded states this History has put in the budget,
        #: least recently used first; the oldest beyond ``DECODED_STATES``
        #: are dropped from it.
        self._recent: OrderedDict[str, None] = OrderedDict()
        self.read_only = read_only
        self.locked_by = locked_by
        self.db = dbm.connect(self.path, read_only=read_only)
        if not read_only:
            dbm.ensure_schema(self.db, (initial or Project()).rate)
        self.rate = int(dbm.meta(self.db, "project_rate") or Project().rate)
        self.author = default_author(self.db) if author is None else author
        self.machine = machine or socket.gethostname()
        self._coalesce: str | None = None
        #: Called with no arguments before a state with a gate is written
        #: (``package`` raises the manifest's ``min_reader`` here, WP44).
        self.on_gate: Callable[[], None] | None = None
        self.on_clip_silence: Callable[[], None] | None = None
        #: Bumped on every write; ``package`` backs up when it has moved.
        self.generation = 0
        if not read_only and dbm.meta(self.db, "material_head") is None:
            self._create(initial or Project())
        self.edit = edit
        row = self.db.execute("select head from edits where id=?", (edit,)).fetchone()
        if row is None:
            raise HistoryError("error.history.no_edit", edit=edit)
        self.head: str = row[0]
        self._edit_state = self._load(self.head)
        self._composed: Project | None = None
        self._seen_version: int | None = None
        #: ``(head node, data version, dict)`` of the last serialised state, so
        #: a commit and the state answer after it serialise once, not twice.
        self._state_dict_cache: tuple[str, int, dict] | None = None
        #: The head's ancestors, once ``sides`` has asked (``_ancestors``).
        self._past: set[str] | None = None
        #: Whether this edit holds any restore step, once asked (``_has_restores``).
        self._restores: bool | None = None
        #: Asked before a step is added or the head moves, with the op's name (empty for
        #: undo, redo and restore); it raises to refuse. The session sets it, to pause
        #: edits while a take records (owner, 2026-10-23). Material-only steps pass.
        self.edit_guard: Callable[[str], None] | None = None

    def _create(self, initial: Project) -> None:
        now = dbm.utc_now()
        with dbm.tx(self.db):
            root = dbm.put_blob(self.db, "material", EMPTY_MATERIAL)
            cur = self.db.execute(
                "insert into material_revs(parent, label, root, created_utc)"
                " values (null, 'new project', ?, ?)", (root, now))
            dbm.set_meta(self.db, "material_head", str(cur.lastrowid))
            self.db.execute("insert into edits(id, name, created_utc) values (?, ?, ?)",
                            (MAIN_EDIT, t("history.main_edit"), now))
            node = self._insert(MAIN_EDIT, None, "new project", initial)
            self.db.execute("update edits set head=? where id=?", (node, MAIN_EDIT))

    # -- storage ---------------------------------------------------------

    def _insert(self, edit: str, parent: str | None, label: str, state: Project, *,
                op: dict | None = None, context: Any = None,
                material: tuple[int, int] | None = None) -> str:
        node = dbm.uuid7()
        d = state.to_dict()
        edit_state = {k: v for k, v in d.items()
                      if k not in ("media", "rate", "sync_groups")}
        state_hash = dbm.put_blob(self.db, "edit-state", edit_state)
        self._state_dict_cache = (node, self._data_version(), d)
        mf, mt = material or (None, None)
        self.db.execute(
            "insert into nodes(id, edit, parent, author, machine, label, op, state,"
            " material_from, material_to, context, created_utc)"
            " values (?,?,?,?,?,?,?,?,?,?,?,?)",
            (node, edit, parent, self.author, self.machine, label,
             json.dumps(op or {}), state_hash, mf, mt,
             None if context is None else json.dumps(context), dbm.utc_now()))
        return node

    def _node(self, node: str) -> dict:
        rows = _rows(self.db.execute("select * from nodes where id=?", (node,)))
        if not rows:
            raise KeyError(node)
        r = rows[0]
        r["context"] = _parse_context(r.get("context"))
        return r

    def _load(self, node: str) -> Project:
        digest = self._node(node)["state"]
        cached = self.budget.get("states", self._state_key(digest))
        if cached is not None:
            self._touch(digest)
            return cached
        d = dbm.get_blob(self.db, digest)
        # Sync groups come from the material (an edit state written by
        # 26.10.16.5 still has its own; the material's win).
        state = Project.from_dict({**d, "rate": self.rate, "sync_groups": []})
        self._remember(digest, state)
        return state

    # -- decoded states (WP36) ------------------------------------------------
    # Keyed by the state's own hash, so an entry can never be stale: a
    # coalesced drag stores a new hash, and the old one is simply not asked for.

    def _state_key(self, digest: str) -> str:
        return f"{digest}@{self.rate}"

    def _touch(self, digest: str) -> None:
        self._recent.pop(digest, None)
        self._recent[digest] = None
        while len(self._recent) > DECODED_STATES:
            old, _ = self._recent.popitem(last=False)
            self.budget.discard("states", self._state_key(old))

    def _remember(self, digest: str, state: Project) -> None:
        self.budget.put("states", self._state_key(digest), state, _state_bytes(state))
        self._touch(digest)

    @property
    def edit_hash(self) -> str:
        """Hash of this edit's current state: equal hash, equal edit state."""
        return self._node(self.head)["state"]

    def _parent(self, node: str) -> str | None:
        return self._node(node)["parent"]

    def _children(self, node: str) -> list[str]:
        rows = self.db.execute(
            "select id from nodes where edit=? and parent=? order by id",
            (self.edit, node)).fetchall()
        return [r[0] for r in rows]

    def _check_writable(self) -> None:
        if self.read_only:
            raise HistoryError("error.history.read_only", host=self.locked_by or "?")

    def _written(self) -> None:
        self.generation += 1
        self._composed = None

    # -- the composed state ------------------------------------------------

    def media_rows(self) -> list[dict]:
        return _rows(self.db.execute("select * from media order by added_utc, id"))

    def _data_version(self) -> int:
        """The connection's view of other writers' commits (pragma data_version)."""
        return self.db.execute("pragma data_version").fetchone()[0]

    def state_dict(self) -> dict:
        """``state.to_dict()``, memoized on (head node, data version).

        A commit serializes the state it writes and leaves the dict here, so
        the state answer right after an edit does not serialize the same
        project a second time (measured -33% on commit+answer serialization
        at 2 800 clips). A move of the head or another connection's write
        misses and recomputes. The dict is shared and must not be changed.
        """
        version = self._data_version()
        cached = self._state_dict_cache
        if (cached is not None and cached[0] == self.head
                and cached[1] == version and version == self._seen_version):
            return cached[2]
        d = self.state.to_dict()
        self._state_dict_cache = (self.head, self._seen_version, d)
        return d

    @property
    def state(self) -> Project:
        """This edit's state with the material every edit shares (media rows).

        Rebuilt when any connection changed the database (an import by the
        media store, an edit in another window), so it is never stale.
        """
        version = self.db.execute("pragma data_version").fetchone()[0]
        if self._composed is None or version != self._seen_version:
            root = self.material
            owner = root.get("media_person", {})
            timings = root.get("media_timing", {})
            music_edits = root.get("music_info", {})
            media_list = []
            for r in self.media_rows():
                m = media_from_row(r, self.rate)
                person = owner.get(m.id, "")
                timing = timings.get(m.id, "")
                if m.id in music_edits:
                    base_info = dict(m.extra.get("music_info") or {})
                    base_info.update(music_edits[m.id])
                    extra = {**m.extra, "music_info": base_info}
                    m = replace(m, person=person, timing=timing, extra=extra)
                else:
                    m = replace(m, person=person, timing=timing)
                media_list.append(m)
            self._composed = replace(self._edit_state, media=tuple(media_list),
                                     sync_groups=sync_groups(root))
            self._seen_version = version
        return self._composed

    # -- material ----------------------------------------------------------

    @property
    def material_head(self) -> int:
        return int(dbm.meta(self.db, "material_head") or 0)

    @property
    def material(self) -> dict:
        """The current material root: transcript per media, speaker names."""
        row = self.db.execute("select root from material_revs where id=?",
                              (self.material_head,)).fetchone()
        # Roots are immutable and keyed by their hash; hand out a copy so a
        # caller that edits what it got cannot change the cached one.
        root = self.budget.fetch("material", row[0],
                                 lambda: dbm.get_blob(self.db, row[0]), nbytes=4096)
        return copy.deepcopy({**EMPTY_MATERIAL, **root})

    def _material_rev(self, root: dict, label: str) -> tuple[int, int]:
        """A new material revision after the current head; ``(from, to)``."""
        before = self.material_head
        digest = dbm.put_blob(self.db, "material", root)
        cur = self.db.execute(
            "insert into material_revs(parent, label, root, created_utc)"
            " values (?,?,?,?)",
            (before, label, digest, dbm.utc_now()))
        after = int(cur.lastrowid)
        dbm.set_meta(self.db, "material_head", str(after))
        return before, after

    # -- edits -----------------------------------------------------------

    def commit(self, label: str, state: Project, coalesce: str | None = None, *,
               op: dict | None = None, context: Any = None,
               material: dict | None = None) -> None:
        """Record ``state`` as the result of an edit.

        ``coalesce``: consecutive commits with the same key (one slider drag,
        one nudge run) replace each other, so they undo as one step. Any
        undo/redo/goto, or an edit with another key, ends the run.

        ``material``: the new material root, when this step changes material
        (a transcript correction). It becomes one revision, undone with the step.
        ``op`` (``{"name", "args"}``) and ``context`` (UI state for undo, WP8)
        are stored with the step.
        """
        self._check_writable()
        if self.edit_guard is not None:
            self.edit_guard((op or {}).get("name", ""))
        # Clips that keep the mic open stay open after any edit (trim, move, a new gate).
        from . import ops  # noqa: PLC0415 - ops does not import the history; kept lazy
        state = ops.normalize_ungated(state)
        self._note_gate(state)
        self._note_clip_silence(state)
        if state.rate != self.rate:
            raise HistoryError("error.history.rate_change", rate=state.rate,
                               project_rate=self.rate)
        known = {r[0] for r in self.db.execute("select id from media")}
        for m in state.media:
            if m.id not in known:
                raise HistoryError("error.history.media_not_imported", media_id=m.id)
        current = self.material
        root = {**(current if material is None else material),
                "sync": sync_root(state.sync_groups)}
        changes_material = root != current
        with dbm.tx(self.db):
            head = self._node(self.head)
            if (coalesce is not None and coalesce == self._coalesce
                    and not changes_material and head["material_to"] is None):
                old = head["state"]
                d = state.to_dict()
                edit_state = {k: v for k, v in d.items()
                              if k not in ("media", "rate", "sync_groups")}
                digest = dbm.put_blob(self.db, "edit-state", edit_state)
                self._state_dict_cache = (self.head, self._data_version(), d)
                self.db.execute(
                    "update nodes set label=?, state=?, op=?, context=?, created_utc=?"
                    " where id=?",
                    (label, digest, json.dumps(op or {}),
                     None if context is None else json.dumps(context),
                     dbm.utc_now(), self.head))
                # A drag passes through many states nobody can return to.
                self.db.execute(
                    "delete from blobs where hash=? and kind='edit-state'"
                    " and not exists (select 1 from nodes where state=?)", (old, old))
            else:
                moved = self._material_rev(root, label) if changes_material else None
                old = self.head
                new = self._insert(self.edit, old, label, state, op=op,
                                   context=context, material=moved)
                self.db.execute("update edits set head=? where id=?", (new, self.edit))
                self.head = new
                self._moved(old, [], [], new)
                if changes_material:
                    # The caller's state holds the old material (media person,
                    # timing, tags); the composed state will differ.
                    self._state_dict_cache = None
        self._coalesce = coalesce
        self._edit_state = replace(state, media=(), sync_groups=())
        self._remember(self.edit_hash, self._edit_state)
        self._written()

    def _note_gate(self, state: Project) -> None:
        if self.on_gate is not None and any(t.gate for t in state.tracks):
            self.on_gate()

    def _note_clip_silence(self, state: Project) -> None:
        if (self.on_clip_silence is not None and
                any(c.auto_silence for t in state.tracks for c in t.clips)):
            self.on_clip_silence()

    def _path(self, target: str) -> tuple[list[dict], list[dict]]:
        """Steps to undo (head first) and redo (top first) to reach ``target``."""
        if self.head == target:
            return ([], [])
        head_row = self._node(self.head)
        if head_row["parent"] == target:
            return ([head_row], [])
        target_row = self._node(target)
        if target_row["parent"] == self.head:
            return ([], [target_row])

        def chain(node: str | None) -> list[dict]:
            out = []
            while node is not None:
                row = self._node(node)
                out.append(row)
                node = row["parent"]
            return out
        up, down = chain(self.head), chain(target)
        shared = {r["id"] for r in up} & {r["id"] for r in down}
        return ([r for r in up if r["id"] not in shared],
                [r for r in reversed(down) if r["id"] not in shared])

    def _move(self, node: str) -> None:
        self._check_writable()
        try:
            target = self._node(node)
        except KeyError:
            raise HistoryError("error.history.no_step", node=node) from None
        if target["edit"] != self.edit:
            raise HistoryError("error.history.no_step", node=node)
        up, down = self._path(node)
        with dbm.tx(self.db):
            material = self.material_head
            for row in up:
                if row["material_to"] is not None:
                    if material != row["material_to"]:
                        raise HistoryError("error.history.material_changed",
                                           label=row["label"])
                    material = row["material_from"]
            for row in down:
                if row["material_to"] is not None:
                    if material != row["material_from"]:
                        raise HistoryError("error.history.material_changed",
                                           label=row["label"])
                    material = row["material_to"]
            dbm.set_meta(self.db, "material_head", str(material))
            self.db.execute("update edits set head=? where id=?", (node, self.edit))
        self._edit_state = self._load(node)
        self._moved(self.head, [r["id"] for r in up], [r["id"] for r in down], node)
        self.head, self._coalesce = node, None
        self._written()

    def is_marker(self, node: dict | str) -> bool:
        """Whether a history node is a session marker (opened / closed)."""
        if isinstance(node, str):
            try:
                node = self._node(node)
            except KeyError:
                return False
        op = node.get("op", {})
        if isinstance(op, str):
            try:
                op = json.loads(op)
            except (json.JSONDecodeError, TypeError):
                op = {}
        return op.get("name") == "marker"

    def session_opened(self, time_str: str | None = None) -> str:
        """Record opening the project as a session marker."""
        t_str = time_str or helsinki_now()
        self.commit(
            t("history.opened", time=t_str),
            self.state,
            op={"name": "marker", "args": {"kind": "opened", "time": t_str}},
        )
        return self.head

    def session_closed(self) -> str:
        """Record closing the project as a session marker."""
        self.commit(
            t("history.closed"),
            self.state,
            op={"name": "marker", "args": {"kind": "closed"}},
        )
        return self.head

    @property
    def can_undo(self) -> bool:
        curr = self.head
        while True:
            parent = self._parent(curr)
            if parent is None:
                return False
            curr_node = self._node(curr)
            if not self.is_marker(curr_node):
                return True
            curr = parent

    @property
    def can_redo(self) -> bool:
        curr = self.head
        while True:
            children = self._children(curr)
            if not children:
                return False
            child_id = children[-1]
            child_node = self._node(child_id)
            if not self.is_marker(child_node):
                return True
            curr = child_id

    def undo(self) -> UndoInfo | None:
        if not self.can_undo:
            return None
        if self.edit_guard is not None:
            self.edit_guard("")
        curr = self.head
        crossed_marker = None
        target = None
        undone_node = None

        while True:
            parent = self._parent(curr)
            if parent is None:
                break
            curr_node = self._node(curr)
            if self.is_marker(curr_node):
                if crossed_marker is None:
                    crossed_marker = curr_node["label"]
                curr = parent
            else:
                undone_node = curr_node
                target = parent
                break

        if target is None or undone_node is None:
            return None

        self._move(target)
        ctx = _parse_context(undone_node.get("context"))
        return UndoInfo(ctx, marker=crossed_marker, step=undone_node)

    def redo(self) -> UndoInfo | None:
        if not self.can_redo:
            return None
        if self.edit_guard is not None:
            self.edit_guard("")
        curr = self.head
        crossed_marker = None
        target = None
        redone_node = None

        while True:
            children = self._children(curr)
            if not children:
                break
            child_id = children[-1]
            child_node = self._node(child_id)
            if self.is_marker(child_node):
                if crossed_marker is None:
                    crossed_marker = child_node["label"]
                curr = child_id
            else:
                redone_node = child_node
                target = child_id
                break

        if target is None or redone_node is None:
            return None

        self._move(target)
        ctx = _parse_context(redone_node.get("context"))
        return UndoInfo(ctx, marker=crossed_marker, step=redone_node)

    def goto(self, node: str) -> None:
        self._move(str(node))

    def restore(self, node: str) -> UndoInfo:
        """Make the project equal to ``node``'s state by adding a step, not by
        moving the head (WP8): the state left behind stays one Undo away. The
        material (media, sync groups) is not rewound: it is what it is now."""
        if self.edit_guard is not None:
            self.edit_guard("")
        self._check_writable()
        try:
            target = self._node(str(node))
        except KeyError:
            raise HistoryError("error.history.no_step", node=node) from None
        if target["edit"] != self.edit:
            raise HistoryError("error.history.no_step", node=node)
        now = self.state
        state = replace(self._load(target["id"]), media=now.media,
                        sync_groups=now.sync_groups)
        self.commit(t("history.restored", label=target["label"]), state,
                    op={"name": "restore", "args": {"node": target["id"]}})
        self._restores = True
        ctx = _parse_context(target.get("context"))
        return UndoInfo(ctx, step=target)

    def recent(self, limit: int = 200) -> list[tuple[dict, Project]]:
        """The last ``limit`` steps on the way to the head, oldest first, each
        with the project it produced (sync groups as of now: they are material,
        not part of an edit state). The step before the first is not included."""
        rows = []
        node: str | None = self.head
        while node is not None and len(rows) < limit:
            row = self._node(node)
            rows.append(row)
            node = row["parent"]
        groups = self.state.sync_groups
        out = []
        for row in reversed(rows):
            row["op"] = json.loads(row["op"])
            out.append((row, replace(self._load(row["id"]), sync_groups=groups)))
        return out

    def nodes(self) -> list[dict]:
        cur = self.db.execute(
            "select json_group_array(json_object("
            "'id', id, 'parent', parent, 'label', label, 'author', author, "
            "'machine', machine, "
            "'op', case when op is not null and json_valid(op) then json(op)"
            " else json_object() end, "
            "'created', created_utc, 'material_from', material_from,"
            " 'material_to', material_to, "
            "'context', case when context is not null and json_valid(context) "
            "then json(context) else null end"
            ") order by id) from nodes where edit=?",
            (self.edit,),
        )
        raw = cur.fetchone()[0]
        return json.loads(raw) if raw else []

    def project_at(self, node: str) -> Project:
        """Read an edit snapshot without moving the head, including other branches."""
        if self.db.execute("select 1 from nodes where id=? and edit=?",
                           (node, self.edit)).fetchone() is None:
            raise HistoryError("error.history.no_step", node=node)
        return self._load(node)

    def edit_states(self) -> Iterator[Project]:
        """Yield each distinct saved state across all edits and history branches.

        Shared media operations use this to preserve source ranges any edit can
        restore. The states are loaded one at a time so a long history stays
        within the decoded-state cache budget.
        """
        nodes = [row[0] for row in self.db.execute(
            "select min(id) from nodes group by state order by min(id)"
        )]
        for node in nodes:
            yield self._load(node)

    def restored_step(self, node: str) -> dict | None:
        """The step whose state ``node`` holds: ``node`` itself, or, while it is a
        restore, its target. ``{"id", "op", "label"}``; None for an unknown id."""
        seen: set[str] = set()
        while node not in seen:
            seen.add(node)
            row = self.db.execute("select op, label from nodes where id=? and edit=?",
                                  (node, self.edit)).fetchone()
            if row is None:
                return None
            op = _parse_context(row[0]) or {}
            restore = op.get("name") == "restore"
            target = (op.get("args") or {}).get("node") if restore else None
            if target is None:
                return {"id": node, "op": op, "label": row[1]}
            node = str(target)
        return None

    def nodes_page(self, limit: int, before: str | None = None,
                   saved: bool = False) -> list[dict]:
        """A page of steps in this edit, newest first (for the history panel).

        ``limit``: maximum number of steps to return.
        ``before``: step id to page backwards from (steps older than ``before``).
        ``saved``: only the steps that carry a checkpoint (the "Saved versions" filter);
        done here, not in the UI, so paging does not run dry between sparse hits.
        """
        limit = max(0, int(limit))
        if limit == 0:
            return []
        where = "edit=?"
        args: list = [self.edit]
        if before is not None:
            where += " and id < ?"
            args.append(before)
        if saved:
            where += " and id in (select node from checkpoints)"
        cur = self.db.execute(
            "select json_group_array(json_object("  # noqa: S608
            "'id', id, 'parent', parent, 'label', label, 'author', author, "
            "'machine', machine, "
            "'op', case when op is not null and json_valid(op) then json(op)"
            " else json_object() end, "
            "'created', created_utc, 'material_from', material_from,"
            " 'material_to', material_to, "
            "'context', case when context is not null and json_valid(context) "
            "then json(context) else null end"
            ")) from ("
            "select id, parent, label, author, machine, op, created_utc, "
            "material_from, material_to, context from nodes where "
            + where  # fixed fragments chosen above, never user text
            + " order by id desc limit ?)",
            (*args, limit),
        )
        raw = cur.fetchone()[0]
        return json.loads(raw) if raw else []

    def story(self, head: str | None = None) -> tuple[list[dict], list[dict]]:
        """What the statistics (WP70) read: the steps from the start of this
        edit to ``head``, oldest first, as ``{"name", "args", "created"}`` (steps
        undone and left behind on another branch are not in it), and every
        checkpoint of the edit as ``{"kind", "created_utc"}``.

        Read on a connection of its own, so a long history never makes the
        caller hold the session lock; WAL lets it read beside the writer. The
        coalesced run of a drag is one step with its last time. Undo leaves
        nothing behind (the head moves), so there is no undo count to read.
        """
        head = head or self.head
        try:
            db = dbm.connect(self.path, read_only=True)
        except sqlite3.Error:  # cannot open a second reader: use ours
            db = self.db
        try:
            rows = db.execute(
                "with recursive chain(id, parent, op, created_utc) as ("
                " select id, parent, op, created_utc from nodes where id=?"
                " union all select n.id, n.parent, n.op, n.created_utc"
                " from nodes n join chain c on n.id = c.parent)"
                " select op, created_utc from chain order by id",
                (head,)).fetchall()
            checkpoints = _rows(db.execute(
                "select c.kind, c.created_utc from checkpoints c"
                " join nodes n on n.id = c.node where n.edit=?"
                " order by c.created_utc", (self.edit,)))
        finally:
            if db is not self.db:
                db.close()
        steps = []
        for raw, created in rows:
            op = _parse_context(raw) or {}
            steps.append({"name": op.get("name"), "args": op.get("args") or {},
                          "created": created})
        return steps, checkpoints

    def _ancestors(self) -> set[str]:
        """The head's ancestors, read once and then kept up to date by every move
        (``_moved``), so the history panel's page after an edit does not walk the
        whole tree again: at 50 000 steps that walk was 78 ms, per edit. About
        100 B per step held (5 MB at 50 000)."""
        if self._past is None:
            self._past = {row[0] for row in self.db.execute(
                "with recursive up(id) as ("
                " select parent from nodes where id=?"
                " union all select n.parent from nodes n join up on n.id = up.id)"
                " select id from up where id is not null", (self.head,))}
        return self._past

    def _moved(self, old: str, up: list[str], down: list[str], new: str) -> None:
        """The head went from ``old`` to ``new`` undoing ``up`` (old first) and
        redoing ``down`` (``_path``): the ancestors of ``new`` are the old ones
        without the undone steps, plus the redone ones, plus ``old`` itself when
        nothing was undone (``new`` is below it), never ``new`` itself."""
        if self._past is None:
            return
        self._past.difference_update(up)
        if not up and old != new:
            self._past.add(old)
        self._past.update(down)
        self._past.discard(new)

    def _redo_chain(self) -> set[str]:
        node, out = self.head, set()
        while True:
            row = self.db.execute(
                "select id from nodes where edit=? and parent=? order by id desc limit 1",
                (self.edit, node)).fetchone()
            if row is None:
                return out
            node = row[0]
            out.add(node)

    def lineage(self) -> dict[str, dict]:
        """Where each step of this edit lies relative to the head, for the History panel.

        ``side``: ``head``; ``past`` (part of the current state); ``rolled_back`` (an
        ancestor of the head that a Restore skipped: the steps between its target and
        the head it replaced); ``redo`` (the chain Redo would walk) or ``branch`` (left
        behind by a later edit). ``rolled_back_by``: the restore step that skipped it.
        ``restore_target``: on a restore step, the step it restored.

        The current state's lineage follows each step's *effective* parent: a restore's
        is its target, every other step's its parent. So restoring onto a left-behind
        step makes that branch ``past``, and undoing a restore (the head moves below it)
        makes what it skipped ``past`` again. One query, O(n), whatever the size."""
        parent: dict[str, str | None] = {}
        target: dict[str, str] = {}
        children: dict[str, list[str]] = {}
        for node, up, restored in self.db.execute(
                "select id, parent, case when json_extract(op, '$.name') = 'restore'"
                " then json_extract(op, '$.args.node') end"
                " from nodes where edit=? order by id", (self.edit,)):
            parent[node] = up
            if restored is not None:
                target[node] = str(restored)
            if up is not None:
                children.setdefault(up, []).append(node)
        info = {node: {"side": "branch", "rolled_back_by": None,
                       "restore_target": target.get(node)} for node in parent}
        # The current state: walk effective parents from the head. A target is always
        # older than its restore, but a damaged file must not loop.
        current: set[str] = set()
        node: str | None = self.head
        while node is not None and node in parent and node not in current:
            current.add(node)
            restored = target.get(node)
            node = restored if restored in parent else parent[node]
        # Real ancestors: in the current state, or skipped by the nearest restore above.
        skipper: str | None = None
        node = self.head if self.head in parent else None
        while node is not None:
            if node in current:
                info[node]["side"] = "past"
                skipper = node if node in target else None
            else:
                info[node].update(side="rolled_back", rolled_back_by=skipper)
            node = parent[node]
        for node in current:  # a restored branch's steps belong to the state now
            if info[node]["side"] == "branch":
                info[node]["side"] = "past"
        if self.head in info:
            info[self.head]["side"] = "head"
        node = self.head
        while children.get(node):
            node = children[node][-1]
            info[node]["side"] = "redo"
        return info

    def checkpoint_map(self) -> dict[str, dict]:
        """The saved versions of this edit by step id, as the History panel shows them:
        ``{"name", "kind", "copy", "created"}``."""
        return {c["node"]: {"name": c["name"], "kind": c["kind"], "copy": c["copy"],
                            "created": c["created_utc"]} for c in self.checkpoints()}

    def sides(self, ids: list[str] | None = None) -> dict[str, str]:
        """Where each step of this edit lies relative to the head: ``head``, ``past``
        (an ancestor), ``redo`` (the chain Redo would walk) or ``branch`` (left behind
        by a later edit; reachable only by restoring); ``rolled_back`` for steps a
        Restore skipped between its target and the head it replaced.

        ``ids``: only these steps (the history panel's page). Their cost does not
        grow with the history: the ancestors are kept (``_ancestors``) and the
        redo chain is as long as what was undone. Without ``ids``: every step, from
        the lineage computation."""
        if ids is None:
            return {node: v["side"] for node, v in self.lineage().items()}
        if self._has_restores():
            # Only a restore can make a step ``rolled_back``, and that needs the
            # effective-parent walk of the whole lineage. Correct, but O(n) per page
            # for an edit that has ever been restored (see ROADMAP, History).
            full = self.lineage()
            return {n: full[n]["side"] if n in full else "branch" for n in ids}
        past, redo = self._ancestors(), self._redo_chain()
        return {n: "head" if n == self.head else "past" if n in past
                else "redo" if n in redo else "branch" for n in ids}

    def _has_restores(self) -> bool:
        """Whether this edit holds a restore step. Asked once and kept: restore
        steps are never removed, and this instance writes them itself (``restore``)."""
        if self._restores is None:
            self._restores = self.db.execute(
                "select exists(select 1 from nodes where edit=?"
                " and json_extract(op, '$.name') = 'restore')", (self.edit,)
            ).fetchone()[0] == 1
        return self._restores

    # -- several edits (WP21 builds on this) -------------------------------

    def create_edit(self, name: str, state: Project | None = None) -> str:
        """A new edit of the same material, starting from ``state`` (default:
        this edit's current state). Returns its id; open it with
        ``History(path, edit=id)``."""
        self._check_writable()
        self._note_gate(state or self.state)
        edit = dbm.uuid7()
        with dbm.tx(self.db):
            self.db.execute("insert into edits(id, name, created_utc) values (?,?,?)",
                            (edit, name, dbm.utc_now()))
            node = self._insert(edit, None, t("history.new_edit", name=name),
                                state or self.state)
            self.db.execute("update edits set head=? where id=?", (node, edit))
        self._written()
        return edit

    def edits(self) -> list[dict]:
        return _rows(self.db.execute(
            "select id, name, created_utc, archived, head from edits"
            " order by created_utc, rowid"))

    # -- project settings --------------------------------------------------

    def meta_json(self, key: str, default: Any = None) -> Any:
        """A JSON value kept in the project's ``meta`` (settings that belong to
        the project, such as the last export's)."""
        raw = dbm.meta(self.db, key)
        return default if raw is None else json.loads(raw)

    def set_meta_json(self, key: str, value: Any) -> None:
        self._check_writable()
        with dbm.tx(self.db):
            dbm.set_meta(self.db, key, json.dumps(value, sort_keys=True))
        self._written()

    # -- checkpoints -------------------------------------------------------

    def version_step(self, node: str | None = None) -> str:
        """The step a version of ``node`` (the head by default) is kept on: the node
        itself, or below session markers the nearest real step. A marker changes no
        state, and History's Saved versions filter hides markers (owner, 2026-12-18:
        a version saved right after opening was not listed)."""
        step = node or self.head
        while self.is_marker(step):
            parent = self._parent(step)
            if parent is None:
                break
            step = parent
        return step

    def checkpoint(self, name: str, kind: str = "manual", copy: str | None = None,
                   node: str | None = None) -> None:
        """Name a step ("v1 sent to Ville"). ``kind``: manual | sent | received.
        Kept on ``version_step`` when that step has no version of its own; else on
        the marker itself, so it never replaces one (26.12.18.1 did: a send right
        after opening overwrote the step's saved version)."""
        self._check_writable()
        at = node or self.head
        step = self.version_step(at)
        if step != at and self._has_checkpoint(step):
            step = at
        with dbm.tx(self.db):
            self.db.execute(
                "insert or replace into checkpoints(node, name, kind, copy, created_utc)"
                " values (?,?,?,?,?)",
                (step, name, kind, copy, dbm.utc_now()))
        self._written()

    def _has_checkpoint(self, node: str) -> bool:
        return self.db.execute(
            "select 1 from checkpoints where node=?", (node,)).fetchone() is not None

    def settle_marker_checkpoints(self) -> None:
        """Move versions an older kuulas kept on session markers to their step, where
        History lists them. A step that already has a version keeps it, and the
        marker keeps its own: nothing is ever deleted (26.12.18.1 deleted it, with a
        sent copy's id)."""
        self._check_writable()
        rows = self.db.execute(
            "select c.node from checkpoints c join nodes n on n.id = c.node"
            " where n.op is not null and json_valid(n.op)"
            " and json_extract(n.op, '$.name') = 'marker'").fetchall()
        if not rows:
            return
        with dbm.tx(self.db):
            for (marker,) in rows:
                step = self.version_step(marker)
                if step == marker or self._has_checkpoint(step):
                    continue
                self.db.execute("update checkpoints set node=? where node=?",
                                (step, marker))
        self._written()

    def rename_checkpoint(self, node: str, name: str) -> None:
        """Change the name of a saved version; its step, kind and time stay."""
        self._check_writable()
        with dbm.tx(self.db):
            self.db.execute("update checkpoints set name=? where node=?", (name, node))
        self._written()

    def checkpoints(self) -> list[dict]:
        return _rows(self.db.execute(
            "select c.node, c.name, c.kind, c.copy, c.created_utc from checkpoints c"
            " join nodes n on n.id = c.node where n.edit=? order by c.created_utc",
            (self.edit,)))

    # -- transcripts -------------------------------------------------------

    def add_transcript(self, media_id: str, words: list[dict],
                       engine: dict | None = None, label: str | None = None,
                       timing: str | None = None) -> int:
        """Store a transcript revision and make it the one ``media_id`` uses.

        Words are in flicks from the media's start (``transcribe``). Using
        them is a material step in this edit, so it undoes, and every edit
        sees it.

        ``timing`` (WP78): None leaves the media's timing marker alone (a corrected
        word keeps it), "" clears it (another engine made these words), any other text
        sets it. The root key ``media_timing`` exists only while some marker is set.
        """
        self._check_writable()
        with dbm.tx(self.db):
            digest = dbm.put_blob(self.db, "words", list(words))
            cur = self.db.execute(
                "insert into transcript_revs(media, parent, words, engine, created_utc)"
                " values (?,?,?,?,?)",
                (media_id, self.transcript_rev(media_id), digest,
                 json.dumps(engine or {}), dbm.utc_now()))
            rev = int(cur.lastrowid)
            root = self.material
            root["transcripts"] = {**root["transcripts"], media_id: rev}
            if timing is not None:
                marks = {k: v for k, v in root.get("media_timing", {}).items()
                         if k != media_id}
                if timing:
                    marks[media_id] = timing
                if marks:
                    root["media_timing"] = marks
                else:
                    root.pop("media_timing", None)
            self.commit(label or t("history.transcript", media_id=media_id),
                        self.state, material=root)
        return rev

    def transcript(self, rev: int) -> list[dict]:
        row = self.db.execute("select words from transcript_revs where id=?",
                              (int(rev),)).fetchone()
        if row is None:
            raise KeyError(rev)
        return dbm.get_blob(self.db, row[0])

    def carry_transcript(self, old_id: str, new_id: str, new_frames: int,
                         root: dict | None = None) -> dict:
        """The material root with ``old_id``'s words also used by ``new_id`` (Relink
        media: the same recording edited elsewhere). Nothing is committed; the caller
        commits it in the same step as the clip edit. ``new_id`` keeps words it already
        has. Words that start past the new media's end are left out and one that ends
        past it is cut there; when nothing is cut the new media shares the old
        revision, so no words are copied. The old media keeps everything."""
        root = dict(self.material if root is None else root)
        rev = root["transcripts"].get(old_id)
        if rev is None or new_id in root["transcripts"]:
            return root
        limit = frames_to_flicks(int(new_frames), self.rate)
        words = self.transcript(int(rev))
        kept = [{**w, "e": min(w["e"], limit)} for w in words if w["s"] < limit]
        if kept != words:
            with dbm.tx(self.db):
                digest = dbm.put_blob(self.db, "words", kept)
                cur = self.db.execute(
                    "insert into transcript_revs(media, parent, words, engine,"
                    " created_utc) values (?,?,?,?,?)",
                    (new_id, int(rev), digest, json.dumps({}), dbm.utc_now()))
            rev = int(cur.lastrowid)
        root["transcripts"] = {**root["transcripts"], new_id: int(rev)}
        for key in ("media_timing", "media_person"):
            if old_id in root.get(key, {}) and new_id not in root[key]:
                root[key] = {**root[key], new_id: root[key][old_id]}
        return root

    def transcript_rev(self, media_id: str) -> int | None:
        rev = self.material["transcripts"].get(media_id)
        return None if rev is None else int(rev)

    def transcript_info(self) -> dict[str, dict]:
        """Provenance for every transcript the current material revision uses."""
        revisions = self.material["transcripts"]
        if not revisions:
            return {}
        info = {}
        for media_id, rev in revisions.items():
            row = self.db.execute(
                "select engine, created_utc from transcript_revs where id=?",
                (int(rev),),
            ).fetchone()
            if row is not None:
                info[media_id] = {
                    "revision": int(rev),
                    "engine": json.loads(row[0]),
                    "created_utc": row[1],
                }
        return info

    def transcripts(self) -> dict[str, list[dict]]:
        """The words every media uses now, for ``transcript.timeline_words``."""
        return {m: self.transcript(r) for m, r in self.material["transcripts"].items()}

    # -- people and who speaks (WP41) ---------------------------------------

    def set_material(self, label: str, root: dict, op: dict | None = None) -> None:
        """A material-only step (people, interviews, speaker maps): the edit
        state is unchanged, the new root is one undoable revision."""
        self.commit(label, self.state, material=root, op=op)

    def people(self) -> tuple[peoplem.Person, ...]:
        return tuple(peoplem.Person.from_dict({**d, "id": i})
                     for i, d in sorted(self.material["people"].items()))

    def interviews(self) -> tuple[peoplem.Interview, ...]:
        return tuple(peoplem.Interview.from_dict({**d, "id": i})
                     for i, d in sorted(self.material["interviews"].items()))

    def speaker_map(self, media_id: str) -> dict[str, str]:
        """Speaker label -> person id for the transcript ``media_id`` uses now."""
        rev = self.transcript_rev(media_id)
        if rev is None:
            return {}
        return dict(self.material["speakers"].get(str(rev), {}))

    def resolved_words(self, media_id: str, rev: int, root: dict | None = None
                       ) -> list[dict]:
        """One revision's words with ``person`` resolved (``people.resolve_words``)."""
        root = root or self.material
        return peoplem.resolve_words(self.transcript(rev),
                                     root["media_person"].get(media_id, ""),
                                     root["speakers"].get(str(rev), {}))

    def resolved_transcripts(self) -> dict[str, list[dict]]:
        root = self.material
        return {m: self.resolved_words(m, int(r), root)
                for m, r in root["transcripts"].items()}

    def passages(self, person: str) -> list[peoplem.Passage]:
        """Everything ``person`` said in this project, with recording ranges."""
        state = self.state

        def sync_of(media: str) -> tuple[str, int] | None:
            found = state.sync_member(media)
            return None if found is None else (found[0].id, found[1])

        return peoplem.find_passages(person, self.resolved_transcripts(), sync_of)

    def close(self) -> None:
        self.db.close()
