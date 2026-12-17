# Objektspeicher (S3) im Self-Service

## Warum

Der Objektspeicher ist da (Ceph RGW mit Keystone, `https://s3.dhbw.cloud:6780`, Swift unter `/swift/v1`), wird aber kaum genutzt: Zugangsschlüssel gibt es nur über die OpenStack-CLI, und es gibt keine Obergrenze, weil OpenStack keine Quota-API für Objektspeicher hat. Ziel ist, dass Mitglieder eines Cloud-Projekts S3 ohne CLI nutzen können und dass Objektspeicher wie Kerne oder Speicherplatz aus Budgets vergeben, gemessen und begrenzt wird. Später nutzt das Lakehouse (Databrix) diese Schlüssel je Projekt.

## Was am RGW schon feststeht (getestet am 15.12.2026)

- Endpoint `https://s3.dhbw.cloud:6780` von außen und aus dem Cluster erreichbar; die Admin-API (`/admin/…`) aus dem Pod von os-mgt-api erreichbar (403 ohne Anmeldung).
- RGW-User-ID eines Projekts ist die nackte Keystone-Projekt-ID (`rgw_keystone_implicit_tenants` aus).
- Die Rolle `member`, die der Reconciler vergibt, reicht für S3.
- Nur path-style: für `*.s3.dhbw.cloud` gibt es weder DNS noch Zertifikat.
- Der RGW-User trägt als Anzeigenamen den Namen des Keystone-Projekts (seit 17.12.2026 legt der Reconciler ihn an); die UI nutzt ihn nie, sondern den Namen aus dem Portal.
- Staging hat keinen RGW.

## Ziele

1. **S3-Zugangsschlüssel im Portal.** Wer in einem aktiven Cloud-Projekt Mitglied mit Rolle `member` ist oder es besitzt, legt eigene S3-Schlüssel (Keystone-EC2-Credentials für sich und dieses Projekt) an, sieht sie (Access Key, Anlagezeit) und löscht sie. Das Secret erscheint nur einmal direkt nach dem Anlegen. Leserechte (`reader`) bekommen keine Schlüssel. Jede Person sieht nur ihre eigenen Schlüssel.
2. **Schlüssel enden mit der Mitgliedschaft.** Entfernt der Reconciler eine Person aus dem Keystone-Projekt oder stuft sie auf `reader` zurück, löscht er im selben Schritt ihre EC2-Credentials dieses Projekts. Ebenso beim Entzug aller Zugänge im Löschablauf (Purge-Schritt `access`).
3. **Seite `Cloud ▸ Objektspeicher` (`/cloud/storage`).** Projektauswahl (aktive Cloud-Projekte, in denen die Person Schlüssel anlegen darf), Endpoint und Region, die eigenen Schlüssel mit „Schlüssel anlegen“ und „Löschen“, nach dem Anlegen ein Fenster mit Access Key, Secret und fertigen Snippets für aws-cli, rclone und boto3 (path-style erzwungen). Sobald Kontingent und Messung aktiv sind (Ziel 4), zeigt die Seite zusätzlich Belegung gegenüber Kontingent („ca.“) und die Buckets mit Größe und Objektzahl. Der Menüpunkt erscheint nur, wenn der Server den Objektspeicher meldet (`/v1/config`).
4. **Ressource `object-gb` mit Kontingent und Messung (vorbereitet, abgeschaltet bis zum RGW-Admin-User).** Eine Katalogressource der Cloud in GB, wie Speicherplatz beantragbar und aus Budgets vergeben. Der Reconciler setzt je Projekt die RGW-User-Quota (`PUT /admin/user?quota&uid=<project_id>&quota-type=user`, `max-size` in Bytes, `enabled=true`) und liest die Belegung (`GET /admin/user?stats=true&uid=<project_id>`) in `InUse`, damit `API_CHARGE_OS_IN_USE` greift (niemand schreibt voll und verkleinert danach). Archivierte Projekte zahlen ihre gemessene Belegung weiter wie Speicherplatz. Ohne konfigurierten RGW-Admin-Zugang tut dieser Teil nichts und die Ressource steht nicht im produktiven Katalog.

## Nicht-Ziele

- Öffentliche Buckets, Bucket-Policies, Lifecycle, Versionierung, Dateibrowser, Kontingente je Bucket.
- Eigener S3-Speicher für Workspaces (die haben `project-shared` auf JuiceFS).
- Lese-Schlüssel je Projekt für das Lakehouse (kommt mit dem Lakehouse; der Entwurf verbaut ihn nicht).
- Übernahme der Bestandsprojekte ins Kontingent (Startwert `max(Standard, aufgerundete Belegung)`): kommt mit dem Einschalten von Ziel 4, wenn Kapazität und Standardkontingent mit Clemens geklärt sind.

## Ansätze

- **Gewählt: Erweiterung des OpenStack-Katalogs.** `object-gb` ist eine Ressource des OpenStack-Providers mit neuem Ziel `rgw_quota: true` statt `os_quota_field`. Ein Projekt nur mit Objektspeicher bekommt so trotzdem sein Keystone-Projekt (das RGW-User ist die Projekt-ID), Messung und Quota laufen im selben Reconciler-Durchlauf wie die übrigen Kontingente, und der Löschablauf (Purge-Stufe `object-storage`) kennt den Objektspeicher schon.
- Verworfen: eigener Provider `rgw` über `PROVIDER_RESOURCES`. Sauber getrennt, aber ein Projekt nur mit `object-gb` hätte kein Keystone-Projekt, und der Provider müsste die Bindung des OpenStack-Providers lesen.
- Verworfen: Belegung über Swift-HEAD mit Projekt-Token. Dafür bräuchte der Service-User in jedem Projekt eine Rolle; die Admin-API liefert Belegung und Buckets ohne das.

## Wie es gebaut wird (Entscheidungen)

**os-mgt-api**

- Katalog: `ManagedResource.RGWQuota bool` (`json:"rgw_quota"`). Validierung: `rgw_quota` nur bei Mengen-Ressourcen, nicht zusammen mit `os_quota_field`, Einheit GB. `Core()` setzt dafür `Accounts = common.AccountsObjectStorage` (neue Konstante `"object_storage"`); `storageIDs()` nimmt sie für die Archiv-Abrechnung mit; die Nutzungsbücher führen sie als eigenen Posten oder lassen sie aus, aber nie als Block-Speicher. Unbekannte Werte von `os_quota_field` werden bei der Gelegenheit beim Start abgelehnt.
- RGW-Admin-Client `internal/provider/openstack/rgw`: Interface `Admin { SetUserQuota(ctx, uid string, maxBytes int64) error; UserStats(ctx, uid string) (Usage, error); UserBuckets(ctx, uid string) ([]Bucket, error); CreateUser(ctx, uid, displayName string) error }`, Usage = Bytes und Objekte, `ErrNoSuchUser` wenn der RGW-User noch nicht existiert; `CreateUser` legt ihn ohne Schlüssel an, ein vorhandener ist kein Fehler. Signiert mit AWS SigV4 (`aws-sdk-go-v2/aws/signer/v4`), Fake für Tests. Konfiguration: `RGW_ADMIN_ENDPOINT`, `RGW_ADMIN_ACCESS_KEY`, `RGW_ADMIN_SECRET_KEY`, `RGW_REGION` (Standard `DHBW-MA`); ohne Endpoint und Schlüssel kein Client.
- Reconciler: in `syncQuota` und nach dem Anlegen eines Projekts, wenn Client und eine `rgw_quota`-Ressource da sind: Quota setzen (Limit in GB × 1024³; unbegrenzt = Quota aus; 0 = 0 Bytes), bei `ErrNoSuchUser` den User anlegen (Nachtrag 17.12.2026, sonst legte der RGW ihn beim ersten Zugriff ohne Quota an und das Projekt hätte bis zum nächsten Lauf keine) und die Quota gleich setzen; Belegung in GB (aufgerundet auf 0,01) in die Observation. Fehler landen als Sync-Fehler der Ressource wie bei den anderen Diensten.
- EC2-Credentials: `OpenStackClient` bekommt `ListEC2Credentials(userID, projectID)`, `CreateEC2Credential(userID, projectID)`, `DeleteEC2Credential(userID, accessKey)` über gophercloud `identity/v3/extensions/ec2credentials` mit dem Identity-Client des Service-Users. **Voraussetzung:** Die Keystone-Policy erlaubt dem Service-User (Domain-Admin in `dhbw-managed`) das für Nutzer dieser Domain. Das wird als Erstes geprüft; erlaubt sie es nicht, wird Ziel 1 angehalten und gemeldet, statt einen Umweg zu bauen.
- Widerruf: nach jedem erfolgreichen `RemoveProjectMember` (stale role auf `reader` und entfernte Mitglieder) sowie im Purge-Schritt `access` löscht der Client die EC2-Credentials der Person mit `tenant_id == projectID`. Fehler werden geloggt und nicht wiederholt: Nach dem Entfernen der Rolle sieht der Reconciler die Person in diesem Projekt nicht mehr, und Keystone kann Credentials nicht je Projekt auflisten. Ohne Rolle lehnt der RGW den Schlüssel ab; ein verbliebener Schlüssel wirkt erst wieder, wenn die Person erneut aufgenommen wird (bewusst hingenommen).
- REST: `GET /v1/nodes/:id/s3-credentials` (eigene), `POST /v1/nodes/:id/s3-credentials` (Antwort mit `secret` nur hier), `DELETE /v1/nodes/:id/s3-credentials/:access`; `GET /v1/nodes/:id/object-storage` (Endpoint, Region, Limit, Belegung, Buckets, `measured: bool`). Berechtigung im `tree.Service`: Projekt aktiv (approved oder change_pending) mit Keystone-Projekt; Besitzende oder Mitglied mit Rolle `member` (nicht `reader`, nicht nur Budget-Verwaltende). Keystone-User über `FindOrCreateUser(email)` der aufrufenden Person. Lesende Tokens dürfen nicht anlegen oder löschen (gilt schon global). MCP: keine Werkzeuge in diesem Schritt.
- Historie: Ereignisse `s3_credential_created` und `s3_credential_deleted` am Projekt, mit Actor und Access Key (nie dem Secret); Widerruf durch den Reconciler mit Kanal `reconciler`.
- `/v1/config`: `objectStorage: { endpoint, region, quotas: bool }`, nur wenn `S3_PUBLIC_ENDPOINT` gesetzt ist (prod `https://s3.dhbw.cloud:6780`); `quotas` ist true, wenn der Admin-Client konfiguriert ist.
- swag-Annotationen, damit der generierte Client (`@dhbw-cloud/os-mgt-client`) die neuen Aufrufe kennt; bis zu dessen Release ruft die UI sie von Hand auf (Muster `planProjectSplit` in `api-nodes.jsx`).

**self-service-ui**

- Menü: `Cloud ▸ Objektspeicher` (`/cloud/storage`) nach „Ressourcen“, nur wenn `config.objectStorage` gesetzt ist. Route in `CloudSection`.
- Seite wie oben; Projektauswahl wie in `llm/keys.jsx`; Secret-Fenster wie dort (nur im Speicher, beim Schließen weg); Snippets mit `--endpoint-url`, `force_path_style`/`addressing_style: path`, rclone `provider = Ceph`, Region aus der Config.
- Ohne geeignetes Projekt: Hinweis mit Link zu `Cloud ▸ Projekte`.
- `object-gb` hat Übersetzungen unter `projects.resources.object-gb` („Objektspeicher“, „GB“, Hinweis). Belegung mit „ca.“.

**Deployment**

- Inventar prod: `S3_PUBLIC_ENDPOINT` setzen. `object-gb` erst in `resourceDefinitions`, wenn der Admin-User da ist (dann auch Startwerte der Bestandsprojekte). Staging: nichts.
- Homepage: Anleitung „Objektspeicher (S3)“ unter Anleitungen erst nach dem Ausrollen (eigener Schritt, mit OK von Dennis).

## Offen bei Clemens (blockiert nur Ziel 4 im Betrieb)

Stand 17.12.2026: Durchsetzung der Quota, Vorab-Anlegen der User und Kapazität sind geklärt (dhbw-deployment, `docs/s3-newprod.md`); offen sind nur noch die Keystone-Freigabe und der RGW-Admin-User, beides als Vorschlag an Clemens.


- RGW-Admin-User (`users=read,write; buckets=read`).
- Ob die User-Quota im RGW geprüft wird und wie lange er die Belegung zwischenspeichert.
- Ob RGW-User vor dem ersten Zugriff über die Admin-API angelegt werden dürfen.
- Freie Kapazität im Pool (3 Replikate), daraus Standardkontingent und Gewicht von `object-gb` im Budget.

## Dem Bauenden überlassen

Namen der Go-Typen und Dateien im Rahmen der Muster des Repos, Aufteilung der UI-Komponenten, genaue Texte der Hinweise (deutsch neutral, ohne „du“; jede Zeichenkette de und en).

## Nachtrag 16.12.2026: Gruppenmitglieder und Aufräumen

**Warum:** Bei Kursprojekten kommen die meisten Studierenden nur über eine Gruppe (`group:x` oder `group:x#rel`) ins Projekt. Sie sollen S3-Schlüssel bekommen. Der Widerruf hing bisher nur am Entfernen direkter Mitglieder; Gruppenwege (Person verlässt die Gruppe, Gruppe wird aus dem Projekt genommen) hätten Schlüssel liegen lassen, die bei erneutem Zugang still wieder gelten.

**Ansätze (Dennis hat D gewählt):**

- A) Nur direkte Mitglieder: einfach, aber Kursgruppen bekommen nichts.
- B) Gruppen erlauben und an jedem Gruppenweg einzeln widerrufen: jede Stelle muss „noch auf anderem Weg Mitglied“ richtig prüfen, fehlgeschlagener Widerruf bleibt liegen.
- C) Gruppen erlauben ohne Widerruf: alte Schlüssel leben bei erneutem Zugang wieder auf.
- D) Gruppen erlauben, ausgegebene Schlüssel merken und in jedem Durchlauf aufräumen: eine Regel für alle Wege, Fehlschläge werden im nächsten Durchlauf nachgeholt. **Gewählt.**

**Regel „darf Schlüssel halten“** (eine Funktion für Anlegen und Aufräumen): Die Person ist Besitzer:in, oder `user:<email>` steht mit Rolle `member` in den Mitgliedern, oder eine Gruppe steht mit Rolle `member` in den Mitgliedern und die Person gehört laut Role-Provider dazu. `reader`, Budget-Verwaltende und Projekte außer `approved`/`change_pending` halten keine. Ist die Mitgliedschaft einer Gruppe in diesem Durchlauf unbekannt (Role-Provider nicht erreichbar), gilt die Antwort als unbekannt und es wird nichts gelöscht.

**Entscheidungen:**

- Das Portal merkt sich jeden ausgegebenen Schlüssel an der OpenStack-Bindung des Projekts: Access Key, Keystone-User-ID, E-Mail, Anlagezeit. Nie das Secret. Anlegen im Portal trägt ein, Löschen im Portal trägt aus. Die Anlagezeit kommt von dort (Historie nur noch als Rückfall für ältere Einträge).
- Die Liste erscheint nicht in den Antworten der Knoten-API (REST, MCP); sie ist Buchführung des Dienstes.
- Anlegen: Gruppenmitglieder mit Rolle `member` dürfen; geprüft gegen die Tokens der aufrufenden Person (Role-Provider zur Anfragezeit).
- Aufräumen im Reconciler, in jedem Durchlauf nach dem Abgleich von Gruppen, Mitgliedern und Gruppenrollen: für jeden gemerkten Schlüssel eines aktiven Projekts die Regel prüfen; hält die Person keinen mehr, Schlüssel in Keystone löschen (schon weg zählt als gelöscht), aus der Liste nehmen und `s3_credential_revoked` mit Kanal `reconciler` in die Historie schreiben. Für ausgelaufene Projekte (released/archived) gilt: niemand hält Schlüssel. Fehler beim Löschen: Eintrag bleibt, nächster Durchlauf versucht es wieder. Die Gruppenmitglieder kommen aus derselben Abfrage beim Role-Provider wie der Abgleich der Keystone-Gruppen im selben Durchlauf.
- Der bisherige Widerruf beim Entfernen direkter Mitglieder und im Purge bleibt (wirkt sofort); das Aufräumen fängt den Rest ab. Damit gilt „fehlgeschlagener Widerruf wird nicht wiederholt“ nur noch für Schlüssel, die außerhalb des Portals angelegt wurden.
- Im Auftrag (X-Act-As) bleibt das Anlegen gesperrt.

**Grenzen:**

- Schlüssel, die außerhalb des Portals (CLI) angelegt wurden, kennt die Liste nicht.
- Wer über eine Gruppe ohne bekannte Mitgliedschaft im Projekt steht, behält Schlüssel, bis die Mitgliedschaft wieder bekannt ist.
- Eine leere Antwort des Role-Providers für eine Gruppe gilt beim Aufräumen als unbekannt, damit ein fehlerhafter Import nicht allen Mitgliedern die Schlüssel löscht. Schlüssel früherer Mitglieder einer wirklich geleerten Gruppe bleiben deshalb liegen, bis die Gruppe aus dem Projekt genommen wird oder das Projekt endet. Wirken tun sie solange nicht, weil die Keystone-Gruppe leer ist.
- Wer nur über eine Musterregel (etwa `*@student…`) zu einer Gruppe gehört, kann im Portal einen Schlüssel anlegen. Er wirkt aber nicht, weil der Role-Provider Muster nicht als Mitglieder der Gruppe auflistet und die Person deshalb nicht in der Keystone-Gruppe steht; das Aufräumen nimmt ihn wieder zurück.
- Kann das Portal einen neuen Schlüssel nicht in die Liste schreiben (Speicherfehler, oder ein gleichzeitiges Schreiben des ganzen Projekts überschreibt den Eintrag), wird der Schlüssel trotzdem ausgegeben und nur geloggt; er entgeht dann dem Aufräumen über Gruppenwege.

## Nachtrag 17.12.2026: Projekt nur mit Objektspeicher

- Auf der Cloud-Seite fragt der Button „Neues Cloud-Projekt“, wo Objektspeicher angeboten wird (Feature-Gate `storage` offen, eine Ressource mit `object_storage` in `/v1/config`, ein Budget in Reichweite bietet Cloud an): „Mit virtuellen Maschinen“ öffnet den Dialog wie bisher, „Nur Objektspeicher“ den Dialog „Neues Projekt mit Objektspeicher“.
- Dieser Dialog bietet nur die Objektspeicher-Ressource an und nur Budgets, die sie anbieten. Das Projekt fragt nichts anderes an; alles andere ist 0, Verfügbarkeiten mit Vorgabe 1 (Netze) ergänzt der Server wie bei jedem Cloud-Projekt. Vorbelegt ist, was das Budget sofort gewährt, sonst 10 GB; 0 GB weist der Dialog zurück.
- Die API kennzeichnet die Ressource in `/v1/config` mit `object_storage: true` (os-mgt-api, aus `rgw_quota`); die Oberfläche erkennt den Objektspeicher nicht an der ID.
- Die Grundversorgung gibt seit 17.12.2026 Objektspeicher je Person ohne Antrag: Studierende 1 GB, Beschäftigte (auch Präsidium) 5 GB (dhbw-deployment `scripts/base_budgets.py`).
