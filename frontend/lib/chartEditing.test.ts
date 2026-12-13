import { test } from "node:test";
import assert from "node:assert/strict";
import { insertBars, deleteBar } from "./chartEditing";
import { newMeasure, type Project } from "./model";
import {
  chordFromEntry,
  nashvilleChord,
  nashvilleReference,
} from "./nashville";

const meter = { numerator: 4, denominator: 4 } as const;
function project() {
  const bar = newMeasure(0, 120, meter);
  bar.section = "Verse";
  bar.chords = [
    { id: "original", beat: 0, symbol: "Am", confidence: 1, manual: true },
  ];
  return {
    measures: [bar, newMeasure(2, 120, meter)],
    bpm: 120,
    meter,
    beats: [0, 0.5, 1, 1.5, 2, 2.5],
    tempo_map: [{ time: 0, bpm: 120 }],
    source: { duration: 4 },
  } as Project;
}
test("Nashville entry converts relative major/minor keys, altered degrees and basses", () => {
  assert.equal(chordFromEntry("6m", "C"), "Am");
  assert.equal(chordFromEntry("6-7", "C"), "Am7");
  assert.equal(chordFromEntry("57b9/3", "C"), "G7b9/E");
  assert.equal(chordFromEntry("b7", "C"), "Bb");
  assert.equal(
    chordFromEntry("6m/1", nashvilleReference("C#", "minor")),
    "C#m/E",
  );
  assert.equal(chordFromEntry("F#m7/C#", "E"), "F#m7/C#");
  assert.equal(chordFromEntry("N.C.", "C"), "N.C.");
  for (const key of [
    "C",
    "Db",
    "D",
    "Eb",
    "E",
    "F",
    "F#",
    "G",
    "Ab",
    "A",
    "Bb",
    "B",
  ]) {
    for (const value of ["1", "6m", "4maj7", "57b9/3", "b7", "#4dim"]) {
      assert.equal(nashvilleChord(chordFromEntry(value, key), key), value);
    }
  }
  for (const value of ["", "8", "0", "1/8", "garbage", "C/3"])
    assert.throws(() => chordFromEntry(value, "C"));
});
test("insert and duplicate preserve existing music, unique identities, audio and timeline order", () => {
  const original = project(),
    before = structuredClone(original);
  const added = insertBars(original, 1, [original.measures[0]]);
  assert.equal(added.measures.length, 3);
  assert.equal(added.measures[1].start, 2);
  assert.equal(added.measures[1].end, 4);
  assert.equal(added.measures[2].start, 4);
  assert.notEqual(added.measures[1].id, original.measures[0].id);
  assert.notEqual(added.measures[1].chords[0].id, "original");
  added.measures[1].chords[0].symbol = "G";
  assert.equal(added.measures[0].chords[0].symbol, "Am");
  assert.deepEqual(original, before);
  assert.deepEqual(added.source, original.source);
  assert.deepEqual(added.beats, [0, 0.5, 1, 1.5, 4, 4.5]);
});
test("build sections, delete boundaries and reject oversized insertions", () => {
  const p = project();
  const section = insertBars(p, 2, undefined, 4, "Chorus");
  assert.equal(section.measures.length, 6);
  assert.equal(section.measures[2].section, "Chorus");
  const removed = deleteBar(p, 0);
  assert.equal(removed.measures[0].section, "Verse");
  assert.equal(removed.measures[0].start, 2);
  assert.throws(() => insertBars(p, 1, undefined, 65));
  assert.throws(() => insertBars(p, 1, undefined, 0));
});
