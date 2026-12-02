"use client";

import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Minimize2,
  RefreshCw,
  Sparkles,
  X,
} from "lucide-react";
import {
  MAX_NEWSCOPE_PROFILE_CHARS,
  parsePreferenceProfile,
  utf8ByteLength,
} from "@/lib/profile";

interface ProfileEditorProps {
  value: string;
  onSaveProfile: (nextValue: string) => Promise<void>;
  feedbackCount?: number;
}

interface RefineProposal {
  proposedProfile: string;
  changeSummary: string;
  byteLength: number;
}

function ProfileCards({ raw }: { raw: string }) {
  const parsed = useMemo(() => parsePreferenceProfile(raw), [raw]);

  return (
    <div className="space-y-2.5">
      {parsed.context && (
        <p className="text-xs leading-relaxed text-[var(--text-secondary)] px-3 py-2 rounded border border-[var(--border)] bg-[var(--surface)]/50">
          {parsed.context}
        </p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="rounded-md border border-[var(--border)] bg-[var(--surface)]/40 p-3 space-y-2">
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

          {parsed.prefers.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">Noch keine Punkte.</p>
          ) : (
            <ul className="space-y-1.5">
              {parsed.prefers.map((item, idx) => (
                <li
                  key={`pref-${idx}`}
                  className="text-xs leading-relaxed text-[var(--text)] flex items-start gap-2"
                >
                  <span
                    className="mt-1.5 w-1 h-1 rounded-full bg-[var(--positive)] shrink-0"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-md border border-[var(--border)] bg-[var(--surface)]/40 p-3 space-y-2">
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

          {parsed.avoids.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">Noch keine Ausschlüsse.</p>
          ) : (
            <ul className="space-y-1.5">
              {parsed.avoids.map((item, idx) => (
                <li
                  key={`avoid-${idx}`}
                  className="text-xs leading-relaxed text-[var(--text)] flex items-start gap-2"
                >
                  <span
                    className="mt-1.5 w-1 h-1 rounded-full bg-[var(--negative)] shrink-0"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

export function ProfileEditor({
  value,
  onSaveProfile,
  feedbackCount,
}: ProfileEditorProps) {
  const [instruction, setInstruction] = useState("");
  const [workingMode, setWorkingMode] = useState<"refine" | "compress" | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [proposal, setProposal] = useState<RefineProposal | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const byteCount = useMemo(() => utf8ByteLength(value), [value]);
  const isNearLimit = byteCount > 850 && byteCount <= MAX_NEWSCOPE_PROFILE_CHARS;
  const isOverLimit = byteCount > MAX_NEWSCOPE_PROFILE_CHARS;

  async function runRefine(mode: "refine" | "compress") {
    if (mode === "refine" && !instruction.trim()) return;
    setWorkingMode(mode);
    setError("");
    setSavedNotice(false);

    try {
      const res = await fetch("/api/profile/refine", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentProfile: value,
          mode,
          ...(mode === "refine" ? { instruction: instruction.trim() } : {}),
        }),
      });
      const json = (await res.json()) as RefineProposal & { error?: string };
      if (!res.ok) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      setProposal(json);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Profil konnte nicht verarbeitet werden."
      );
    } finally {
      setWorkingMode(null);
    }
  }

  async function handleAcceptProposal() {
    if (!proposal) return;
    setSaving(true);
    setError("");
    try {
      await onSaveProfile(proposal.proposedProfile);
      setProposal(null);
      setInstruction("");
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Profil konnte nicht in Newscope gespeichert werden."
      );
    } finally {
      setSaving(false);
    }
  }

  const busy = workingMode !== null || saving;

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

        <div className="flex items-center gap-2.5">
          <span
            className={`font-mono-meta text-[11px] ${
              isOverLimit
                ? "text-[var(--negative)] font-medium"
                : isNearLimit
                  ? "text-[var(--accent)]"
                  : "text-[var(--muted)]"
            }`}
            title="Newscope API-Limit: max. 1.000 UTF-8-Bytes"
          >
            {byteCount} / {MAX_NEWSCOPE_PROFILE_CHARS} Bytes
          </span>

          <button
            type="button"
            onClick={() => void runRefine("compress")}
            disabled={busy || !value.trim()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--accent)] hover:bg-[var(--surface-hover)] disabled:opacity-40 transition-colors cursor-pointer"
            title="Profil verlustfrei durch Gemini verdichten"
          >
            {workingMode === "compress" ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" strokeWidth={1.5} />
            ) : (
              <Minimize2 className="w-3.5 h-3.5 text-[var(--accent)]" strokeWidth={1.5} />
            )}
            <span>Komprimieren</span>
          </button>
        </div>
      </div>

      {/* Current read-only structured profile */}
      <ProfileCards raw={value} />

      {/* LLM Instruction Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runRefine("refine");
        }}
        className="flex flex-col sm:flex-row gap-2 pt-0.5"
      >
        <input
          type="text"
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          disabled={busy}
          placeholder="Profil per Anweisung anpassen (z. B. „Mehr zu Evals & Rust, weniger OpenAI-PR“)…"
          className="flex-1 px-3 py-1.5 text-sm rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)] disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={busy || !instruction.trim()}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-sm rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--accent)] hover:bg-[var(--surface-hover)] disabled:opacity-40 transition-colors cursor-pointer shrink-0"
        >
          {workingMode === "refine" ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" strokeWidth={1.5} />
          ) : (
            <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" strokeWidth={1.5} />
          )}
          <span>{workingMode === "refine" ? "Aktualisiere…" : "Mit KI anpassen"}</span>
        </button>
      </form>

      {savedNotice && (
        <p className="text-xs text-[var(--positive)]">
          Profil aktualisiert und mit Newscope synchronisiert.
        </p>
      )}

      {error && <p className="text-xs text-[var(--negative)]">{error}</p>}

      {/* Preview of LLM-refined/compressed profile */}
      {proposal && (
        <div className="rounded-md border border-[var(--accent)]/50 bg-[var(--accent)]/5 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-[var(--text)]">
                Vorschlag (komprimiert auf {proposal.byteLength} / {MAX_NEWSCOPE_PROFILE_CHARS} Bytes)
              </p>
              <p className="text-xs text-[var(--muted)]">{proposal.changeSummary}</p>
            </div>
            <span className="font-mono-meta text-[11px] px-2 py-0.5 rounded bg-[var(--bg)] border border-[var(--border)] text-[var(--muted)]">
              {byteCount} → {proposal.byteLength} Bytes
            </span>
          </div>

          <ProfileCards raw={proposal.proposedProfile} />

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setProposal(null)}
              disabled={saving}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--bg)] text-[var(--muted)] hover:text-[var(--text)] disabled:opacity-40 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Verwerfen</span>
            </button>
            <button
              type="button"
              onClick={() => void handleAcceptProposal()}
              disabled={saving}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded bg-[var(--accent)] text-white hover:opacity-90 disabled:opacity-40 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" strokeWidth={2} />
              <span>{saving ? "Speichere…" : "Übernehmen & in Newscope speichern"}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
