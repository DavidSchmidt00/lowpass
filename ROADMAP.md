# Lowpass — Roadmap

Geplante Erweiterungen und Produktideen für **Lowpass** (RSSHub + Newscope + Google Gemini).

---

## Next (Hohe Priorität)

### 1. Cross-Source Story Clustering
- **Problem:** Große Releases (z. B. ein neues Modell oder Framework-Update) erscheinen oft in 4–6 Feeds gleichzeitig und belegen unnötig Platz im Feed oder Briefing.
- **Ziel:** Artikel zum selben Ereignis/Thema vor der Briefing-Generierung semantisch bündeln und als **ein einziges, verdichtetes Signal** mit allen relevanten Quellenlinks (z. B. offizieller Blog + Engineering-Analyse + HN-Diskussion) ausgeben.

### 2. Upstream-Contribution an `umputun/newscope` *(optional)*
- PR in `umputun/newscope`, um den Widerspruch zwischen dem Auto-Updater-Prompt (`200-300 words`) und dem harten `len(summary) > 1000`-UTF-8-Byte-Limit in `server/rest.go` & `server/htmx_handlers.go` zu beheben (`utf8.RuneCountInString` + höheres/konfigurierbares Limit).

---

## Ideen & Backlog

- **Read-only MCP-Server:** Optionaler MCP-Endpoint über gespeicherte Daily Briefings, Deep Dives und Merklisten, damit Coding-Agents (Claude Code, Cursor, Antigravity) direkt auf das kuratierte News-Archiv zugreifen können.
- **Zusätzliche Push-Kanäle:** Neben PWA Web Push optionale Zustellung des Morgen-Briefings über `ntfy`, Telegram oder E-Mail.
- **Quellen-Gesundheit & Stille-Feed-Erkennung:** Warnung, wenn ein Feed zwar `200 OK` liefert, aber seit X Tagen/Wochen keine neuen Artikel mehr erschienen sind (z. B. bei externen Community-Feeds).
- **Thematische Profil-Aufteilung:** Grobe Themen-Boosts/-Ausschlüsse zusätzlich über Newscopes `preferred_topics` / `avoided_topics` steuerbar machen.

---

## Zuletzt umgesetzt

- [x] **RSSHub auf Railway** (interner Service ohne Public Networking) + Anbindung ans Dashboard (`RSSHUB_URL`)
- [x] **In-App RSSHub-Katalog** (`/api/rsshub/catalog`) mit Volltextsuche, Kategorie-Filtern und Inline-Parameter-Builder
- [x] **403- & Locale-Fallback** für RSSHub-Radar beim URL-Ingest
- [x] **KI-gestütztes, komprimiertes Präferenz-Profil** (`/api/profile/refine`) mit Read-only-Kartenansicht (`Strongly Prefers` / `Strongly Avoids`), UTF-8-Byte-Zähler und 1-Klick-Komprimierung
- [x] **Separates Briefing-Stilprofil** (`briefingStyle`) + **dynamische Briefing-Länge** nach echter Signaldichte
- [x] **URL-synchronisierte Tabs** (`?tab=briefing|feed|saved|setup`) inkl. Reload & Browser-Navigation
- [x] **Automatische Duplikat-Warnung** unter *Setup → Quellen*
- [x] **Entschlackung:** Referenz-Artikel-Liste und virtueller Blog-Watcher entfernt
