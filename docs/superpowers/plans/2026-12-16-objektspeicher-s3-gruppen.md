# Objektspeicher (S3): Gruppenmitglieder und Aufräumen — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gruppenmitglieder mit Rolle `member` bekommen S3-Schlüssel; das Portal merkt sich jeden ausgegebenen Schlüssel und der Reconciler löscht in jedem Durchlauf die, deren Person keinen mehr halten darf.

**Architecture:** Tasks 1–2 in os-mgt-api (`/Users/dp/Desktop/k8s/pdns-bwcloud/openstack-management-api`, Worktree `.worktrees/s3-gruppen`, Branch `s3-gruppen` von `main`), Task 3 in self-service-ui (Worktree `.worktrees/s3-gruppen`, Branch `s3-gruppen` von `main`). Die gemerkten Schlüssel liegen an `model.Binding` des OpenStack-Providers (gespeichert mit dem Knoten), die Regel „darf Schlüssel halten“ ist eine reine Funktion im Paket `model`, die REST (mit den Tokens der aufrufenden Person) und Reconciler (mit den Gruppenmitgliedern vom Role-Provider aus diesem Durchlauf) gemeinsam benutzen.

**Tech Stack:** Go 1.26, gin, gophercloud v1.14.1, swag; React 18, Mantine, TanStack Query, i18next, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-16-objektspeicher-s3-design.md` (in self-service-ui), Abschnitt „Nachtrag 16.12.2026: Gruppenmitglieder und Aufräumen“.

## Global Constraints

- os-mgt-api: `make test` (= `go test ./...`) grün; `gofmt`/`go vet` sauber. Neuer Worktree braucht `make generate-swagger-json` und eine Kopie von `internal/generated_docs/embedded.go` und `internal/generated_docs/VERSION` aus dem Haupt-Checkout.
- self-service-ui: `npm run check` grün; Texte deutsch neutral ohne „du“, jede Zeichenkette in de und en.
- Kommentare im Stil der Repos: ein Absatz je Kommentar, keine harten Zeilenumbrüche.
- Nie ein Secret loggen, speichern, in die Historie schreiben oder außer in der POST-Antwort zurückgeben. Die gemerkte Liste enthält Access Key, Keystone-User-ID, E-Mail, Anlagezeit, sonst nichts.
- Die gemerkte Liste erscheint in keiner Antwort der Knoten-API (REST-Knotenansichten, MCP), für niemanden.
- Ist die Gruppenmitgliedschaft unbekannt, wird nichts gelöscht.
- Im Auftrag (X-Act-As) bleibt das Anlegen gesperrt (403 `act_as_forbidden`), wie heute.
- Commit-Nachrichten deutsch, ohne Co-Authored-By.

## Review Focus

- Person ist über zwei Wege drin (direkt `member` und Gruppe, oder zwei Gruppen) und verliert einen: Schlüssel bleibt.
- Role-Provider antwortet für eine Gruppe des Projekts nicht: kein Schlüssel einer Person wird gelöscht, die nur über diese Gruppe halten könnte; Personen, die eindeutig nichts mehr halten (z. B. direkt entfernt, keine Gruppe mit `member`), werden trotzdem aufgeräumt.
- Gruppe mit Rolle `reader` oder Gruppen-Token mit Relation (`group:x#dozent`): `reader` hält nichts; die Relation wird exakt wie in `isAuthorizedUser` verglichen.
- Keystone meldet beim Löschen 404 (Schlüssel schon weg, z. B. von der Person per CLI gelöscht): zählt als gelöscht, Eintrag wird entfernt.
- Der Reconciler schreibt Bindung und Historie auf den aktuellen Stand des Knotens (UpdateNode), nicht auf seine Kopie vom Anfang des Durchlaufs; ein im selben Moment neu angelegter Schlüssel geht nicht verloren.

---

### Task 1: Regel, gemerkte Schlüssel, REST (os-mgt-api)

**Files:** `internal/core/model/binding.go` (oder eine neue Datei `internal/core/model/s3keys.go`), `internal/core/tree/op_object_storage.go`, `internal/core/tree/view_member_privacy.go` bzw. die Stelle(n), an der Knoten für REST/MCP aufbereitet werden, `internal/webserver/api_object_storage.go`, `internal/webserver/webserver.go` (Interface), Tests daneben.

**Interfaces:**
- Produces `model.S3Key{Access, UserID, Email, CreatedAt string}` mit JSON `access`, `user_id`, `email`, `created_at`; `Binding.S3Keys []S3Key` (`json:"s3_keys,omitempty"`).
- Produces `model.S3KeyHolder(n Node, email string, inGroup func(groupToken string) (member, known bool)) (holds, known bool)`: `email` leer → `(false, true)`. Der Status des Projekts zählt hier nicht (das prüfen Aufrufende). Besitzer:in (`OwnerEmail`, ohne Groß/Klein) → `(true, true)`. `AuthorizedUsers` mit `Role == "member"`: `user:<email>` (ohne Groß/Klein) → `(true, true)`; Token mit Präfix `group:` → `inGroup(token)`; `(true, true)` beim ersten Treffer. Kein Treffer: `(false, false)`, wenn mindestens ein `inGroup` unbekannt war, sonst `(false, true)`.
- Changes `Service.ObjectStorageScope(id, provider, userEmail string, userTokens common.TokenList)`: erlaubt, wenn `S3KeyHolder` mit `inGroup` = „Token ist in `common.NewTokenSet(userTokens)`“ (immer known) hält. Fehlerfälle wie heute: nicht berechtigt → 403, berechtigt aber Projekt nicht aktiv oder ohne Keystone-Projekt → 409. `KeyCreated` zuerst aus `Binding.S3Keys`, dann aus der Historie für Schlüssel, die dort fehlen.
- Changes `Service.RecordS3Credential(id, provider, event string, key model.S3Key, actor model.Actor) error`: `created` hängt `key` an `Binding(provider).S3Keys` an (über `EditBinding`), `deleted` entfernt den Eintrag mit `key.Access`; beides in derselben `UpdateNode`-Funktion wie der Historieneintrag (Reason = Access Key, wie heute).
- REST: `s3Scope` übergibt `auth.EffectiveTokens`; `createS3Credential` übergibt `model.S3Key{Access, UserID: s.userID, Email: auth.UserEmail (klein), CreatedAt}`; `deleteS3Credential` übergibt den Access Key. swag-Beschreibungen: „a member through a group“ ist jetzt erlaubt (Gruppe mit Rolle member); reader und Budget-Verwaltende weiter nicht.

- [ ] Failing tests für `S3KeyHolder`: Besitzer:in; direkt `member`; direkt `reader` → nein; Gruppe `member` und `inGroup` true → ja; Gruppe `reader` → nein (ohne `inGroup` zu fragen); nur unbekannte Gruppe → `(false,false)`; unbekannte Gruppe plus direkt `member` → `(true,true)`; E-Mail in anderer Schreibweise.
- [ ] Failing tests im tree: `ObjectStorageScope` erlaubt Gruppenmitglied mit `group:x#dozent` im Token-Set bei `AuthorizedUsers` `group:x#dozent`/member, lehnt `group:x` im Set bei `group:x#dozent` ab; `RecordS3Credential` created/deleted pflegt `S3Keys` und Historie; `KeyCreated` aus der Bindung.
- [ ] Failing test: Knotenansichten (GET Knoten für Besitzer:in, Mitglied, Root-Admin; MCP-Ausgabe) enthalten kein `s3_keys`.
- [ ] REST-Tests anpassen/ergänzen: Gruppenmitglied legt an (201), Eintrag steht an der Bindung; Löschen entfernt ihn.
- [ ] Implementieren, `make test` grün, Commit „Objektspeicher: S3-Schlüssel auch für Gruppenmitglieder mit Rolle member; ausgegebene Schlüssel an der Projektbindung gemerkt (ohne Secret, nicht in Knotenansichten); Tests“.

### Task 2: Aufräumen im Reconciler (os-mgt-api)

**Files:** `internal/provider/openstack/reconciler/members.go` (Gruppenmitglieder des Durchlaufs festhalten), neue Datei `internal/provider/openstack/reconciler/s3keys.go`, `internal/provider/openstack/reconciler/reconciler.go` (Aufruf, `TreeSync`, Zähler), `internal/core/tree/sync_provider.go` (Implementierung der neuen TreeSync-Methode), `internal/provider/openstack/client/ec2credentials.go` (404 erkennbar machen), Tests daneben.

**Interfaces:**
- Consumes `model.S3KeyHolder`, `Binding.S3Keys` aus Task 1.
- `syncGroups` liefert zusätzlich die Mitglieder je Gruppen-Token aus diesem Durchlauf: `map[string]map[string]struct{}` (E-Mails klein); ein Token fehlt in der Map, wenn der Role-Provider für ihn nicht geantwortet hat, die Gruppe nicht aufgelöst wurde oder kein Role-Provider konfiguriert ist (→ unbekannt). Dieselbe Abfrage wie für `syncGroupMembers`, keine zweite.
- Produces `TreeSync.RemoveS3Key(ctx, leafID, access string) error`: entfernt den Eintrag aus `Binding(osclient.Provider).S3Keys` auf dem aktuellen Knoten und schreibt `s3_credential_revoked` (Konstante `tree.EventS3CredentialRevoked`, Reason = Access Key, Actor `model.Actor{Via: model.ChannelReconciler}`); fehlt der Eintrag, nichts schreiben.
- Produces `osclient.IsNotFound(err) bool` oder gleichwertig, damit ein 404 von `DeleteEC2Credential` als „schon weg“ gilt.
- Produces `(r *Reconciler) sweepS3Keys(ctx, leaf model.Node, groupMembers map[string]map[string]struct{}, res *Counters)`: für jeden Eintrag von `leaf.Binding(osclient.Provider).S3Keys`: `S3KeyHolder(leaf, key.Email, inGroup)`; hält oder unbekannt → bleibt; sonst `DeleteEC2Credential(key.UserID, key.Access)` (Erfolg oder 404 → `RemoveS3Key`, Zähler `S3KeysRevoked`; anderer Fehler → Warnung mit Knoten, User-ID und Access Key, Eintrag bleibt). DryRun: nur loggen und zählen.
- Aufrufstellen: in Phase 4 nach `syncGroupAssignments` für jedes aktive Projekt (beide Zweige: neu angelegt und vorhanden); zusätzlich vor Phase 5 für alle Knoten aus `allKnownLeaves` mit `model.IsRetiredStatus(status)` und nicht leerer Liste (dort hält niemand: alle Einträge werden ohne `S3KeyHolder` gelöscht).

- [ ] Failing tests (mit den vorhandenen Fakes des Reconcilers): Person aus Gruppe entfernt → Schlüssel gelöscht, Eintrag weg, Historie `s3_credential_revoked`; Person über zweite Gruppe noch drin → bleibt; Role-Provider-Fehler für die einzige Gruppe → bleibt; direktes Mitglied entfernt, Projekt hat keine Gruppe → gelöscht; Keystone-Löschen schlägt fehl → Eintrag bleibt, nächster Durchlauf löscht; 404 → Eintrag weg; ausgelaufenes Projekt → alle gelöscht; DryRun → nichts gelöscht.
- [ ] Kommentar an `revokeAfterRemoval` und in purge.go anpassen: der sofortige Widerruf bleibt, ein Fehlschlag wird für im Portal angelegte Schlüssel vom Aufräumen nachgeholt.
- [ ] Implementieren, `make test` grün, Commit „Reconciler: S3-Schlüssel in jedem Durchlauf aufräumen, wenn die Person sie nicht mehr halten darf (auch über Gruppen, Fehlschläge werden nachgeholt); Tests“.

### Task 3: Oberfläche (self-service-ui)

**Files:** `web/storage/eligible.js`, `web/storage/eligible.test.js`, die Stelle, die `storageProjects` aufruft (`web/storage/view-storage.jsx`), Texte unter `projects.storage.*` in `web/i18n/{de,en}/*.json` falls dort „direkt“/„Gruppe“ erwähnt wird.

**Interfaces:**
- Changes `storageProjects(items, email, resources, tokens)`: zusätzlich zu heute ein Projekt, in dessen `authorized_users` ein Eintrag mit `role === 'member'` steht, dessen Token (ohne Groß/Klein) in `tokens` vorkommt. `tokens` sind die wirksamen Tokens der angemeldeten Person; die Quelle im UI ist die, die schon heute `effective_tokens` aus `/v1/act-as` liest (`web/providers/act-as.jsx` / `acting-as.js` / `request-session.js`). Ohne Tokens verhält es sich wie heute.

- [ ] Failing tests: Gruppenmitglied mit Rolle member erscheint; Gruppe mit Rolle reader nicht; Token `group:x` bei Eintrag `group:x#dozent` nicht; ohne Tokens wie bisher.
- [ ] Kommentar in `eligible.js` und alle Texte, die Gruppenmitglieder ausschließen, anpassen.
- [ ] Implementieren, `npm run check` grün, Commit „Objektspeicher: Projekte, in denen die Person über eine Gruppe mit Rolle member ist, zur Schlüsselanlage anbieten; Tests“.
