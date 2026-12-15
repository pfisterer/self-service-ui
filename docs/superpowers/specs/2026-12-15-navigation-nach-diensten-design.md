# Navigation nach Diensten

Stand: 15.12.2026 · Entwurf · betrifft die neue Oberfläche (Gate `ui-v2`, auf beiden Umgebungen für alle an)

## Anlass und Ziel

Die Navigation mischt heute zwei Ordnungen. „Projekte“ filtert nach Projektart (Alle, Cloud, Workspaces, Sprachmodelle, dazu „Meine Ressourcen“), daneben stehen „Workspaces“ und „Sprachmodelle“ als eigene Bereiche mit ihren Werkzeugen ([web/nav-v2.js](../../../web/nav-v2.js)). Wer seine Workspace-Projekte sieht und wissen will, welche Workspaces laufen, muss in einen anderen Hauptpunkt wechseln, der genauso heißt. Das hat Wassilij Kaiser (Laboringenieur, DHBW Mannheim) am 14.12.2026 gemeldet; bei Sprachmodellen (Projekte dort, Schlüssel hier) ist es genauso. ShareLaTeX hat gar keinen Menüpunkt, der Zugang steht nur auf der Startseite und unter „Meine Ressourcen“.

Ziel: Das Hauptmenü ordnet nach Diensten. Unter jedem Dienst stehen seine Projekte und seine Werkzeuge. Jeder Dienst findet sich an genau einer Stelle, und neue Dienste (als nächstes der Objektspeicher, S3) bekommen einen festen Platz.

## Ziele

- Ein Dienst, ein Hauptpunkt: Projekte und Werkzeuge eines Dienstes liegen unter demselben Menüpunkt, der Projektbereich ist jeweils der erste Unterpunkt.
- Direkte Wege zwischen Projekt und laufenden Dingen: von einer Workspace-Projektkachel zu den aktiven Workspaces dieses Projekts und zurück.
- LaTeX wird ein eigener Dienst im Menü.
- Platz für den Objektspeicher unter Cloud (`Cloud ▸ Objektspeicher`), gebaut wird er im Folgevorhaben.
- Alte Adressen (Lesezeichen, Mails, Anleitungen auf der Homepage) funktionieren weiter.

## Nicht-Ziele

- Kein Umbau der Projektdetails: sie bleiben der heutige Dialog bzw. das Seitenpanel mit Reitern.
- Keine Änderung an Backend, APIs oder Berechtigungen. Wer was sieht, folgt denselben Bedingungen wie heute (`navSectionsV2`, ctx).
- Die klassische Navigation (`nav.jsx` ohne `ui-v2`) wird nicht angepasst und nicht entfernt.
- Kein S3 in diesem Vorhaben, nur der vorgesehene Platz (der Unterpunkt erscheint erst mit dem Folgevorhaben).
- Keine Änderung an der Verwaltung (Budgets, Gruppen, Flotten, Modelle, DNS-Administration, Root-Admin).

## Anti-Ziele

- Ein Dienst darf nicht wieder an zwei Stellen im Menü auftauchen, auch nicht als Filter.
- Kein toter Link: Kein Menüpunkt und keine Kachel darf auf eine Seite führen, die die Person nicht nutzen darf (das gilt heute schon, siehe Kommentar in `nav-v2.js`).
- Kein Verlust der dienstübergreifenden Übersicht: wer Projekte in mehreren Diensten hat, sieht sie weiterhin an einer Stelle (Startseite).

## Ansätze

Ordnung des Hauptmenüs:

- **A) Nach Diensten (gewählt).** Oben die Dienste, darunter jeweils Projekte und Werkzeuge. Löst die Doppelung grundsätzlich und gibt neuen Diensten einen Platz. Preis: die Liste aller Projekte wandert auf die Startseite, und wer alles nutzen darf, hat bis zu sechs Hauptpunkte.
- B) Projekt als Mittelpunkt: oben nur Projekte, DNS, Verwaltung; die Werkzeuge in einer Projektseite. Konsequent, aber großer Umbau (Dialog wird Seite), und Persönliches (LLM-Schlüssel, LaTeX-Zugang) passt schlecht hinein. Verworfen.
- C) Minimal: Filter Workspaces und Sprachmodelle aus „Projekte“ entfernen und dort als ersten Unterpunkt einhängen. Schnell, aber zwei Ordnungen bleiben nebeneinander, S3 hätte keinen klaren Platz. Verworfen.

Platz des Objektspeichers:

- **1) Unter Cloud (gewählt).** `Cloud ▸ Objektspeicher`, Kontingent je Cloud-Projekt wie im TODO `s3_object_storage` geplant. Kein zusätzlicher Hauptpunkt; wer S3 will, braucht ein Cloud-Projekt.
- 2) Eigener Dienst mit eigener Projektart nur für S3. Mehr Konzept und Aufwand, derzeit nicht nötig. Verworfen.

## Entscheidungen

### Struktur

Reihenfolge und Unterpunkte (jede Zeile erscheint nur, wenn die Person den Dienst nutzen darf, Bedingungen wie heute):

| Hauptpunkt | Unterpunkte | Bedingung (heute in `navSectionsV2`) |
|---|---|---|
| Cloud | Projekte · (später Objektspeicher) | `cloudProjects` |
| Workspaces | Projekte · Aktive Workspaces · Batch-Jobs · Nutzung | `workspaces === 'member'`; nur „Projekte“ bei `'offer'` |
| Sprachmodelle | Projekte · Übersicht · Modelle · Schlüssel · Nutzung | `llmArea === 'member'`; nur „Projekte“ bei `'offer'` |
| LaTeX | Zugang | die Person hat Zugang zu Overleaf (`overleafAccess` nicht null, wie die Startseite die LaTeX-Karte zeigt; Zugang entsteht nur über Budgets mit automatischer Genehmigung, einen Antrag gibt es nicht); nur „LaTeX-Ressourcen im Katalog“ reicht nicht, sonst führt der Punkt auf eine Seite „Kein Zugang“ |
| DNS und Zertifikate | Zonen · Zertifikate | unverändert |
| Verwaltung | unverändert | unverändert |

„Start“ bleibt nur über das Logo erreichbar. Kein Untermenü „Dienste ▾“: die meisten sehen drei bis vier Hauptpunkte, sechs ist die Obergrenze für Personen, die alles nutzen dürfen. Der Kommentar „at most five entries“ in `nav-v2.js` und der Umbruchpunkt `NAV_BREAKPOINT` in `nav.jsx` werden dafür angepasst (Entscheidung des Entwurfs).

Bei `workspaces === 'offer'` bzw. `llmArea === 'offer'` (die Person darf Projekte anlegen, hat aber noch keine Mitgliedschaft im Dienst) erscheint der Hauptpunkt mit nur dem Unterpunkt „Projekte“. Heute steht dieser Fall als Filter unter „Projekte“.

### Startseite

Die Startseite (`/`) übernimmt, was heute „Projekte · Alle“ und „Meine Ressourcen“ zeigen: alle eigenen Projekte über alle Dienste (dieselbe Kachel- und Listenansicht wie heute, mit Dienst-Kennzeichen auf der Kachel) und darunter „Meine Ressourcen“ (wofür die Person noch Projekte anlegen darf, heute `view-offers.jsx`). Die heutigen Dienstkarten für den Erstkontakt bleiben für Personen ohne Projekt erhalten (heute `home.jsx`).

### Projektseiten je Dienst

Die Projektseite eines Dienstes ist die heutige gefilterte Ansicht (`MyProjectsView` mit Art), nur unter neuer Adresse. Der Knopf „Neues …-Projekt“ und „Schnellstart“ bleiben dort und haben die Art vorausgewählt.

### Querverweise (Wassilijs Fall)

- Gezählt werden nur die eigenen Workspaces der Person: `GET /v1/gpu/servers` liefert nur die des Aufrufers, und dieses Vorhaben ändert kein Backend (Entscheidung des Entwurfs). Die Beschriftung sagt das deshalb ausdrücklich („N eigene aktiv“), damit Projektverantwortliche nicht „0 aktiv“ lesen, während Mitglieder arbeiten.
- Workspace-Projektkachel: Hat die Person in dem Projekt laufende Workspaces, zeigt die Kachel „N eigene aktiv“ als Link auf „Aktive Workspaces“ mit `?project=<slug>`; die Seite filtert dann auf das Projekt (neu, rein im Frontend).
- „Aktive Workspaces“: jede Zeile nennt ihr Projekt als Link auf `/workspaces/projects?project=<id>`, der dort beim Laden die Details öffnet (der vorhandene Weg über `?project=`; `openPanel` gibt es nur in `view-my-budgets.jsx`).
- Sprachmodelle analog nur, wo es ohne Backend-Änderung geht (Schlüsselzeile nennt ihr Projekt). Kein Muss.

### Adressen

Projekte liegen unter dem Dienst, nicht mehr unter `/projects`:

| neu | heute | Weiterleitung |
|---|---|---|
| `/cloud/projects` | `/projects/cloud` | `/projects/cloud…` → `/cloud/projects…` |
| `/workspaces/projects` | `/projects/workspaces` | `/projects/workspaces…` → `/workspaces/projects…` |
| `/llm/projects` | `/projects/llm` | `/projects/llm…` → `/llm/projects…` |
| `/latex/access` | `/projects/offers` (LaTeX-Teil), Startseite | `/latex`, `/projects/latex` → `/latex/access`; mit `?project=` → `/?project=` |
| `/` | `/projects/all`, `/projects/offers` | beide → `/` (Query bleibt, `?project=` öffnet die Details) |

Die Weiterleitungen aus `MOVED` in `nav-v2.js` werden so umgestellt, dass sie direkt am neuen Ziel landen (keine Kette `/cloud/projects` → `/projects/cloud` → zurück). `/projects/start?for=…` (Schnellstart aus Jupyter, Chat, Schlüsselseite) bleibt als Adresse bestehen, weil externe Dienste sie aufrufen. Links mit `?project=` aus Benachrichtigungsmails müssen weiter die Details des Projekts öffnen.

### Beschriftungen

„Sprachmodelle“ bleibt (so heißt der Dienst auch auf der Homepage). Unterpunkt „Projekte“ heißt in jedem Dienst gleich. Englische Texte analog in `web/i18n`.

### Alte LaTeX-Projekte

Kein eigener Unterpunkt (Entscheidung des Entwurfs): die Navigation hat keine Projektdaten, und die Abgrenzung (nur LaTeX oder auch gemischte Projekte, leere Projekte) wäre unscharf. Alte LaTeX-Projekte stehen wie alle Projekte auf der Startseite; dort sind sie heute unter „Alle“ auch.

### Bestehende Routen

`/cloud/projects`, `/workspaces/projects` und `/llm/projects` gibt es schon als Routen der klassischen Oberfläche (`MyProjectsView` ohne `v2`). Unter `ui-v2` zeigen dieselben Adressen die neue Ansicht.

## Rahmen

- Navigation als Daten in `nav-v2.js`, getestet in `nav-v2.test.js`; Darstellung in `header.jsx`, Routen in `index.jsx` und den Bereichsrouten (`gpu/gpu-routes.jsx`, `llm/llm-routes.jsx`, `projects/projects.jsx`).
- `ui-v2` ist überall für alle an. Die klassische Navigation muss weiter laufen, solange das Gate existiert, wird aber nicht angepasst.
- Bestehende Render-Tests (`*.render.test.jsx`) für Header, Startseite und Projektansichten werden angepasst, nicht gelöscht.

## Folgearbeiten außerhalb dieses Vorhabens

- Homepage (homepage-dhbw.cloud): Menüwege in `content/de/anleitungen/projekte-und-budgets.md`, `content/de/anleitungen/sprachmodelle.md`, `content/de/dienste/overleaf.md` und den Workspace-Anleitungen anpassen, sobald das Release live ist.
- Antwort an Wassilij Kaiser, sobald es live ist.
- Sicht für Betreuende: laufende Workspaces aller Mitglieder eines Projekts (bräuchte eine neue API in aiaas-management-api). Erst, wenn das nachgefragt wird.
- S3 im Portal (`s3_object_storage`): Unterpunkt `Cloud ▸ Objektspeicher` mit Buckets und Schlüsseln über alle Cloud-Projekte, mit Projektauswahl.

## Dem Bauenden überlassen

- Wie die Startseite Projektliste, „Meine Ressourcen“ und Dienstkarten für Neue anordnet.
- Woher „N aktiv“ auf der Workspace-Kachel kommt (vorhandene Server-Abfrage, keine neue API).
- Aufteilung in Commits und Releases.
