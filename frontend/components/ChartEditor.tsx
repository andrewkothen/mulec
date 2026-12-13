"use client";
import { useState } from "react";
import type { Project } from "@/lib/model";
import { nashvilleChord, nashvilleReference } from "@/lib/nashville";

export default function ChartEditor({
  project,
  style,
  selected,
  onSelect,
  onAdd,
  onInsert,
  onDuplicate,
  onDeleteSection,
  onAddSection,
}: {
  project: Project;
  style: string;
  selected: number | null;
  onSelect: (index: number) => void;
  onAdd: () => void;
  onInsert: () => void;
  onDuplicate: () => void;
  onDeleteSection: () => void;
  onAddSection: (name: string, bars: number) => void;
}) {
  const [section, setSection] = useState("Verse"),
    [bars, setBars] = useState(4);
  const reference = nashvilleReference(project.key, project.key_mode);
  return (
    <section className="chart-builder" aria-label="Editable song chart">
      <div className="builder-toolbar">
        <strong>EDIT CHART</strong>
        <button className="secondary small" onClick={onAdd}>
          Add bar at end
        </button>
        <button
          className="secondary small"
          disabled={selected === null}
          onClick={onInsert}
        >
          Insert bar before
        </button>
        <button
          className="secondary small"
          disabled={selected === null}
          onClick={onDuplicate}
        >
          Duplicate bar
        </button>
        <button
          className="text-button"
          disabled={selected === null}
          onClick={onDeleteSection}
        >
          Delete selected section
        </button>
      </div>
      <p className="hint">
        Select a bar to edit chords, numbers, beats, labels and cues in the bar
        editor. Every occurrence is shown separately. Undo/redo is available;
        save to keep changes.
      </p>
      <div className="builder-section">
        <label>
          New section name
          <input
            aria-label="New section name"
            maxLength={60}
            value={section}
            onChange={(e) => setSection(e.target.value)}
          />
        </label>
        <label>
          Bars
          <input
            aria-label="New section bars"
            type="number"
            min={1}
            max={64}
            value={bars}
            onChange={(e) => setBars(Number(e.target.value))}
          />
        </label>
        <button
          className="secondary"
          disabled={
            !section.trim() || !Number.isInteger(bars) || bars < 1 || bars > 64
          }
          onClick={() => onAddSection(section.trim(), bars)}
        >
          Add section
        </button>
      </div>
      <p className="hint">
        Inserted/duplicated bars shift later chart timing. Split an existing bar
        to retain recording alignment. Number entry uses 1 = {reference}.
      </p>
      <div className="measures builder-measures">
        {project.measures.map((bar, index) => (
          <div
            className={`measure-wrap ${bar.section ? "section-start" : ""}`}
            key={bar.id}
          >
            {bar.section && <div className="rehearsal-mark">{bar.section}</div>}
            <button
              aria-label={`Edit bar ${index + 1}`}
              aria-pressed={selected === index}
              className={`measure ${selected === index ? "chosen" : ""}`}
              onClick={() => onSelect(index)}
            >
              <span className="bar-number">{index + 1}</span>
              <span className="chord-events">
                {bar.chords.length ? (
                  [...bar.chords]
                    .sort((a, b) => a.beat - b.beat)
                    .map((chord) => (
                      <span className="chord-event" key={chord.id}>
                        <strong>
                          {style === "chords"
                            ? chord.symbol
                            : nashvilleChord(chord.symbol, reference)}
                        </strong>
                        {style === "both" && (
                          <span className="builder-chord-name">
                            {chord.symbol}
                          </span>
                        )}
                        <small>Beat {chord.beat + 1}</small>
                      </span>
                    ))
                ) : (
                  <span className="empty-bar">+ Add chords</span>
                )}
              </span>
              {bar.cue && <span className="cue">{bar.cue}</span>}
            </button>
          </div>
        ))}
      </div>
      {!project.measures.length && (
        <p className="hint">Start with Add bar or build a section above.</p>
      )}
    </section>
  );
}
