# LLM-Seite und Projektkachel klarer

## Warum

Nach 0.8.250 bleibt die LLM-Projektseite für Nutzende unklar (Rückmeldung von Dennis mit Bildschirmfoto): zwei Wege zum Anlegen nebeneinander ohne erklärten Unterschied, ein großer blauer Kasten, obwohl schon ein LLM-Projekt da ist, der Antragsgrund („LLM-Teil von „Lab/AI-Testprojekt““) als Untertitel, „3 / 300 Mio.“ ohne Einheit beim Verbrauch, „ZWR“ ohne Erklärung.

## Ziele

1. **Ein Knopf statt zwei (LLM-Seite).** Gibt es LLM-Projekte und bieten Budgets sofort ein persönliches LLM-Projekt an (`offer && !project` aus `GET /v1/areas/llm/auto-project`), öffnet „Neues LLM-Projekt“ ein Menü mit zwei Einträgen:
   - „Nur für mich“ mit dem Hinweis „Sofort da, ohne Antrag“: legt das persönliche LLM-Projekt an (dieselbe Aktion wie heute im Kasten, inklusive Wieder-Einschalten, wenn es abgelehnt war; dann lautet der Eintrag „Nur für mich (wieder einschalten)“).
   - „Für eine Gruppe“ mit dem Hinweis „Etwa für einen Kurs oder ein Team, mit Mitgliedern“: öffnet den bisherigen Dialog für ein neues LLM-Projekt.
   - Die Antwort nach dem Anlegen (angelegt, mit Link zum Projekt; Fehler) erscheint wie heute als Meldung über der Liste.
   - Ohne Angebot bleibt der Knopf ein einfacher Knopf wie heute.
2. **Der blaue Kasten nur noch ohne LLM-Projekt.** `LlmAutoProjectNotice` erscheint auf der LLM-Seite nur, solange die Seite kein einziges Projekt zeigt. Dann bleibt „Neues LLM-Projekt“ ein schlichter Knopf (variant `default`) ohne Menü, wie heute.
3. **Kein Antragsgrund auf Kachel und Listenzeile.** Der Grund steht nur noch im Seitenpanel (Übersicht). Ein „gehört zu …“ entfällt: Es gibt keine Verbindung zwischen Projekten in den Daten, aus der es sich ableiten ließe.
4. **Verbrauch mit Wort statt Schrägstrich.** Gemessene Balken auf Kachel und Liste lesen „3 von 300 Mio. Tokens je 30 Tage“ (en „3 of 300M tokens per 30 days“) statt „3 / 300 Mio. …“.
5. **Budget benannt.** Die Faktenzeile sagt „Budget ZWR“ bzw. „Budgets A + B“ statt nur der Namen; ein Tooltip zeigt den ganzen Pfad jedes Budgets (`budgetPathText` aus `component-budget-path.jsx`, aus `budget_path` der Zuteilungen). Die Spalte „Bezahlt aus“ der Liste bekommt denselben Tooltip.

## Nicht-Ziele

- Der Kasten „Assistent – nur lesend“ (eigenes Thema).
- Die Startseite und die Karte „Meine Ressourcen“ (`LlmAutoProjectAction`) bleiben, wie sie sind.
- Keine Änderung an Backend oder Daten.

## Ansätze

- **Gewählt:** Menü am vorhandenen `NewProjectButton` (neue optionale Einträge), Kasten an die Projektzahl gebunden. Klein, nutzt die vorhandene Logik von `useLlmAutoProject`.
- Verworfen: den Kasten behalten und nur kleiner machen (zwei Wege blieben nebeneinander); den Kasten in die Liste als leere Kachel „Persönliches Projekt“ (ungewohnt, schwerer zu testen).

## Entschieden von mir

- Abgelehnt ohne Angebot (declined, kein offer) und schon Projekte da: kein Hinweis mehr auf der LLM-Seite. Der Schalter zum Wieder-Einschalten bleibt über den Kasten erreichbar, solange keine Projekte da sind, und über den Link `?llm-auto-project=1`.
- Texte siehe Ziele; neutral, ohne „du“.
