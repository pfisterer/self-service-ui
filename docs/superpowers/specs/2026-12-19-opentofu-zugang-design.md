# OpenStack-Zugangsdaten und OpenTofu — Design

Stand 19.12.2026, entschieden im Gespräch mit Dennis. Zwei Pläne setzen das um: `plans/2026-12-19-openstack-zugangsdaten.md` (Robot-Zwillinge, Credential-API, clouds.yaml im Portal) und `plans/2026-12-19-opentofu-provider.md` (Go-Clients, Provider `dhbwcloud`, Einrichtungsdatei).

## Ziel

Nutzende laden sich einmal Zugangsdaten herunter und verwalten danach Projekte, DNS-Zonen und ihre OpenStack-Ressourcen mit OpenTofu (oder Terraform) und der `openstack`-CLI.

## Problem

- Die Anmeldung an OpenStack läuft per Keystone-Föderation (Keycloak, OIDC). Der OpenTofu-Provider für OpenStack (gophercloud) kann kein OIDC; er braucht eine Application Credential (oder ein kurzlebiges Token, das während langer Läufe abläuft).
- Keystone lässt niemanden eine Application Credential für einen anderen User anlegen, auch einen Admin nicht (Prüfung im Code, Keystone-Bug 2065212). Dafür braucht es ein Token des Users selbst aus einer primären Anmeldung.
- Application Credentials gelten für genau ein Projekt. Für ein per OpenTofu neu angelegtes Projekt gibt es noch keine.

## Verworfene Wege

- **EC2-Umweg** (Admin legt EC2-Credential für die Person an, tauscht sie über `/v3/ec2tokens` gegen ein Token der Person, legt damit eine Application Credential an): funktioniert auf newstack (Keystone 29.0.2, getestet am 19.12.2026), ist aber ab Keystone 29.1.0 und 30.0.0 gesperrt (Bug 2153453: „OAuth1 and EC2 credentials … are blocked unconditionally“, dazu `[auth] ban_ec2credential_tokens` Standard `True`). Nicht bauen.
- **`OS_TOKEN`** aus einer OIDC-Anmeldung: läuft nach Stunden ab, OpenTofu kann es nicht erneuern.
- **`authorization_ttl` hochsetzen:** unnötig (die Gruppen schreibt der Reconciler dauerhaft), und ein Sicherheitsrisiko.
- **Device-Flow `v3oidcdeviceauthz`:** nur für die `openstack`-CLI, nicht für OpenTofu.
- **Robot pro Projekt und Person:** mehr Keystone-User ohne Vorteil gegenüber dem Zwilling pro Person.
- **Eigene Keystone-Domain für die Zwillinge:** technisch nicht nötig (`svc-os-mgt` legt schon heute User in der Domain der Personen an), und Horizon listet User je Domain, sodass der Zwilling nicht mehr neben der Person stünde.
- **Name ohne `@`** (z. B. aus einem Hash): Der Code hielte den Zwilling dann von selbst für ein Dienstkonto, aber die Person wäre am Namen nicht mehr zu erkennen und die Sortierung neben der Person ginge verloren.

## Entscheidung: Robot-Zwilling pro Person

- Für jede Person, die zum ersten Mal OpenStack-Zugangsdaten anfordert, legt die Management-API einen lokalen Keystone-User an, den Zwilling: Name `<email in Kleinbuchstaben>:robot` (z. B. `dennis.pfisterer@dhbw.de:robot`; die Person ist am Namen erkennbar, und weil die ganze E-Mail das Präfix ist, steht der Zwilling in jeder sortierten Liste direkt hinter ihr), dieselbe Domain wie der Keystone-User der Person (keine eigene Domain, keine Einstellung dafür), Beschreibung `TwinDescription`, `extra.twin_of = <email>`, Optionen `ignore_password_expiry`, `ignore_lockout_failure_attempts`, `ignore_change_password_upon_first_use`.
- Sein Passwort ist `hex(HMAC-SHA256(OPENSTACK_TWIN_PASSWORD_KEY, "twin:" + email))` (64 Zeichen, unter der bcrypt-Grenze von 72). Es wird nie gespeichert und verlässt nie das Backend. Schlägt die Anmeldung fehl (neuer Schlüssel), setzt die API das Passwort per Admin neu und versucht es einmal wieder.
- Der Zwilling hat genau die Rechte der Person in den verwalteten Projekten: dieselben verwalteten Gruppen (`managed-*`) und dieselben direkten Rollen auf Projekten mit dem Managed-Tag, nur die Rollen `member` und `reader`. Das spiegelt `MirrorTwin`, im Reconciler bei jedem Durchlauf für alle Zwillinge und in der API sofort vor dem Ausstellen.
- Ein User ist ein Zwilling, wenn sein Name auf `:robot` endet und `extra.twin_of` gesetzt ist (`IsTwin`). Weil der Name ein `@` enthält, hielte der Code ihn sonst für eine Person (`looksLikeEmail`). Darum gibt `resolveUserEmail` für einen Zwilling eine leere Adresse zurück: an dieser einen Stelle wird er zum Dienstkonto, das die Mitgliedersynchronisation (`SyncProjectMembers`) nicht anfasst und das in keiner Mitgliederliste des Portals (`ListProjectMemberInfo`) erscheint. `syncGroupMembers` gleicht nach IDs ab und lässt Zwillinge ausdrücklich in Ruhe. Nur `MirrorTwin` ändert sie. Die Bereinigung verwaister User (`CollectOrphanedManagedUsers`) erkennt sie an der Beschreibung und lässt sie stehen.
- Eine Anmeldung per Keycloak landet nie beim Zwilling: Das Mapping sucht nach `preferred_username`, der reinen E-Mail.
- Gibt es den Keystone-User der Person nicht mehr, löscht der Reconciler den Zwilling; Keystone löscht dabei seine Application Credentials.
- Widerruf: Verliert die Person eine Mitgliedschaft, verliert der Zwilling sie im selben Durchlauf. Keystone gibt mit einer Application Credential nur die Rollen heraus, die ihr Besitzer noch hat; ohne Rolle ist sie tot.

## Zugangsdaten

- Ausgestellt werden Application Credentials des Zwillings, eine je Projekt, eingeschränkt (nicht `unrestricted`), mit den Rollen, die der Zwilling im Projekt hat. Keystone-Name `<Name> #<6 Hex-Zeichen>` (eindeutig je User), Beschreibung `Self-Service: <Name> (<email>, Projekt <node id>)`.
- Berechtigt sind Besitzende und Mitglieder mit Rolle `member` oder `reader` (direkt oder über eine Gruppe) eines aktiven Projekts mit Keystone-Projekt. Budget-Verwaltende ohne Mitgliedschaft nicht.
- Laufzeit: wählbar. Ohne Angabe unbefristet; dann endet die Credential mit der Mitgliedschaft, dem Projekt oder der Person (Application Credentials lassen sich nicht ändern, eine Kopplung an das Projektende würde bei einer Verlängerung zu früh ablaufen). `OPENSTACK_CREDENTIAL_MAX_TTL_HOURS` > 0 erzwingt eine Höchstdauer und verbietet unbefristete.
- Das Secret steht nur in der Antwort auf das Anlegen. Kein Log, keine Historie, keine Speicherung.
- Historie am Projekt: `openstack_credential_created` und `openstack_credential_deleted` mit Credential-ID und Name.
- clouds.yaml: ein Eintrag je Projekt, Name aus dem Projektnamen (Kleinbuchstaben, `[a-z0-9-]`, bei Gleichheit `-2`, `-3`), `auth_type: v3applicationcredential`, `auth_url`, `region_name`, `interface: public`, `identity_api_version: 3`.

## Portal

- Verwaltung auf der vorhandenen Token-Seite der Cloud (`/cloud/tokens`) in einem zweiten Bereich „OpenStack-Zugangsdaten“: Projekte wählen, Name, Laufzeit (unbefristet, 1, 30, 90 Tage), Anlegen zeigt einmal die clouds.yaml zum Herunterladen und Kopieren, Liste mit Löschen.
- Auf jeder Karte eines berechtigten Cloud-Projekts ein Knopf „clouds.yaml“, der zur Token-Seite mit vorgewähltem Projekt führt.
- Hinweis beim Herunterladen: Die Datei ist ein Passwort, nicht in Git einchecken.

## OpenTofu

- Eigener Provider `dhbwcloud` in Go (`terraform-plugin-framework`), Repo `github.com/pfisterer/terraform-provider-dhbwcloud`, veröffentlicht in der OpenTofu-Registry (`source = "pfisterer/dhbwcloud"`), später zusätzlich in der Terraform-Registry. Mindestversion OpenTofu 1.11 bzw. Terraform 1.10 (ephemeral resources).
- Die APIs bekommen zusätzlich zum npm-Client einen generierten Go-Client (`client-go`, oapi-codegen aus `openapi3.json`); der Provider nutzt nur diese.
- Ressourcen der ersten Version: ephemeral `dhbwcloud_openstack_credentials` (kurzlebig, Standard 2 Stunden, wird am Ende des Laufs gelöscht), Data Sources `dhbwcloud_project`/`dhbwcloud_projects`, Resource `dhbwcloud_project`, Resources `dhbwcloud_dns_zone` und `dhbwcloud_dns_record`.
- Zugang des Providers: die vorhandenen API-Tokens je Dienst (`os_mgt_…`, `dynz_token_…`), schreibend. Quelle in dieser Reihenfolge: Provider-Attribute, Umgebungsvariablen `DHBW_CLOUD_OS_MGT_TOKEN`/`DHBW_CLOUD_DNS_TOKEN`, Datei `DHBW_CLOUD_CREDENTIALS_FILE` (Standard `~/.config/dhbw-cloud/credentials.json`).
- Das Portal bekommt auf der Developer-Seite „Für OpenTofu einrichten“: legt beide API-Tokens mit gleicher Laufzeit und Beschreibung an und bietet `credentials.json` und ein Beispiel `main.tf` zum Herunterladen an.
- Projekte und Infrastruktur gehören in getrennte Stacks: Ein im selben Lauf angelegtes Projekt macht die Konfiguration des OpenStack-Providers beim Plan unbekannt.

## Später, nicht Teil der Pläne

- Robot pro Projekt für CI (Dienstkonto des Projekts) und Tausch von CI-OIDC-Tokens (GitLab/GitHub) gegen kurzlebige Credentials.
- Crossplane-Provider per Upjet aus dem OpenTofu-Provider.
- Persönliche Application Credential über das OIDC-Token der Person (gehört dann der Person selbst).
