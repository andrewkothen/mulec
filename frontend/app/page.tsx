"use client";

import ChartEditor from "@/components/ChartEditor";
import { insertBars, deleteBar } from "@/lib/chartEditing";
import QuickChart from "@/components/QuickChart";
import FolderPicker from "@/components/FolderPicker";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AudioLines,
  Library,
  Plus,
  SlidersHorizontal,
  Music2,
  ArrowUpRight,
  Upload,
  FileMusic,
  ArrowLeft,
  Undo2,
  Redo2,
  Download,
  Save,
  ChevronRight,
  CircleHelp,
  Check,
  LoaderCircle,
  FolderOpen,
} from "lucide-react";
import { api, exportBlob, json } from "@/lib/api";
import {
  Job,
  Measure,
  Meter,
  Project,
  Summary,
  ChartFolder,
  clock,
  newMeasure,
  quarters,
  regrid,
  splitMeasure,
} from "@/lib/model";
import Player from "@/components/Player";
import Notation from "@/components/Notation";
import SongForm from "@/components/SongForm";
import Arrangement from "@/components/Arrangement";
import UploadQueue from "@/components/UploadQueue";
import { useUploadQueue } from "@/lib/useUploadQueue";
import { AUDIO_ACCEPT, fileKey, selectAudioFiles } from "@/lib/uploads";
import MeasureEditor, { TextField } from "@/components/MeasureEditor";
import { songSections, type SongSection } from "@/lib/form";
import { nashvilleChord, nashvilleReference } from "@/lib/nashville";

type Tab = "library" | "new" | "editor" | "settings";
const KEYS = [
  "C",
  "C#",
  "Db",
  "D",
  "Eb",
  "E",
  "F",
  "F#",
  "Gb",
  "G",
  "G#",
  "Ab",
  "A",
  "Bb",
  "B",
];

export default function Home() {
  const [tab, setTab] = useState<Tab>("library"),
    [library, setLibrary] = useState<Summary[]>([]);
  const [folders, setFolders] = useState<ChartFolder[]>([]);
  const [activeFolder, setActiveFolder] = useState("all");
  const [importFolder, setImportFolder] = useState("");
  const [checkedCharts, setCheckedCharts] = useState<string[]>([]);
  const [moveFolder, setMoveFolder] = useState("");
  const [movingCharts, setMovingCharts] = useState(false);
  const visibleCharts = library.filter(
    (p) => activeFolder === "all" || (p.folder_id ?? "") === activeFolder,
  );
  const [project, setProject] = useState<Project | null>(null),
    [selected, setSelected] = useState<number | null>(null);
  const [past, setPast] = useState<Project[]>([]),
    [future, setFuture] = useState<Project[]>([]),
    [dirty, setDirty] = useState(false);
  const revision = useRef(0),
    liveProject = useRef(project);
  liveProject.current = project;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [job, setJob] = useState<Job | null>(null);
  const [mode, setMode] = useState<"chords" | "lead" | "form" | "simple">(
      "chords",
    ),
    [part, setPart] = useState("concert"),
    [display, setDisplay] = useState<Project | null>(null);
  const [simpleStyle, setSimpleStyle] = useState("chords");
  const [stageView, setStageView] = useState(false);
  const [chordStyle, setChordStyle] = useState("jazz");
  const [fullForm, setFullForm] = useState(false);
  const [compactForm, setCompactForm] = useState(true);
  const [condensedForm, setCondensedForm] = useState(false);
  const [sectionId, setSectionId] = useState<string | null>(null);
  const [findingForm, setFindingForm] = useState(false);
  const [time, setTime] = useState<number | null>(null),
    [seek, setSeek] = useState<{ time: number; nonce: number } | null>(null);
  const [paper, setPaper] = useState("letter"),
    [dark, setDark] = useState(false),
    [showExport, setShowExport] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null),
    jsonInput = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]),
    [title, setTitle] = useState(""),
    [composer, setComposer] = useState(""),
    [reference, setReference] = useState("");
  const file = files[0] ?? null;
  const [draggingFiles, setDraggingFiles] = useState(false);
  const receiveFiles = useRef<(incoming: File[]) => void>(() => {});
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const [regionStart, setRegionStart] = useState("0"),
    [regionEnd, setRegionEnd] = useState(""),
    [tempo, setTempo] = useState(""),
    [knownKey, setKnownKey] = useState(""),
    [knownMode, setKnownMode] = useState("major"),
    [meter, setMeter] = useState("4/4"),
    [melody, setMelody] = useState(false),
    [sensitivity, setSensitivity] = useState("0.75");
  const [gridBpm, setGridBpm] = useState("120"),
    [gridMeter, setGridMeter] = useState("4/4"),
    [gridOffset, setGridOffset] = useState("0");
  const handleError = (e: unknown) => {
    setError(e instanceof Error ? e.message : String(e));
    setBusy(false);
  };
  const refresh = useCallback(
    () =>
      Promise.all([api<Summary[]>("/projects"), api<ChartFolder[]>("/folders")])
        .then(([charts, savedFolders]) => {
          setLibrary(charts);
          setFolders(savedFolders);
        })
        .catch((e) => setError(e.message)),
    [],
  );
  async function createFolder(name: string) {
    const folder = await api<ChartFolder>("/folders", json({ name }));
    setFolders((current) =>
      [...current, folder].sort((a, b) => a.name.localeCompare(b.name)),
    );
    return folder.id;
  }
  function browseFolder(id: string) {
    setActiveFolder(id);
    setImportFolder(id === "all" ? "" : id);
    setCheckedCharts([]);
  }
  async function moveCharts() {
    setMovingCharts(true);
    try {
      await api(
        "/project-folders",
        json(
          { project_ids: checkedCharts, folder_id: moveFolder || null },
          "PUT",
        ),
      );
      await refresh();
      setCheckedCharts([]);
      setNotice("Charts moved");
    } catch (e) {
      handleError(e);
    } finally {
      setMovingCharts(false);
    }
  }
  const uploads = useUploadQueue(async (task) => {
    await refresh();
    if (
      task.autoOpen &&
      !dirtyRef.current &&
      tabRef.current === "new" &&
      task.projectId
    ) {
      try {
        const completed = await api<Project>(`/projects/${task.projectId}`);
        if (!dirtyRef.current && tabRef.current === "new") adopt(completed);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    }
  });
  receiveFiles.current = (incoming) => {
    const selected = selectAudioFiles([], incoming);
    setError(selected.rejected.join("; "));
    setFiles((current) => selectAudioFiles(current, selected.files).files);
    setTab("new");
  };
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) =>
      Array.from(e.dataTransfer?.types ?? []).includes("Files");
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth++;
      setDraggingFiles(true);
    };
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) setDraggingFiles(false);
    };
    const reset = () => {
      depth = 0;
      setDraggingFiles(false);
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      reset();
      receiveFiles.current(Array.from(e.dataTransfer?.files ?? []));
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    window.addEventListener("dragend", reset);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
      window.removeEventListener("dragend", reset);
    };
  }, []);
  useEffect(() => {
    void refresh();
    const savedSimpleStyle = localStorage.getItem("mulec-simple-style");
    if (["numbers", "chords", "both"].includes(savedSimpleStyle ?? ""))
      setSimpleStyle(savedSimpleStyle!);
    setDark(localStorage.getItem("mulec-dark") === "true");
    setPaper(localStorage.getItem("mulec-paper") || "letter");
    setCondensedForm(localStorage.getItem("mulec-condense") === "true");
    setChordStyle(
      localStorage.getItem("mulec-chord-style") === "nashville"
        ? "nashville"
        : "jazz",
    );
  }, [refresh]);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);
  useEffect(() => {
    const f = (e: BeforeUnloadEvent) => {
      if (dirty || uploads.active || files.length > 0) {
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", f);
    return () => window.removeEventListener("beforeunload", f);
  }, [dirty, uploads.active, files.length]);
  useEffect(() => {
    if (project) {
      setGridBpm(String(project.bpm));
      setGridMeter(`${project.meter.numerator}/${project.meter.denominator}`);
      setGridOffset(String(project.measures[0]?.start || 0));
    }
  }, [
    project?.id,
    project?.bpm,
    project?.meter.numerator,
    project?.meter.denominator,
  ]);
  useEffect(() => {
    if (!project) {
      setDisplay(null);
      return;
    }
    if (part === "concert") {
      setDisplay(project);
      return;
    }
    let active = true;
    api<Project>(`/transpose?semitones=${part === "bb" ? 2 : 9}`, json(project))
      .then((p) => {
        if (active) setDisplay(p);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [project, part]);
  async function newBlankChart() {
    if (
      dirty &&
      !window.confirm("Discard unsaved edits and start a new chart?")
    )
      return;
    try {
      const created = await api<Project>(
        "/projects/import",
        json({
          title: "Untitled chart",
          measures: [{ start: 0, end: 2, section: "Verse" }],
        }),
      );
      adopt(created);
      setMode("simple");
      setStageView(false);
      setSelected(0);
      await refresh();
    } catch (e) {
      handleError(e);
    }
  }
  function addChartBars(
    index: number,
    templates?: Measure[],
    count = 1,
    section = "",
  ) {
    if (!project) return;
    try {
      edit(insertBars(project, index, templates, count, section));
      setSelected(index);
    } catch (e) {
      handleError(e);
    }
  }
  useEffect(() => {
    if (mode === "simple" && !stageView) setPart("concert");
  }, [mode, stageView]);
  function adopt(p: Project) {
    setProject(p);
    revision.current = p.revision;
    setPast([]);
    setFuture([]);
    setDirty(false);
    setSelected(null);
    setPart("concert");
    setTab("editor");
    setTime(null);
    setSeek(null);
    setSectionId(null);
    setError("");
  }
  async function open(id: string) {
    if (
      dirty &&
      !window.confirm("Discard unsaved edits and open another chart?")
    )
      return;
    try {
      adopt(await api<Project>(`/projects/${id}`));
    } catch (e) {
      handleError(e);
    }
  }
  function edit(p: Project) {
    if (!project) return;
    setPast((v) => [...v.slice(-79), project]);
    setFuture([]);
    setProject(p);
    setDirty(true);
    setNotice("");
  }
  function update(fn: (p: Project) => void) {
    if (!project) return;
    const copy = structuredClone(project);
    fn(copy);
    edit(copy);
  }
  function undo() {
    if (!project || !past.length) return;
    setFuture([project, ...future]);
    setProject(past[past.length - 1]);
    setPast(past.slice(0, -1));
    setDirty(true);
    setSelected(null);
  }
  function redo() {
    if (!project || !future.length) return;
    setPast([...past, project]);
    setProject(future[0]);
    setFuture(future.slice(1));
    setDirty(true);
    setSelected(null);
  }
  async function save() {
    if (!project) return;
    const snapshot = project;
    setBusy(true);
    setError("");
    try {
      const p = await api<Project>(
        `/projects/${project.id}`,
        json({ ...project, revision: revision.current }, "PUT"),
      );
      if (liveProject.current === snapshot) {
        setProject(p);
        revision.current = p.revision;
        setDirty(false);
        setNotice("Saved on this computer");
      } else if (liveProject.current?.id === p.id) {
        revision.current = p.revision;
        setProject((current) =>
          current ? { ...current, revision: p.revision } : current,
        );
        setNotice(
          "Saved earlier edits. Your newest changes are still unsaved.",
        );
      }
      await refresh();
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!job || job.status === "done" || job.status === "error") return;
    let active = true;
    const id = setInterval(async () => {
      try {
        const next = await api<Job>(`/jobs/${job.id}`);
        if (!active) return;
        setJob(next);
        if (next.status === "done" && next.project_id) {
          const completed = await api<Project>(`/projects/${next.project_id}`);
          if (dirtyRef.current) {
            setNotice(
              "Your new transcription is ready in Library. Current unsaved edits have been kept.",
            );
          } else {
            adopt(completed);
          }
          setJob(null);
          setBusy(false);
          await refresh();
        } else if (next.status === "error") {
          setError(next.message);
          setBusy(false);
        }
      } catch (e) {
        if (active) handleError(e);
      }
    }, 1000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [job?.id, job?.status, refresh]);
  async function demo() {
    if (dirty && !window.confirm("Open a new demo and discard unsaved edits?"))
      return;
    setDirty(false);
    setBusy(true);
    setError("");
    setTab("new");
    try {
      setJob(await api<Job>("/demo", { method: "POST" }));
    } catch (e) {
      handleError(e);
    }
  }
  async function analyze(e: React.FormEvent) {
    e.preventDefault();
    if (!files.length || busy) return;
    setError("");
    const [numerator, denominator] = meter.split("/").map(Number);
    const options = JSON.stringify({
      start: Number(regionStart),
      end: regionEnd ? Number(regionEnd) : null,
      bpm: tempo ? Number(tempo) : null,
      key: knownKey || null,
      key_mode: knownMode,
      meter: { numerator, denominator },
      melody,
      sensitivity: Number(sensitivity),
    });
    uploads.enqueue(
      files.map((file) => ({
        name: file.name,
        file,
        title:
          files.length === 1 && title
            ? title
            : file.name.replace(/\.[^.]+$/, "").slice(0, 160),
        composer,
        reference: files.length === 1 ? reference : "",
        options,
        autoOpen: files.length === 1,
        folder_id: importFolder,
      })),
    );
    setFiles([]);
    setTitle("");
    setReference("");
  }
  async function download(format: string) {
    if (!project) return;
    setBusy(true);
    setError("");
    try {
      const arrangementExport =
        mode === "form" && compactForm && format === "pdf";
      const numbers =
        format === "pdf" &&
        mode !== "simple" &&
        !arrangementExport &&
        chordStyle === "nashville";
      const rhythm = format === "musicxml" && mode === "form";
      const sectionExport =
        rhythm && !compactForm && sectionChart && activeSection;
      const blob = await exportBlob(
        sectionExport ? sectionChart : project,
        format,
        paper,
        part,
        {
          nashville: numbers,
          simple: mode === "simple" && format === "pdf",
          simpleStyle,
          rhythm,
          firstBar: sectionExport ? activeSection.first + 1 : undefined,
          arrangement: arrangementExport,
          condensed: arrangementExport && condensedForm,
        },
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${project.title.replace(/[^a-zA-Z0-9 -]/g, "") || "Mulec"}-${part}${mode === "simple" && format === "pdf" ? `-simple-${simpleStyle}` : arrangementExport ? (condensedForm ? "-condensed" : "-arrangement") : numbers ? "-numbers" : sectionExport ? `-bar-${activeSection.first + 1}` : rhythm ? "-form" : ""}.${format}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setShowExport(false);
      setNotice(`${format.toUpperCase()} exported from your current edits`);
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(false);
    }
  }
  async function importProject(file: File) {
    if (
      dirty &&
      !window.confirm("Discard unsaved edits and import this chart?")
    )
      return;
    try {
      if (file.size > 10 * 1024 * 1024)
        throw new Error("Project JSON must be under 10 MB");
      adopt(
        await api<Project>("/projects/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: await file.text(),
        }),
      );
      await refresh();
    } catch (e) {
      handleError(e);
    }
  }
  function changeMeasure(m: Measure) {
    if (!project || selected === null) return;
    const prev = project.measures[selected - 1],
      next = project.measures[selected + 1];
    if (
      m.start < 0 ||
      m.end <= m.start ||
      (prev && m.start < prev.end - 0.001) ||
      (next && m.end > next.start + 0.001)
    ) {
      setError(
        "Bar times must be ordered without overlap. Use the global grid correction to shift all bars.",
      );
      return;
    }
    const q = quarters(m.meter);
    const sorted = [...m.notes].sort((a, b) => a.beat - b.beat);
    if (
      m.chords.some((c) => c.beat < 0 || c.beat >= q) ||
      new Set(m.chords.map((c) => c.beat)).size !== m.chords.length ||
      sorted.some(
        (n, i) =>
          n.midi < 0 ||
          n.midi > 127 ||
          !Number.isInteger(n.midi) ||
          n.duration <= 0 ||
          n.beat < 0 ||
          n.beat + n.duration > q ||
          (i > 0 && n.beat < sorted[i - 1].beat + sorted[i - 1].duration),
      )
    ) {
      setError(
        "Events must fit within the bar. Chord beats must be unique; melody notes cannot overlap.",
      );
      return;
    }
    setError("");
    update((p) => {
      p.measures[selected] = m;
    });
  }
  // Media seeks can land a fraction of a sample before the requested bar start.
  const barTime =
    time === null
      ? null
      : time + 1 / Math.max(8000, project?.source.sample_rate ?? 22050);
  const currentBar =
    barTime === null
      ? -1
      : (project?.measures.findIndex(
          (m) => barTime >= m.start && barTime < m.end,
        ) ?? -1);
  const sections = useMemo(
    () => songSections(project?.measures ?? []),
    [project],
  );
  const playingSection = sections.find(
    (s) => currentBar >= s.first && currentBar < s.end,
  );
  const activeSection =
    playingSection ?? sections.find((s) => s.id === sectionId) ?? sections[0];
  const sectionChart = useMemo(
    () =>
      !fullForm && activeSection && project
        ? {
            ...project,
            measures: project.measures.slice(
              activeSection.first,
              activeSection.end,
            ),
          }
        : null,
    [fullForm, activeSection, project],
  );
  useEffect(() => {
    if (playingSection) setSectionId(playingSection.id);
  }, [playingSection]);
  const canFindSections =
    (project?.source.duration ?? 0) > 0 && (project?.measures.length ?? 0) >= 8;

  async function findSections() {
    if (!project || !canFindSections || findingForm) return;
    const snapshot = project;
    setFindingForm(true);
    setError("");
    try {
      const labels = await api<Record<string, string>>(
        `/projects/${project.id}/form`,
        json(project),
      );
      if (liveProject.current !== snapshot) {
        if (liveProject.current?.id === snapshot.id)
          setNotice(
            "The chart changed while listening. Find sections again with the latest bars.",
          );
        return;
      }
      if (Object.keys(labels).length <= 1) {
        setNotice(
          "No clear section breaks found. Add a section name from any bar’s editor.",
        );
        return;
      }
      update((p) => {
        for (const measure of p.measures)
          measure.section = labels[measure.id] ?? "";
      });
      setNotice(
        "Suggested sections added. Listen through and rename them as needed.",
      );
    } catch (e) {
      if (liveProject.current?.id === snapshot.id) handleError(e);
    } finally {
      setFindingForm(false);
    }
  }

  function goToSection(section: SongSection) {
    setSectionId(section.id);
    setSeek({ time: section.time, nonce: Date.now() });
  }

  const numberReference =
    display && chordStyle === "nashville"
      ? nashvilleReference(display.key, display.key_mode)
      : null;
  const chordLabel = (symbol: string) =>
    numberReference ? nashvilleChord(symbol, numberReference) : symbol;
  const lowConfidence =
    project?.measures.reduce(
      (n, m) =>
        n +
        m.chords.filter(
          (c) =>
            !c.manual &&
            (c.symbol === "?" || (c.confidence !== null && c.confidence < 0.5)),
        ).length,
      0,
    ) || 0;
  return (
    <div
      className={`app-shell${tab === "editor" && mode === "simple" ? (stageView ? " stage-view" : " chart-edit-view") : ""}`}
    >
      {draggingFiles && (
        <div className="global-file-drop" role="status">
          <Upload size={40} />
          <strong>Drop your recordings to import</strong>
          <span>Add one song or a whole selection</span>
        </div>
      )}
      <aside className="sidebar">
        <a
          href="#"
          className="brand"
          onClick={(e) => {
            e.preventDefault();
            setTab("library");
          }}
        >
          <span className="brand-mark">
            <AudioLines size={24} />
          </span>
          mulec<span className="brand-dot">.</span>
        </a>
        <div className="workspace-label">WORKSPACE</div>
        <nav>
          {(
            [
              { id: "library", label: "Library", icon: Library },
              { id: "new", label: "New transcription", icon: Plus },
              { id: "editor", label: "Chart editor", icon: Music2 },
              { id: "settings", label: "Settings", icon: SlidersHorizontal },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              className={tab === item.id ? "nav-item selected" : "nav-item"}
              disabled={item.id === "editor" && !project}
              onClick={() => setTab(item.id)}
            >
              <item.icon size={18} />
              {item.label}
              {item.id === "library" && (
                <span className="nav-count">{library.length}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="local-badge">
            <span /> Stored locally
          </div>
          <p>Recordings and charts are saved on this computer.</p>
          <div className="version">
            MULEC <span>EARLY ACCESS · 0.1</span>
          </div>
        </div>
      </aside>
      <main>
        <header className="topbar">
          <span className="breadcrumb">
            Workspace <ChevronRight size={14} />{" "}
            {tab === "library"
              ? "Library"
              : tab === "new"
                ? "New transcription"
                : tab === "settings"
                  ? "Settings"
                  : project?.title}
          </span>
          <span className="offline">
            <span /> Local processing
          </span>
        </header>
        {error && (
          <div role="alert" className="alert error">
            {error}
            <button aria-label="Dismiss error" onClick={() => setError("")}>
              ×
            </button>
          </div>
        )}
        {notice && (
          <div role="status" className="alert success">
            <Check size={16} />
            {notice}
            <button
              aria-label="Dismiss notification"
              onClick={() => setNotice("")}
            >
              ×
            </button>
          </div>
        )}
        <UploadQueue
          items={uploads.items}
          onOpen={(id) => void open(id)}
          onRetry={uploads.retry}
          onRemove={uploads.remove}
          onClear={uploads.clearFinished}
        />
        {tab === "library" && (
          <div className="page library-page">
            <div className="page-title">
              <div>
                <div className="eyebrow">LIBRARY</div>
                <h1>Charts</h1>
              </div>
              <div className="library-create-actions">
                <button
                  className="secondary"
                  onClick={() => void newBlankChart()}
                >
                  New blank chart
                </button>
                <button className="primary" onClick={() => setTab("new")}>
                  <Plus size={17} /> New transcription
                </button>
              </div>
            </div>
            <div className="intro-card">
              <div>
                <h2>Demo recording</h2>
                <p>
                  Analyze an original generated recording to try the chart
                  editor.
                </p>
                <button
                  className="secondary"
                  onClick={() => void demo()}
                  disabled={busy || uploads.active}
                >
                  Try an original demo <ArrowUpRight size={16} />
                </button>
              </div>
              <div className="mini-score" aria-hidden="true">
                <div className="mini-title">
                  Example chart<span>4/4</span>
                </div>
                <div className="mini-staff">
                  {["Cmaj7", "Am7", "Dm7", "G7"].map((x, i) => (
                    <div key={x}>
                      <small>0{i + 1}</small>
                      <strong>{x}</strong>
                      <span>／　／</span>
                    </div>
                  ))}
                </div>
                <div className="mini-footer">CONCERT PITCH</div>
              </div>
            </div>
            <FolderPicker
              folders={folders}
              value={activeFolder}
              onChange={browseFolder}
              onCreate={createFolder}
              label="Browse folder"
              all
            />
            <div className="section-heading">
              <h2>
                {activeFolder === "all"
                  ? "Recent charts"
                  : activeFolder === ""
                    ? "Unfiled"
                    : folders.find((f) => f.id === activeFolder)?.name}{" "}
                <span>{visibleCharts.length}</span>
              </h2>
              <button
                className="text-button"
                onClick={() => jsonInput.current?.click()}
              >
                <FolderOpen size={16} /> Import project JSON
              </button>
            </div>
            {visibleCharts.length > 0 && (
              <div className="batch-actions">
                <button
                  type="button"
                  className="text-button"
                  disabled={movingCharts}
                  onClick={() =>
                    setCheckedCharts(
                      checkedCharts.length === visibleCharts.length
                        ? []
                        : visibleCharts.map((p) => p.id),
                    )
                  }
                >
                  {checkedCharts.length === visibleCharts.length
                    ? "Clear selection"
                    : "Select all"}
                </button>
                {checkedCharts.length > 0 && (
                  <>
                    <span>{checkedCharts.length} selected</span>
                    <FolderPicker
                      folders={folders}
                      value={moveFolder}
                      onChange={setMoveFolder}
                      label="Move selected charts to"
                    />
                    <button
                      type="button"
                      className="secondary"
                      disabled={movingCharts}
                      onClick={() => void moveCharts()}
                    >
                      {movingCharts ? "Moving…" : "Move charts"}
                    </button>
                  </>
                )}
              </div>
            )}
            {visibleCharts.length === 0 ? (
              <div className="empty-library">
                <div className="empty-icon">
                  <FileMusic size={28} />
                </div>
                <h3>
                  {activeFolder === "all"
                    ? "No charts yet"
                    : "This folder is empty"}
                </h3>
                <p>
                  Import a recording, or try the original demo to explore the
                  workspace.
                </p>
                <button className="text-button" onClick={() => setTab("new")}>
                  Import audio <ArrowUpRight size={16} />
                </button>
              </div>
            ) : (
              <div className="chart-library">
                {visibleCharts.map((p) => (
                  <div className="chart-library-item" key={p.id}>
                    <label className="chart-select">
                      <input
                        type="checkbox"
                        aria-label={`Select ${p.title}`}
                        checked={checkedCharts.includes(p.id)}
                        disabled={movingCharts}
                        onChange={(e) =>
                          setCheckedCharts((current) =>
                            e.target.checked
                              ? [...current, p.id]
                              : current.filter((id) => id !== p.id),
                          )
                        }
                      />
                    </label>
                    <button
                      className="chart-card"
                      key={p.id}
                      onClick={() => void open(p.id)}
                    >
                      <div className="card-icon">
                        <FileMusic size={24} />
                      </div>
                      <div>
                        <h3>{p.title}</h3>
                        <p>
                          {p.measures} bars <span>·</span> {p.key}{" "}
                          <span>·</span> {Math.round(p.bpm)} BPM
                        </p>
                        <small>
                          {new Date(p.updated_at).toLocaleDateString(
                            undefined,
                            {
                              month: "short",
                              day: "numeric",
                            },
                          )}{" "}
                          · {clock(p.duration)}
                          {p.folder_id &&
                            ` · ${folders.find((f) => f.id === p.folder_id)?.name ?? ""}`}
                        </small>
                      </div>
                      <ArrowUpRight size={18} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="library-note">
              <CircleHelp size={17} />
              <p>
                Automatic analysis can be inaccurate. Review chord and beat
                estimates against the recording.
              </p>
            </div>
          </div>
        )}
        {tab === "new" && (
          <div className="page import-page">
            <button className="text-button" onClick={() => setTab("library")}>
              <ArrowLeft size={15} /> Back to library
            </button>
            <div className="page-title">
              <div>
                <div className="eyebrow">NEW TRANSCRIPTION</div>
                <h1>Import recordings</h1>
                <p>
                  Drop one or more recordings anywhere in Mulec. Audio stays on
                  your computer.
                </p>
              </div>
            </div>
            {job && job.status !== "error" ? (
              <section className="processing">
                <div className="processing-icon">
                  <AudioLines size={34} />
                </div>
                <h2>{job.message}</h2>
                <p>Local analysis may take a few minutes on the first run.</p>
                <progress max="100" value={job.progress} />
                <span>{job.progress}%</span>
                <p className="hint">
                  You can browse your library while this runs.
                </p>
              </section>
            ) : (
              <form onSubmit={(e) => void analyze(e)} className="import-form">
                <FolderPicker
                  folders={folders}
                  value={importFolder}
                  onChange={setImportFolder}
                  onCreate={createFolder}
                  label="Save batch to folder"
                />
                <p className="hint">
                  All recordings in this batch will be saved to this folder.
                </p>
                <button
                  type="button"
                  className="dropzone"
                  onClick={() => fileInput.current?.click()}
                >
                  <span className="upload-icon">
                    <Upload size={25} />
                  </span>
                  <strong>
                    {files.length > 1
                      ? `${files.length} recordings selected`
                      : file
                        ? file.name
                        : "Drop recordings here"}
                  </strong>
                  <span>
                    {file
                      ? `${(files.reduce((sum, f) => sum + f.size, 0) / 1024 / 1024).toFixed(1)} MB total · Click to add more`
                      : "or click to select multiple files"}
                  </span>
                  <small>
                    WAV, MP3, FLAC, M4A, OGG, AIFF · up to 150 MB / 15 minutes
                    per song
                  </small>
                </button>
                <input
                  ref={fileInput}
                  type="file"
                  accept={AUDIO_ACCEPT}
                  multiple
                  className="sr-only"
                  aria-label="Audio recording"
                  onChange={(e) => {
                    receiveFiles.current(Array.from(e.target.files ?? []));
                    e.target.value = "";
                  }}
                />
                {files.length > 0 && (
                  <ul
                    className="selected-recordings"
                    aria-label="Selected recordings"
                  >
                    {files.map((f) => (
                      <li key={fileKey(f)}>
                        <span>{f.name}</span>
                        <small>{(f.size / 1024 / 1024).toFixed(1)} MB</small>
                        <button
                          type="button"
                          className="text-button"
                          aria-label={`Remove ${f.name} from selection`}
                          onClick={() =>
                            setFiles((current) =>
                              current.filter(
                                (item) => fileKey(item) !== fileKey(f),
                              ),
                            )
                          }
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {files.length > 1 && (
                  <p className="hint">
                    Each song uses its filename as its title. Composer and
                    analysis options below apply to every selected song.
                  </p>
                )}
                <div className="field-pair">
                  <label>
                    Song title
                    <input
                      value={title}
                      disabled={files.length > 1}
                      maxLength={160}
                      placeholder={
                        files.length > 1
                          ? "Titles come from filenames"
                          : file?.name.replace(/\.[^.]+$/, "") ||
                            "An idea worth playing"
                      }
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </label>
                  <label>
                    Composer / artist <span>optional</span>
                    <input
                      value={composer}
                      maxLength={160}
                      placeholder="Your name or band"
                      onChange={(e) => setComposer(e.target.value)}
                    />
                  </label>
                </div>
                <label>
                  YouTube or Bandcamp reference <span>optional</span>
                  <input
                    type="url"
                    disabled={files.length > 1}
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    placeholder="https://…"
                  />
                </label>
                <p className="hint">
                  Reference links stay with your chart. Import a local audio
                  file you’re authorized to use; Mulec does not download from
                  these platforms.
                </p>
                <details className="analysis-options">
                  <summary>
                    Analysis options <span>region, tempo, meter & melody</span>
                  </summary>
                  <div className="field-pair">
                    <label>
                      Known key
                      <select
                        value={knownKey}
                        onChange={(e) => setKnownKey(e.target.value)}
                      >
                        <option value="">Estimate automatically</option>
                        {KEYS.map((k) => (
                          <option key={k}>{k}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Known key mode
                      <select
                        value={knownMode}
                        disabled={!knownKey}
                        onChange={(e) => setKnownMode(e.target.value)}
                      >
                        <option value="major">Major</option>
                        <option value="minor">Minor</option>
                      </select>
                    </label>
                    <label>
                      Region start (seconds)
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        value={regionStart}
                        onChange={(e) => setRegionStart(e.target.value)}
                      />
                    </label>
                    <label>
                      Region end (seconds)
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        value={regionEnd}
                        placeholder="End of recording"
                        onChange={(e) => setRegionEnd(e.target.value)}
                      />
                    </label>
                    <label>
                      Tempo override (BPM)
                      <input
                        type="number"
                        min="30"
                        max="300"
                        value={tempo}
                        onChange={(e) => setTempo(e.target.value)}
                        placeholder="Detect automatically"
                      />
                    </label>
                    <label>
                      Time signature
                      <select
                        value={meter}
                        onChange={(e) => setMeter(e.target.value)}
                      >
                        {[
                          "4/4",
                          "3/4",
                          "2/4",
                          "5/4",
                          "6/8",
                          "7/8",
                          "9/8",
                          "12/8",
                        ].map((x) => (
                          <option key={x}>{x}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <label className="checkbox">
                    <input
                      type="checkbox"
                      checked={melody}
                      onChange={(e) => setMelody(e.target.checked)}
                    />{" "}
                    Experimental melody guide (up to 2 minutes)
                  </label>
                  {melody && (
                    <label>
                      Voicing confidence threshold
                      <select
                        value={sensitivity}
                        onChange={(e) => setSensitivity(e.target.value)}
                      >
                        <option value="0.5">Sensitive — more notes</option>
                        <option value="0.75">Balanced</option>
                        <option value="0.9">Conservative — fewer notes</option>
                      </select>
                    </label>
                  )}
                  <p className="hint">
                    Melody works best on a single voice or instrument. Meter is
                    an assumption you can correct. No genre or song form is
                    imposed.
                  </p>
                </details>
                <div className="import-footer">
                  <span>
                    <AudioLines size={16} /> 100% local analysis
                  </span>
                  <button
                    className="primary"
                    type="submit"
                    disabled={!file || busy}
                  >
                    {busy ? (
                      <LoaderCircle size={17} className="spin" />
                    ) : (
                      <Music2 size={17} />
                    )}{" "}
                    {files.length > 1
                      ? `Analyze ${files.length} recordings`
                      : uploads.active
                        ? "Add to queue"
                        : "Analyze recording"}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
        {tab === "editor" && project && display && (
          <div className="editor-page">
            <div className="editor-title">
              <div>
                <div className="eyebrow">CHART WORKSPACE</div>
                <h1>{project.title}</h1>
                <span className="save-state">
                  {dirty ? "Unsaved edits" : "Saved locally"} <span>·</span>{" "}
                  {project.measures.length} bars
                </span>
              </div>
              <div className="editor-toolbar">
                <button
                  className="icon"
                  aria-label="Undo"
                  disabled={!past.length}
                  onClick={undo}
                >
                  <Undo2 size={18} />
                </button>
                <button
                  className="icon"
                  aria-label="Redo"
                  disabled={!future.length}
                  onClick={redo}
                >
                  <Redo2 size={18} />
                </button>
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => void save()}
                >
                  <Save size={16} /> Save
                </button>
                <div className="export-menu">
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => setShowExport(!showExport)}
                  >
                    <Download size={16} /> Export
                  </button>
                  {showExport && (
                    <div className="dropdown">
                      <span>
                        {part === "concert"
                          ? "Concert pitch"
                          : part === "bb"
                            ? "B-flat part"
                            : "E-flat part"}{" "}
                        · {paper.toUpperCase()}
                      </span>
                      {[
                        {
                          id: "pdf",
                          label:
                            mode === "simple"
                              ? "Simple one-page chart · PDF"
                              : mode === "form" && compactForm
                                ? condensedForm
                                  ? "Condensed arrangement · PDF"
                                  : "Compact arrangement · PDF"
                                : chordStyle === "nashville"
                                  ? "Nashville number chart · PDF"
                                  : "Printable chord chart · PDF",
                        },
                        {
                          id: "musicxml",
                          label:
                            mode === "form"
                              ? compactForm
                                ? "Full rhythm chart · MusicXML"
                                : sectionChart
                                  ? "Section rhythm chart · MusicXML"
                                  : "Rhythm chart · MusicXML"
                              : "Notation · MusicXML",
                        },
                        { id: "midi", label: "Melody · MIDI" },
                        { id: "json", label: "Project · JSON" },
                      ].map((f) => (
                        <button
                          key={f.id}
                          disabled={
                            f.id === "midi" &&
                            !project.measures.some((m) => m.notes.length)
                          }
                          onClick={() => void download(f.id)}
                        >
                          {f.label}
                          <ArrowUpRight size={14} />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div className="workspace">
              <aside className="audio-panel">
                <Player project={project} seek={seek} onTime={setTime} />
                <div className="analysis-summary">
                  <div className="eyebrow">ANALYSIS</div>
                  <div className="stat-row">
                    <div>
                      <strong>{Math.round(project.bpm)}</strong>
                      <span>
                        BPM · {Math.round(project.tempo_confidence * 100)}%
                        confidence
                      </span>
                    </div>
                    <div>
                      <strong>
                        {project.key}
                        <small>{project.key_mode === "minor" ? "m" : ""}</small>
                      </strong>
                      <span>
                        {project.key_manual
                          ? "key set by you"
                          : "estimated key"}
                      </span>
                    </div>
                    <div>
                      <strong>
                        {project.meter.numerator}/{project.meter.denominator}
                      </strong>
                      <span>selected meter</span>
                    </div>
                  </div>
                  {!project.key_manual &&
                    !!project.key_alternatives?.length && (
                      <p className="hint">
                        Also plausible:{" "}
                        {project.key_alternatives
                          .map((k) => `${k.key} ${k.mode}`)
                          .join(", ")}
                        .
                      </p>
                    )}
                  {lowConfidence > 0 && (
                    <div className="review-note">
                      <span className="confidence-dot" />
                      <p>
                        {lowConfidence} uncertain chord{" "}
                        {lowConfidence === 1 ? "event" : "events"}
                        <small>
                          Unresolved chords appear as “?” in Chord chart.
                        </small>
                      </p>
                    </div>
                  )}
                </div>
                {selected !== null && project.measures[selected] ? (
                  <MeasureEditor
                    key={project.measures[selected].id}
                    measure={project.measures[selected]}
                    index={selected}
                    numberReference={nashvilleReference(
                      project.key,
                      project.key_mode,
                    )}
                    initialNotation={
                      mode === "simple"
                        ? simpleStyle
                        : chordStyle === "nashville"
                          ? "numbers"
                          : "chords"
                    }
                    defaultChord={
                      project.key + (project.key_mode === "minor" ? "m" : "")
                    }
                    onChange={changeMeasure}
                    onClose={() => setSelected(null)}
                    onDelete={() => {
                      edit(deleteBar(project, selected));
                      setSelected(null);
                    }}
                    onSplit={() => {
                      try {
                        const parts = splitMeasure(project.measures[selected]);
                        update((p) => {
                          p.measures.splice(selected, 1, ...parts);
                        });
                      } catch (e) {
                        handleError(e);
                      }
                    }}
                  />
                ) : (
                  <div className="edit-tip">
                    <Music2 size={22} />
                    <h3>Edit chart</h3>
                    <p>
                      Select a bar to correct chords, add a rehearsal cue, or
                      edit melody notes.
                    </p>
                  </div>
                )}
                <details className="inspector-details">
                  <summary>Song & beat grid</summary>
                  <TextField
                    label="Title"
                    value={project.title}
                    onChange={(v) => {
                      if (v.trim())
                        update((p) => {
                          p.title = v;
                        });
                    }}
                  />
                  <TextField
                    label="Composer / artist"
                    value={project.composer}
                    onChange={(v) =>
                      update((p) => {
                        p.composer = v;
                      })
                    }
                  />
                  <div className="field-pair">
                    <label>
                      Key signature
                      <select
                        value={project.key}
                        onChange={(e) =>
                          update((p) => {
                            p.key = e.target.value;
                            p.key_manual = true;
                          })
                        }
                      >
                        {KEYS.map((k) => (
                          <option key={k}>{k}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Mode
                      <select
                        value={project.key_mode}
                        onChange={(e) =>
                          update((p) => {
                            p.key_mode = e.target.value as Project["key_mode"];
                            p.key_manual = true;
                          })
                        }
                      >
                        <option value="major">Major</option>
                        <option value="minor">Minor</option>
                      </select>
                    </label>
                  </div>
                  <p className="hint">
                    Your key setting overrides the estimate. It does not
                    reanalyze chords or transpose pitches. Use Transpose below
                    to move the music.
                  </p>
                  <label>
                    Feel
                    <select
                      value={project.feel}
                      onChange={(e) =>
                        update((p) => {
                          p.feel = e.target.value as Project["feel"];
                        })
                      }
                    >
                      <option value="unspecified">Unspecified</option>
                      <option value="straight">Straight</option>
                      <option value="swing">Swing</option>
                    </select>
                  </label>
                  <div className="field-pair">
                    <label>
                      BPM
                      <input
                        type="number"
                        min="30"
                        max="300"
                        value={gridBpm}
                        onChange={(e) => setGridBpm(e.target.value)}
                      />
                    </label>
                    <label>
                      Meter
                      <select
                        value={gridMeter}
                        onChange={(e) => setGridMeter(e.target.value)}
                      >
                        {[
                          "4/4",
                          "3/4",
                          "2/4",
                          "5/4",
                          "6/8",
                          "7/8",
                          "9/8",
                          "12/8",
                        ].map((m) => (
                          <option key={m}>{m}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <label>
                    First bar start (seconds)
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={gridOffset}
                      onChange={(e) => setGridOffset(e.target.value)}
                    />
                  </label>
                  <button
                    className="secondary small full"
                    onClick={() => {
                      try {
                        const [n, d] = gridMeter.split("/").map(Number);
                        edit(
                          regrid(
                            project,
                            Number(gridBpm),
                            {
                              numerator: n,
                              denominator: d as Meter["denominator"],
                            },
                            Number(gridOffset),
                          ),
                        );
                      } catch (e) {
                        handleError(e);
                      }
                    }}
                  >
                    Apply uniform beat grid
                  </button>
                  <p className="hint">
                    Replaces timing and meter across all bars, keeping musical
                    events. Undo is available.
                  </p>
                  <label>
                    Transpose music
                    <select
                      defaultValue=""
                      onChange={async (e) => {
                        const value = e.target.value;
                        e.target.value = "";
                        if (!value) return;
                        try {
                          edit(
                            await api<Project>(
                              `/transpose?semitones=${value}`,
                              json(project),
                            ),
                          );
                        } catch (error) {
                          handleError(error);
                        }
                      }}
                    >
                      <option value="">Choose interval…</option>
                      {Array.from({ length: 25 }, (_, i) => i - 12)
                        .filter((n) => n !== 0)
                        .map((n) => (
                          <option key={n} value={n}>
                            {n > 0 ? "+" : ""}
                            {n} semitones
                          </option>
                        ))}
                    </select>
                  </label>
                </details>
                <details className="inspector-details">
                  <summary>Analysis notes</summary>
                  {project.warnings.map((w, i) => (
                    <p className="hint" key={i}>
                      {w}
                    </p>
                  ))}
                  {project.form_suggestions.map((w, i) => (
                    <p className="hint" key={`f${i}`}>
                      {w}
                    </p>
                  ))}
                </details>
              </aside>
              <section className="chart-panel">
                <div className="chart-controls">
                  <div className="segmented">
                    {(
                      ["chords", "nashville", "simple", "lead", "form"] as const
                    ).map((m) => (
                      <button
                        key={m}
                        className={
                          (
                            m === "nashville"
                              ? mode === "chords" && chordStyle === "nashville"
                              : m === "chords"
                                ? mode === "chords" && chordStyle === "jazz"
                                : mode === m
                          )
                            ? "active"
                            : ""
                        }
                        aria-pressed={
                          m === "nashville"
                            ? mode === "chords" && chordStyle === "nashville"
                            : m === "chords"
                              ? mode === "chords" && chordStyle === "jazz"
                              : mode === m
                        }
                        onClick={() => {
                          if (m === "chords" || m === "nashville") {
                            const style =
                              m === "nashville" ? "nashville" : "jazz";
                            setChordStyle(style);
                            localStorage.setItem("mulec-chord-style", style);
                            setMode("chords");
                          } else setMode(m);
                        }}
                      >
                        {m === "chords"
                          ? "Chord chart"
                          : m === "nashville"
                            ? "Nashville"
                            : m === "simple"
                              ? "Simple"
                              : m === "lead"
                                ? "Lead sheet"
                                : "Form"}
                      </button>
                    ))}
                  </div>
                  <select
                    aria-label="Instrument part"
                    disabled={mode === "simple" && !stageView}
                    value={part}
                    onChange={(e) => setPart(e.target.value)}
                  >
                    <option value="concert">Concert pitch</option>
                    <option value="bb">B♭ instrument (+2)</option>
                    <option value="eb">E♭ instrument (+9)</option>
                  </select>
                </div>
                {mode === "simple" && (
                  <div className="simple-controls">
                    <label>
                      Show
                      <select
                        aria-label="Simple chart notation"
                        value={simpleStyle}
                        onChange={(e) => {
                          setSimpleStyle(e.target.value);
                          localStorage.setItem(
                            "mulec-simple-style",
                            e.target.value,
                          );
                        }}
                      >
                        <option value="numbers">Nashville numbers</option>
                        <option value="chords">Chord names</option>
                        <option value="both">Numbers + chords</option>
                      </select>
                    </label>
                    <div
                      className="segmented view-switch"
                      aria-label="Chart screen"
                    >
                      <button
                        className={!stageView ? "active" : ""}
                        aria-pressed={!stageView}
                        onClick={() => setStageView(false)}
                      >
                        Edit screen
                      </button>
                      <button
                        className={stageView ? "active" : ""}
                        aria-pressed={stageView}
                        onClick={() => {
                          setStageView(true);
                          setSelected(null);
                        }}
                      >
                        Stand screen
                      </button>
                    </div>
                    <p className="hint">
                      Four bars per row, with explicit repeats and endings.
                      Export PDF for a single-page rehearsal handout.
                    </p>
                  </div>
                )}
                {mode === "form" && activeSection && (
                  <SongForm
                    sections={sections}
                    active={activeSection}
                    full={fullForm}
                    compact={compactForm}
                    condensed={condensedForm}
                    onCondense={() => {
                      setCondensedForm(!condensedForm);
                      localStorage.setItem(
                        "mulec-condense",
                        String(!condensedForm),
                      );
                    }}
                    finding={findingForm}
                    onFind={
                      canFindSections ? () => void findSections() : undefined
                    }
                    onSelect={goToSection}
                    onView={(full, compact = false) => {
                      setFullForm(full);
                      setCompactForm(compact);
                    }}
                    onGroup={(group) =>
                      update((p) => {
                        const name = sections.find(
                          (s) => s.group === group,
                        )?.label;
                        if (name)
                          p.measures[activeSection.first].section = name;
                      })
                    }
                    onRename={(name) =>
                      update((p) => {
                        for (const section of sections) {
                          if (section.group === activeSection.group)
                            p.measures[section.first].section = name.trim();
                        }
                      })
                    }
                    onEditBar={() => {
                      goToSection(activeSection);
                      setSelected(activeSection.first);
                      setMode("chords");
                    }}
                  />
                )}
                <div
                  className={
                    mode === "form"
                      ? "paper form-paper"
                      : mode === "simple"
                        ? "paper session-paper"
                        : "paper"
                  }
                >
                  <div className="paper-kicker">
                    {mode === "simple"
                      ? "SIMPLE SONG CHART"
                      : mode === "lead"
                        ? "LEAD SHEET"
                        : mode === "form"
                          ? compactForm
                            ? "ARRANGEMENT"
                            : "RHYTHM CHART"
                          : numberReference
                            ? "NASHVILLE NUMBERS"
                            : "RHYTHM SECTION CHART"}
                    {part !== "concert" && (
                      <span>{part === "bb" ? "B♭ PART" : "E♭ PART"}</span>
                    )}
                  </div>
                  <h2>{display.title}</h2>
                  <div className="paper-meta">
                    {display.composer && <span>{display.composer}</span>}
                    <span>
                      {display.key} {display.key_mode} ·{" "}
                      {display.meter.numerator}/{display.meter.denominator} · ♩
                      = {Math.round(display.bpm)}
                      {mode === "chords" &&
                        numberReference &&
                        ` · 1 = ${numberReference}`}
                    </span>
                  </div>
                  {mode === "chords" && numberReference && (
                    <p className="nashville-guide">
                      1 = {numberReference} · Numbers follow the major scale; m
                      = minor, / = bass note. Small numbers show the beat.
                      {display.key_mode === "minor" &&
                        " Minor keys use the relative major (tonic = 6m)."}{" "}
                      Select a bar to edit its original chord names.
                    </p>
                  )}
                  {mode === "simple" && !stageView ? (
                    <ChartEditor
                      project={project}
                      style={simpleStyle}
                      selected={selected}
                      onSelect={(index) => {
                        setSelected(index);
                        setSeek({
                          time: project.measures[index].start,
                          nonce: Date.now(),
                        });
                      }}
                      onAdd={() => addChartBars(project.measures.length)}
                      onInsert={() => {
                        if (selected !== null) addChartBars(selected);
                      }}
                      onDuplicate={() => {
                        if (selected !== null)
                          addChartBars(selected + 1, [
                            project.measures[selected],
                          ]);
                      }}
                      onAddSection={(name, bars) =>
                        addChartBars(
                          project.measures.length,
                          undefined,
                          bars,
                          name,
                        )
                      }
                      onDeleteSection={() => {
                        if (selected === null) return;
                        const section = songSections(project.measures).find(
                          (s) => selected >= s.first && selected < s.end,
                        );
                        if (section) {
                          update((p) => {
                            p.measures.splice(
                              section.first,
                              section.end - section.first,
                            );
                          });
                          setSelected(null);
                        }
                      }}
                    />
                  ) : mode === "simple" ? (
                    <QuickChart
                      project={display}
                      style={simpleStyle}
                      onRename={(ids, name) =>
                        update((p) => {
                          for (const bar of p.measures)
                            if (ids.includes(bar.id)) bar.section = name;
                        })
                      }
                    />
                  ) : mode === "lead" ? (
                    <>
                      <p className="hint">
                        {project.measures.some((m) => m.notes.length)
                          ? "Edit notes by selecting a bar in Chord chart. Export MusicXML for full notation; PDF export is a chord chart."
                          : "Add melody notes from the bar editor in Chord chart."}
                      </p>
                      <Notation
                        project={project}
                        part={part}
                        time={time}
                        currentBar={currentBar}
                      />
                    </>
                  ) : mode === "form" && compactForm ? (
                    <Arrangement
                      project={project}
                      part={part}
                      condensed={condensedForm}
                      active={activeSection}
                      onSelect={goToSection}
                    />
                  ) : mode === "form" ? (
                    <Notation
                      project={sectionChart ?? project}
                      part={part}
                      time={time}
                      currentBar={
                        sectionChart && activeSection
                          ? currentBar - activeSection.first
                          : currentBar
                      }
                      firstBar={
                        sectionChart && activeSection
                          ? activeSection.first + 1
                          : 1
                      }
                      rhythm
                    />
                  ) : (
                    <div className="measures">
                      {display.measures.map((m, i) => (
                        <div
                          key={m.id}
                          className={`measure-wrap ${m.section ? "section-start" : ""}`}
                        >
                          {m.section && (
                            <div className="rehearsal-mark">{m.section}</div>
                          )}
                          <button
                            aria-label={`Bar ${i + 1}: ${m.chords.map((c) => chordLabel(c.symbol)).join(", ") || "empty"}`}
                            className={`measure ${selected === i ? "chosen" : ""} ${currentBar === i ? "playing" : ""}`}
                            onClick={() => {
                              setSelected(i);
                              setSeek({
                                time: project.measures[i].start,
                                nonce: Date.now(),
                              });
                            }}
                          >
                            <span className="bar-number">{i + 1}</span>
                            <span className="repeat-mark">
                              {m.repeat_start ? "|: " : ""}
                              {m.repeat_end ? " :|" : ""}
                            </span>
                            <span className="chord-events">
                              {m.chords.length ? (
                                m.chords.map((c) => (
                                  <span className="chord-event" key={c.id}>
                                    <strong
                                      title={
                                        numberReference ? c.symbol : undefined
                                      }
                                    >
                                      {chordLabel(c.symbol)}
                                    </strong>
                                    <small>
                                      {c.beat + 1}
                                      {!c.manual &&
                                        (c.symbol === "?" ||
                                          (c.confidence !== null &&
                                            c.confidence < 0.5)) && (
                                          <i title="Tentative harmony" />
                                        )}
                                    </small>
                                  </span>
                                ))
                              ) : (
                                <span className="empty-bar">＋</span>
                              )}
                            </span>
                            {m.cue ? (
                              <span className="cue">{m.cue}</span>
                            ) : (
                              !numberReference && (
                                <span
                                  className="rhythm-slashes"
                                  aria-hidden="true"
                                >
                                  ／　／　／　／
                                </span>
                              )
                            )}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  {mode !== "form" && (
                    <div className="paper-footer">
                      <span>MULEC</span>
                      <span>
                        {part === "concert"
                          ? "Concert pitch"
                          : "Editing uses concert pitch. Preview and exports are transposed."}
                      </span>
                    </div>
                  )}
                </div>
                {mode === "chords" && (
                  <button
                    className="add-measure"
                    onClick={() =>
                      update((p) => {
                        p.measures.push(
                          newMeasure(
                            p.measures.at(-1)?.end || 0,
                            p.bpm,
                            p.meter,
                          ),
                        );
                      })
                    }
                  >
                    <Plus size={15} /> Add measure
                  </button>
                )}
              </section>
            </div>
          </div>
        )}
        {tab === "settings" && (
          <div className="page settings-page">
            <h1>Settings</h1>
            <div className="settings-card">
              <h3>Reading & printing</h3>
              <label>
                Paper size
                <select
                  value={paper}
                  onChange={(e) => {
                    setPaper(e.target.value);
                    localStorage.setItem("mulec-paper", e.target.value);
                  }}
                >
                  <option value="letter">US Letter</option>
                  <option value="a4">A4</option>
                </select>
              </label>
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={dark}
                  onChange={(e) => {
                    setDark(e.target.checked);
                    localStorage.setItem(
                      "mulec-dark",
                      String(e.target.checked),
                    );
                  }}
                />{" "}
                Dark workspace chrome
              </label>
              <p className="hint">
                The chart stays light for comfortable music reading.
              </p>
            </div>
            <div className="settings-card">
              <h3>Local by design</h3>
              <p>
                Audio, analysis and projects stay on this computer. Projects are
                stored in the app’s data folder using SQLite; audio is stored
                alongside it.
              </p>
              <p>
                Back up the entire data folder to preserve recordings. JSON
                exports carry notation and metadata, without audio.
              </p>
              <h4>What to expect from the first version</h4>
              <p>
                Beat and harmony estimates help you start a chart. Complex mixes
                need correction. Meter and downbeat placement need review.
                Melody is experimental; form suggestions only flag repeated
                chord patterns.
              </p>
              <p>
                PDF export creates a chord chart. MusicXML carries melody,
                rests, harmony, repeats and rehearsal marks to a notation
                editor.
              </p>
            </div>
          </div>
        )}
        <input
          className="sr-only"
          ref={jsonInput}
          type="file"
          accept=".json"
          aria-label="Import project JSON"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void importProject(f);
            e.target.value = "";
          }}
        />
      </main>
    </div>
  );
}
