"""Kuulas runs colab-transcribe through uvx, pinned to a podcast repo
commit. The session-gone detector and the pin must not drift away from
the podcast side (owner 20.11: "Make it so podcast and Kuulas cannot
diverge here")."""

import re
import shutil
import subprocess
from pathlib import Path

from kuulas import colab_transcribe

KUULAS_ROOT = Path(__file__).resolve().parents[1]
PODCAST_ROOT = KUULAS_ROOT.parent / "podcast"
PODCAST_URL = "https://github.com/ollisulopuisto/podcast.git"
SESSION_PY = (
    PODCAST_ROOT / "colab-transcribe" / "src" / "colabtranscribe" / "session.py"
)


def _require_podcast() -> None:
    """The sibling clone is mandatory: silently skipping would make the
    checks vacuous (repo rule: no skipped tests, Devin #269)."""
    assert (PODCAST_ROOT / ".git").exists(), (
        f"podcast sibling clone missing: clone ollisulopuisto/podcast "
        f"into {PODCAST_ROOT.parent} (CI always checks it out there)"
    )


#: Wordings the Colab CLI is known to print for a dead session
#: (0.7.5 "not found", user report 19.11; older "appears to be lost").
CORPUS_HIT = [
    "Session 'whisper' not found.",
    "Session 'myrun' appears to be lost",
    "prefix Session 'x' not found. suffix",
]
CORPUS_MISS = [
    "Session 'whisper' created.",
    "File or directory not found: /content/cache/abc/data.wav.flac.part0076",
    "Session started",
    "",
]


def _podcast_pattern() -> str:
    source = SESSION_PY.read_text(encoding="utf-8")
    m = re.search(r"SESSION_GONE = re\.compile\(r\"(.*?)\"\)", source)
    assert m, "podcast session.py: SESSION_GONE source missing or shape changed"
    return m.group(1)


def test_session_gone_pattern_matches_podcast():
    _require_podcast()
    assert colab_transcribe._SESSION_LOST.pattern == _podcast_pattern(), (
        "kuulas _SESSION_LOST and podcast SESSION_GONE have drifted: "
        "sync the regex from the podcast side"
    )


def test_session_gone_corpus_agrees_on_both_sides():
    _require_podcast()
    podcast_re = re.compile(_podcast_pattern())
    for line in CORPUS_HIT:
        assert colab_transcribe._SESSION_LOST.search(line), line
        assert podcast_re.search(line), line
    for line in CORPUS_MISS:
        assert not colab_transcribe._SESSION_LOST.search(line), line
        assert not podcast_re.search(line), line


def _git(*args: str) -> str:
    git = shutil.which("git")
    assert git, "git not on PATH"
    # Fixed literal arguments only: no user input.
    return subprocess.run(  # noqa: S603
        [git, "-C", str(PODCAST_ROOT), *args],
        capture_output=True, text=True, check=True,
    ).stdout.strip()


def _subtree_tree(rev: str) -> str:
    """The tree object id of colab-transcribe/ at rev: content equality
    without history walking, so a depth-one CI checkout is enough
    (Devin #269)."""
    return _git("rev-parse", f"{rev}:colab-transcribe")


def _fetched(rev: str) -> str:
    """The commit GitHub has for ``rev`` (a commit or a branch), fetched into the sibling
    clone without moving any of its branches. The clone keeps its history: only one that
    is shallow already (CI) is fetched shallow."""
    shallow = _git("rev-parse", "--is-shallow-repository") == "true"
    _git("fetch", "--quiet", "--refmap=", *(["--depth=1"] if shallow else []),
         PODCAST_URL, rev)
    return _git("rev-parse", "FETCH_HEAD^{commit}")


def _pin_matches_main(pin: str) -> bool:
    try:
        _git("cat-file", "-e", f"{pin}^{{commit}}")
    except subprocess.CalledProcessError:
        pin = _fetched(pin)
    pinned = _subtree_tree(pin)
    # The clone's origin/main is as old as its last fetch: a difference counts only
    # against the main GitHub has now.
    return (pinned == _subtree_tree("origin/main")
            or pinned == _subtree_tree(_fetched("main")))


def test_remote_source_pin_matches_the_podcast_subtree():
    _require_podcast()
    m = re.search(r"podcast@([0-9a-f]{40})", colab_transcribe._REMOTE_SOURCE)
    assert m, "_REMOTE_SOURCE carries no recognizable commit hash"
    assert _pin_matches_main(m[1]), (
        f"the pinned colab-transcribe tree at {m[1][:8]} differs from "
        f"podcast main's: bump _REMOTE_SOURCE to a current main commit"
    )


def _commit(repo: Path, text: str) -> str:
    folder = repo / "colab-transcribe"
    folder.mkdir(exist_ok=True)
    (folder / "tool.py").write_text(text, encoding="utf-8")
    git = shutil.which("git")
    for args in (["add", "."], ["-c", "user.name=t", "-c", "user.email=t@example.invalid",
                                "commit", "-qm", text]):
        subprocess.run([git, "-C", str(repo), *args], check=True)  # noqa: S603
    return subprocess.run(  # noqa: S603
        [git, "-C", str(repo), "rev-parse", "HEAD"],
        capture_output=True, text=True, check=True).stdout.strip()


def test_a_clone_that_was_not_fetched_lately_does_not_fail_the_pin(tmp_path, monkeypatch):
    git = shutil.which("git")
    github, clone = tmp_path / "github", tmp_path / "podcast"
    subprocess.run([git, "init", "-q", "-b", "main", str(github)], check=True)  # noqa: S603
    old = _commit(github, "old")
    subprocess.run([git, "clone", "-q", str(github), str(clone)], check=True)  # noqa: S603
    new = _commit(github, "new")
    monkeypatch.setitem(globals(), "PODCAST_ROOT", clone)
    monkeypatch.setitem(globals(), "PODCAST_URL", str(github))

    assert _pin_matches_main(new)  # the clone has neither the pin nor the new main
    assert _git("rev-parse", "origin/main") == old  # and is left as it was
    assert _git("rev-parse", "--is-shallow-repository") == "false"
    _commit(github, "newer")
    assert not _pin_matches_main(new)  # a pin that is really behind still fails
