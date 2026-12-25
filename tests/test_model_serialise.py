"""The model's dictionaries, a project's bytes and hash: made fast, not changed."""

from dataclasses import fields, replace

from kuulas.model import Clip, FxLayer, Marker, Media, Project, Track


def test_a_dictionary_has_every_field_in_order_and_the_extras_first():
    marker = Marker(id="m", name="Alku", start=3, extra={"later": 1, "name": "no"})
    out = marker.to_dict()
    modelled = [f.name for f in fields(Marker) if f.name != "extra" and f.name in out]
    # A known key wins over an extra of the same name, which only lends its place.
    assert list(out)[:2] == ["later", "name"]
    assert out["name"] == "Alku"
    assert sorted([*modelled, "later"]) == sorted(out)


def test_a_project_survives_the_round_trip():
    clip = Clip(id="c", media="a", start=5, offset=7, length=9, envelope=((0, -3.0),),
                auto_silence=((1, 2),), group="g", free=True, home="t2",
                extra={"new": {"x": [1]}})
    project = Project(
        rate=48000, media=(Media(id="a", name="A", channels=1, frames=100),),
        tracks=(Track(id="t", name="T", clips=(clip,), fx=(FxLayer(),),
                      gate=((0, 4),)),))
    assert Project.from_dict(project.to_dict()) == project


def test_a_moved_clip_is_the_one_replace_makes():
    clip = Clip(id="c", media="a", start=5, offset=7, length=9, muted=True,
                envelope=((0, -3.0),), extra={"new": 1})
    moved = clip.at(50)
    assert moved == replace(clip, start=50)
    assert hash(moved) == hash(replace(clip, start=50))
    assert moved.to_dict() == replace(clip, start=50).to_dict()
    assert clip.start == 5
