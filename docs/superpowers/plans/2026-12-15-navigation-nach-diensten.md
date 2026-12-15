# Navigation nach Diensten – Umsetzungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Das Hauptmenü der neuen Oberfläche (`ui-v2`) ordnet nach Diensten (Cloud, Workspaces, Sprachmodelle, LaTeX, DNS, Verwaltung); jeder Dienst beginnt mit „Projekte“, die Startseite zeigt alle Projekte und „Meine Ressourcen“.

**Architecture:** Die Navigation bleibt Daten in `web/nav-v2.js` (`navSectionsV2`, `legacyRedirect`), gerendert von `nav.jsx`/`header.jsx`. Die Projektlisten der Dienste gibt es schon als Routen der klassischen Oberfläche (`/cloud/projects`, `/workspaces/projects`, `/llm/projects`); sie bekommen unter `ui-v2` die neue Ansicht (`MyProjectsView … v2`). Die alten `/projects/<art>`-Adressen werden zu Weiterleitungen. Kein Backend.

**Tech Stack:** React, Mantine, wouter (nested routes, `~/` für absolute Ziele), TanStack Query, i18next (`web/i18n/{de,en}/*.json`), Vitest (`npm test`), ESLint (`npm run lint`).

**Spec:** `docs/superpowers/specs/2026-12-15-navigation-nach-diensten-design.md`

## Global Constraints

- Nur die Oberfläche unter `ui-v2` ändert sich; die klassische Navigation in `nav.jsx` (Zweig ohne `uiV2`) und ihre Routen bleiben unverändert lauffähig.
- Wer welchen Hauptpunkt sieht, folgt den heutigen Bedingungen (`cloudProjects`, `workspaces`/`llmArea` `'member'|'offer'`, `dnsZones`, Verwaltung wie heute); neu ist nur `latex` (Overleaf-Zugang, `overleafAccess(...) !== null`).
- Höchstens sechs Hauptpunkte, kein „Start“-Punkt (Logo), kein Untermenü „Dienste ▾“.
- Unterpunkt „Projekte“ heißt in jedem Dienst gleich (`nav.projects`), „Sprachmodelle“ bleibt der Name des Dienstes.
- Alte Adressen leiten mit Query weiter; `/projects/start?for=…` und `/projects?project=…` bleiben gültige Adressen.
- „Aktiv“ zählt nur die eigenen Workspaces (`GET /v1/gpu/servers`), Beschriftung „N eigene aktiv“.
- Deutsche und englische Texte für jeden neuen Schlüssel; `npm run check` (Lint + Tests) grün nach jeder Aufgabe.
- Keine harten Zeilenumbrüche in Kommentaren; Commit-Nachrichten auf Deutsch, ohne Co-Authored-By.

## Review Focus

- Lesezeichen auf `/projects/all?project=p_1` (Benachrichtigungsmail): landet auf `/` mit offenem Seitenpanel des Projekts, nicht auf einer leeren Startseite. → Test in Task 2 und Task 3.
- Neuladen auf `/cloud/projects` bevor der Gate-Status da ist (`ready` false, `uiV2` false): zeigt kurz die klassische Ansicht oder „Lädt“, aber springt nicht weg und verliert die Adresse nicht. → Test in Task 2.
- Person mit `workspaces === 'offer'`: Hauptpunkt „Workspaces“ mit nur „Projekte“, und `/workspaces/projects` zeigt die neue Projektliste statt „kein Zugang“. → Test in Task 1 und Task 2.
- „Schnellstart“/„Workspace starten“ aus einer Kachel auf der Startseite (`/`, nicht genestet) führt nach `/workspaces/servers/start?project=…`. → Test in Task 3.
- `?project=<slug>` auf „Aktive Workspaces“ mit einem Slug ohne laufenden Server: leere Liste mit Hinweis und Link „alle anzeigen“, kein Fehler. → Test in Task 5.

---

### Task 1: Menü-Daten nach Diensten und Weiterleitungen

**Files:**
- Modify: `web/nav-v2.js` (ganze Datei: `navSectionsV2`, `MOVED`, `LATEX`, `legacyRedirect`, Exporte)
- Modify: `web/nav.jsx:39-53` (ctx um `latex` ergänzen), `web/nav.jsx:28` (`NAV_BREAKPOINT`)
- Modify: `web/i18n/de/common.json`, `web/i18n/en/common.json` (Block `nav`, Unterblock `v2`)
- Test: `web/nav-v2.test.js` (bestehende Fälle zu Filtern, „at most five“, „has no LaTeX“ ersetzen)

**Interfaces:**
- Produces: `navSectionsV2(t, ctx)` mit Sektions-ids `'cloud' | 'workspaces' | 'llm' | 'latex' | 'dyndns' | 'admin'` in dieser Reihenfolge; neues ctx-Feld `latex: boolean`. `legacyRedirect(path, search): string | null` mit den neuen Zielen. Export `LATEX_ACCESS_PATH = '/latex/access'`. `PROJECT_FILTERS` und `OFFERS_PATH` entfallen (Task 2 entfernt die Verwender). `TLS_PATH`, `DNS_ADMIN_PATH`, `subNavRuns` bleiben.

- [ ] **Step 1: Tests umschreiben (scheitern zunächst)**

```js
const STUDENT = { cloudProjects: true, dnsZones: true, workspaces: 'member', llmArea: 'member', llm: {} };
it('ordnet nach Diensten, höchstens sechs, ohne Start', () => {
    const all = { ...ADMIN, latex: true };
    expect(ids(navSectionsV2(t, all))).toEqual(['cloud', 'workspaces', 'llm', 'latex', 'dyndns', 'admin']);
    expect(navSectionsV2(t, all).length).toBeLessThanOrEqual(6);
});
it('jeder Dienst beginnt mit Projekte', () => {
    const s = navSectionsV2(t, STUDENT);
    expect(items(s, 'cloud')).toEqual(['/cloud/projects']);
    expect(items(s, 'workspaces')).toEqual(['/workspaces/projects', '/workspaces/servers', '/workspaces/jobs', '/workspaces/usage']);
    expect(items(s, 'llm')).toEqual(['/llm/projects', '/llm/overview', '/llm/available', '/llm/keys', '/llm/usage']);
});
it('bei offer nur Projekte', () => {
    const s = navSectionsV2(t, { ...STUDENT, workspaces: 'offer', llmArea: 'offer' });
    expect(items(s, 'workspaces')).toEqual(['/workspaces/projects']);
    expect(items(s, 'llm')).toEqual(['/llm/projects']);
});
it('LaTeX nur mit Zugang', () => {
    expect(ids(navSectionsV2(t, STUDENT))).not.toContain('latex');
    expect(items(navSectionsV2(t, { ...STUDENT, latex: true }), 'latex')).toEqual(['/latex/access']);
});
it('kein Dienst zweimal', () => {
    const hrefs = navSectionsV2(t, { ...ADMIN, latex: true }).flatMap(s => s.items.map(i => i.href));
    expect(hrefs.filter(h => h.endsWith('/projects')).length).toBe(3);
    expect(hrefs.some(h => h.startsWith('/projects/'))).toBe(false);
});
describe('legacyRedirect', () => {
    it.each([
        ['/projects/cloud', '', '/cloud/projects'],
        ['/projects/workspaces', '?project=p_1', '/workspaces/projects?project=p_1'],
        ['/projects/llm', '', '/llm/projects'],
        ['/projects/all', '?project=p_1', '/?project=p_1'],
        ['/projects/offers', '', '/'],
        ['/projects/latex', '', '/latex/access'],
        ['/latex/projects', '?project=p_9', '/?project=p_9'],
        ['/budgets', '', '/admin/budgets'],
    ])('%s%s → %s', (p, q, to) => expect(legacyRedirect(p, q)).toBe(to));
    it.each(['/cloud/projects', '/workspaces/projects', '/llm/projects', '/latex/access', '/latex', '/projects/start', '/projects'])('%s bleibt', (p) => expect(legacyRedirect(p, '')).toBeNull());
});
```

Die Verwaltungs-Tests (`/admin/...`) bleiben, nur mit neuen ids in den `toEqual`-Listen.

- [ ] **Step 2: `npx vitest run web/nav-v2.test.js` – erwartet FAIL (ids `projects` statt `cloud`).**

- [ ] **Step 3: `nav-v2.js` umbauen.** Sektionen: `cloud` (`nav.cloud`, base `/cloud`, items `[{nav.projects, '/cloud/projects'}]`, wenn `cloudProjects`); `workspaces` (`'member'`: Projekte nur wenn `cloudProjects`, dann Server/Jobs/Nutzung wie heute; `'offer'`: nur Projekte); `llm` analog (Projekte, Übersicht, Modelle, Schlüssel, Nutzung); `latex` (`nav.latex`, base `/latex`, items `[{nav.latexAccess, LATEX_ACCESS_PATH}]`, wenn `latex`); `dyndns` und `admin` unverändert. Kopfkommentar der Datei auf die neue Ordnung umschreiben („at most six entries“). `MOVED`: die vier Einträge `/cloud/projects`, `/cloud`, `/workspaces/projects`, `/llm/projects` entfernen; neu `['/projects/cloud','/cloud/projects',false]`, `['/projects/workspaces','/workspaces/projects',false]`, `['/projects/llm','/llm/projects',false]`, `['/projects/all','/',true]`, `['/projects/offers','/',true]`. Für `exact`-Ziele `'/'` die Query anhängen ohne doppelten Schrägstrich. LaTeX-Regel: jede Adresse unter `/latex` oder `/projects/latex` mit `?project=` → `/` + Query; sonst `/projects/latex…` → `LATEX_ACCESS_PATH`; `/latex…` ohne `project` → `null`.

- [ ] **Step 4: `nav.jsx`: ctx um `latex: !!overleaf?.access` ergänzen** (`const overleaf = useOverleafAccess();` aus `/latex-area.jsx`, nur genutzt unter `uiV2`), `NAV_BREAKPOINT` auf `'lg'`, Kommentar dort: sechs Hauptpunkte plus Konto brauchen etwa 1150px.

- [ ] **Step 5: i18n:** `nav.latex` = „LaTeX“ / „LaTeX“, `nav.latexAccess` = „Zugang“ / „Access“. Nicht mehr genutzte `nav.v2.filter_*` und `nav.v2.offers` entfernen, falls `grep` keine weiteren Verwender findet.

- [ ] **Step 6: `npm run check` – erwartet PASS.**

- [ ] **Step 7: Commit** `git add web/nav-v2.js web/nav-v2.test.js web/nav.jsx web/i18n && git commit -m "Navigation nach Diensten: Hauptpunkte Cloud, Workspaces, Sprachmodelle, LaTeX, DNS, Verwaltung, jeder Dienst beginnt mit Projekte; alte /projects/<art>-Adressen leiten weiter; Test"`

### Task 2: Projektlisten der Dienste unter ui-v2, Projekt-Links

**Files:**
- Modify: `web/projects/projects.jsx:85-87` (`AreaProjects`), `:93-104` (`CloudSection`), `:124-157` (`ProjectsStart`)
- Modify: `web/projects/project-link.js:15` (Ziel „Alle“), `web/projects/view-project-link.jsx:20`
- Modify: `web/projects/view-my-projects.jsx:13,265-267` (Link „Meine Ressourcen“)
- Test: `web/projects/project-link.test.js`, `web/projects/projects-start.render.test.jsx`, `web/projects/views.render.test.jsx`

**Interfaces:**
- Consumes: Task 1 (`PROJECT_FILTERS`/`OFFERS_PATH` gibt es nicht mehr).
- Produces: `/cloud/projects`, `/workspaces/projects`, `/llm/projects` rendern unter `uiV2` `MyProjectsView area=<dienst> v2`. `linkTarget` liefert für ein Projekt ohne Dienst (`sections.all`) `'/?project=<id>'`. Unter `ui-v2` beantwortet `/projects` nur noch `/start` und Links mit Query.

- [ ] **Step 1: Tests**

```js
// project-link.test.js
expect(linkTarget({ params: p('project=p_3'), mine, resources: res, sections: { cloud: true, all: true } })).toBe('/?project=p_3');
// projects-start.render.test.jsx (uiV2 true, ready true)
it('/projects ohne Query geht auf die Startseite', ...) // memory.history endet mit '/'
it('/projects/start bleibt der Schnellstart', ...)       // StartView sichtbar
// views.render.test.jsx
it('AreaProjects zeigt unter ui-v2 die neue Liste', ...) // Kachel/Liste-Umschalter (projects.v2.viewCards) sichtbar
```

Den bestehenden Test „reload on /projects/cloud waits“ auf `/cloud/projects` umstellen: vor `ready` keine Weiterleitung, Adresse bleibt.

- [ ] **Step 2: `npx vitest run web/projects` – erwartet FAIL.**

- [ ] **Step 3: Umsetzen.** `AreaProjects` und `CloudSection` lesen `useCloudStatus().uiV2` und reichen `v2={uiV2}` an `MyProjectsView`. In `ProjectsStart` (Zweig `uiV2`) die Routen über `PROJECT_FILTERS` und `OFFERS_PATH` entfernen; `/` ohne Query → `<Redirect to="~/" replace />`, mit Query → `ProjectLink`; `/start` bleibt. `linkTarget`: `'/?project='` statt `'/projects/all?project='`. Link „Meine Ressourcen“ in `view-my-projects.jsx` auf `~/#my-resources`.

- [ ] **Step 4: `npm run check` – erwartet PASS.**

- [ ] **Step 5: Commit** „Navigation nach Diensten: Projektlisten unter /cloud, /workspaces, /llm in der neuen Ansicht; Projekt-Links ohne Dienst auf die Startseite; Test“

### Task 3: Startseite mit allen Projekten und „Meine Ressourcen“

**Files:**
- Modify: `web/home/home.jsx` (Komponente `Home`)
- Modify: `web/projects/projects.jsx` (Export einer Hülle für die Startseite)
- Test: `web/home/home.render.test.jsx`

**Interfaces:**
- Consumes: `MyProjectsView({ area: 'all', v2: true })`, `OffersView` (`web/projects/view-offers.jsx`), `ProjectsShell` (in `projects.jsx`, bisher nicht exportiert).
- Produces: `export function StartProjects()` in `web/projects/projects.jsx`: `ProjectsShell page="start"` mit `MyProjectsView area="all" v2` und darunter `<div id="my-resources"><OffersView /></div>`.

- [ ] **Step 1: Tests in `home.render.test.jsx`**

```js
it('ui-v2 mit Projekten: Startseite zeigt alle Projekte und Meine Ressourcen', ...) // heading projects.v2.heading_all und offers-Überschrift sichtbar, keine Dienstkarten (home.services.projects.title fehlt)
it('ui-v2 ohne Projekte: Dienstkarten und Meine Ressourcen', ...)                 // home.services.*.title sichtbar
it('/?project=p_1 öffnet das Seitenpanel des Projekts', ...)                       // Panel mit dem Projektnamen sichtbar
it('Workspace starten aus einer Kachel führt nach /workspaces/servers/start?project=…', ...) // memory.history
it('klassisch (uiV2 false): unverändert die Dienstkarten', ...)
```

- [ ] **Step 2: `npx vitest run web/home` – erwartet FAIL.**

- [ ] **Step 3: Umsetzen.** `Home`: wenn `uiV2 && cloudProjectsEnabled`, `listMine` (Schlüssel `projectKeys.mine()`, wie `MyProjectsView`) abfragen; mit mindestens einem Projekt `StartProjects` rendern, ohne Projekt die heutigen Karten und darunter `OffersView` im selben `ProjectsShell`. Klassisch unverändert. `OffersView`-Überschrift bleibt die heutige.

- [ ] **Step 4: `npm run check` – erwartet PASS.**

- [ ] **Step 5: Commit** „Startseite der neuen Oberfläche: alle eigenen Projekte und Meine Ressourcen, Dienstkarten nur ohne Projekt; Test“

### Task 4: Dienst LaTeX (`/latex/access`)

**Files:**
- Create: `web/latex-section.jsx`
- Modify: `web/projects/view-offers.jsx:239` (`LatexOfferCard` exportieren)
- Modify: `web/index.jsx:175` (Route `/latex`)
- Test: `web/latex-section.render.test.jsx`

**Interfaces:**
- Consumes: `useOverleafAccess()` (`web/latex-area.jsx`), `LatexOfferCard({ access, resources })`, `LATEX_ACCESS_PATH` (Task 1).
- Produces: `export function LatexSection()` – genestet unter `/latex`: `/access` zeigt Überschrift `nav.latex` und `LatexOfferCard` aufgeklappt; jede andere Unteradresse → `<Redirect to="/access" replace />`.

- [ ] **Step 1: Tests**

```js
it('zeigt den Zugang mit Kompilierzeit und Knopf zu Overleaf', ...) // projects.overleafAccess.open sichtbar
it('/latex leitet auf /latex/access', ...)
it('ohne Zugang: Hinweis wie in Meine Ressourcen, kein Fehler', ...)
```

- [ ] **Step 2: `npx vitest run web/latex-section.render.test.jsx` – erwartet FAIL.**

- [ ] **Step 3: Umsetzen.** In `index.jsx`: unter `uiV2` `<Route path="/latex" component={LatexSection} nest />`, klassisch die heutige Weiterleitung auf `/`; vor `ready` `Loading` wie heute. `LatexSection` braucht `ProjectsShell` nicht, aber `ProjectConfigContext` ist für `LatexOfferCard` nötig, falls es ihn liest; sonst `resources` aus `useOverleafAccess`/`getConfig` übergeben.

- [ ] **Step 4: `npm run check` – erwartet PASS.**

- [ ] **Step 5: Commit** „Dienst LaTeX in der neuen Oberfläche: /latex/access mit Overleaf-Zugang; Test“

### Task 5: Querverweise Workspace-Projekt ↔ aktive Workspaces

**Files:**
- Modify: `web/projects/view-my-projects.jsx:72-105,163-168` (Server-Abfrage, `tileCtx`)
- Modify: `web/projects/project-tile.jsx:36-85` (`useTileModel`: `active`), `:205-214` (`MetaLine`)
- Modify: `web/gpu/servers.jsx` (Filter `?project=`, Projektname als Link)
- Modify: `web/i18n/{de,en}/projects.json` (`projects.v2.activeOwn`), `web/i18n/{de,en}/gpu.json` (`gpu.servers.filtered`, `gpu.servers.showAll`)
- Test: `web/gpu/views.render.test.jsx`, `web/projects/views.render.test.jsx`

**Interfaces:**
- Consumes: `api.listServers()` (`gpuKeys.servers()`), Server-Feld `project` (Slug), `slugOf(node)` in `view-my-projects.jsx`.
- Produces: tileCtx-Feld `active: { count: number, href: string } | null` (`href = '/workspaces/servers?project=<slug>'`); `useTileModel` gibt `active` durch; `MetaLine` zeigt bei `active` einen Link `projects.v2.activeOwn` (de „{{count}} eigene aktiv“, en „{{count}} of yours running“), Navigation mit `~`.

- [ ] **Step 1: Tests**

```js
// projects/views.render.test.jsx – Workspace-Projekt mit Slug 'kurs-gpu', ein eigener Server mit project 'kurs-gpu'
it('Kachel zeigt „1 eigene aktiv“ als Link auf /workspaces/servers?project=kurs-gpu', ...)
it('ohne laufenden Server keine Angabe', ...)
// gpu/views.render.test.jsx
it('Aktive Workspaces filtert mit ?project= und bietet „alle anzeigen“', ...)
it('?project= ohne passenden Server: leere Liste mit Hinweis, kein Fehler', ...)
it('Projektname in der Zeile verlinkt auf /workspaces/projects?project=<tree_node>', ...)
```

- [ ] **Step 2: Tests laufen lassen – erwartet FAIL.**

- [ ] **Step 3: Umsetzen.** Server-Abfrage in `MyProjectsView` nur bei `area` `workspaces`/`all` und `useAiAreasVisible().workspaces === 'member'` (sonst 403), alle 30 s neu. Zählung `servers.filter(s => s.project === slug).length`, `active` nur bei count > 0. In `servers.jsx` den Filter aus `useSearch()` lesen, über `startOptions().projects` (`slug` → `tree_node`) den Link `~/workspaces/projects?project=<tree_node>` bauen; fehlt `tree_node`, nur Name ohne Link.

- [ ] **Step 4: `npm run check` – erwartet PASS.**

- [ ] **Step 5: Commit** „Workspaces: Projektkachel zeigt eigene laufende Workspaces mit Link, Aktive Workspaces nach Projekt filterbar und mit Link zum Projekt; Test“

### Task 6: Breite des Menüs prüfen, Bildschirmfotos

**Files:**
- Modify (falls nötig): `web/nav.jsx:28`, `screenshots/shots.mjs`, `screenshots/fixtures.mjs`

- [ ] **Step 1: `make screenshots` ausführen;** Ausgabe `unanswered: …` heißt: Beispieldaten fehlen, in `fixtures.mjs` ergänzen.
- [ ] **Step 2: Kopfzeile ansehen** bei 1280px mit allen sechs Hauptpunkten (Admin-Fixture) und bei 1100px (muss Burger sein): keine umbrochene Zeile. Bricht sie um, `NAV_BREAKPOINT` auf `'xl'` oder Beschriftung „DNS und Zertifikate“ → „DNS“ prüfen und mit Dennis abstimmen.
- [ ] **Step 3: Commit** der geänderten Fixtures/Shots, Nachricht „Bildschirmfotos: Navigation nach Diensten“.

Folgearbeiten (nicht in diesem Plan, siehe Entwurf): Homepage-Anleitungen, Antwort an Wassilij Kaiser, S3 unter `Cloud ▸ Objektspeicher`.
