"use client";

import { useState } from "react";

export function LoginGate() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!res.ok) {
        setError("Falsches Passwort.");
        return;
      }
      window.location.reload();
    } catch {
      setError("Verbindungsfehler.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center px-5">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[320px] space-y-4"
      >
        <div className="space-y-1">
          <p className="font-mono-meta text-xs uppercase tracking-widest text-[var(--muted)]">
            Briefing
          </p>
          <h1 className="text-lg font-medium tracking-tight text-[var(--text)]">
            Zugang
          </h1>
        </div>
        <div className="space-y-2">
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Passwort"
            autoFocus
            required
            className="w-full px-3 py-2 text-sm rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
          />
          {error && (
            <p className="text-xs text-[var(--negative)]">{error}</p>
          )}
        </div>
        <button
          type="submit"
          disabled={loading}
          className="w-full py-2 text-sm font-medium rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-50 transition-colors cursor-pointer"
        >
          {loading ? "Prüfe…" : "Öffnen"}
        </button>
      </form>
    </main>
  );
}
