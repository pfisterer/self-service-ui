# Nur neue Oberfläche, Tab Ressourcen, klarere Projektseiten — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The portal has only the new layout: no gate `ui-v2`, no classic menu or views, no redirects of old addresses; Cloud, Workspaces and LLM each have the tabs Projekte · Ressourcen; the service project pages are easier to read.

**Architecture:** React + Mantine + wouter (nested routes, `~/` absolute), TanStack Query, i18next (`web/i18n/{de,en}/*.json`), Vitest. Navigation is data in `web/nav-v2.js` (`navSectionsV2`), consumed by `useNav()` in `web/nav.jsx`; routes in `web/index.jsx`; project lists in `web/projects/view-my-projects.jsx` (`MyProjectsView`), offers in `web/projects/view-offers.jsx`.

**Tech Stack:** React 19, Mantine, wouter, Vitest; `npm run check` = lint + tests.

**Spec:** `docs/superpowers/specs/2026-12-15-nur-neue-oberflaeche-design.md`

## Global Constraints

- German UI texts neutral, without „du“; every new i18n key in `de` and `en`.
- No hard line breaks in comments or strings; a comment paragraph is one line. Comments explain why, in the style of the surrounding code.
- Commit messages in German, no `Co-Authored-By` trailer.
- Must keep working: `/projects?project=<id>`, `/projects?budget=<id>`, `/projects?node=<id>` (links in notification mails, `ProjectLink`), `/projects/start?for=<area>`.
- Removed without replacement: `legacyRedirect`, `MOVED`, `LATEX` (nav-v2.js), top-level routes `/budgets` and `/groups` in index.jsx, `UI_V2`, `useUiV2`, `uiV2` in the cloud status.
- New tab: label de „Ressourcen“, en „Resources“, href `/cloud/resources`, `/workspaces/resources`, `/llm/resources`, directly after „Projekte“.
- Service list heading: de „Projekte“, en „Projects“; the hint `projects.v2.headingHint` is no longer shown.
- LLM notice text de: „Mit einem persönlichen LLM-Projekt lassen sich die Sprachmodelle im Chat, in Overleaf und über eigene API-Schlüssel nutzen. Es ist sofort da, ohne Antrag.“ en: „A personal LLM project lets you use the language models in the chat, in Overleaf and with your own API keys. It is ready at once, without a request.“
- Rates are catalogue entries with `isRate` (util-project.jsx; `kind: 'rate'`).
- `npm run check` green after every task.

## Review Focus

1. A notification-mail link `/projects?project=<id>` right after page load still opens the project's side panel on its service page (no waiting on a gate any more, no bounce to `/`).
2. A person with only an offer for Workspaces or LLM (no project yet) sees the section with Projekte and Ressourcen, and the Ressourcen tab offers the way to a first project.
3. A reload on `/admin/...` or `/latex/access` shows the page directly, not „nicht gefunden“, now that nothing waits for the gate.
4. A project with LLM and Workspaces resources keeps its kind line on both service pages; a pure LLM project loses it on the LLM page and keeps it on the start page.
5. A project that has only rate limits granted (no token pool) still shows a sensible tile (no empty bar area that looks broken).

---

### Task 1: Remove the gate, the classic menu, the redirects and the classic routes

**Files:**
- Modify: `web/nav.jsx` (classic menu array goes; `useNav` always uses `navSectionsV2`), `web/nav-v2.js` (drop `legacyRedirect`, `MOVED`, `LATEX`; comments say "the navigation", not "of the new layout"), `web/nav-v2.test.js`
- Modify: `web/index.jsx` (no `legacyRedirect`; drop `/budgets` and `/groups` top-level routes and the `!ready` waits that existed only for the gate; `/latex` and `/admin` unconditional), `web/projects/cloud-status.jsx` (no `uiV2`), `web/projects/feature-gates.js` (no `UI_V2`, `featureOn` only if still used), `web/projects/use-features.js` (no `useUiV2`), `web/projects/projects.jsx` (`ProjectsStart` without the classic branch; `AreaProjects`, `CloudSection` without the gate wait), `web/home/home.jsx` (always the project list for people with projects; no gate wait), `web/projects/view-project-link.jsx` (`all: true`)
- Modify: tests that set or assert `uiV2`/`ui-v2`, `screenshots/fixtures.mjs` (no `features: { 'ui-v2': true }`), `README.md` (Feature gates: `ui-v2` gone; the new layout is the only one; file list line for nav-v2.js)

**Interfaces:**
- Produces: `useCloudStatus()` returns `{ isRoot, pending, hasBudgets, canRequestBudgets, offered, ready, refresh }` (no `uiV2`). Views still take a `v2` prop after this task; Task 2 removes it.

- [ ] Step 1: Adjust `web/nav-v2.test.js`: delete the `legacyRedirect` tests. Add a test that `nav-v2.js` no longer exports `legacyRedirect` (`expect(mod.legacyRedirect).toBeUndefined()`).
- [ ] Step 2: Make the code changes above; every caller that passed `v2={uiV2}` passes `v2` (true) for now.
- [ ] Step 3: Add `web/projects/projects-link-no-gate.render.test.jsx`: rendering the app routes at `/projects?project=<id>` with a config WITHOUT `features` resolves to the project's service page with the panel open (Review Focus 1); rendering `/admin/budgets` with a pending status shows no „nicht gefunden“ (Review Focus 3). Base it on the existing `web/projects/projects-gate-panel.render.test.jsx` and replace that file if it only tested the gate.
- [ ] Step 4: `npm run check` green. `grep -rn "uiV2\|ui-v2\|UI_V2\|legacyRedirect" web screenshots README.md` returns nothing.
- [ ] Step 5: Commit „Klassisches Layout und Gate ui-v2 entfernt: ein Menü, keine Weiterleitungen alter Adressen, keine Hauptrouten /budgets und /groups; Tests“.

### Task 2: Remove the `v2` props and the classic branches of the views

**Files:**
- Modify: `web/projects/view-my-projects.jsx`, `view-my-budgets.jsx`, `component-budget-projects.jsx`, `component-budget-sections.jsx`, `project-tile.jsx`, `card-budget.jsx`, `view-offers.jsx`, `component-project-resources.jsx`, `util-tile.js` (comments), `llm-auto-project-link.js` (comment), `web/header.jsx` (comment), `web/admin-routes.jsx` (comment)
- Delete: components and i18n keys used only by the classic branches (e.g. `BudgetOffers`, `NodeInspectModal` if nothing else uses it, `projects.kind.heading_*` and `projects.kind.*Hint` if unused). Check each with grep before deleting.
- Modify: their tests.

**Interfaces:**
- Consumes: Task 1.
- Produces: no component takes a `v2` prop; `MyProjectsView({ area })`, `BudgetCard({ node, resources, onOpen, onAction, manageable, link })`.

- [ ] Step 1: Remove every `v2` prop and every `!v2` branch; the `v2` branch becomes the only code. Delete then-unused components, helpers, i18n keys (de and en) and their tests.
- [ ] Step 2: `npm run check` green; `grep -rnw "v2" web --include=*.jsx --include=*.js | grep -v "nav-v2\|i18n\|projects.v2\|nav.v2"` shows no prop or branch left (i18n key paths like `projects.v2.*` may stay).
- [ ] Step 3: Commit „Projektansichten: nur noch die neue Ansicht, v2-Schalter und klassische Zweige entfernt; ungenutzte Komponenten und Texte gelöscht“.

### Task 3: Tab „Ressourcen“ for Cloud, Workspaces and LLM

**Files:**
- Modify: `web/nav-v2.js` (`navSectionsV2`: item `{ label: t('nav.resources'), href: '/<id>/resources' }` right after Projekte in cloud, workspaces and llm, also for `offer`; only where `cloudProjects` is on, like Projekte), `web/nav-v2.test.js`
- Create: `web/projects/view-area-offers.jsx` exporting `AreaOffersView({ area })`: the one `AreaOfferCard` of that area with the new-project dialog, built from what `OffersView` already does (extract the shared data loading into a hook in `view-offers.jsx`, e.g. `useOffersData()`, so both use it)
- Modify: `web/projects/projects.jsx` (`CloudSection`: route `/resources`), `web/gpu/gpu-routes.jsx` and `web/llm/llm-routes.jsx` (route `/resources`, reachable for members and offer-only viewers alike), `web/projects/view-my-projects.jsx` (remove the `toOffers` link and its i18n key)
- Modify: `web/i18n/{de,en}/common.json` or wherever `nav.*` lives: `nav.resources` = „Ressourcen“ / „Resources“
- Test: `web/projects/view-area-offers.render.test.jsx`, `web/nav-v2.test.js`

**Interfaces:**
- Consumes: Task 2 (`OffersView` without `v2`).
- Produces: `AreaOffersView({ area: 'cloud'|'workspaces'|'llm' })`.

- [ ] Step 1: Tests: `navSectionsV2` gives cloud items hrefs `['/cloud/projects', '/cloud/resources']`; workspaces as member `['/workspaces/projects', '/workspaces/resources', '/workspaces/servers', '/workspaces/jobs', '/workspaces/usage']`; workspaces as `offer` `['/workspaces/projects', '/workspaces/resources']`; same pattern for llm. Render test: `AreaOffersView area="llm"` shows exactly one offer card (the LLM one) and its action opens the new-project dialog with kind llm (Review Focus 2).
- [ ] Step 2: Implement; run the tests; `npm run check` green.
- [ ] Step 3: Commit „Cloud, Workspaces und LLM: Tab Ressourcen mit der Karte Meine Ressourcen des Dienstes; Link auf die Startseite entfällt; Test“.

### Task 4: Clearer service project pages

**Files:**
- Modify: `web/projects/view-my-projects.jsx` (heading: service pages `projects.v2.heading_service` = „Projekte“/„Projects“, start page keeps `heading_all`; no `headingHint`; on area `llm` no `QuickStartButton`; when the personal-project notice is shown, `NewProjectButton` gets `variant="default"`), `web/projects/component-llm-auto-project.jsx` (expose whether the notice offers creation, e.g. `useLlmAutoProject().state?.offer`, so the page can decide; button of the notice `variant="filled"`), `web/projects/project-tile.jsx` (kind line hidden when the page area is a single service and the tile's kinds are exactly that service; same for the list row), `web/i18n/{de,en}/projects.json` (`llmAutoProject.offerText` new text per Global Constraints; `heading_service`; drop the now-unused `heading_cloud|workspaces|llm` of `projects.v2` and `headingHint` if unused)
- Test: `web/projects/view-my-projects.*.test.jsx` (existing or new)

- [ ] Step 1: Tests: LLM page with a notice offering creation shows no „Schnellstart“, the notice button is filled and „Neues LLM-Projekt“ is not filled; Workspaces page still shows „Schnellstart“; service heading reads „Projekte“; a pure LLM project on `/llm/projects` has no „Sprachmodell“ kind line, a project with LLM and Workspaces keeps it, the start page keeps it (Review Focus 4).
- [ ] Step 2: Implement; `npm run check` green.
- [ ] Step 3: Commit „Projektseiten der Dienste: Überschrift Projekte, LLM ohne Schnellstart mit dem persönlichen Projekt als Hauptaktion und verständlicherem Hinweis, Art nur bei Projekten mehrerer Dienste; Test“.

### Task 5: Rates only in the details, numbers with thousands separators

**Files:**
- Modify: `web/projects/util-tile.js` (`tileBars` and `listBars` skip `isRate` resources), the function that formats resource amounts for display (find it: the one producing „5000000 Tokens/min“, likely in `util-project.jsx` or `component-project-resources.jsx`) so integers ≥ 1000 use `Intl.NumberFormat(i18n.resolvedLanguage)` grouping, `web/projects/project-tile.jsx` (if it lists rates outside `tileBars`)
- Test: `web/projects/util-tile.test.js`, the formatter's test

- [ ] Step 1: Tests: `tileBars` with `llm-mtokens`, `llm-rpm` (`kind: 'rate'`), `llm-tpm` (`kind: 'rate'`) returns only `llm-mtokens`; `listBars` likewise; a project with only rates granted renders a tile without bars and without empty space for them (Review Focus 5); formatting 5000000 with unit Tokens/min gives „5.000.000 Tokens/min“ in de and „5,000,000 Tokens/min“ in en; the side panel still lists the rates.
- [ ] Step 2: Implement; `npm run check` green.
- [ ] Step 3: Commit „Projektkachel und Liste: Grenzen pro Minute nur noch in den Details, Mengen mit Tausenderpunkt; Test“.

### Task 6: Screenshots

**Files:**
- Modify: `screenshots/shots.mjs` if a shot's path or click no longer exists; `screenshots/fixtures.mjs` if a view asks for data it did not before (`unanswered:` in the output)

- [ ] Step 1: `make screenshots OUT=$PWD/tmp/shots` runs without `unanswered`; look at `cloud-projekte.png`, `workspace-projekte.png`, `llm-schluessel.png`: tab row Projekte · Ressourcen visible, heading „Projekte“.
- [ ] Step 2: `npm run check` green; commit „Bildschirmfotos: Beispieldaten für Tab Ressourcen und Projektseiten“ only if files changed.
