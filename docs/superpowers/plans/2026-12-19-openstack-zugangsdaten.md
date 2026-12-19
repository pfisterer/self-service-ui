# OpenStack-Zugangsdaten (Robot-Zwillinge, clouds.yaml) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Personen bekommen im Portal Application Credentials für ihre Cloud-Projekte als clouds.yaml, ausgestellt über einen Robot-Zwilling je Person, der in Keystone genau ihre Rechte spiegelt.

**Architecture:** Tasks 1–5 in os-mgt-api (Go, `/Users/dp/Desktop/k8s/pdns-bwcloud/openstack-management-api`, Worktree `.worktrees/openstack-zugangsdaten`, Branch `openstack-zugangsdaten`), Task 6 in self-service-ui (React, gleicher Worktree- und Branch-Name), Task 7 Abnahme am HA-Testcluster. Keystone-Zugriffe im client-Paket über gophercloud v1.14.1 (`identity/v3/users`, `groups`, `roles`, `applicationcredentials`); Reconciler und REST sprechen sie über schmale Interfaces mit Fakes an, wie bei den S3-Schlüsseln. Die Orchestrierung (Zwilling sicherstellen, spiegeln, anmelden, ausstellen, Rückbau) liegt in einem eigenen Paket `internal/provider/openstack/credentials`.

**Tech Stack:** Go 1.26, gin, gophercloud v1.14.1, swag; React 18, Mantine, TanStack Query, i18next, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-19-opentofu-zugang-design.md` (in self-service-ui)

## Global Constraints

- os-mgt-api: `make test` (= `go test ./...`) grün; `gofmt`/`go vet` sauber; neue Einstellungen über `envconf`, in die Allowlist von `startupConfig` (Secrets nur als gesetzt/nicht gesetzt) und als env in `helm-chart/templates/deployment.yaml` mit Werten in `helm-chart/values.yaml` und `values.schema.json`.
- self-service-ui: `npm run check` grün; Texte deutsch neutral ohne „du“, jede Zeichenkette in de und en.
- Kommentare im Stil der Repos: ein Absatz je Kommentar, keine harten Zeilenumbrüche.
- Nie ein Secret oder Zwillingspasswort loggen, in die Historie schreiben oder außer in der POST-Antwort zurückgeben.
- Ohne `OPENSTACK_TWINS_ENABLED=true` ändert sich nichts: keine Zwillinge, keine Routen außer 404, `/v1/config` ohne `openstackCredentials`.
- Zwillinge bekommen nie andere Rollen als `member` und `reader`, nie Rollen auf Projekten ohne Managed-Tag, nie `unrestricted`-Credentials.
- Commit-Nachrichten englisch, ohne Co-Authored-By.

## Review Focus

- Person verliert die Mitgliedschaft (direkt oder über die Gruppe) oder wird auf `reader` gestuft: im selben Reconciler-Durchlauf verliert der Zwilling dieselbe Rolle; seine Credential für das Projekt meldet sich danach nicht mehr an (Task 3 Test, Task 7 am Testcluster).
- Mitgliedersynchronisation läuft mit vorhandenen Zwillingen: kein Entfernen und Wiederhinzufügen der Zwillinge in Gruppen oder Projekten bei jedem Durchlauf (Task 3 Test „stabil über zwei Durchläufe“).
- Person mit Admin-Rolle auf einem nicht verwalteten Projekt (z. B. `wi_pfisterer`): der Zwilling bekommt dort nichts (Task 1 Test).
- Zwei gleichzeitige erste Anforderungen derselben Person: genau ein Zwilling, beide Anforderungen erfolgreich (Keystone 409 beim Anlegen → erneut suchen; Task 1 Test).
- Mehrere Projekte in einer Anforderung, eines schlägt fehl: keine halbe clouds.yaml, die schon angelegten Credentials werden gelöscht (Task 4 Test).

---

### Task 1: Zwillinge im Keystone-Client

**Files:** neu `internal/provider/openstack/client/twins.go`, `internal/provider/openstack/client/twins_test.go`; `client/users.go` (`resolveUserEmail` gibt für Zwillinge `""` zurück; `CollectOrphanedManagedUsers` unverändert, nur Test), Tests in `client/members_test.go` bzw. dem vorhandenen Test zu `syncProjectMembers` und `ListProjectMemberInfo`.

**Interfaces:** Produces:
- `type Twin struct { UserID, Email string }`
- `const TwinNameSuffix = ":robot"`, `const TwinDescription = "Robot-Zwilling für OpenStack-Zugangsdaten aus dem Self-Service; Rechte gespiegelt, nicht von Hand ändern."`
- `func TwinName(email string) string` → `lower(trim(email)) + TwinNameSuffix`
- `func TwinPassword(key []byte, email string) string` → hex HMAC-SHA256 von `"twin:" + lower(trim(email))`
- `func (c *OpenStackClient) ListTwins() (map[string]Twin, error)` (Schlüssel: Email in Kleinbuchstaben aus `extra.twin_of`; aus `ListUsers` die User mit `IsTwin`)
- `func (c *OpenStackClient) EnsureTwin(person *users.User, email, password string) (Twin, error)` (legt den Zwilling in `person.DomainID` an; Twin bekommt zusätzlich das Feld `DomainID string`)
- `func (c *OpenStackClient) SetTwinPassword(userID, password string) error`
- `func (c *OpenStackClient) MirrorTwin(personUserID string, twin Twin) (MirrorResult, error)`; `type MirrorResult struct { GroupsAdded, GroupsRemoved, RolesAdded, RolesRemoved int }`
- `func (c *OpenStackClient) DeleteTwin(twin Twin) error`
- `func IsTwin(u *users.User) bool` (Name endet auf `TwinNameSuffix` und `extra.twin_of` ist gesetzt)

- [ ] Failing tests (gophercloud gegen `httptest`, Muster `ec2credentials_test.go`): `TwinName(" Dennis.P@DHBW.de ")` = `dennis.p@dhbw.de:robot`; sortiert man `dennis.p@dhbw.de`, `dennis.p2@dhbw.de`, `dennis.p@dhbw.de:robot`, `dennis.pa@dhbw.de`, steht der Zwilling direkt hinter `dennis.p@dhbw.de`; `IsTwin` falsch für einen User `x:robot` ohne `extra.twin_of` und für `x@y` mit `extra.twin_of`; `TwinPassword` deterministisch, 64 Zeichen, anderer Schlüssel → anderes Passwort; `EnsureTwin` legt an mit `domain_id` = Domain der Person, `description == TwinDescription`, `extra.twin_of`, den drei `options` auf `true`, `enabled: true`; vorhandener Zwilling → kein POST; 409 beim POST → erneut suchen und den gefundenen zurückgeben; `MirrorTwin`: Person in `managed-a` und `other-x`, Zwilling in `managed-b` → Zwilling kommt in `managed-a`, verlässt `managed-b`, `other-x` bleibt unberührt; Person hat direkt `member` auf verwaltetem Projekt P und `admin` auf unverwaltetem Projekt Q → Zwilling bekommt `member` auf P, nichts auf Q; Person auf P von `member` auf `reader` → Zwilling `member` weg, `reader` dazu; `resolveUserEmail` eines Zwillings ist `""`; `syncProjectMembers` mit einem Zwilling als direktem Mitglied, der nicht in `desired` steht → nicht entfernt; `ListProjectMemberInfo` listet den Zwilling nicht; `CollectOrphanedManagedUsers` liefert keinen Zwilling.
- [ ] Implementieren. Verwaltet heißt: Projekt trägt `managedProjectTag` (Tags je Projekt einmal pro Aufruf lesen und merken); Gruppe verwaltet heißt `isManagedGroup` bzw. der Gruppenpräfix aus der Config. `make test`, Commit „Keystone twins: create, find, password, mirror managed groups and member/reader roles; member sync leaves twins alone; tests“.

### Task 2: Application Credentials des Zwillings

**Files:** neu `internal/provider/openstack/client/appcredentials.go`, `appcredentials_test.go`.

**Interfaces:** Consumes `Twin` aus Task 1. Produces:
- `type AppCredential struct { ID, Name, Description, ProjectID, Secret string; ExpiresAt *time.Time; Roles []string }` (Secret nur nach dem Anlegen gefüllt)
- `var ErrTwinAuth = errors.New("twin authentication failed")` (Keystone 401 bei der Anmeldung)
- `type TwinSession interface { CreateAppCredential(name, description string, expiresAt *time.Time) (AppCredential, error) }`
- `func (c *OpenStackClient) OpenTwinSession(twin Twin, password, projectID string) (TwinSession, error)` (Passwort-Anmeldung des Zwillings, Scope Projekt, gleicher Transport/TLS wie der Admin-Client)
- `func (c *OpenStackClient) ListAppCredentials(userID string) ([]AppCredential, error)` und `func (c *OpenStackClient) DeleteAppCredential(userID, id string) error` mit dem Admin-Client; 404 erkennt das vorhandene `IsNotFound`.

- [ ] Failing tests: Anmeldung schickt Benutzername `<email>:robot`, `domain.id` aus `Twin.DomainID` und Scope Projekt; 401 → `errors.Is(err, ErrTwinAuth)`; `CreateAppCredential` schickt `unrestricted: false`, keine `roles` (Keystone nimmt die des Tokens), `expires_at` nur wenn gesetzt; Antwort mit Secret wird abgebildet; `ListAppCredentials` bildet `project_id`, `expires_at`, Rollennamen ab und nie ein Secret.
- [ ] Implementieren, `make test`, Commit „Keystone: twin password session, create/list/delete application credentials; tests“.

### Task 3: Reconciler spiegelt die Zwillinge

**Files:** `internal/provider/openstack/reconciler/{reconciler.go,members.go}`, neu `reconciler/twins.go`, `reconciler/twins_test.go`; `internal/app.go` (`SetTwinConfig` beim Aufbau des Clients).

**Interfaces:** Consumes Task 1. `reconciler.Config` bekommt `Twins bool`. Neues schmales Interface in `twins.go`: `type twinClient interface { ListTwins() (map[string]osclient.Twin, error); FindUserByName(string) (*users.User, error); MirrorTwin(string, osclient.Twin) (osclient.MirrorResult, error); DeleteTwin(osclient.Twin) error }`. `Counters` bekommt `TwinsMirrored int \`json:"twins_mirrored"\`` und `TwinsDeleted int \`json:"twins_deleted"\``.

- [ ] Failing tests mit Fake-`twinClient`: Phase „Zwillinge“ läuft nach Phase 4 (Mitglieder und Gruppen sind synchron) und ruft `MirrorTwin(personID, twin)` je Zwilling; Person nicht mehr in Keystone → `DeleteTwin`, `TwinsDeleted == 1`; Fehler bei einem Zwilling → geloggt, die anderen laufen weiter; `Twins == false` oder Dry Run → kein Aufruf; `syncGroupMembers` entfernt einen Zwilling, der in der Gruppe ist, nicht (die Twin-IDs der Runde stehen in `r.twinIDs`); zwei Durchläufe hintereinander ohne Änderung → zweites `MirrorTwin` meldet nur Nullen (stabil).
- [ ] Implementieren (Person per `FindUserByName(email)`; die Liste der Zwillinge einmal je Durchlauf am Anfang laden, damit `syncGroupMembers` sie kennt), `make test`, Commit „Reconciler: mirror twins after member and group sync, delete twins of vanished persons; group sync leaves twins alone; tests“.

### Task 4: Dienst „OpenStack-Zugangsdaten“ und clouds.yaml

**Files:** neu `internal/provider/openstack/credentials/{service.go,clouds_yaml.go,service_test.go,clouds_yaml_test.go}`.

**Interfaces:** Consumes Tasks 1 und 2. Produces:
- `type Keystone interface { EnsureTwin(person *users.User, email, password string) (osclient.Twin, error); SetTwinPassword(userID, password string) error; FindUserByName(name string) (*users.User, error); MirrorTwin(string, osclient.Twin) (osclient.MirrorResult, error); OpenTwinSession(osclient.Twin, string, string) (osclient.TwinSession, error); ListTwins() (map[string]osclient.Twin, error); ListAppCredentials(userID string) ([]osclient.AppCredential, error); DeleteAppCredential(userID, id string) error }`
- `type Project struct { NodeID, Name, KeystoneProjectID string }`
- `type Issued struct { Project Project; Credential osclient.AppCredential; CloudName string }`
- `type Service struct { KS Keystone; PasswordKey []byte; AuthURL, Region string; MaxTTL time.Duration }` (MaxTTL 0 = unbefristet erlaubt)
- `func (s *Service) Issue(email string, projects []Project, name string, ttl *time.Duration) ([]Issued, string, error)` (zweiter Rückgabewert: die clouds.yaml)
- `func (s *Service) List(email string) ([]osclient.AppCredential, error)` (leer, wenn es keinen Zwilling gibt; legt keinen an)
- `func (s *Service) Delete(email, id string) error` (`ErrNotFound`, wenn die ID nicht dem Zwilling der Person gehört)
- `var ErrTTL = errors.New(...)` für Laufzeit fehlt bei MaxTTL > 0, ≤ 0 oder > MaxTTL; `var ErrNotFound`
- `func CloudsYAML(authURL, region string, issued []Issued) (string, error)` und `func CloudName(projectName string, taken map[string]bool) string`

- [ ] Failing tests mit Fake-Keystone: `Issue` sucht die Person per `FindUserByName(email)` (nicht gefunden → Fehler „Konto in OpenStack noch nicht eingerichtet“, nichts angelegt) und legt den Zwilling in ihrer Domain an (Passwort = `TwinPassword(key, email)`), spiegelt ihn einmal vor dem Ausstellen, öffnet je Projekt eine Sitzung und legt je Projekt eine Credential an; Keystone-Name `<name> #` + 6 Hex-Zeichen, Beschreibung `Self-Service: <name> (<email>, Projekt <node id>)`; `ErrTwinAuth` beim ersten Versuch → `SetTwinPassword` und genau ein zweiter Versuch; zweites von drei Projekten schlägt fehl → die erste Credential wird gelöscht, Fehler zurück, keine YAML; ttl nil bei MaxTTL 0 → `ExpiresAt == nil`; ttl nil bei MaxTTL 720h → `ErrTTL`; ttl 800h → `ErrTTL`; `Delete` einer fremden ID → `ErrNotFound`, nichts gelöscht; `CloudName("CAS - Big Data WS26-27", {})` = `cas-big-data-ws26-27`, gleicher Name zweimal → `-2`; `CloudsYAML` ergibt gültiges YAML (mit `gopkg.in/yaml.v3` zurücklesen) mit `auth_type: v3applicationcredential`, `auth.auth_url`, `auth.application_credential_id`, `auth.application_credential_secret`, `region_name`, `interface: public`, `identity_api_version: 3`.
- [ ] Implementieren, `make test`, Commit „OpenStack credentials service: twin lifecycle, issue with rollback, list, delete, clouds.yaml; tests“.

### Task 5: REST, Berechtigung, Historie, Config, Helm

**Files:** neu `internal/webserver/api_openstack_credentials.go` (+ Test), neu `internal/core/tree/op_openstack_credentials.go` (+ Test), `internal/core/model` (neue Funktion neben `S3KeyHolder`, + Test), `internal/webserver/webserver.go` (Routen, `ConfigResponse.OpenStackCredentials`), `internal/config.go`, `internal/app.go`, `helm-chart/templates/deployment.yaml`, `helm-chart/values.yaml`, `helm-chart/values.schema.json`, MCP-Paritätstest (Ausnahme „Secret einmalig, nur im Portal und per API-Token“).

**Interfaces:** Consumes Task 4. Config: `OPENSTACK_TWINS_ENABLED` (bool, Standard false), `OPENSTACK_TWIN_PASSWORD_KEY` (Secret, mindestens 32 Bytes), `OPENSTACK_CREDENTIAL_MAX_TTL_HOURS` (Standard 0); eingeschaltet ohne oder mit zu kurzem Schlüssel → Startfehler. Helm: `openstackManagementApi.twins.{enabled,passwordKey}` (Schlüssel im Secret), `openstackManagementApi.credentials.maxTtlHours`.
- `model.CloudAccessHolder(n Node, email string, inGroup func(string) (bool, bool)) (bool, string)`: wie `S3KeyHolder`, aber auch Rolle `reader`; zweiter Wert die Rolle.
- `tree.Service.OpenStackCredentialScope(id, provider, userEmail string, userTokens common.TokenList) (tree.OpenStackCredentialProject, error)` mit `type OpenStackCredentialProject struct { ID, Name, KeystoneProjectID, Role string }` (eigener Typ in tree, kein Import von `credentials`; der Handler bildet auf `credentials.Project` ab): Berechtigung wie oben, nicht aktiv / ohne Keystone-Projekt → `ErrConflict`, sonst `errNoPermission`.
- `tree.Service.RecordOpenStackCredential(id, event, credentialID, name string, actor model.Actor) error`; Events `openstack_credential_created`, `openstack_credential_deleted`, `Reason` = `<id> <name>`.
- Routen: `POST /v1/openstack-credentials` Body `{node_ids: []string (1–20, ohne Doppelte), name: string (1–64, ohne Steuerzeichen), expires_in_hours: *int}` → 201 `{credentials: [{id, name, node_id, project_name, keystone_project_id, expires_at}], clouds_yaml}`; `GET /v1/openstack-credentials` → `[{id, name, node_id (falls zuordenbar), project_name, keystone_project_id, expires_at, roles}]`; `DELETE /v1/openstack-credentials/:id` → 204. `ConfigResponse.OpenStackCredentials *{MaxTTLHours int; AuthURL, Region string}` (`json:"openstackCredentials,omitempty"`, Felder `maxTtlHours`, `authUrl`, `region`; AuthURL und Region aus der OpenStack-Konfiguration).

- [ ] Failing tests (Muster `api_object_storage_test.go`, `testhelpers_test.go`): Besitzende → 201 mit `clouds_yaml`, GET danach ohne Secret; Mitglied mit `reader` → 201; Budget-Verwaltende ohne Mitgliedschaft → 403; Projekt `pending` → 409; ein Projekt von zweien nicht berechtigt → 403, nichts angelegt; lesendes Token POST/DELETE → 403; DELETE fremder ID → 404; `expires_in_hours: 0` → 400; MaxTTL gesetzt und ohne Laufzeit → 400; Historie je Projekt ohne Secret; ohne `OPENSTACK_TWINS_ENABLED` → Routen 404 und kein `openstackCredentials` in `/v1/config`, eingeschaltet mit `authUrl` und `region`; Config-Tests eingeschaltet/ausgeschaltet/halb gesetzt; `startupConfig` zeigt den Schlüssel nur als gesetzt.
- [ ] swag-Annotationen, `make test`, Commit „REST: OpenStack credentials (application credentials of the twin) with clouds.yaml; permission, history, config, Helm; tests“.

### Task 6: Portal — OpenStack-Zugangsdaten auf der Token-Seite (self-service-ui)

**Files:** neu `web/tokens/openstack-credentials.jsx`, `web/tokens/api-openstack-credentials.js` (+ Tests), `web/projects/projects.jsx` (Route `/tokens` zeigt unter `ApiTokens` den neuen Bereich, wenn `config.openstackCredentials`), `web/projects/card-project.jsx` (Knopf „clouds.yaml“ → `/cloud/tokens?project=<id>`), `web/i18n/{de,en}/projects.json` (`osCredentials.*`), Bildschirmfoto-Fixtures `screenshots/fixtures.mjs` und Eintrag in `screenshots/shots.mjs`.

**Interfaces:** Consumes Task 5. Aufrufe über den authentifizierten Fetch des Repos (Muster `web/storage/api-storage.js`), Query-Key `['openstack-credentials']`. Berechtigte Projekte wie in `web/storage/eligible.js`, aber mit `reader`.

- [ ] Failing tests: Bereich nur mit `config.openstackCredentials`; Projektauswahl nur aktive Cloud-Projekte mit Rolle owner/member/reader, `?project=<id>` ist vorgewählt; Laufzeit-Auswahl „unbefristet, 1, 30, 90 Tage“ schickt `null`, 24, 720, 2160, und bei `maxTtlHours > 0` fehlt „unbefristet“ und größere Werte sind aus; Anlegen zeigt die clouds.yaml einmal mit „Herunterladen“ (Dateiname `clouds.yaml`) und „Kopieren“ sowie dem Hinweis „Die Datei enthält Zugangsdaten. Nicht in Git einchecken oder weitergeben.“, Schließen verwirft sie; Liste mit Name, Projekt, Ablauf („unbefristet“), Löschen mit Bestätigung ruft DELETE; Knopf auf der Projektkarte nur bei berechtigten Projekten.
- [ ] Implementieren, `npm run check`, Bilder per `make screenshots` ansehen, Commit „Cloud ▸ API tokens: OpenStack credentials as clouds.yaml per project, button on the project card; tests“.

### Task 7: Abnahme am HA-Testcluster

**Files:** `dhbw-deployment/inventory.yaml` (Staging-Werte `twins`), `dhbw-deployment/private-inventory.yaml` (Schlüssel), neu `dhbw-deployment/docs/openstack-zwillinge.md` (Ablauf und Befunde, Muster `docs/s3-newprod.md`).

- [ ] Staging mit `OPENSTACK_TWINS_ENABLED=true` und Schlüssel ausrollen; in Horizon prüfen, dass `<email>:robot` direkt hinter der Person steht und in der Mitgliederliste des Portals nicht auftaucht.
- [ ] Mit einem Testkonto: clouds.yaml für ein Projekt holen; `openstack --os-cloud <name> server list` klappt; `tofu plan` mit dem OpenStack-Provider und dieser clouds.yaml klappt.
- [ ] Testkonto im Portal aus dem Projekt nehmen; nach dem nächsten Reconciler-Durchlauf scheitert `openstack --os-cloud <name> token issue` (401). Testkonto auf `reader` stufen: nur lesende Aufrufe gehen.
- [ ] Projekt freigeben und löschen: Credential ungültig. Keystone-Version des Testclusters notieren und prüfen, dass Anmeldung und Anlegen auch mit Keystone ≥ 29.1 gehen (falls der Testcluster das schon hat).
- [ ] Doku schreiben, Commit „Docs: OpenStack twins on staging, acceptance results“.
