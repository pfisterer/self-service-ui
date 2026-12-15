# LLM-Seite und Projektkachel klarer — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eine Aktion zum Anlegen auf der LLM-Seite, Kasten nur ohne Projekte, Kachel ohne Antragsgrund, Verbrauch „x von y“, Budget benannt mit Pfad-Tooltip.

**Architecture:** Nur self-service-ui (React, Mantine, i18next, Vitest). Kachel-Änderungen in `web/projects/project-tile.jsx`; LLM-Seite in `web/projects/view-my-projects.jsx`, `web/projects/component-new-project-button.jsx`, `web/projects/component-llm-auto-project.jsx`.

**Tech Stack:** React 18, Mantine, wouter, TanStack Query, i18next, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-15-llm-seite-klarer-design.md`

## Global Constraints

- Texte deutsch neutral, ohne „du“; jede neue Zeichenkette in `web/i18n/de/projects.json` und `web/i18n/en/projects.json`.
- Kommentare im Stil der Datei: ein Absatz je Kommentar, keine harten Zeilenumbrüche.
- `npm run check` (lint + tests) muss grün sein.
- Kein Backend, keine Daten.
- Commit-Nachrichten deutsch, ohne Co-Authored-By.

## Review Focus

- LLM-Seite mit Projekten und Angebot: genau ein Weg zum Anlegen sichtbar (Menü), kein blauer Kasten.
- LLM-Seite ohne Projekte: Kasten da, Knopf ohne Menü.
- Abgelehntes Angebot (declined + offer): Menüeintrag macht erst `resetLlmDeclined`, dann `createLlmAutoProject` (wie `create` in `useLlmAutoProject`).
- Andere Seiten (Cloud, Workspaces, Startseite): Knopf unverändert, kein Menü-Eintrag „Nur für mich“.
- Projekt ohne `budget_path`: Tooltip fällt auf den Namen zurück, kein Absturz.

---

### Task 1: Kachel und Listenzeile

**Files:**
- Modify: `web/projects/project-tile.jsx` (`useTileModel`, `TileBar`, `MetaLine`, `ProjectTile`, `ProjectRow`; Panel bei ~Zeile 376 behält den Grund)
- Modify: `web/i18n/de/projects.json`, `web/i18n/en/projects.json` (unter `projects.v2`)
- Test: neue Datei `web/projects/tile-facts.render.test.jsx` (Muster: `web/projects/tile-rates.render.test.jsx`); bestehende Tests, die `/` im Balken oder den Grund auf der Kachel erwarten, anpassen

**Interfaces:**
- Produces: i18n `projects.v2.usedOf` = de „{{used}} von {{limit}}“, en „{{used}} of {{limit}}“; `projects.v2.paidBy_one` = de „Budget {{budgets}}“, en „Budget {{budgets}}“; `projects.v2.paidBy_other` = de „Budgets {{budgets}}“, en „Budgets {{budgets}}“ (mit `count`).
- `useTileModel` liefert zusätzlich `budgetPaths: string[]` (je Budget `budgetPathText(a.budget_path, a.budget_name || a.budget_id)`, gleiche Reihenfolge und Eindeutigkeit wie `budgets`).

- [ ] **Step 1: Failing tests** in `tile-facts.render.test.jsx`: (a) Kachel eines Projekts mit `reason: 'LLM-Teil von „X“'` zeigt den Text nicht; das Seitenpanel (Details) zeigt ihn. (b) Gemessener Balken mit used 3 und limit 300000000 zeigt „3 von 300 Mio.“ (kein „ / “). (c) Faktenzeile mit einer Zuteilung `budget_name: 'ZWR'` zeigt „Budget ZWR“; mit zwei Budgets „Budgets A + B“. (d) Hover/Fokus auf dem Budgettext zeigt den Pfad aus `budget_path` (z. B. „DHBW › ZWR“ — genaues Trennzeichen aus `budgetPathText`).
- [ ] **Step 2:** `npx vitest run web/projects/tile-facts.render.test.jsx` → FAIL.
- [ ] **Step 3: Implement.** Grund aus Kachel und Zeile entfernen (Panel behält `model.description`); `TileBar` nutzt `t('projects.v2.usedOf', { used, limit })`; `MetaLine` und Listenspalte zeigen `t('projects.v2.paidBy', { count, budgets: budgets.join(' + ') })` (Liste: nur Namen wie bisher, aber Tooltip) in einem Mantine `Tooltip` mit `budgetPaths.join('\n')` (multiline). Kommentare anpassen (Kachelbeschreibung oben in der Datei erwähnt „the purpose in two lines“).
- [ ] **Step 4:** `npm run check` → grün.
- [ ] **Step 5: Commit** „Projektkachel: Antragsgrund nur noch im Seitenpanel, Verbrauch als ‚x von y‘, Budget benannt mit Pfad im Tooltip; Tests“.

### Task 2: LLM-Seite — ein Knopf, Kasten nur ohne Projekte

**Files:**
- Modify: `web/projects/component-new-project-button.jsx` (optionaler Prop `choices`)
- Modify: `web/projects/component-llm-auto-project.jsx` (Hook für den Menü-Eintrag, `useLlmNoticeOffersCreate` ggf. ersetzen)
- Modify: `web/projects/view-my-projects.jsx` (~Zeilen 47, 196–225)
- Modify: `web/i18n/de/projects.json`, `web/i18n/en/projects.json` (unter `projects.llmAutoProject`)
- Test: `web/projects/view-service-pages.render.test.jsx` oder neue `web/projects/llm-new-project.render.test.jsx` (Muster für die API-Attrappe: `globalThis.__testApi` in `consumption.render.test.jsx`)

**Interfaces:**
- `NewProjectButton({ ..., choices = null })`: `choices` ist `[{ id, label, hint, onClick, loading? }]`. Gesetzt und nicht leer → Menü (Button mit ChevronDown) mit genau diesen Einträgen (Titel fett, Hinweis gedimmt wie bei den Arten). Ohne `choices` unverändert.
- i18n neu: `projects.llmAutoProject.choiceMine` = de „Nur für mich“, en „Just for me“; `choiceMineDeclined` = de „Nur für mich (wieder einschalten)“, en „Just for me (switch back on)“; `choiceMineHint` = de „Sofort da, ohne Antrag“, en „Ready at once, without a request“; `choiceGroup` = de „Für eine Gruppe“, en „For a group“; `choiceGroupHint` = de „Etwa für einen Kurs oder ein Team, mit Mitgliedern“, en „For a course or a team, with members“.

- [ ] **Step 1: Failing tests:** (a) LLM-Seite mit einem LLM-Projekt und `getLlmAutoProject → { offer: true, declined: false }`: kein Text „Mit einem persönlichen LLM-Projekt …“; Klick auf „Neues LLM-Projekt“ zeigt „Nur für mich“ und „Für eine Gruppe“; „Nur für mich“ ruft `createLlmAutoProject` und zeigt danach die Meldung „Das persönliche LLM-Projekt „…“ wurde angelegt.“; „Für eine Gruppe“ öffnet den Dialog für ein neues LLM-Projekt. (b) declined + offer: Eintrag „Nur für mich (wieder einschalten)“ ruft erst `resetLlmDeclined`, dann `createLlmAutoProject`. (c) LLM-Seite ohne Projekte mit Angebot: Kasten sichtbar, Knopf öffnet kein Menü (Klick öffnet direkt den Dialog). (d) Cloud-Seite: kein „Nur für mich“.
- [ ] **Step 2:** Tests laufen lassen → FAIL.
- [ ] **Step 3: Implement.** In `view-my-projects.jsx` eine Abfrage des Zustands (`useLlmAutoProject({ enabled: area === 'llm' })`, eine Abfrage dank TanStack Query); `hasProjects = shown.length > 0`; Kasten nur `area === 'llm' && !hasProjects`; mit Projekten und `offer && !project` `choices` an `NewProjectButton` übergeben; die Antwort von `create` (`answer`, `error`) über der Liste anzeigen — dafür `CreateAnswer` exportieren. Knopf-Variante: `default`, solange der Kasten mit Angebot sichtbar ist, sonst `filled`. Veraltete Kommentare anpassen.
- [ ] **Step 4:** `npm run check` → grün.
- [ ] **Step 5: Commit** „LLM-Seite: ein Knopf zum Anlegen (nur für mich oder für eine Gruppe), Kasten zum persönlichen LLM-Projekt nur noch ohne Projekte; Tests“.
