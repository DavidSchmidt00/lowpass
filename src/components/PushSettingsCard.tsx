"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, Download, Send, Smartphone } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(new ArrayBuffer(rawData.length));
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function PushSettingsCard() {
  const [supported, setSupported] = useState(false);
  const [isIosBrowser, setIsIosBrowser] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [deviceCount, setDeviceCount] = useState<number>(0);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    const ua = navigator.userAgent || "";
    const isIos = /iPad|iPhone|iPod/.test(ua);
    const standalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    setIsStandalone(standalone);
    setIsIosBrowser(isIos && !standalone);

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);

    const canPush =
      typeof window !== "undefined" &&
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;
    setSupported(canPush);

    if (canPush) {
      void (async () => {
        try {
          const reg = await navigator.serviceWorker.register("/sw.js");
          const existing = await reg.pushManager.getSubscription();
          if (existing) {
            setSubscribed(true);
            setEndpoint(existing.endpoint);
          }
          const res = await fetch("/api/push");
          if (res.ok) {
            const data = (await res.json()) as { subscriptionCount?: number };
            setDeviceCount(data.subscriptionCount ?? 0);
          }
        } catch {
          // ignore registration errors on unsupported origins
        }
      })();
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    };
  }, []);

  async function handleInstallApp() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setInstallPrompt(null);
      setStatusMsg("App wird installiert…");
    }
  }

  async function handleSubscribe() {
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setErrorMsg("Benachrichtigungen wurden im Browser blockiert.");
        return;
      }

      const keyRes = await fetch("/api/push");
      if (!keyRes.ok) throw new Error("Konnte Push-Konfiguration nicht laden.");
      const { publicKey } = (await keyRes.json()) as { publicKey: string };

      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });

      const json = sub.toJSON();
      const saveRes = await fetch("/api/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(json),
      });
      if (!saveRes.ok) throw new Error("Konnte Push-Abo nicht speichern.");
      const data = (await saveRes.json()) as { subscriptionCount?: number };

      setSubscribed(true);
      setEndpoint(sub.endpoint);
      setDeviceCount(data.subscriptionCount ?? 1);
      setStatusMsg("Morgendlicher Briefing-Push aktiviert.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Push-Aktivierung fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  }

  async function handleUnsubscribe() {
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      const currentEndpoint = sub?.endpoint || endpoint;
      if (sub) {
        await sub.unsubscribe();
      }
      if (currentEndpoint) {
        const res = await fetch("/api/push", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: currentEndpoint }),
        });
        if (res.ok) {
          const data = (await res.json()) as { subscriptionCount?: number };
          setDeviceCount(data.subscriptionCount ?? 0);
        }
      }
      setSubscribed(false);
      setEndpoint(null);
      setStatusMsg("Push auf diesem Gerät deaktiviert.");
    } catch {
      setErrorMsg("Konnte Push nicht deaktivieren.");
    } finally {
      setBusy(false);
    }
  }

  async function handleTestPush() {
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const res = await fetch("/api/push", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint }),
      });
      const data = (await res.json()) as { sent?: number };
      if (res.ok && (data.sent ?? 0) > 0) {
        setStatusMsg("Test-Benachrichtigung gesendet.");
      } else {
        setErrorMsg("Keine aktive Subscription erreicht.");
      }
    } catch {
      setErrorMsg("Test-Push fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 pb-8 border-b border-[var(--border)]">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="font-mono-meta text-[11px] uppercase tracking-widest text-[var(--muted)]">
          PWA &amp; Morning Push
        </h2>
        {deviceCount > 0 && (
          <span className="font-mono-meta text-xs text-[var(--muted)]">
            {deviceCount} {deviceCount === 1 ? "Gerät" : "Geräte"} aktiv
          </span>
        )}
      </div>

      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
        Installiere die Seite als App auf Handy oder Desktop und erhalte morgens eine kurze
        Benachrichtigung, sobald dein tägliches Briefing bereitsteht.
      </p>

      {isIosBrowser && (
        <div className="flex items-start gap-2 rounded border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--text-secondary)]">
          <Smartphone className="w-4 h-4 shrink-0 text-[var(--accent)] mt-0.5" strokeWidth={1.5} />
          <span>
            Auf iOS zuerst in Safari über <strong>Teilen → Zum Home-Bildschirm</strong>{" "}
            installieren, dann die App vom Homescreen öffnen und Push aktivieren.
          </span>
        </div>
      )}

      {!supported ? (
        <p className="text-xs text-[var(--muted)]">
          Web Push wird in diesem Browser (oder ohne HTTPS) nicht unterstützt.
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {installPrompt && !isStandalone && (
            <button
              type="button"
              onClick={handleInstallApp}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs rounded border border-[var(--accent)]/60 bg-[var(--accent)]/15 text-[var(--text)] hover:bg-[var(--accent)]/25 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[var(--accent)]" strokeWidth={1.75} />
              Als App installieren
            </button>
          )}
          {!subscribed ? (
            <button
              type="button"
              onClick={handleSubscribe}
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs rounded border border-[var(--accent)]/50 bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5 text-[var(--accent)]" strokeWidth={1.75} />
              {busy ? "Aktiviere…" : "Morgens benachrichtigen"}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleTestPush}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Send className="w-3.5 h-3.5 text-[var(--accent)]" strokeWidth={1.5} />
                Test-Push senden
              </button>
              <button
                type="button"
                onClick={handleUnsubscribe}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)] disabled:opacity-50 transition-colors cursor-pointer"
              >
                <BellOff className="w-3.5 h-3.5" strokeWidth={1.5} />
                Deaktivieren
              </button>
            </>
          )}
        </div>
      )}

      {statusMsg && <p className="text-xs text-[var(--positive)]">{statusMsg}</p>}
      {errorMsg && <p className="text-xs text-[var(--negative)]">{errorMsg}</p>}
    </section>
  );
}
