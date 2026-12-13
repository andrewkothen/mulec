"""Compact section cheat sheet shared by browser and single-page PDF."""

import re

from backend.music.arrangement import _signature, arrangement, sections
from backend.music.chart_style import beat_label, chord_changes
from backend.music.theory import nashville_chord, nashville_reference


def phrase_runs(bars):
    """Find exact recurring phrases, with explicit chord-only exceptions per pass."""
    keys = [_signature(bar) for bar in bars]

    def eligible(start, size):
        return all(
            not bar.repeat_start
            and not bar.repeat_end
            and bar.chords
            and all(c.symbol not in {"?", "NC", "N.C."} for c in bar.chords)
            for bar in bars[start : start + size]
        )

    def differences(base, candidate):
        changed = []
        for index, (a, b) in enumerate(zip(base, candidate)):
            # Only harmony may vary; rhythm, cues, melody and meter must match.
            if a[:2] + a[3:] != b[:2] + b[3:] or tuple(c[0] for c in a[2]) != tuple(c[0] for c in b[2]):
                return None
            if a != b:
                changed.append(index)
        return changed

    runs, cursor = [], 0
    while cursor < len(bars):
        best, best_score = None, 0
        for size in range(1, min(16, (len(bars) - cursor) // 2) + 1):
            if not eligible(cursor, size):
                continue
            # A first-pass variation may precede the recurring version.
            for base_start in range(cursor, min(len(bars) - size + 1, cursor + 4 * size), size):
                base = keys[base_start : base_start + size]
                count, exact, variants = 0, 0, []
                while cursor + (count + 1) * size <= len(bars):
                    start = cursor + count * size
                    if not eligible(start, size):
                        break
                    changed = differences(base, keys[start : start + size])
                    if changed is None or len(changed) > (max(1, size // 4) if size >= 3 else 0):
                        break
                    if changed:
                        variants.append(
                            {"pass": count + 1, "bars": bars[start : start + size], "changed": changed}
                        )
                    else:
                        exact += 1
                    count += 1
                score = size * (count - 1) - sum(len(v["changed"]) for v in variants)
                if exact >= 1 and count >= 2 and score > best_score:
                    best_score = score
                    best = {
                        "bars": bars[base_start : base_start + size],
                        "times": count,
                        "variations": variants,
                    }
        if best:
            runs.append(best)
            cursor += len(best["bars"]) * best["times"]
        else:
            if runs and runs[-1]["times"] == 1:
                runs[-1]["bars"].append(bars[cursor])
            else:
                runs.append({"bars": [bars[cursor]], "times": 1, "variations": []})
            cursor += 1
    return runs


def _automatic(name):
    return not name or name == "Opening" or bool(re.fullmatch(r"[A-Z]|Section \d+", name))


def _motif(bars):
    keys = tuple(_signature(bar) for bar in bars)
    for size in range(1, min(16, len(keys)) + 1):
        if len(keys) % size == 0 and keys == keys[:size] * (len(keys) // size):
            return keys[:size]
    return keys


def grouped_project(project):
    """Regroup automatic letter labels by harmonic phrase; preserve authored names."""
    copy = project.model_copy(deep=True)
    occurrences = sections(project)
    motifs = [_motif(project.measures[item["first"] : item["end"]]) for item in occurrences]
    authored = {}
    for item, motif in zip(occurrences, motifs):
        if not _automatic(item["name"]):
            authored.setdefault(motif, set()).add(item["name"])
    themes, sources = [], {}
    previous = None
    for item, motif in zip(occurrences, motifs):
        automatic = _automatic(item["name"])
        name = item["name"]
        if automatic:
            semantic = authored.get(motif, set())
            if len(semantic) == 1:
                name = next(iter(semantic))
            else:
                match = next((theme for theme in themes if theme[0] == motif), None)
                if match is None:
                    # Recognize a mostly identical phrase as a variant, but preserve
                    # its actual bars for the ending/variation notation below.
                    for theme in themes:
                        base = theme[0]
                        if len(base) != len(motif) or len(base) < 3:
                            continue
                        same_context = all(a[:2] + a[3:] == b[:2] + b[3:] for a, b in zip(base, motif))
                        changed = sum(a != b for a, b in zip(base, motif))
                        if same_context and changed <= max(1, len(base) // 4):
                            match = theme
                            break
                if match is None:
                    match = (motif, f"Theme {len(themes) + 1}")
                    themes.append(match)
                name = match[1]
        source_id = project.measures[item["first"]].id
        sources.setdefault(name.casefold(), []).append(source_id)
        # Consecutive automatically split occurrences of one theme become a
        # single musical passage. Explicitly named boundaries remain intact.
        merge = previous is not None and previous[0] == name and (automatic or previous[1] == motif)
        copy.measures[item["first"]].section = "" if merge else name
        previous = (name, motif)
    return copy, sources


def performance_systems(phrases):
    """Pack fixed four-cell systems; a counted vamp occupies one clearly marked cell."""
    systems, pending = [], []

    def flush():
        for i in range(0, len(pending), 4):
            systems.append({"bars": pending[i : i + 4], "label": "", "alternate": False})
        pending.clear()

    for phrase in phrases:
        if phrase["times"] == 1 or (len(phrase["bars"]) == 1 and not phrase["variations"]):
            bars = [dict(bar) for bar in phrase["bars"]]
            if phrase["times"] > 1:
                bars[0]["count"] = phrase["times"]
            pending.extend(bars)
            continue
        flush()
        bars = phrase["bars"]
        for i in range(0, len(bars), 4):
            systems.append(
                {
                    "bars": bars[i : i + 4],
                    "label": f"PLAY {phrase['times']}× · {phrase['length']}-bar phrase" if i == 0 else "",
                    "alternate": False,
                }
            )
        for variation in phrase["variations"]:
            bars = variation["bars"]
            for i in range(0, len(bars), 4):
                systems.append(
                    {
                        "bars": bars[i : i + 4],
                        "label": variation["label"] if i == 0 else "",
                        "alternate": True,
                    }
                )
    flush()
    return systems


def overview(project, style="numbers"):
    if style not in {"numbers", "chords", "both"}:
        raise ValueError("Choose numbers, chords or both")
    grouped, sources = grouped_project(project)
    source = arrangement(grouped)
    reference = nashville_reference(project.key, project.key_mode)

    def label(part):
        return part["name"] + (f" ({part['variant'] + 1})" if part["variant"] else "")

    def symbol(chord):
        name = chord["symbol"]
        number = nashville_chord(name, reference)
        return name if style == "chords" else f"{number} ({name})" if style == "both" else number

    def render_cells(measures):
        cells = []
        for measure in measures:
            bar = measure.model_dump()
            bar["chords"] = chord_changes(bar["chords"])
            changes = bar["chords"]
            value = " / ".join(symbol(c) for c in changes) or "—"
            if len(changes) > 1:
                value = "(" + value + ")"
            if changes and changes[0]["beat"] != 0:
                value += f" [starts beat {changes[0]['beat'] + 1:g}]"
            meter = bar["meter"]
            if meter != project.meter.model_dump():
                value = f"{meter['numerator']}/{meter['denominator']} " + value
            if bar["repeat_start"]:
                value = "|: " + value
            if bar["repeat_end"]:
                value += " :|"
            if bar["cue"]:
                value += f" [{bar['cue']}]"
            cells.append(value)
        return cells

    def bar_cells(measures, first=1, changed=()):
        result = []
        for index, measure in enumerate(measures):
            chords = chord_changes([c.model_dump() for c in measure.chords])
            events = []
            for chord in chords:
                number = nashville_chord(chord["symbol"], reference)
                primary = chord["symbol"] if style == "chords" else number
                secondary = chord["symbol"] if style == "both" and primary != chord["symbol"] else ""
                events.append(
                    {
                        "primary": primary,
                        "secondary": secondary,
                        "beat": beat_label(chord["beat"], measure.meter.denominator),
                        "offset": chord["beat"],
                        "uncertain": chord["symbol"] == "?"
                        or (
                            not chord["manual"]
                            and chord["confidence"] is not None
                            and chord["confidence"] < 0.5
                        ),
                    }
                )
            if events and events[0]["offset"] > 0:
                events.insert(
                    0, {"primary": "?", "secondary": "", "beat": "1", "offset": 0, "uncertain": True}
                )
            result.append(
                {
                    "number": first + index,
                    "events": events,
                    "cue": measure.cue,
                    "meter": f"{measure.meter.numerator}/{measure.meter.denominator}"
                    if measure.meter != project.meter
                    else "",
                    "repeat_start": measure.repeat_start,
                    "repeat_end": measure.repeat_end,
                    "changed": index in changed,
                }
            )
        return result

    parts = []
    for part in source["parts"]:
        lines, phrases = [], []
        if part["ending"]:
            lines.append(f"Play {part['name']} through bar {part['from_bar'] - 1}; then:")
        start = next(i for i, bar in enumerate(grouped.measures) if bar.id == part["id"])
        bars = grouped.measures[start + part["from_bar"] - 1 : start + part["length"]]
        width = 4 if style == "both" else 8
        local_bar = part["from_bar"]
        for run in phrase_runs(bars):
            phrase = {
                "bars": bar_cells(run["bars"], local_bar),
                "times": run["times"],
                "first": local_bar,
                "length": len(run["bars"]),
                "variations": [],
            }
            phrases.append(phrase)
            local_bar += len(run["bars"]) * run["times"]
            cells = render_cells(run["bars"])
            for i in range(0, len(cells), width):
                line = " | ".join(cells[i : i + width])
                if run["times"] > 1 and len(cells) <= width:
                    line += f" ×{run['times']}"
                lines.append(line)
            if run["times"] > 1 and len(cells) > width:
                lines.append(f"Repeat above {len(cells)} bars ×{run['times']}")
            for variation in run["variations"]:
                changed = variation["changed"]
                ending = changed == list(range(changed[0], len(cells)))
                kind = "ending" if ending else "variation"
                pass_label = "Last pass" if variation["pass"] == run["times"] else f"Pass {variation['pass']}"
                phrase["variations"].append(
                    {
                        "label": f"{pass_label} {kind}",
                        "bars": bar_cells(variation["bars"], 1, changed),
                        "pass": variation["pass"],
                        "kind": kind,
                    }
                )
                replacement = render_cells(variation["bars"])
                # Local bar numbers make each exception playable without rewriting the phrase.
                edits = "; ".join(f"bar {i + 1} = {replacement[i]}" for i in changed)
                lines.append(f"{pass_label} {kind}: {edits}")
        parts.append(
            {
                "id": part["id"],
                "label": label(part),
                "lines": lines,
                "source_ids": sources.get(part["name"].casefold(), []),
                "name": part["name"],
                "phrases": phrases,
                "systems": performance_systems(phrases),
                "length": part["length"],
                "lead_in": f"Same as {part['name']} through bar {part['from_bar'] - 1}, then:"
                if part["ending"]
                else "",
            }
        )
    names = {part["id"]: part["label"] for part in parts}
    return {
        "reference": reference,
        "parts": parts,
        "order": [names[item["part"]] for item in source["order"]],
    }


def pdf(project, paper="letter", style="numbers", part_label="Concert pitch"):
    from backend.music.session_pdf import render

    return render(project, overview(project, style), paper, style, part_label)
