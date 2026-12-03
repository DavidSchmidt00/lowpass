"use client";

import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Check,
  Compass,
  FileText,
  Sparkles,
  X,
} from "lucide-react";
import type { DeepDive } from "@/lib/types";
import { getRelevance } from "@/lib/relevance";

export interface PendingDeepDiveArticle {
  title: string;
  feedName: string;
  score: number;
  link?: string;
}

interface DeepDivePanelProps {
  deepDive: DeepDive | null;
  pendingArticle?: PendingDeepDiveArticle | null;
  loading?: boolean;
  onClose: () => void;
}

const ANALYSIS_STEPS = [
  {
    id: "extract",
    label: "Volltext extrahieren",
    detail: "Artikelinhalt & Struktur werden aus der Quelle geladen",
    thresholdMs: 0,
    Icon: FileText,
  },
  {
    id: "context",
    label: "Kontext & Relevanz prüfen",
    detail: "Abgleich mit AI Coding, SDLC & Präferenzprofil",
    thresholdMs: 2200,
    Icon: Compass,
  },
  {
    id: "synthesize",
    label: "Deep Dive synthetisieren",
    detail: "Kernidee, Einordnung & Takeaways werden formuliert",
    thresholdMs: 4800,
    Icon: Sparkles,
  },
] as const;

function DeepDiveLoadingView({
  pendingArticle,
}: {
  pendingArticle?: PendingDeepDiveArticle | null;
}) {
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      setElapsedMs(Date.now() - startedAt);
    }, 100);
    return () => window.clearInterval(timer);
  }, []);

  let activeStepIndex = 0;
  for (let i = ANALYSIS_STEPS.length - 1; i >= 0; i--) {
    if (elapsedMs >= ANALYSIS_STEPS[i].thresholdMs) {
      activeStepIndex = i;
      break;
    }
  }

  const activeStep = ANALYSIS_STEPS[activeStepIndex];
  const elapsedSeconds = (elapsedMs / 1000).toFixed(1);

  return (
    <div className="py-6 space-y-7" aria-live="polite" aria-busy="true">
      {pendingArticle && (
        <header className="space-y-2">
          <div className="flex items-center gap-2 font-mono-meta text-xs text-[var(--muted)]">
            {(() => {
              const rel = getRelevance(pendingArticle.score);
              return (
                <span className={rel.badgeClass} title={rel.tooltip}>
                  {rel.label}
                </span>
              );
            })()}
            <span>·</span>
            <span>{pendingArticle.feedName}</span>
          </div>
          <h2 className="text-xl font-medium tracking-tight leading-snug text-[var(--text)]">
            {pendingArticle.title}
          </h2>
          {pendingArticle.link && (
            <a
              href={pendingArticle.link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-[var(--muted)] hover:text-[var(--text)] transition-colors"
            >
              Originalartikel öffnen
              <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.5} />
            </a>
          )}
        </header>
      )}

      {/* Animated live analysis scanner card */}
      <div className="relative overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
        {/* Sweeping top scan beam */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] overflow-hidden bg-[var(--border)]/50">
          <div
            className="deep-dive-scan h-full w-2/5 rounded-full"
            style={{
              background:
                "linear-gradient(90deg, transparent 0%, var(--accent) 50%, transparent 100%)",
            }}
          />
        </div>

        {/* Subtle ambient accent glow */}
        <div
          className="pointer-events-none absolute -top-12 -left-12 h-36 w-36 rounded-full opacity-15 blur-2xl"
          style={{ background: "var(--accent)" }}
        />

        <div className="relative flex items-center gap-4">
          {/* Orbital pulse emblem */}
          <div className="relative flex h-12 w-12 shrink-0 items-center justify-center">
            <span
              className="deep-dive-radar absolute inset-0 rounded-full border"
              style={{ borderColor: "color-mix(in srgb, var(--accent) 55%, transparent)" }}
            />
            <span
              className="deep-dive-radar absolute inset-0 rounded-full border"
              style={{
                borderColor: "color-mix(in srgb, var(--accent) 40%, transparent)",
                animationDelay: "1.1s",
              }}
            />
            <span
              className="deep-dive-orbit absolute inset-0 rounded-full border-2 border-transparent"
              style={{
                borderTopColor: "var(--accent)",
                borderRightColor: "color-mix(in srgb, var(--accent) 35%, transparent)",
              }}
            />
            <span
              className="deep-dive-orbit-reverse absolute inset-1.5 rounded-full border border-dashed"
              style={{ borderColor: "color-mix(in srgb, var(--accent) 35%, transparent)" }}
            />
            <div
              className="relative flex h-7 w-7 items-center justify-center rounded-full"
              style={{
                backgroundColor: "color-mix(in srgb, var(--accent) 16%, var(--surface))",
                color: "var(--accent)",
              }}
            >
              <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} />
            </div>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-sm font-medium text-[var(--text)]">
                {activeStep.label}…
              </p>
              <span className="font-mono-meta shrink-0 text-[11px] tabular-nums text-[var(--accent)]">
                {elapsedSeconds}s
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[var(--muted)]">{activeStep.detail}</p>
          </div>
        </div>

        {/* Multi-step pipeline progress */}
        <ol className="relative mt-5 space-y-2.5 border-t border-[var(--border)]/80 pt-4">
          {ANALYSIS_STEPS.map((step, index) => {
            const status =
              index < activeStepIndex
                ? "done"
                : index === activeStepIndex
                  ? "active"
                  : "pending";
            const StepIcon = step.Icon;

            return (
              <li
                key={step.id}
                className={`flex items-center gap-3 text-xs transition-opacity duration-300 ${
                  status === "pending" ? "opacity-45" : "opacity-100"
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors duration-300 ${
                    status === "done"
                      ? "border-[var(--positive)]/40 bg-[var(--positive)]/15 text-[var(--positive)]"
                      : status === "active"
                        ? "border-[var(--accent)]/60 bg-[var(--accent)]/15 text-[var(--accent)]"
                        : "border-[var(--border)] bg-transparent text-[var(--muted)]"
                  }`}
                >
                  {status === "done" ? (
                    <Check className="w-3 h-3" strokeWidth={2.25} />
                  ) : (
                    <StepIcon className="w-3 h-3" strokeWidth={1.75} />
                  )}
                </span>

                <span
                  className={`flex-1 truncate transition-colors duration-300 ${
                    status === "active"
                      ? "font-medium text-[var(--text)]"
                      : status === "done"
                        ? "text-[var(--text-secondary)]"
                        : "text-[var(--muted)]"
                  }`}
                >
                  {step.label}
                </span>

                <span className="font-mono-meta text-[10px] uppercase tracking-wider">
                  {status === "done" ? (
                    <span className="text-[var(--positive)]">Fertig</span>
                  ) : status === "active" ? (
                    <span className="inline-flex items-center gap-1.5 text-[var(--accent)]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)] animate-pulse" />
                      Aktiv
                    </span>
                  ) : (
                    <span className="text-[var(--muted)]">Wartet</span>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Editorial skeleton preview matching the final Deep Dive structure */}
      <div className="space-y-6 pt-1" aria-hidden="true">
        <div className="space-y-2.5">
          <div className="h-2.5 w-20 rounded-full deep-dive-shimmer" />
          <div className="h-3.5 w-full rounded-md deep-dive-shimmer" />
          <div
            className="h-3.5 w-11/12 rounded-md deep-dive-shimmer"
            style={{ animationDelay: "120ms" }}
          />
          <div
            className="h-3.5 w-4/5 rounded-md deep-dive-shimmer"
            style={{ animationDelay: "240ms" }}
          />
        </div>

        <div className="space-y-2.5">
          <div
            className="h-2.5 w-44 rounded-full deep-dive-shimmer"
            style={{ animationDelay: "180ms" }}
          />
          <div
            className="h-3.5 w-full rounded-md deep-dive-shimmer"
            style={{ animationDelay: "280ms" }}
          />
          <div
            className="h-3.5 w-5/6 rounded-md deep-dive-shimmer"
            style={{ animationDelay: "380ms" }}
          />
        </div>

        <div className="space-y-2.5 border-t border-[var(--border)] pt-4">
          <div
            className="h-2.5 w-24 rounded-full deep-dive-shimmer"
            style={{ animationDelay: "300ms" }}
          />
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <span className="font-mono-meta text-xs text-[var(--muted)]/50">01</span>
              <div
                className="h-3 flex-1 rounded-md deep-dive-shimmer"
                style={{ animationDelay: "400ms" }}
              />
            </div>
            <div className="flex items-center gap-2.5">
              <span className="font-mono-meta text-xs text-[var(--muted)]/50">02</span>
              <div
                className="h-3 w-4/5 rounded-md deep-dive-shimmer"
                style={{ animationDelay: "500ms" }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function DeepDivePanel({
  deepDive,
  pendingArticle,
  loading,
  onClose,
}: DeepDivePanelProps) {
  useEffect(() => {
    if (!deepDive && !loading) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [deepDive, loading, onClose]);

  if (!deepDive && !loading) return null;

  return (
    <div
      className="deep-dive-backdrop fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Deep Dive"
    >
      <div
        className="deep-dive-drawer w-full max-w-[600px] h-full overflow-y-auto bg-[var(--bg)] border-l border-[var(--border)] px-6 sm:px-8 py-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-5 border-b border-[var(--border)]">
          <div className="flex items-center gap-3">
            <span className="font-mono-meta text-xs uppercase tracking-widest text-[var(--muted)]">
              Deep Dive
            </span>
            {loading && (
              <span
                className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono-meta text-[10px] uppercase tracking-wider text-[var(--accent)]"
                style={{
                  borderColor: "color-mix(in srgb, var(--accent) 35%, transparent)",
                  backgroundColor: "color-mix(in srgb, var(--accent) 10%, transparent)",
                }}
              >
                <span className="inline-flex h-2.5 items-end gap-[2px]" aria-hidden="true">
                  <span className="deep-dive-wave-bar h-full w-[2px] rounded-full bg-[var(--accent)]" />
                  <span
                    className="deep-dive-wave-bar h-full w-[2px] rounded-full bg-[var(--accent)]"
                    style={{ animationDelay: "180ms" }}
                  />
                  <span
                    className="deep-dive-wave-bar h-full w-[2px] rounded-full bg-[var(--accent)]"
                    style={{ animationDelay: "360ms" }}
                  />
                </span>
                Analyse läuft
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
            aria-label="Schließen"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        {loading ? (
          <DeepDiveLoadingView pendingArticle={pendingArticle} />
        ) : deepDive ? (
          <article className="deep-dive-content py-6 space-y-7">
            <header className="space-y-2">
              <div className="flex items-center gap-2 font-mono-meta text-xs text-[var(--muted)]">
                {(() => {
                  const rel = getRelevance(deepDive.score);
                  return (
                    <span className={rel.badgeClass} title={rel.tooltip}>
                      {rel.label}
                    </span>
                  );
                })()}
                <span>·</span>
                <span>
                  {deepDive.sources && deepDive.sources.length > 1
                    ? `${deepDive.source} · +${deepDive.sources.length - 1} weitere Quellen`
                    : deepDive.source}
                </span>
              </div>
              <h2 className="text-xl font-medium tracking-tight leading-snug text-[var(--text)]">
                {deepDive.title}
              </h2>
              {deepDive.sources && deepDive.sources.length > 1 ? (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {deepDive.sources.map((src) => (
                    <a
                      key={src.link}
                      href={src.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={src.title}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)]/60 hover:text-[var(--text)] text-[11px] font-mono-meta text-[var(--text-secondary)] transition-colors"
                    >
                      <span>{src.source}</span>
                      {src.angle && <span className="text-[var(--muted)]">· {src.angle}</span>}
                      <ArrowUpRight className="w-3 h-3 text-[var(--muted)]" strokeWidth={1.5} />
                    </a>
                  ))}
                </div>
              ) : (
                <a
                  href={deepDive.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-[var(--muted)] hover:text-[var(--text)] transition-colors"
                >
                  Originalartikel öffnen
                  <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                </a>
              )}
            </header>

            <section className="space-y-2">
              <h3 className="font-mono-meta text-[11px] uppercase tracking-widest text-[var(--muted)]">
                Kernidee
              </h3>
              <p className="text-[15px] leading-relaxed text-[var(--text-secondary)]">
                {deepDive.coreIdea}
              </p>
            </section>

            {deepDive.sdlcImpact && (
              <section className="space-y-2">
                <h3 className="font-mono-meta text-[11px] uppercase tracking-widest text-[var(--muted)]">
                  Auswirkung auf AI Coding &amp; SDLC
                </h3>
                <p className="text-[15px] leading-relaxed text-[var(--text-secondary)]">
                  {deepDive.sdlcImpact}
                </p>
              </section>
            )}

            {deepDive.tradeoffs && (
              <section className="space-y-2">
                <h3 className="font-mono-meta text-[11px] uppercase tracking-widest text-[var(--muted)]">
                  Einordnung &amp; Grenzen
                </h3>
                <p className="text-[15px] leading-relaxed text-[var(--text-secondary)]">
                  {deepDive.tradeoffs}
                </p>
              </section>
            )}

            {deepDive.keyTakeaways.length > 0 && (
              <section className="space-y-2.5 pt-2 border-t border-[var(--border)]">
                <h3 className="font-mono-meta text-[11px] uppercase tracking-widest text-[var(--muted)]">
                  Takeaways
                </h3>
                <ul className="space-y-2 text-sm text-[var(--text-secondary)]">
                  {deepDive.keyTakeaways.map((item, idx) => (
                    <li key={idx} className="flex gap-2.5">
                      <span className="font-mono-meta text-xs text-[var(--muted)] select-none">
                        0{idx + 1}
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </article>
        ) : null}
      </div>
    </div>
  );
}

