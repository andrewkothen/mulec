from io import BytesIO

from fastapi.testclient import TestClient
from pypdf import PdfReader
import pytest

from backend.api.app import create_app
from backend.models import Chord, Measure, Project
from backend.music.quick_chart import overview, pdf


def song():
    verse = ["C", "Am", "F", "G"] * 3 + ["C", "C", "Dm", "G"]
    chorus = ["F", "G", "C", "Am"] * 2
    symbols = verse + chorus + verse + chorus
    starts = {
        0: "Verse",
        len(verse): "Chorus",
        len(verse) + len(chorus): "Verse",
        2 * len(verse) + len(chorus): "Chorus",
    }
    return Project(
        title="One page rehearsal",
        measures=[
            Measure(start=i * 2, end=i * 2 + 2, section=starts.get(i, ""), chords=[Chord(symbol=s)])
            for i, s in enumerate(symbols)
        ],
    )


@pytest.mark.parametrize(
    "style,expected",
    [
        ("numbers", "1 | 6m | 4 | 5"),
        ("chords", "C | Am | F | G"),
        ("both", "1 (C) | 6m (Am) | 4 (F) | 5 (G)"),
    ],
)
@pytest.mark.parametrize("paper", ["letter", "a4"])
def test_simple_chart_is_one_page_with_sections_order_and_repeats(style, expected, paper):
    project = song()
    before = project.model_dump()
    data = overview(project, style)
    assert data["order"] == ["Verse", "Chorus", "Verse", "Chorus"]
    assert len(data["parts"]) == 2
    assert expected + " ×3" in data["parts"][0]["lines"]
    reader = PdfReader(BytesIO(pdf(project, paper, style)))
    assert len(reader.pages) == 1
    text = reader.pages[0].extract_text()
    assert "Verse > Chorus > Verse > Chorus" in text
    assert "PLAY 3×" in text and "Chorus" in text
    assert project.model_dump() == before


def test_changes_cues_and_changed_endings_are_not_lost():
    project = song()
    project.measures[47].chords = [Chord(symbol="G7/B", beat=0), Chord(symbol="C", beat=2)]
    project.measures[47].cue = "Stop"
    project.measures[47].repeat_end = True
    data = overview(project, "both")
    ending = data["parts"][-1]
    assert ending["label"] == "Chorus (2)"
    text = " ".join(ending["lines"])
    assert "Play Chorus through bar 7" in text
    assert "5" in text and "G7/B" in text and "Stop" in text and ":|" in text
    assert len(PdfReader(BytesIO(pdf(project, style="both"))).pages) == 1


def test_dense_chart_fails_explicitly_instead_of_clipping_or_adding_pages():
    project = Project(
        measures=[
            Measure(
                start=i * 2,
                end=i * 2 + 2,
                section=f"Part {i}",
                cue="Distinct cue",
                chords=[Chord(symbol="C")],
            )
            for i in range(200)
        ]
    )
    with pytest.raises(ValueError, match="one page at a readable size"):
        pdf(project)


def test_simple_api_preview_export_and_transposition(tmp_path):
    project = song().model_dump(mode="json")
    with TestClient(create_app(tmp_path)) as client:
        preview = client.post("/api/quick-chart?style=both", json=project)
        assert preview.status_code == 200
        assert preview.json()["reference"] == "C"
        assert client.post("/api/quick-chart?style=invalid", json=project).status_code == 422
        result = client.post("/api/export/pdf?simple=true&simple_style=both&part=bb", json=project)
        assert result.status_code == 200
        reader = PdfReader(BytesIO(result.content))
        assert len(reader.pages) == 1
        text = reader.pages[0].extract_text()
        assert "1 = D" in text and "D" in text and "Bm" in text
        assert "6m" in text


def _sequence(symbols, labels=None):
    return Project(
        measures=[
            Measure(start=i * 2, end=i * 2 + 2, section=(labels or {}).get(i, ""), chords=[Chord(symbol=s)])
            for i, s in enumerate(symbols)
        ]
    )


@pytest.mark.parametrize(
    "index,kind",
    [
        (15, "Last pass ending: bar 4 = 2m"),
        (5, "Pass 2 variation: bar 2 = 2m"),
        (1, "Pass 1 variation: bar 2 = 2m"),
    ],
)
def test_phrase_exceptions_keep_every_pass_playable(index, kind):
    from backend.music.quick_chart import phrase_runs
    from backend.music.arrangement import _signature

    project = _sequence(["C", "Am", "F", "G"] * 4, {0: "Verse"})
    project.measures[index].chords[0].symbol = "Dm"
    before = project.model_dump()
    lines = overview(project)["parts"][0]["lines"]
    assert lines == ["1 | 6m | 4 | 5 ×4", kind]
    expanded = []
    for run in phrase_runs(project.measures):
        variants = {v["pass"]: v["bars"] for v in run["variations"]}
        for number in range(1, run["times"] + 1):
            expanded.extend(variants.get(number, run["bars"]))
    assert [_signature(bar) for bar in expanded] == [_signature(bar) for bar in project.measures]
    assert project.model_dump() == before
    text = PdfReader(BytesIO(pdf(project))).pages[0].extract_text()
    assert "PLAY 4×" in text and kind.split(":")[0] in text and "ALT" in text
    assert "2m" in text


def test_lettered_fragments_group_across_song_and_rename_together():
    verse = ["Am", "G", "F"] * 4
    chorus = ["C", "F", "G", "C"] * 2
    symbols = verse + chorus + verse
    labels = {0: "A", 3: "B", 6: "C", 9: "D", 12: "E", 16: "F", 20: "K", 23: "L", 26: "M", 29: "N"}
    project = _sequence(symbols, labels)
    before = project.model_dump()
    data = overview(project)
    assert data["order"] == ["Theme 1", "Theme 2", "Theme 1"]
    assert len(data["parts"]) == 2
    assert data["parts"][0]["lines"] == ["6m | 5 | 4 ×4"]
    assert len(data["parts"][0]["source_ids"]) == 8
    assert project.model_dump() == before
    for bar in project.measures:
        if bar.id in data["parts"][0]["source_ids"]:
            bar.section = "Verse"
    renamed = overview(project)
    assert renamed["order"] == ["Verse", "Theme 1", "Verse"]
    assert renamed["parts"][0]["lines"] == ["6m | 5 | 4 ×4"]


def test_named_verse_and_chorus_with_same_chords_stay_distinct():
    project = _sequence(["C", "Am", "F", "G"] * 2, {0: "Verse", 4: "Chorus"})
    assert overview(project)["order"] == ["Verse", "Chorus"]


def test_uncertainty_and_changed_rhythm_do_not_become_hidden_variations():
    from backend.music.quick_chart import phrase_runs

    project = _sequence(["C", "Am", "F", "G"] * 4, {0: "Verse"})
    project.measures[7].chords[0].symbol = "?"
    assert not any(run["times"] == 4 for run in phrase_runs(project.measures))
    project.measures[7].chords[0].symbol = "G"
    project.measures[7].chords[0].beat = 2
    assert not any(run["times"] == 4 for run in phrase_runs(project.measures))


def test_two_pass_phrase_with_alternate_ending_and_auto_labels():
    project = _sequence(["C", "Am", "F", "G", "C", "Am", "F", "Dm"], {0: "A", 4: "B"})
    data = overview(project)
    assert data["order"] == ["Theme 1"]
    assert data["parts"][0]["lines"] == ["1 | 6m | 4 | 5 ×2", "Last pass ending: bar 4 = 2m"]


def test_session_systems_keep_bass_notes_beats_counts_and_alternate_cells():
    project = _sequence(["C", "Am", "F", "G"] * 4, {0: "Verse"})
    for index in (3, 7, 11):
        project.measures[index].chords = [Chord(symbol="G", beat=0), Chord(symbol="C", beat=2)]
    project.measures[15].chords = [Chord(symbol="G/B", beat=0), Chord(symbol="C", beat=2)]
    part = overview(project, "both")["parts"][0]
    assert all(len(system["bars"]) <= 4 for system in part["systems"])
    alt = part["systems"][-1]
    assert alt["alternate"]
    assert [bar["number"] for bar in alt["bars"]] == [1, 2, 3, 4]
    assert [bar["changed"] for bar in alt["bars"]] == [False, False, False, True]
    events = alt["bars"][-1]["events"]
    assert [(e["primary"], e["secondary"], e["beat"]) for e in events] == [
        ("5/7", "G/B", "1"),
        ("1", "C", "3"),
    ]
    held = overview(_sequence(["C"] * 10, {0: "Verse"}))["parts"][0]["systems"]
    assert len(held) == 1 and held[0]["bars"][0]["count"] == 10
    assert "10 bars" in PdfReader(BytesIO(pdf(_sequence(["C"] * 10, {0: "Verse"})))).pages[0].extract_text()


@pytest.mark.parametrize("style", ["numbers", "chords", "both"])
@pytest.mark.parametrize("paper", ["letter", "a4"])
def test_dense_session_handout_renders_within_one_page(style, paper):
    import pymupdf

    # Dense mixed changes exercise four-bar systems, stacked split bars and cues.
    project = _sequence(["C", "Am", "F", "G"] * 12, {0: "Verse", 16: "Chorus", 32: "Bridge"})
    for index, bar in enumerate(project.measures):
        if index % 5 == 0:
            bar.chords = [Chord(symbol="C", beat=0), Chord(symbol="F", beat=1.5), Chord(symbol="G/B", beat=3)]
    content = pdf(project, paper, style)
    doc = pymupdf.open(stream=content, filetype="pdf")
    assert len(doc) == 1
    spans = [
        span
        for block in doc[0].get_text("dict")["blocks"]
        if "lines" in block
        for line in block["lines"]
        for span in line["spans"]
    ]
    for span in spans:
        x0, y0, x1, y1 = span["bbox"]
        assert 0 <= x0 < x1 <= doc[0].rect.width
        assert 0 <= y0 < y1 <= doc[0].rect.height
        assert span["color"] == 0
    assert "G/B" in doc[0].get_text() if style != "numbers" else "5/7" in doc[0].get_text()
