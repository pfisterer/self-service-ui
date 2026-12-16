# Objektspeicher (S3) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** S3-Schlüssel je Person und Cloud-Projekt im Portal, Seite `Cloud ▸ Objektspeicher`, und die Ressource `object-gb` mit RGW-Quota und Messung (abgeschaltet ohne RGW-Admin-Zugang).

**Architecture:** Tasks 1–5 in os-mgt-api (Go, `/Users/dp/Desktop/k8s/pdns-bwcloud/openstack-management-api`, Worktree `.worktrees/objektspeicher`, Branch `objektspeicher`), Task 6 in self-service-ui (React, Worktree `.worktrees/objektspeicher`, Branch `objektspeicher`). Der RGW-Admin-Zugang ist ein Interface mit Fake; die EC2-Credentials laufen über gophercloud v1.14.1 `identity/v3/extensions/ec2credentials`.

**Tech Stack:** Go 1.26, gin, gophercloud v1, aws-sdk-go-v2 signer v4, swag; React 18, Mantine, TanStack Query, i18next, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-16-objektspeicher-s3-design.md` (in self-service-ui)

## Global Constraints

- os-mgt-api: `make test` (= `go test ./...`) grün; `gofmt`/`go vet` sauber; neue Einstellungen über `envconf`, in die Allowlist von `startupConfig` (Secrets nur als gesetzt/nicht gesetzt) und als env in `helm-chart/templates/deployment.yaml` mit Werten in `helm-chart/values.yaml` und `values.schema.json`.
- self-service-ui: `npm run check` grün; Texte deutsch neutral ohne „du“, jede Zeichenkette in de und en.
- Kommentare im Stil der Repos: ein Absatz je Kommentar, keine harten Zeilenumbrüche in neuen Kommentaren.
- Nie ein Secret loggen, in Historie schreiben oder außer in der POST-Antwort zurückgeben.
- Ohne RGW-Admin-Konfiguration ändert sich das Verhalten für bestehende Kataloge nicht; ohne `S3_PUBLIC_ENDPOINT` meldet `/v1/config` keinen Objektspeicher.
- Commit-Nachrichten deutsch, ohne Co-Authored-By.

## Review Focus

- RGW-User existiert noch nicht (`ErrNoSuchUser`): kein Fehler, kein Sync-Fehler, nächster Durchlauf versucht es wieder.
- Limit unbegrenzt (-1) und 0: Quota aus bzw. 0 Bytes; Umrechnung GB → Bytes ohne Überlauf.
- Person mit Rolle `reader`, nur Budget-Verwaltende, oder Projekt `pending`/ohne Keystone-Projekt: 403/409 beim Anlegen, keine Credentials.
- Löschen eines fremden Access Keys oder eines Keys aus einem anderen Projekt: 404, nichts gelöscht.
- Widerruf: entfernte oder auf `reader` gestufte Person verliert ihre Credentials genau dieses Projekts, andere Projekte bleiben.

---

### Task 1: Katalogziel `rgw_quota`

**Files:** `internal/provider/openstack/client/resources.go`, `internal/common/projects.go`, `internal/core/tree/service.go` (`storageIDs`), Nutzungsbücher `internal/core/usage/{books,report}.go` (nur falls sie Accounts-Werte aufzählen), Tests daneben.

**Interfaces:** Produces `ManagedResource.RGWQuota bool` (`json:"rgw_quota,omitempty"`), `common.AccountsObjectStorage = "object_storage"`, `osclient.RGWQuotaResources(defs []ManagedResource) []ManagedResource` (die Mengen-Ressourcen mit `RGWQuota`).

- [ ] Failing tests: `rgw_quota` zusammen mit `os_quota_field` → Validierungsfehler; `rgw_quota` bei bool → Fehler; `os_quota_field: "gigabyte"` (unbekannt) → Fehler (bekannt sind die Schlüssel von `quotaFields` in reconciler/mapper.go — die Liste der erlaubten Namen als exportierte Funktion/Variable im client-Paket, die mapper.go mitbenutzt, damit sie nicht auseinanderlaufen); `Core()` einer `rgw_quota`-Ressource hat `Accounts == AccountsObjectStorage`; `storageIDs()` enthält sie; der Standardkatalog validiert weiter.
- [ ] Implementieren, `make test` grün, Commit „Katalog: Ziel rgw_quota für Objektspeicher, unbekannte os_quota_field beim Start abgelehnt; Tests“.

### Task 2: RGW-Admin-Client und Konfiguration

**Files:** neu `internal/provider/openstack/rgw/{admin.go,fake.go,admin_test.go}`, `internal/config.go`, `helm-chart/templates/deployment.yaml`, `helm-chart/values.yaml`, `helm-chart/values.schema.json`, `go.mod`.

**Interfaces:** Produces `rgw.Admin` interface `{ SetUserQuota(ctx context.Context, uid string, maxBytes int64) error; UserStats(ctx context.Context, uid string) (rgw.Usage, error); UserBuckets(ctx context.Context, uid string) ([]rgw.Bucket, error) }`, `rgw.Usage{Bytes int64; Objects int64}`, `rgw.Bucket{Name string; Bytes int64; Objects int64}`, `rgw.ErrNoSuchUser`, `rgw.New(endpoint, accessKey, secretKey, region string, httpClient *http.Client) rgw.Admin`, `rgw.Fake` (map-basiert, exportiert für Tests anderer Pakete). `maxBytes < 0` = Quota aus (`enabled=false`). Config: `AppConfiguration.RGW{AdminEndpoint, AccessKey, SecretKey, Region, PublicEndpoint}` aus `RGW_ADMIN_ENDPOINT`, `RGW_ADMIN_ACCESS_KEY`, `RGW_ADMIN_SECRET_KEY`, `RGW_REGION` (Standard `DHBW-MA`), `S3_PUBLIC_ENDPOINT`; Admin-Client nur, wenn Endpoint und beide Schlüssel gesetzt; Validierung: nur ein Teil gesetzt → Startfehler.

- [ ] Failing tests mit `httptest.Server`: `SetUserQuota` schickt `PUT /admin/user?quota&uid=X&quota-type=user` mit `max-size`, `enabled=true` und SigV4-Header (`Authorization: AWS4-HMAC-SHA256 …`, Service `s3`); `UserStats` liest `stats.size_actual`/`stats.num_objects` aus `GET /admin/user?uid=X&stats=true`; `UserBuckets` aus `GET /admin/bucket?uid=X&stats=true` (`usage.rgw.main.size_actual`, `num_objects`); 404 mit `NoSuchUser` → `ErrNoSuchUser`; Config-Tests für vollständig/leer/halb gesetzt.
- [ ] Implementieren (Signer `github.com/aws/aws-sdk-go-v2/aws/signer/v4`, Payload-Hash `UNSIGNED-PAYLOAD` oder sha256 des leeren Bodys), `make test`, Commit „RGW-Admin-Client (Quota, Belegung, Buckets) mit SigV4 und Fake; Konfiguration RGW_* und S3_PUBLIC_ENDPOINT; Tests“.

### Task 3: Reconciler setzt Quota und misst Belegung

**Files:** `internal/provider/openstack/reconciler/{reconciler.go,projects.go,mapper.go}` (+ Tests), `internal/app.go` (Client aus Config durchreichen).

**Interfaces:** Consumes Task 1 und 2. `reconciler.Config` bekommt `RGW rgw.Admin` (nil = aus).

- [ ] Failing tests mit `rgw.Fake`: Projekt mit `object-gb` = 5 → `SetUserQuota(uid=<keystone id>, 5·1024³)`; -1 → `maxBytes < 0`; Fake meldet 2,5 GiB → `InUse["object-gb"] == 2.5` (auf 0,01 aufgerundet) in der Observation; `ErrNoSuchUser` → keine Quota, kein InUse-Eintrag, kein Sync-Fehler; anderer Fehler → Sync-Fehler der Ressource `object-gb`; `RGW == nil` oder keine `rgw_quota`-Ressource → kein Aufruf; ein neu angelegtes Projekt bekommt die Quota im selben Durchlauf (bzw. `ErrNoSuchUser` und später).
- [ ] Implementieren, `make test`, Commit „Reconciler: RGW-Quota je Projekt und Belegung des Objektspeichers in der Messung; Tests“.

### Task 4: EC2-Credentials und Widerruf

**Files:** neu `internal/provider/openstack/client/ec2credentials.go` (+ Test), `client/members.go`, `reconciler/purge.go` (Schritt `access`), Tests.

**Interfaces:** Produces auf `*OpenStackClient`: `ListEC2Credentials(userID, projectID string) ([]EC2Credential, error)` (nur `tenant_id == projectID`), `CreateEC2Credential(userID, projectID string) (EC2Credential, error)` (mit Secret), `DeleteEC2Credential(userID, access string) error`, `RevokeEC2Credentials(userID, projectID string) (int, error)`; `EC2Credential{Access, Secret, ProjectID, UserID string}`. Die Methoden hängen an einem kleinen Interface, damit Reconciler-/Webserver-Tests einen Fake nutzen.

- [ ] Failing tests (gophercloud gegen `httptest`, Muster vorhandener client-Tests): List filtert nach Projekt; Create schickt `tenant_id`; nach `RemoveProjectMember` (entfernt oder auf `reader` gestuft) wird `RevokeEC2Credentials(user, project)` aufgerufen, nur für dieses Projekt; Fehler beim Widerruf wird geloggt, bricht den Abgleich nicht ab; Purge-Schritt `access` widerruft für jede entfernte Person.
- [ ] Implementieren, `make test`, Commit „Keystone-EC2-Credentials anlegen, auflisten, löschen; Widerruf beim Entfernen aus dem Projekt und im Löschablauf; Tests“.

### Task 5: REST, Berechtigung, Historie, Config

**Files:** neu `internal/webserver/api_object_storage.go` (+ Test), `internal/core/tree/op_object_storage.go` (+ Test), `internal/webserver/webserver.go` (Routen, `ConfigResponse.ObjectStorage`), `internal/app.go`; MCP-Paritätstest: neue Routen in die dortige Ausnahmeliste mit Begründung „S3-Schlüssel nur im Portal (Secret einmalig)“, falls der Test eine hat, sonst als read-only MCP-Werkzeug nur die GET-Route.

**Interfaces:** Routen `GET/POST /v1/nodes/:id/s3-credentials`, `DELETE /v1/nodes/:id/s3-credentials/:access`, `GET /v1/nodes/:id/object-storage` → `{endpoint, region, limit_gb (Zahl oder null), used_gb (oder null), measured bool, buckets: [{name, bytes, objects}]}`. `tree.Service.ObjectStorageScope(id string, auth identity.AuthContext) (keystoneProjectID string, err error)`: aktiv + Keystone-Projekt + Besitzende oder `member`; Fehler: kein Recht → 403, nicht aktiv/kein Keystone-Projekt → 409. History-Events `s3_credential_created`, `s3_credential_deleted` mit Access Key in den Details. `ConfigResponse.ObjectStorage *{Endpoint, Region string; Quotas bool}` (`json:"objectStorage,omitempty"`).

- [ ] Failing tests (Muster `api_usage_test.go`, `testhelpers_test.go`): Besitzende legen an → 201 mit `secret`, GET listet ohne `secret`; Rolle `reader` → 403; Budget-Verwaltende ohne Mitgliedschaft → 403; Projekt `pending` → 409; DELETE fremden Keys → 404; lesendes Token POST → 403 (global); History-Eintrag ohne Secret; `/v1/config` ohne `S3_PUBLIC_ENDPOINT` ohne `objectStorage`, mit gesetztem Endpoint und ohne Admin `quotas:false`; `object-storage` ohne Admin `measured:false`, mit Fake Werte und Buckets.
- [ ] swag-Annotationen; `make test`; Commit „REST: S3-Schlüssel je Person und Projekt, Objektspeicher-Übersicht, objectStorage in /v1/config; Berechtigung und Historie; Tests“.

### Task 6: Seite `Cloud ▸ Objektspeicher` (self-service-ui)

**Files:** `web/nav-sections.js` (+ Test), `web/projects/projects.jsx` (Route `/storage` in `CloudSection`), neu `web/storage/view-storage.jsx`, `web/storage/api-storage.js`, `web/storage/snippets.js` (+ Tests), `web/i18n/{de,en}/common.json` (`nav.storage`), neu oder bestehend `web/i18n/{de,en}/projects.json` (`storage.*`, `projects.resources.object-gb.{name,unit,hint}`).

**Interfaces:** Consumes Task 5 (Routen und `config.objectStorage`). Aufrufe von Hand über den authentifizierten Fetch des Repos (Muster `planProjectSplit` in `web/projects/api-nodes.jsx`), Query-Keys eigene (`['storage', id, …]`).

- [ ] Failing tests: Menüpunkt „Objektspeicher“ nur mit `config.objectStorage`; Seite listet nur aktive Cloud-Projekte mit Rolle owner/member; „Schlüssel anlegen“ ruft POST und zeigt Access Key, Secret und die drei Snippets mit `--endpoint-url https://s3.dhbw.cloud:6780`, `addressing_style` path bzw. `force_path_style = true`; Schließen verwirft das Secret; „Löschen“ mit Bestätigung ruft DELETE; ohne geeignetes Projekt Hinweis mit Link zu `/cloud/projects`; `measured:false` → keine Belegungszeile, `measured:true` → „ca. 2,5 von 10 GB“ und Bucket-Tabelle.
- [ ] Implementieren, `npm run check`, Commit „Cloud ▸ Objektspeicher: S3-Schlüssel je Projekt anlegen und löschen, Snippets, Belegung und Buckets sobald gemessen; Tests“.
