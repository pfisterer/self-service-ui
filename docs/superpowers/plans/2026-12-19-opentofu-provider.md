# OpenTofu-Provider `dhbwcloud` — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ein OpenTofu/Terraform-Provider `dhbwcloud`, mit dem Nutzende Projekte und DNS-Zonen anlegen und kurzlebige OpenStack-Zugangsdaten für den OpenStack-Provider holen, dazu „Für OpenTofu einrichten“ im Portal.

**Architecture:** Tasks 1–2 ergänzen os-mgt-api und dynamic-zones-api um generierte Go-Clients (`client-go`, eigenes Go-Modul je API, oapi-codegen aus der vorhandenen `internal/generated_docs/openapi3.json`). Tasks 3–8 im neuen Repo `/Users/dp/Desktop/k8s/pdns-bwcloud/terraform-provider-dhbwcloud` (`github.com/pfisterer/terraform-provider-dhbwcloud`, öffentlich), Task 9 in self-service-ui. Der Provider spricht die APIs nur über die beiden Go-Clients an, authentifiziert mit den vorhandenen API-Tokens (`os_mgt_…`, `dynz_token_…`).

**Tech Stack:** Go 1.26, `github.com/hashicorp/terraform-plugin-framework` (aktuelle Version), `terraform-plugin-testing`, `oapi-codegen` v2, goreleaser, `tfplugindocs`; React 18, Mantine, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-19-opentofu-zugang-design.md` (in self-service-ui)

**Voraussetzung:** Plan `2026-12-19-openstack-zugangsdaten.md` ist umgesetzt (Routen `/v1/openstack-credentials`).

## Global Constraints

- Provider-Adresse `registry.opentofu.org/pfisterer/dhbwcloud`, Typname-Präfix `dhbwcloud_`. Mindestversion OpenTofu 1.11 bzw. Terraform 1.10 (in README und Doku).
- Standard-Endpunkte: `https://os-mgt-api.apps.dhbw.cloud` und `https://dyndnsapi.dhbw.cloud`; per Attribut `os_mgt_url`/`dns_url` oder env `DHBW_CLOUD_OS_MGT_URL`/`DHBW_CLOUD_DNS_URL` änderbar (Staging).
- Token-Quellen in dieser Reihenfolge: Attribute `os_mgt_token`/`dns_token` (sensitive), env `DHBW_CLOUD_OS_MGT_TOKEN`/`DHBW_CLOUD_DNS_TOKEN`, Datei aus `DHBW_CLOUD_CREDENTIALS_FILE` oder `~/.config/dhbw-cloud/credentials.json`. Dateiformat: `{"os_mgt": {"url": "...", "token": "os_mgt_..."}, "dns": {"url": "...", "token": "dynz_token_..."}}`. Ein fehlendes Token stört erst, wenn eine Ressource des Dienstes benutzt wird.
- Secrets (Tokens, Application-Credential-Secret, TSIG-Schlüssel) sind `Sensitive`; Secrets aus ephemeral resources landen nie im State.
- Generierter Code wird eingecheckt, nicht von Hand geändert; `make client-go` erzeugt ihn neu.
- Kommentare ein Absatz, keine harten Zeilenumbrüche; Commit-Nachrichten englisch, ohne Co-Authored-By.

## Review Focus

- Projekt bleibt `pending` (Genehmigung nötig): `tofu apply` endet nach `wait_timeout` mit einer Meldung, die sagt, wer genehmigen muss, und der State enthält das Projekt mit `status = "pending"` (kein verwaister Antrag beim nächsten Lauf; Task 6 Test).
- Ressource wurde im Portal gelöscht oder freigegeben: Read entfernt sie aus dem State statt mit Fehler abzubrechen (Tasks 6 und 7 Test).
- Lesendes Token in der credentials.json: verständliche Meldung „API-Token ist nur lesend“ statt 403 (Task 3 Test).
- Ephemeral Credential: am Ende des Laufs wird sie gelöscht, auch wenn der Lauf scheitert; schlägt das Löschen fehl, nur Warnung (sie läuft ohnehin ab; Task 4 Test).
- DNS-Record mit gleichem Namen und Typ, aber mehreren Werten (z. B. zwei TXT): jeder Wert eine eigene Ressource, Löschen entfernt nur den eigenen Wert (Task 7 Test).

---

### Task 1: Go-Client für os-mgt-api

**Files (os-mgt-api):** neu `client-go/go.mod` (Modul `github.com/pfisterer/openstack-management-api/client-go`), `client-go/oapi-codegen.yaml`, `client-go/client.gen.go` (generiert), `client-go/client_test.go`; `Makefile` (Ziel `client-go` nach `convert-to-openapi3`, Teil von `client` und `publish`; Tag `client-go/v<VERSION>` beim Release), README-Abschnitt.

**Interfaces:** Produces Paket `osmgt` mit `NewClientWithResponses(server string, opts ...ClientOption)` und den Typen aus der Spec (u. a. `TreeCreateNodeRequest`, Antworten von `/v1/nodes`, `/v1/nodes/{id}`, `/v1/openstack-credentials`). Bearer-Token per `WithRequestEditorFn`.

- [ ] Failing test: gegen `httptest.Server` liefert `GetV1NodesIdWithResponse` das dekodierte Projekt, `PostV1OpenstackCredentialsWithResponse` schickt `node_ids` und den Header `Authorization: Bearer os_mgt_x`.
- [ ] `make client-go` (oapi-codegen v2 über `go run`, Konfiguration: `generate: {client: true, models: true}`, `output-options: {skip-prune: false}`), Test grün, `make test` im Hauptmodul unverändert grün. Falls swag-Namen unbrauchbare Go-Bezeichner ergeben: in den swag-Annotationen benennen, nicht im generierten Code. Commit „Generated Go client (client-go) from the OpenAPI 3 spec; make client-go; test“.

### Task 2: Go-Client für dynamic-zones-api

**Files (dynamic-zones-api):** wie Task 1, Modul `github.com/pfisterer/dynamic-zones-api/client-go`, Paket `dynz`.

**Interfaces:** Produces `dynz.NewClientWithResponses`, Typen `AppDNSRecordRequest`, `AppZoneDataResponse`, `AppZoneKey`, `AppDNSRecordsResponse`.

- [ ] Failing test: `GetV1ZonesZoneWithResponse` liefert `zone_keys` mit `keyname`, `algorithm`, `key`; `PostV1DnsRecordsCreateWithResponse` schickt die TSIG-Felder.
- [ ] Generieren, Test grün, Commit „Generated Go client (client-go) from the OpenAPI 3 spec; make client-go; test“.

### Task 3: Provider-Gerüst, Konfiguration, Fehlerabbildung

**Files (neues Repo):** `go.mod`, `main.go`, `internal/provider/provider.go`, `internal/provider/config.go`, `internal/provider/errors.go`, Tests `internal/provider/config_test.go`, `internal/provider/errors_test.go`, `internal/provider/provider_test.go`; `Makefile` (`build`, `test`, `testacc`, `docs`, `install-local`), `README.md` mit `dev_overrides`-Beispiel für `~/.tofurc`, `LICENSE`, `.gitignore`.

**Interfaces:** Produces `type Clients struct { OSMgt *osmgt.ClientWithResponses; DNS *dynz.ClientWithResponses; OSMgtErr, DNSErr error }` (als `ProviderData` an Ressourcen), `func LoadConfig(attrs ProviderModel, env func(string) string, readFile func(string) ([]byte, error)) (ResolvedConfig, error)`, `type ResolvedConfig struct { OSMgtURL, OSMgtToken, DNSURL, DNSToken string }`, `func APIError(service string, status int, body []byte) diag.Diagnostic`.

- [ ] Failing tests: Attribut schlägt env schlägt Datei; Datei fehlt → kein Fehler, Token leer; Datei kaputt → Fehler mit Pfad; `~` wird aufgelöst; leeres Token → `Clients.OSMgtErr` gesetzt, erst eine Ressource meldet ihn; `APIError` macht aus 401 „Token ungültig oder abgelaufen“, aus 403 mit `read-only` im Body „API-Token ist nur lesend“, aus 409 die deutsche `message` der API; `providerserver` startet mit `tofu`-Protokoll 6.
- [ ] Implementieren, `make test`, Repo auf GitHub (`pfisterer/terraform-provider-dhbwcloud`, öffentlich) anlegen, Commit „Provider skeleton: configuration from attributes, env and credentials file; API error mapping; tests“.

### Task 4: Ephemeral resource `dhbwcloud_openstack_credentials`

**Files:** `internal/provider/ephemeral_openstack_credentials.go` (+ Test), `examples/ephemeral-resources/dhbwcloud_openstack_credentials/ephemeral-resource.tf`.

**Interfaces:** Consumes Task 1. Schema: Eingaben `project_id` (Node-ID, Pflicht), `ttl_hours` (Standard 2, 1–24), `name` (Standard `opentofu`); Ausgaben `auth_url`, `region`, `application_credential_id`, `application_credential_secret` (sensitive), `expires_at`. Open: `POST /v1/openstack-credentials` mit einem Projekt; Close: `DELETE /v1/openstack-credentials/{id}` (ID in den privaten Daten). `auth_url` und `region` aus `GET /v1/config` (`openstackCredentials.authUrl`, `.region`), einmal je Provider-Instanz gelesen.

- [ ] Failing tests (Unit mit Fake-Server, Acceptance mit `terraform-plugin-testing` und `TF_ACC`): Open schickt `expires_in_hours: 2` und `node_ids: [project_id]`, gibt Secret als sensitive aus; Close löscht genau diese ID; Close mit 404 oder Netzfehler → Warnung, kein Fehler; `ttl_hours = 0` → Validierungsfehler vor dem Aufruf; Beispiel `provider "openstack" { auth_url = ephemeral.dhbwcloud_openstack_credentials.p.auth_url … }` plant ohne Fehler.
- [ ] Implementieren, `make test`, Commit „Ephemeral resource dhbwcloud_openstack_credentials: short-lived application credential, deleted on close; tests and example“.

### Task 5: Data Sources `dhbwcloud_project` und `dhbwcloud_projects`

**Files:** `internal/provider/data_project.go`, `internal/provider/data_projects.go` (+ Tests), Beispiele.

**Interfaces:** `dhbwcloud_project`: Eingabe `id` oder `name` (genau eins); Ausgabe `id`, `name`, `status`, `keystone_project_id`, `owner`, `budget_ids`, `termination_date`, `limits` (Map Ressource → Zahl). `dhbwcloud_projects`: Liste derselben Objekte aus `GET /v1/nodes/mine` (nur Projekte).

- [ ] Failing tests: Suche nach Name eindeutig → Projekt; zwei Projekte gleichen Namens → Fehler mit beiden IDs; unbekannt → Fehler; `keystone_project_id` leer solange nicht eingerichtet.
- [ ] Implementieren, `make test`, Commit „Data sources dhbwcloud_project and dhbwcloud_projects; tests“.

### Task 6: Resource `dhbwcloud_project`

**Files:** `internal/provider/resource_project.go` (+ Test), Beispiel.

**Interfaces:** Consumes Task 1. Attribute: `name` (Pflicht), `parent_id` (Budget, Pflicht, ForceNew), `limits` (Map, Pflicht), `termination_date` (optional), `members` (Liste `{token, role}`, optional), `wait_for_active` (Standard true), `wait_timeout` (Standard `10m`); computed `id`, `status`, `keystone_project_id`. Abbildung: Create `POST /v1/nodes` (kind project, `parent_id`, `limit`); Read `GET /v1/nodes/{id}` (404 oder Status `released`/`archived` → aus dem State entfernen); Update Name per `PUT /v1/nodes/{id}`, `limits`/`termination_date`/`members` per `POST /v1/nodes/{id}/request-change`; Delete `POST /v1/nodes/{id}/release` mit `delete: true`; Import per ID.

- [ ] Failing tests (Fake-Server): Create wartet bis `approved` und setzt `keystone_project_id`; bleibt `pending` bis `wait_timeout` → Fehler „Projekt wartet auf Genehmigung durch die Verwaltenden des Budgets <name>“, State mit `status = pending`; `wait_for_active = false` → sofort zurück; Update nur Name → nur PUT; Update Limits → request-change, Antwort `pending` → Warnung statt Fehler; Read 404 → aus State entfernt; Delete → release mit delete; Import liest alle Attribute.
- [ ] Implementieren, `make test`, Commit „Resource dhbwcloud_project: create, wait for approval, rename, request change, release on delete, import; tests“.

### Task 7: Resources `dhbwcloud_dns_zone` und `dhbwcloud_dns_record`

**Files:** `internal/provider/resource_dns_zone.go`, `internal/provider/resource_dns_record.go` (+ Tests), Beispiele.

**Interfaces:** Consumes Task 2. `dhbwcloud_dns_zone`: `name` (Pflicht, ForceNew); computed `tsig_key_name`, `tsig_algorithm`, `tsig_key` (sensitive); Create `POST /v1/zones/{zone}`, Read `GET /v1/zones/{zone}` (404 → aus State), Delete `DELETE /v1/zones/{zone}`, Import per Name. `dhbwcloud_dns_record`: `zone`, `name`, `type`, `value` (alle ForceNew), `ttl` (Standard 300, ForceNew); ID `<zone>/<name>/<type>/<value>`. Vor jedem Aufruf liest die Ressource den TSIG-Schlüssel der Zone (`GET /v1/zones/{zone}`), Create/Delete über `/v1/dns/records/create|delete`, Read über `GET /v1/dns/records?zone=` und Vergleich von Name, Typ und Wert.

- [ ] Failing tests: Zone anlegen gibt TSIG-Felder; Zone-Limit erreicht (403 mit Text) → Meldung der API durchgereicht; Record anlegen schickt `key_name`, `key_algorithm`, `key` der Zone; zwei TXT-Records gleichen Namens → Löschen des einen lässt den anderen stehen; Record extern gelöscht → Read entfernt ihn aus dem State; lesendes Token bei Zone-GET ohne Schlüssel → Meldung „API-Token ist nur lesend“.
- [ ] Implementieren, `make test`, Commit „Resources dhbwcloud_dns_zone and dhbwcloud_dns_record with TSIG from the zone; tests“.

### Task 8: Doku, Release, Registry

**Files:** `templates/` und `docs/` (tfplugindocs), `examples/full/` (zwei Stacks: `projekte/` mit `dhbwcloud_project`, `infra/` mit ephemeral Credentials und `openstack_compute_instance_v2`), `.goreleaser.yml`, `.github/workflows/release.yml`, `.github/workflows/test.yml`, `terraform-registry-manifest.json` (Protokoll 6).

- [ ] `make docs` erzeugt `docs/` ohne Diff zum Eingecheckten (CI prüft das); `examples/full` plant gegen Staging mit einem Testkonto.
- [ ] GPG-Schlüssel für Releases erzeugen, öffentlichen Teil im Repo (`signing-key.asc`), privaten als GitHub-Secret; goreleaser baut linux/darwin/windows × amd64/arm64, `SHA256SUMS` signiert.
- [ ] Tag `v0.1.0`, Release prüfen, Eintrag bei `opentofu/registry` per Issue „Submit new Provider“ mit Repo und Schlüssel; danach `tofu init` mit `source = "pfisterer/dhbwcloud"` aus einem leeren Verzeichnis.
- [ ] Commit „Docs, examples, signed releases via goreleaser, CI“.

### Task 9: „Für OpenTofu einrichten“ im Portal (self-service-ui)

**Files:** neu `web/developer/opentofu-setup.jsx`, `web/developer/opentofu-files.js` (+ Tests), `web/developer/developer.jsx` (Karte mit Knopf), `web/i18n/{de,en}/common.json` (`opentofu.*`), Homepage: Hinweis und Textvorschlag für `content/de/dienste/cloud.md` (nach OK von Dennis).

**Interfaces:** Consumes die vorhandenen Token-APIs `POST /api/projects/v1/tokens` und `POST /api/dyndns/v1/tokens/` (über die vorhandenen Aufrufe in `web/tokens/api-tokens.jsx`). Produces `buildCredentialsFile({osMgt: {url, token}, dns: {url, token}}) → string` und `buildExampleMainTf(projects) → string`.

- [ ] Failing tests: Dialog legt beide Tokens mit gleicher Laufzeit (Auswahl wie bei API-Tokens) und Beschreibung „OpenTofu (<Datum>)“ an, nicht lesend; schlägt das zweite fehl, wird das erste wieder gelöscht und eine Meldung gezeigt; `credentials.json` entspricht dem Format aus den Global Constraints mit den öffentlichen URLs aus `/v1/config` bzw. den Standard-Endpunkten; `main.tf` enthält `required_providers` mit `pfisterer/dhbwcloud`, einen `data "dhbwcloud_projects"` und den Kommentar zur Mindestversion; Hinweis „Datei nach ~/.config/dhbw-cloud/credentials.json legen“ und Warnung wie bei der clouds.yaml.
- [ ] Implementieren, `npm run check`, Commit „Developer: set up OpenTofu (API tokens for both services, credentials.json, example main.tf); tests“.
