import { newMeasure, type Measure, type Project } from "./model";

/** Insert chart time; source audio stays unchanged. */
export function insertBars(
  project: Project,
  index: number,
  templates?: Measure[],
  count = 1,
  section = "",
): Project {
  const copy = structuredClone(project);
  index = Math.max(0, Math.min(index, copy.measures.length));
  const total = templates?.length ?? count;
  if (
    !Number.isInteger(total) ||
    total < 1 ||
    total > 64 ||
    copy.measures.length + total > 2000
  )
    throw new Error("Add 1–64 bars at a time, up to 2,000 per chart.");
  const start = copy.measures[index]?.start ?? copy.measures.at(-1)?.end ?? 0;
  let cursor = start;
  const inserted = Array.from({ length: total }, (_, i) => {
    let bar: Measure;
    if (templates) {
      const original = templates[i];
      bar = structuredClone(original);
      bar.id = crypto.randomUUID();
      bar.chords = bar.chords.map((c) => ({ ...c, id: crypto.randomUUID() }));
      bar.notes = bar.notes.map((n) => ({ ...n, id: crypto.randomUUID() }));
      bar.start = cursor;
      bar.end = cursor + original.end - original.start;
    } else bar = newMeasure(cursor, copy.bpm, copy.meter);
    if (i === 0 && section) bar.section = section;
    cursor = bar.end;
    return bar;
  });
  const duration = cursor - start;
  for (const bar of copy.measures.slice(index)) {
    bar.start += duration;
    bar.end += duration;
  }
  copy.measures.splice(index, 0, ...inserted);
  copy.beats = copy.beats.map((time) =>
    time >= start ? time + duration : time,
  );
  copy.tempo_map = copy.tempo_map.map((point) =>
    point.time >= start && point.time > 0
      ? { ...point, time: point.time + duration }
      : point,
  );
  return copy;
}

export function deleteBar(project: Project, index: number): Project {
  const copy = structuredClone(project);
  const [removed] = copy.measures.splice(index, 1);
  if (removed?.section && copy.measures[index] && !copy.measures[index].section)
    copy.measures[index].section = removed.section;
  return copy;
}
