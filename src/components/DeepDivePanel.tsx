"use client";

import { ArrowUpRight, X } from "lucide-react";
import type { DeepDive } from "@/lib/types";

interface DeepDivePanelProps {
  deepDive: DeepDive | null;
  loading?: boolean;
  onClose: () => void;
}

export function DeepDivePanel({ deepDive, loading, onClose }: DeepDivePanelProps) {
  if (!deepDive && !loading) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Deep Dive"
    >
      <div
        className="w-full max-w-[600px] h-full overflow-y-auto bg-[var(--bg)] border-l border-[var(--border)] px-6 sm:px-8 py-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-5 border-b border-[var(--border)]">
          <span className="font-mono-meta text-xs uppercase tracking-widest text-[var(--muted)]">
            Deep Dive
          </span>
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
          <div className="py-16 space-y-3">
            <p className="text-sm text-[var(--muted)]">
              Volltext wird geladen und analysiert…
            </p>
            <div className="h-px w-24 bg-[var(--border)] animate-pulse" />
          </div>
        ) : deepDive ? (
          <article className="py-6 space-y-7">
            <header className="space-y-2">
              <div className="flex items-center gap-2 font-mono-meta text-xs text-[var(--muted)]">
                <span className={deepDive.score >= 8.5 ? "text-[var(--accent)]" : ""}>
                  {deepDive.score.toFixed(1)}
                </span>
                <span>·</span>
                <span>{deepDive.source}</span>
              </div>
              <h2 className="text-xl font-medium tracking-tight leading-snug text-[var(--text)]">
                {deepDive.title}
              </h2>
              <a
                href={deepDive.link}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs text-[var(--muted)] hover:text-[var(--text)] transition-colors"
              >
                Originalartikel öffnen
                <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.5} />
              </a>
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
