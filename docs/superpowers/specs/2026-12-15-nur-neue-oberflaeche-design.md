# Nur noch die neue Oberfläche, Tab Ressourcen, verständlichere Projektseiten

Stand 15.12.2026. Folgt auf [Navigation nach Diensten](2026-12-15-navigation-nach-diensten-design.md), die seit heute als 0.8.249 auf Produktion läuft.

## Warum

- Das klassische Layout (Gate `ui-v2` geschlossen) sieht auf Produktion seit 26.11.2026 niemand mehr, das Gate steht dort und auf Staging auf `["*"]`. Es ist Altlast: zwei Menüs, zwei Varianten fast jeder Projektansicht (`v2`-Props), Warten auf den Gate-Status beim Laden.
- Die Weiterleitungen alter Adressen (`legacyRedirect` in `web/nav-v2.js`) sind ebenfalls Altlast. Dennis will sie nicht mitschleppen; alte Lesezeichen dürfen ins Leere laufen.
- Cloud zeigt nur „Projekte“ ohne Tab-Zeile, Workspaces und LLM haben Tabs. „Meine Ressourcen“ (was die Budgets für einen Dienst hergeben) ist von den Dienstseiten nur über einen Textlink auf die Startseite erreichbar.
- Die LLM-Projektseite verwirrt (Rückmeldung von Dennis mit Bildschirmfoto): drei Wege zu einem Projekt nebeneinander (Schnellstart, Neues LLM-Projekt, Persönliches LLM-Projekt anlegen), ein Hinweistext voller Interna, eine Kachel mit doppelter Dienstangabe und Grenzen pro Minute als „5000000 Tokens/min“, Überschrift „Meine Projekte · Sprachmodelle“ unter dem Menüpunkt „LLM“.

## Ziele

1. **Klassisches Layout weg.** Die neue Oberfläche ist die einzige. Kein Gate `ui-v2` mehr im UI (`UI_V2`, `uiV2` im Cloud-Status, `useUiV2`), kein klassisches Menü in `web/nav.jsx`, keine `v2`-Props und keine `!v2`-Zweige in den Projekt-, Budget- und Angebotsansichten, keine nur klassisch genutzten Komponenten. Kein Warten auf den Gate-Status mehr (die `ready`-Ladezustände, die nur dafür da waren, entfallen; `ready` bleibt, wo es um `isRoot` geht).
2. **Weiterleitungen weg.** `legacyRedirect`, `MOVED`, `LATEX` in `web/nav-v2.js` und der Aufruf in `web/index.jsx` entfallen samt Tests. Die klassischen Einstiege `/budgets` und `/groups` als eigene Hauptrouten entfallen (sie leben unter `/admin/…`). Bleiben muss `/projects?project=…` (und `budget=`, `node=`): diese Adresse erzeugen os-mgt-api und notifications in Mails (`ProjectLink`). Bleiben muss auch `/projects/start?for=…`, das andere Dienste verlinken.
3. **Tab „Ressourcen“ bei Cloud, Workspaces und LLM.** Jeder dieser Dienste hat in seiner Tab-Zeile nach „Projekte“ den Tab „Ressourcen“ (`/<dienst>/resources`; Dienst-IDs `cloud`, `workspaces`, `llm`). Er zeigt die Karte „Meine Ressourcen“ dieses einen Dienstes (dieselbe `AreaOfferCard` wie auf der Startseite, mit dem Dialog „Neues Projekt“). Auch wer nur ein Angebot hat (`workspaces === 'offer'`, `llmArea === 'offer'`), sieht Projekte und Ressourcen. Der Textlink „Meine Ressourcen: verfügbare Ressourcen für neue Projekte →“ unter den Projektlisten entfällt. Die Startseite behält „Meine Ressourcen“ mit allen Diensten.
4. **Projektseiten der Dienste klarer.**
   - Überschrift der Projektliste eines Dienstes: „Projekte“ (en „Projects“); die Startseite bleibt bei „Meine Projekte“. Der Hinweis „Details und Einstellungen öffnen sich beim Klick auf den Namen eines Projekts.“ entfällt.
   - Auf einer Dienstseite entfällt auf der Kachel und in der Listenzeile die Zeile mit der Art (z. B. „SPRACHMODELL“), wenn die Kachel nur diesen Dienst betrifft; ein Projekt mit mehreren Diensten zeigt sie weiter. Auf der Startseite bleibt sie.
   - LLM: kein „Schnellstart“. Bietet sich das persönliche LLM-Projekt an (Hinweis `LlmAutoProjectNotice` sichtbar), ist dessen Schaltfläche die Hauptaktion (gefüllt) und „Neues LLM-Projekt“ nur zweitrangig (`variant="default"`). Neuer Text des Hinweises: de „Mit einem persönlichen LLM-Projekt lassen sich die Sprachmodelle im Chat, in Overleaf und über eigene API-Schlüssel nutzen. Es ist sofort da, ohne Antrag.“, en „A personal LLM project lets you use the language models in the chat, in Overleaf and with your own API keys. It is ready at once, without a request.“ Titel und Knopf bleiben.
   - Grenzen pro Zeit (Katalogeinträge mit `kind: 'rate'`, heute `llm-rpm` und `llm-tpm`) stehen nicht mehr als Zeile auf Kachel und Listenzeile, nur noch in den Details (Seitenpanel). Zahlen ab 1000 in Mengenangaben mit Tausenderpunkt nach Sprache (`5.000.000 Tokens/min`, en `5,000,000`).
5. **Konfiguration und Doku nachziehen.** `featureGates.ui-v2` aus dem Inventar von dhbw-deployment (Staging und Produktion) entfernen, README von self-service-ui (Abschnitt Feature gates, Dateiliste), Beispieldaten der Bildschirmfotos (kein `ui-v2` mehr), neue Bildschirmfotos, Anleitungen der Homepage.

## Nicht-Ziele

- Der Kasten „Assistent – nur lesend“ bleibt, wie er ist (eigenes Thema).
- Keine Umbenennung des Menüpunkts „LLM“.
- Die Routen der Flotten und Modelle innerhalb von `GpuManagement` und `LlmManagement` bleiben, weil `/admin` diese Komponenten wiederverwendet.
- os-mgt-api ändert sich nicht: ein unbekanntes Gate ist dort nur ein Eintrag in `features`.
- Schnellstart bei Cloud und Workspaces bleibt.

## Anti-Ziele

- Kein Link aus Mails darf brechen (`/projects?project=`, `budget=`, `node=`).
- Kein Aufblitzen einer falschen Seite beim Laden.

## Ansatz

Ein Paket, mehrere Aufgaben in einem Worktree, je Aufgabe ein Subagent mit Review. Gewählt, weil Entfernen des klassischen Layouts und die neuen Tabs dieselben Dateien berühren (`nav.jsx`, `nav-v2.js`, `index.jsx`, `view-my-projects.jsx`). Alternativen (Layout erst separat releasen, dann Tabs) verworfen: doppelter Release-Aufwand ohne Nutzen, die Dateien kollidieren ohnehin.

## Dem Umsetzenden überlassen

Wie `AreaOfferCard` für den Tab eingebunden wird (eigene kleine Ansicht oder `OffersView` mit Filter), Struktur der Tests.
