"use client";

import { useEffect, useRef, useState } from "react";
import { Bookmark, Check, Plus } from "lucide-react";
import type { BookmarkList } from "@/lib/types";

export interface BookmarkableArticle {
  articleId?: number;
  title: string;
  link: string;
  source: string;
  score?: number;
  summary?: string;
}

interface BookmarkButtonProps {
  article: BookmarkableArticle;
  lists: BookmarkList[];
  savedListIds: string[];
  onToggleList: (article: BookmarkableArticle, listId: string) => Promise<void> | void;
  onCreateListAndAdd: (name: string, article: BookmarkableArticle) => Promise<void> | void;
}

export function BookmarkButton({
  article,
  lists,
  savedListIds,
  onToggleList,
  onCreateListAndAdd,
}: BookmarkButtonProps) {
  const [open, setOpen] = useState(false);
  const [newListName, setNewListName] = useState("");
  const [creating, setCreating] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const isSaved = savedListIds.length > 0;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newListName.trim();
    if (!trimmed || creating) return;
    setCreating(true);
    try {
      await onCreateListAndAdd(trimmed, article);
      setNewListName("");
    } finally {
      setCreating(false);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        aria-expanded={open}
        aria-label={isSaved ? "In Merkliste gespeichert" : "In Merkliste speichern"}
        title={isSaved ? "Merklisten bearbeiten" : "Merken"}
        className={`p-1 rounded transition-colors cursor-pointer ${
          isSaved
            ? "text-[var(--accent)]"
            : "text-[var(--muted)] hover:text-[var(--text)]"
        }`}
      >
        <Bookmark
          className="w-3.5 h-3.5"
          strokeWidth={isSaved ? 2 : 1.5}
          fill={isSaved ? "currentColor" : "none"}
        />
      </button>

      {open && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute right-0 mt-1.5 z-40 w-56 rounded-md border border-[var(--border)] bg-[var(--surface)] shadow-xl p-1.5 space-y-1"
        >
          <p className="px-2 py-1 font-mono-meta text-[10px] uppercase tracking-wider text-[var(--muted)]">
            Merklisten
          </p>

          <div className="max-h-48 overflow-y-auto space-y-0.5">
            {lists.map((list) => {
              const checked = savedListIds.includes(list.id);
              return (
                <button
                  key={list.id}
                  type="button"
                  onClick={() => void onToggleList(article, list.id)}
                  className="w-full px-2 py-1.5 rounded text-left text-xs flex items-center justify-between gap-2 hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                >
                  <span
                    className={`truncate ${
                      checked ? "text-[var(--text)] font-medium" : "text-[var(--text-secondary)]"
                    }`}
                  >
                    {list.name}
                  </span>
                  <span
                    className={`w-3.5 h-3.5 rounded-sm border flex items-center justify-center shrink-0 transition-colors ${
                      checked
                        ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                        : "border-[var(--border)]"
                    }`}
                  >
                    {checked && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                  </span>
                </button>
              );
            })}
          </div>

          <form onSubmit={handleCreate} className="pt-1 border-t border-[var(--border)] flex gap-1">
            <input
              type="text"
              value={newListName}
              onChange={(e) => setNewListName(e.target.value)}
              placeholder="Neue Liste…"
              maxLength={60}
              className="flex-1 min-w-0 px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
            />
            <button
              type="submit"
              disabled={!newListName.trim() || creating}
              className="px-2 py-1 rounded border border-[var(--border)] bg-[var(--bg)] text-[var(--muted)] hover:text-[var(--text)] disabled:opacity-40 cursor-pointer"
              title="Liste anlegen & speichern"
              aria-label="Liste anlegen & speichern"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
