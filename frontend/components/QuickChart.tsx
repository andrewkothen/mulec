"use client";

import { useEffect, useState } from "react";
import { TextField } from "@/components/MeasureEditor";
import { api, json } from "@/lib/api";
import type { Project } from "@/lib/model";

type Event = {
  primary: string;
  secondary: string;
  beat: string;
  uncertain: boolean;
};
type Bar = {
  number: number;
  count?: number;
  events: Event[];
  meter: string;
  cue: string;
  changed: boolean;
  repeat_start: boolean;
  repeat_end: boolean;
};
type Overview = {
  reference: string;
  order: string[];
  parts: {
    id: string;
    label: string;
    name: string;
    source_ids: string[];
    length: number;
    lead_in: string;
    systems: { bars: Bar[]; label: string; alternate: boolean }[];
  }[];
};

function BarGrid({
  bars,
  alternate = false,
}: {
  bars: Bar[];
  alternate?: boolean;
}) {
  return (
    <div className={`session-bars${alternate ? " is-alternate" : ""}`}>
      {bars.map((bar, i) => (
        <div
          className={`session-bar${bar.changed ? " is-changed" : ""}`}
          key={i}
        >
          <div className="session-bar-meta">
            <span>
              {bar.number}
              {bar.count && ` · ${bar.count} bars`}
              {bar.meter && ` · ${bar.meter}`}
            </span>
            {bar.changed && <strong>ALT</strong>}
          </div>
          <div
            className={`session-events${bar.events.length > 2 ? " is-dense" : ""}`}
          >
            {bar.repeat_start && <span className="session-repeat">|:</span>}
            {bar.events.length ? (
              bar.events.map((event, index) => (
                <div className="session-event" key={index}>
                  <strong
                    className="session-primary"
                    style={{
                      fontSize: `clamp(10px, ${150 / Math.max(3, event.primary.length)}cqw, ${bar.events.length > 2 ? 19 : 28}px)`,
                    }}
                  >
                    {event.primary}
                    {event.uncertain && event.primary !== "?" && (
                      <sup title="Tentative harmony">?</sup>
                    )}
                  </strong>
                  {event.secondary && (
                    <span className="session-secondary">{event.secondary}</span>
                  )}
                  {bar.events.length > 1 && (
                    <small className="session-beat">{event.beat}</small>
                  )}
                </div>
              ))
            ) : (
              <span className="session-empty" title="No chord events">
                —
              </span>
            )}
            {bar.repeat_end && <span className="session-repeat">:|</span>}
          </div>
          {bar.cue && <div className="session-cue">{bar.cue}</div>}
        </div>
      ))}
    </div>
  );
}

export default function QuickChart({
  project,
  style,
  onRename,
}: {
  project: Project;
  style: string;
  onRename: (ids: string[], name: string) => void;
}) {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setError("");
    api<Overview>(`/quick-chart?style=${style}`, {
      ...json(project),
      signal: controller.signal,
    })
      .then((value) => {
        if (!controller.signal.aborted) setData(value);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(String(e.message));
      });
    return () => controller.abort();
  }, [project, style]);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Preparing session chart…</p>;
  const checks = project.measures.reduce(
    (count, bar) =>
      count +
      bar.chords.filter(
        (chord) =>
          chord.symbol === "?" ||
          (!chord.manual &&
            chord.confidence !== null &&
            chord.confidence < 0.5),
      ).length,
    0,
  );
  return (
    <>
      <details className="session-prep">
        <summary>
          Prepare handout
          {checks
            ? ` · ${checks} chord estimates to review`
            : " · section names"}
        </summary>
        <p>
          Give recurring parts names such as Intro, Verse, Chorus or Bridge.
          Save after editing. Check tentative harmony, split-bar timing, stops
          and bass figures against the recording before rehearsal.
        </p>
        <div className="session-name-fields">
          {data.parts
            .filter(
              (part, i, all) =>
                all.findIndex((p) => p.name === part.name) === i,
            )
            .map((part) => (
              <TextField
                key={part.id}
                label={`Name ${part.name}`}
                value={part.name}
                maxLength={60}
                onChange={(name) => {
                  if (name.trim()) onRename(part.source_ids, name.trim());
                }}
              />
            ))}
        </div>
      </details>
      <section
        className="quick-chart session-chart"
        aria-label="Simple song chart"
      >
        <div className="session-roadmap">
          <span className="session-roadmap-label">ORDER</span>
          <ol>
            {data.order.map((name, i) => (
              <li key={i}>{name}</li>
            ))}
          </ol>
        </div>
        {style !== "chords" && (
          <p className="session-reference">
            1 = {data.reference}
            {project.key_mode === "minor" ? " · Minor tonic = 6m" : ""}
            {style === "both" ? " · Chord names below numbers" : ""}
          </p>
        )}
        <div className="session-parts">
          {data.parts.map((part, index) => (
            <section key={part.id} className="session-part">
              <header className="session-part-heading">
                <span className="session-part-index">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <h3>{part.label}</h3>
                <span>{part.length} bars</span>
              </header>
              {part.lead_in && (
                <p className="session-direction">{part.lead_in}</p>
              )}
              {part.systems.map((system, i) => (
                <div className="session-phrase" key={i}>
                  {system.label && (
                    <div
                      className={
                        system.alternate
                          ? "session-ending-label"
                          : "session-phrase-caption"
                      }
                    >
                      <strong>{system.label}</strong>
                      {system.alternate && (
                        <span>Outlined bars change · phrase bar numbers</span>
                      )}
                    </div>
                  )}
                  <BarGrid bars={system.bars} alternate={system.alternate} />
                </div>
              ))}
            </section>
          ))}
        </div>
        <p className="session-legend">
          One cell = one bar unless a bar count is shown · Small numbers = beats
          · PLAY N× includes all passes · Outlined bars = changes · ? = review
        </p>
      </section>
    </>
  );
}
