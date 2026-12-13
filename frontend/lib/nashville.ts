const degrees = [
  "1",
  "b2",
  "2",
  "b3",
  "3",
  "4",
  "#4",
  "5",
  "b6",
  "6",
  "b7",
  "7",
];
const majorKeys = [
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
];
const naturals: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

function pitchClass(note: string) {
  const [letter, accidental] = note;
  return (
    (naturals[letter] +
      (accidental === "#" ? 1 : accidental === "b" ? -1 : 0) +
      12) %
    12
  );
}

export function nashvilleReference(tonic: string, mode: "major" | "minor") {
  return mode === "minor" ? majorKeys[(pitchClass(tonic) + 3) % 12] : tonic;
}

export function nashvilleChord(symbol: string, reference: string) {
  const chord = symbol
    .replaceAll("♭", "b")
    .replaceAll("♯", "#")
    .match(/^([A-G][b#]?)(.*)$/);
  if (!chord || symbol === "N.C." || symbol === "NC") return symbol;
  const tonic = pitchClass(reference);
  const degree = (note: string) =>
    degrees[(pitchClass(note) - tonic + 12) % 12];
  return (
    degree(chord[1]) +
    chord[2].replace(/\/([A-G][b#]?)$/, (_, bass) => "/" + degree(bass))
  );
}

/** Convert a chord name or Nashville entry to the canonical concert chord symbol. */
export function chordFromEntry(value: string, reference: string): string {
  let entry = value
    .trim()
    .replaceAll("♭", "b")
    .replaceAll("♯", "#")
    .replaceAll("−", "-");
  if (["NC", "N.C.", "?"].includes(entry))
    return entry === "NC" ? "N.C." : entry;
  const names =
    reference.includes("b") || ["C", "F"].includes(reference)
      ? ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]
      : ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const note = (token: string) => {
    const match = token.match(/^([b#]?)([1-7])$/);
    if (!match) throw new Error("Use a degree from 1 to 7, such as 6m or 5/3.");
    const offset = [0, 2, 4, 5, 7, 9, 11][Number(match[2]) - 1];
    return names[
      (pitchClass(reference) +
        offset +
        (match[1] === "b" ? -1 : match[1] === "#" ? 1 : 0) +
        12) %
        12
    ];
  };
  if (/^[b#]?\d/.test(entry)) {
    const match = entry.match(/^([b#]?[1-7])(.*)$/);
    if (!match) throw new Error("Use a Nashville number from 1 to 7.");
    let quality = match[2].replace(/^-/, "m");
    quality = quality.replace(
      /\/([b#]?[1-7])$/,
      (_, bass: string) => "/" + note(bass),
    );
    entry = note(match[1]) + quality;
  }
  const match = entry.match(/^([A-G][b#]?)(.*?)(?:\/([A-G][b#]?))?$/);
  if (
    !match ||
    !/^(?:(?:maj|min|dim|aug|sus|add|omit|m|M|ø|Δ)|[0-9b#+()\-])*$/.test(
      match[2],
    )
  )
    throw new Error(
      "Use Cmaj7, F#m, Bb/F, N.C., or a Nashville symbol such as 6m, b7 or 5/3. Entry was not applied.",
    );
  return entry;
}
