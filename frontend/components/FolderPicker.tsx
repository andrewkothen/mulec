"use client";

import { useState } from "react";
import type { ChartFolder } from "@/lib/model";

export default function FolderPicker({
  folders,
  value,
  onChange,
  onCreate,
  label,
  all = false,
}: {
  folders: ChartFolder[];
  value: string;
  onChange: (value: string) => void;
  onCreate?: (name: string) => Promise<string>;
  label: string;
  all?: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function create() {
    if (!onCreate || !name.trim() || pending) return;
    setPending(true);
    setError("");
    try {
      onChange(await onCreate(name.trim()));
      setName("");
      setAdding(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="folder-picker">
      <label>
        {label}
        <select value={value} onChange={(e) => onChange(e.target.value)}>
          {all && <option value="all">All charts</option>}
          <option value="">Unfiled</option>
          {folders.map((folder) => (
            <option key={folder.id} value={folder.id}>
              {folder.name}
            </option>
          ))}
        </select>
      </label>
      {onCreate && !adding && (
        <button
          type="button"
          className="secondary"
          onClick={() => setAdding(true)}
        >
          New folder
        </button>
      )}
      {adding && (
        <div className="folder-create">
          <input
            aria-label="New folder name"
            placeholder="Album or setlist name"
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void create();
              }
            }}
          />
          <button
            type="button"
            className="secondary"
            disabled={pending || !name.trim()}
            onClick={() => void create()}
          >
            {pending ? "Creating…" : "Create folder"}
          </button>
          <button
            type="button"
            className="text-button"
            disabled={pending}
            onClick={() => setAdding(false)}
          >
            Cancel
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
