"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import {
  MAX_NEWSCOPE_PROFILE_CHARS,
  parsePreferenceProfile,
  serializePreferenceProfile,
  type StructuredProfile,
} from "@/lib/profile";

interface ProfileEditorProps {
  value: string;
  onChange: (nextValue: string) => void;
  feedbackCount?: number;
}

export function ProfileEditor({
  value,
  onChange,
  feedbackCount,
}: ProfileEditorProps) {
  const [mode, setMode] = useState<"structured" | "raw">("structured");
  const [newPrefer, setNewPrefer] = useState("");
  const [newAvoid, setNewAvoid] = useState("");

  const parsed = useMemo(() => parsePreferenceProfile(value), [value]);
  const charCount = value.length;
  const isNearLimit = charCount > 900 && charCount <= MAX_NEWSCOPE_PROFILE_CHARS;
  const isOverLimit = charCount > MAX_NEWSCOPE_PROFILE_CHARS;

  const updateProfile = (updater: (current: StructuredProfile) => StructuredProfile) => {
    const next = updater(parsed);
    onChange(serializePreferenceProfile(next));
  };

  const handleAddPrefer = () => {
    const trimmed = newPrefer.trim();
    if (!trimmed) return;
    updateProfile((curr) => ({
      ...curr,
      prefers: [...curr.prefers, trimmed],
    }));
    setNewPrefer("");
  };

  const handleAddAvoid = () => {
    const trimmed = newAvoid.trim();
    if (!trimmed) return;
    updateProfile((curr) => ({
      ...curr,
      avoids: [...curr.avoids, trimmed],
    }));
    setNewAvoid("");
  };

  const handleEditItem = (kind: "prefers" | "avoids", idx: number, text: string) => {
    updateProfile((curr) => {
      const copy = [...curr[kind]];
      copy[idx] = text;
      return { ...curr, [kind]: copy };
    });
  };

  const handleRemoveItem = (kind: "prefers" | "avoids", idx: number) => {
    updateProfile((curr) => ({
      ...curr,
      [kind]: curr[kind].filter((_, i) => i !== idx),
    }));
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-2.5">
          <h2 className="font-mono-meta text-[11px] uppercase tracking-widest text-[var(--muted)]">
            Präferenz-Profil (Newscope)
          </h2>
          {typeof feedbackCount === "number" && (
            <span className="font-mono-meta text-xs text-[var(--muted)]">
              {feedbackCount} Feedbacks gelernt
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`font-mono-meta text-[11px] ${
              isOverLimit
                ? "text-[var(--negative)] font-medium"
                : isNearLimit
                  ? "text-[var(--accent)]"
                  : "text-[var(--muted)]"
            }`}
            title="Newscope speichert maximal 1.000 Zeichen"
          >
            {charCount} / {MAX_NEWSCOPE_PROFILE_CHARS}
          </span>

          <div className="inline-flex rounded border border-[var(--border)] bg-[var(--surface)] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setMode("structured")}
              className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                mode === "structured"
                  ? "bg-[var(--bg)] text-[var(--text)] font-medium shadow-xs"
                  : "text-[var(--muted)] hover:text-[var(--text)]"
              }`}
            >
              Strukturiert
            </button>
            <button
              type="button"
              onClick={() => setMode("raw")}
              className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                mode === "raw"
                  ? "bg-[var(--bg)] text-[var(--text)] font-medium shadow-xs"
                  : "text-[var(--muted)] hover:text-[var(--text)]"
              }`}
            >
              Rohtext
            </button>
          </div>
        </div>
      </div>

      {mode === "raw" ? (
        <textarea
          rows={6}
          maxLength={MAX_NEWSCOPE_PROFILE_CHARS}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full p-3 text-sm leading-relaxed rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
        />
      ) : (
        <div className="space-y-3">
          {/* Context / Role */}
          <div className="space-y-1">
            <label className="block font-mono-meta text-[10px] uppercase tracking-wider text-[var(--muted)]">
              Rolle & Kontext (optional)
            </label>
            <input
              type="text"
              value={parsed.context}
              onChange={(e) =>
                updateProfile((curr) => ({ ...curr, context: e.target.value }))
              }
              placeholder="z. B. Erfahrener Software-Entwickler, sucht High-Signal AI & SDLC Updates"
              className="w-full px-3 py-1.5 text-sm rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          {/* Two columns: Strongly Prefers & Strongly Avoids */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Strongly Prefers */}
            <div className="rounded-md border border-[var(--border)] bg-[var(--surface)]/50 p-3 space-y-2.5 flex flex-col">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded bg-[var(--positive)]/15 text-[var(--positive)]">
                    <ArrowUp className="w-3.5 h-3.5" strokeWidth={2} />
                  </span>
                  <span className="text-xs font-semibold text-[var(--text)]">
                    Strongly Prefers
                  </span>
                </div>
                <span className="font-mono-meta text-[11px] text-[var(--muted)]">
                  {parsed.prefers.length}
                </span>
              </div>

              <div className="space-y-1.5 flex-1">
                {parsed.prefers.length === 0 ? (
                  <p className="text-xs text-[var(--muted)] py-1">
                    Noch keine Punkte definiert.
                  </p>
                ) : (
                  parsed.prefers.map((item, idx) => (
                    <div
                      key={`pref-${idx}`}
                      className="flex items-start gap-1.5 rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5"
                    >
                      <input
                        type="text"
                        value={item}
                        onChange={(e) => handleEditItem("prefers", idx, e.target.value)}
                        aria-label={`Bevorzugtes Thema ${idx + 1}`}
                        className="flex-1 min-w-0 bg-transparent text-xs leading-relaxed text-[var(--text)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveItem("prefers", idx)}
                        className="p-0.5 text-[var(--muted)] hover:text-[var(--negative)] transition-colors cursor-pointer shrink-0"
                        title="Punkt entfernen"
                        aria-label="Punkt entfernen"
                      >
                        <X className="w-3.5 h-3.5" strokeWidth={1.5} />
                      </button>
                    </div>
                  ))
                )}
              </div>

              <div className="flex items-center gap-1.5 pt-1">
                <input
                  type="text"
                  value={newPrefer}
                  onChange={(e) => setNewPrefer(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddPrefer();
                    }
                  }}
                  placeholder="Neuen Fokus hinzufügen…"
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--positive)]"
                />
                <button
                  type="button"
                  onClick={handleAddPrefer}
                  disabled={!newPrefer.trim()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] hover:border-[var(--positive)] disabled:opacity-40 transition-colors cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5 text-[var(--positive)]" strokeWidth={1.75} />
                  <span>Hinzufügen</span>
                </button>
              </div>
            </div>

            {/* Strongly Avoids */}
            <div className="rounded-md border border-[var(--border)] bg-[var(--surface)]/50 p-3 space-y-2.5 flex flex-col">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded bg-[var(--negative)]/15 text-[var(--negative)]">
                    <ArrowDown className="w-3.5 h-3.5" strokeWidth={2} />
                  </span>
                  <span className="text-xs font-semibold text-[var(--text)]">
                    Strongly Avoids
                  </span>
                </div>
                <span className="font-mono-meta text-[11px] text-[var(--muted)]">
                  {parsed.avoids.length}
                </span>
              </div>

              <div className="space-y-1.5 flex-1">
                {parsed.avoids.length === 0 ? (
                  <p className="text-xs text-[var(--muted)] py-1">
                    Noch keine Ausschlüsse definiert.
                  </p>
                ) : (
                  parsed.avoids.map((item, idx) => (
                    <div
                      key={`avoid-${idx}`}
                      className="flex items-start gap-1.5 rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5"
                    >
                      <input
                        type="text"
                        value={item}
                        onChange={(e) => handleEditItem("avoids", idx, e.target.value)}
                        aria-label={`Vermiedenes Thema ${idx + 1}`}
                        className="flex-1 min-w-0 bg-transparent text-xs leading-relaxed text-[var(--text)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveItem("avoids", idx)}
                        className="p-0.5 text-[var(--muted)] hover:text-[var(--negative)] transition-colors cursor-pointer shrink-0"
                        title="Punkt entfernen"
                        aria-label="Punkt entfernen"
                      >
                        <X className="w-3.5 h-3.5" strokeWidth={1.5} />
                      </button>
                    </div>
                  ))
                )}
              </div>

              <div className="flex items-center gap-1.5 pt-1">
                <input
                  type="text"
                  value={newAvoid}
                  onChange={(e) => setNewAvoid(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddAvoid();
                    }
                  }}
                  placeholder="Neuen Ausschluss hinzufügen…"
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--negative)]"
                />
                <button
                  type="button"
                  onClick={handleAddAvoid}
                  disabled={!newAvoid.trim()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] hover:border-[var(--negative)] disabled:opacity-40 transition-colors cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5 text-[var(--negative)]" strokeWidth={1.75} />
                  <span>Hinzufügen</span>
                </button>
              </div>
            </div>
          </div>

          {isOverLimit && (
            <p className="text-xs text-[var(--negative)]">
              Hinweis: Newscope schneidet Profile nach {MAX_NEWSCOPE_PROFILE_CHARS} Zeichen ab.
              Kürze einzelne Punkte leicht, damit nichts verloren geht.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
