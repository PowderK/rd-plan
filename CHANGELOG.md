## v1.7.1 (Update) - 2026-12-28

### Neu & Verbessert
- **Konfigurierbare RTW-Vorschicht-Warnung** (`feature_prev_shift_warning_<Abteilung>`): Abteilungsspezifisch einstellbar mit 4 frei wählbaren Kombinationen (`Nacht → Tag`, `Nacht → Nacht`, `Tag → Tag`, `Tag → Nacht`). Gilt ausschließlich für RTW-Slots (nicht NEF/ITW), nennt in der Warnmeldung die tatsächlichen Fahrzeugbezeichnungen (z. B. `RTW 4 (Nacht)` → `RTW 4 (Tag)`) und prüft exakt die reale letzte Schicht der Abteilung (nicht ältere individuelle Schichten).
- **Kennzeichnungen in den RTW-/NEF-Dropdowns**:
  - **Bereits am selben Tag eingeteilt**: `✓ Name` (dezentes Grau `#64748b`, Tooltip mit Fahrzeugname/Schichtart; kein Eigen-Treffer im eigenen Slot).
  - **Vorschicht-Warnung**: `⚠ Name` (nur Warndreieck, ohne eigene Textfarbe).
  - **Fachgruppen-Kennzeichnung**: blaue Textfarbe (`#1976d2`, fett) sowie blauer Strich rechts (`borderRight: 3.5px solid #1976d2`) am geschlossenen `<select>`-Feld.
  - **Ü50 & LPAL**: rot (`#dc3545`) bzw. orange (`#fd7e14`) wie im Kontrollkasten.
- **„Wer ist dran?“ (`replacementFinder`)**: Ü50-, LPAL- und Auto-Ü50-Kollegen werden aus dem Nachrücker-Pool und dem Wochenend-Vergleich ausgeschlossen; Kollegen mit Schichtwunsch werden in der regulären Score-Reihenfolge angezeigt (Wunsch-Badge bleibt erhalten).

## Build 1610 - 2026-12-20

- automated build

## v1.7.1 (Build 1611) - 2026-12-23

### Neu & Verbessert
- **Dynamische Nachtdienstquote** (`feature_dynamic_night_quota_<Abteilung>`): Abteilungsspezifische Berechnung der Nachtdienstquote aus dem tatsächlichen RTW-/NEF-Jahresbedarf (ITW bleibt Tag-Dienst und reduziert nicht das Nacht-Soll), integriert in Kontrollkasten-Waage, Tooltip und *„Wer ist dran?“*.
- **ITW-Ärzte aktualisieren**: Neuer Button neben *ITW Automatik* aktualisiert gezielt die Arzt-Zeile (`itw_row_4`) aus dem aktuellen ITW-Dienstplan (inkl. Undo).
- **Gäste nach Abteilung getrennt**: Neue Spalte `guests.department` (inkl. automatischer Migration in `DatabaseManager`), Filterung in Personal, Einteilung und Werte-Übersicht.
- **Azubi-Lehrjahre & Dialog**: Lehrjahr wird nun passend zum Planungsmonat/-datum ermittelt; `editAzubi`-Dialog vergrößert und neu strukturiert; Azubi-Übersicht zeigt farbliche Zeitraum-Badges statt separater Lehrjahr-Spalte.
- **Starter (`start.ps1`)**: Prüft nun neben `Version` auch `Build` aus `version.json` / `build-info.json`, damit lokale App-Caches auch bei neuer Build-Nummer mit gleicher Version aktualisiert werden.

### Behoben
- **HLF-B & Gäste in `MonthTabs`**: HLF-B-Qualifikationszeiträume werden im Kontrollkasten identisch zur Wertetabelle geladen; Gast-Einträge (`g_*`) werden nicht mehr fälschlich als Azubis gezählt (abgesichert durch neuen Konsistenztest).
- **Alte RTW-Schichten Standard-Aufteilung**: `updatePersonnel` überschreibt explizites `null` nicht mehr per `??`; `SettingsMenu` erfasst beim Zurücksetzen nun auch Kolleg:innen mit zukünftigem Startdatum (`2027-01-01`).

## v1.7.0 (Builds 1600–1609+) - 2026-12-20

### Neu & Verbessert
- **Performance & Starter (`start.ps1`)**: Lokales App-Caching in `%LOCALAPPDATA%\RD-Plan\app`, Bulk-DB-/Settings-Caching für SMB-Freigaben sowie automatisches Synchronisieren der `db-config.json` in das lokale App- und `userData`-Verzeichnis.
- **Backup-Konzept**: Tägliches Auto-Backup (max. 1x pro Kalendertag, mit WAL-Checkpoint), Retention-Rotation, automatisches `prerestore`-Backup vor Wiederherstellungen und Admin-only lokaler Spiegel.
- **Berechnung & Abgleich**: Einheitliche monatliche Ü50-/LPAL- und `deptDays`-Logik zwischen Kontrollkasten (`MonthTabs`) und Werte-Übersicht (`ValuesPage`); korrekte Jahressync-Übergabe für zukünftige Abteilungszeiträume (`RosterImporter`).
- **Login & Berechtigungen**: Korrekte Abteilungs-Auflösung bei zukünftigen Zeiträumen und Abteilungs-Auswahldropdown für abteilungsübergreifende `'all'`-User.
- **Dienstplan & UI**: Vollständige Wiederherstellung des `manual_edit`-Status bei Undo/Redo im `DutyRoster`; Umbenennung von *Taucher-Kennzeichnung* in *Fachgruppen-Kennzeichnung*.
- **Qualitätssicherung & CI**: Einrichtung von 8 Vitest-Regressionstestsuiten mit anonymisierter Referenz-DB (`tests/fixtures/referenceDb.ts`) und GitHub Actions Test-Gate (Node 22 + Electron-Test-Stub).

## Build 1609 - 2026-12-19

- automated build

## Build 1608 - 2026-12-19

- automated build

## Build 1607 - 2026-12-19

- automated build

## Build 1606 - 2026-12-18

- automated build

## Build 1605 - 2026-12-18

- automated build

## Build 1604 - 2026-12-18

- automated build

## Build 1603 - 2026-12-18

- automated build

## Build 1602 - 2026-12-18

- automated build

## Build 1601 - 2026-12-18

- automated build

## Build 1600 - 2026-12-16

- automated build

## Build 1599 - 2026-12-08

- automated build

## Build 1598 - 2026-12-08

- automated build

## Build 1597 - 2026-12-08

- automated build

## v1.7.0 (Build 1596) - 2026-12-08

### Neu & Verbessert
- **Abteilungsübergreifendes Personal (`all`)**: Unterstützung für abteilungsübergreifende Zuordnung in Personalzeiträumen (`addPerson`, `editPerson`, `getPersonnel`, `personPeriods`), ohne `'all'` im Abteilungs-Auswahldropdown anzuzeigen.
- **Abteilungsspezifisches Wochenend-Tracking**: `show_weekend_shifts` und alle `weekend_*`-Definitionen werden pro Abteilung gespeichert und in `SettingsMenu`, `MonthTabs` (inkl. Live-Reload) und `carryoverCalculator` ausgewertet.
- **ITW als Tag-Schicht je Abteilung**: Neue abteilungsspezifische Option, ITW-Dienste ausschließlich als Tag-Schicht zu werten.
- **Personal-Zeitraumfilter**: Im Menü *Personal* (`PersonnelOverview`) greift die Filterung nun erst am Ende eines Zeitraums, sodass Kolleg:innen mit zukünftigem Eintrittsdatum (z. B. 01.01.2027) bereits vorab sichtbar und bearbeitbar sind.
- **Automatische DB-Bereinigung**: Dubletten-Erkennung beim Start an der Personalnummer (H-Nummer) statt am Namen ausgerichtet.
- **Abteilungs-Isolation & Versionsabgleich**: `availableYears` in `MonthTabs` und `ValuesPage` wird strikt nach aktueller Abteilung gefiltert (korrekte Anzeige der Spalte **Alt** in der 2. Abteilung); `BUILD_INFO.version` auf `1.7.0` synchronisiert.

## Build 1596 - 2026-12-08

- automated build

## Build 1595 - 2026-12-08

- automated build

## Build 1594 - 2026-12-08

- automated build

## Build 1593 - 2026-12-08

- automated build

## Build 1592 - 2026-12-08

- automated build

## Build 1591 - 2026-12-08

- automated build

## Build 1590 - 2026-12-08

- automated build

## Build 1589 - 2026-12-08

- automated build

## Build 1588 - 2026-12-03

- automated build

## Build 1587 - 2026-12-03

- automated build

## Build 1586 - 2026-12-03

- automated build

## Build 1585 - 2026-11-30

- automated build

## Build 1584 - 2026-11-30

- automated build

## Build 1583 - 2026-11-30

- automated build

## Build 1582 - 2026-11-30

- automated build

## Build 1581 - 2026-11-30

- automated build

## Build 1580 - 2026-11-30

- automated build

## Build 1579 - 2026-11-30

- automated build

## Build 1578 - 2026-11-30

- automated build

## Build 1577 - 2026-11-29

- automated build

## Build 1576 - 2026-11-29

- automated build

## Build 1575 - 2026-11-29

- automated build

## Build 1574 - 2026-11-29

- automated build

## Build 1573 - 2026-11-29

- automated build

## Build 1572 - 2026-11-29

- automated build

## Build 1571 - 2026-11-29

- automated build

## Build 1570 - 2026-11-29

- automated build

## Build 1569 - 2026-11-29

- automated build

## Build 1568 - 2026-11-29

- automated build

## Build 1567 - 2026-11-29

- automated build

## Build 1566 - 2026-11-29

- automated build

## Build 1565 - 2026-11-29

- automated build

## Build 1564 - 2026-11-28

- automated build

## Build 1563 - 2026-11-28

- automated build

## Build 1562 - 2026-11-28

- automated build

## Version 1.6.5 - 2026-11-28

- **Jahresübertrag von Schichtguthaben und -rückständen (Kein Nullen zum Jahresende)**:
  - Neues Feature pro Abteilung konfigurierbar: Schichtsalden (Guthaben sowie noch zu fahrende Schichten / Defizit) werden am Jahresende nicht mehr genullt, sondern ins Folgejahr übertragen.
  - **1-Klick-Jahresübernahme aus dem Vorjahr**: Sowohl im Menü *Features* als auch direkt in der Menüleiste der Monats-Einteilung (`🔄 Übertrag aus Vorjahr`) können die Vorjahres-Salden aller Kollegen mit einem Klick berechnet und nach einer übersichtlichen Vorschau verbindlich ins neue Jahr übernommen werden.
  - Das persönliche Soll-Ist-Konto, die Rest-Spalte im Kontrollkasten sowie die Kandidatenbewertung bei der Nachrückersuche („Wer ist dran?“) berücksichtigen den Übertrag nahtlos.
  - Manuelle Korrektur- und Ansichtsmöglichkeit des Jahresübertrags direkt in den Mitarbeiterstammdaten (`Mitarbeiter bearbeiten`).
- **Erweiterung Alte RTW-Schichten (Dynamische Anrechnung & Tag/Nacht-Trennung)**:
  - Bei aktivem Jahresübertrag können alte RTW-Schichten aus Altsystemen getrennt nach ☀️ Tag- und 🌙 Nachtschichten erfasst werden.
  - Dynamische Soll-Anrechnung: Sobald ein Mitarbeiter sein regulär berechnetes Jahres-Soll erreicht hat, wird jede weitere gefahrene Schicht chronologisch auf das Jahres-Soll addiert, bis alle offenen Altschichten (nach Tag bzw. Nacht) getilgt sind.
  - Detaillierte Transparenz im Kontrollkasten: Anzeige und Tooltip der verbleibenden alten Schichten aufgeschlüsselt nach Tag und Nacht sowie Ausweisung des effektiven Jahres-Solls (`Basis-Soll + Tilgung`).

## Build 1561 - 2026-11-19

- automated build

## Build 1560 - 2026-11-19

- automated build

## Build 1559 - 2026-11-08

- automated build

## Version 1.6.4 - 2026-11-08

- **Intelligente Nachrücker-Suche bei RTW- und NEF-Ausfall („Wer ist dran?“-Funktion)**:
  - **Zentraler Workflow**: Aufruf über den Button `🔍 Wer ist dran?` in der Menüleiste der Monats-Einteilung mit Schnellauswahl für Datum, Fahrzeug (RTW & NEF) und Schicht/Position.
  - **Gleichbehandlung aller Rettungsfahrzeuge**: RTW und NEF werden bei Einsatzzahlen, Ruhezeiten, Tag/Nacht- und Wochenend-Statistiken gemeinsam als Rettungsfahrzeuge gewertet (ITW bleibt separat).
  - **Persönliches Soll-Ist-Konto als oberste Priorität (Dimension 1)**: Direkte Berücksichtigung des echten Schichtdefizits bzw. Nachholbedarfs (inkl. Teilzeit, Elternzeit etc.).
  - **Ausgewogenes 5-Dimensionen-Scoring (Stufe 2)**: Nachvollziehbare Boni und Abzüge nach Schichtsaldo, Tag/Nacht-Balance, Erholungsabstand/Vorschicht, Abstinenz und Wochenend-Ausgleich.
  - **Filterregeln (Stufe 1)**: Harter Ausschluss bei Ruhezeitkonflikten (z. B. RTW-/NEF-Nachtschicht im vorherigen Wachdienst), fehlender Qualifikation oder Doppelbelegung.
  - **Konfiguration unter Features**: Aktivierung, Filteroptionen und Punkteskalen sind abteilungsbezogen im Menüpunkt *Features* anpassbar.
  - **1-Klick-Zuweisung**: Direkte Zuweisung des am besten geeigneten Kandidaten ohne Umwege.

- **ITW-Einteilungs- und Vorplanungs-Optimierungen**:
  - Erweiterte Automatik und Konfliktdialoge bei der Schichtübernahme.
  - Farblich hervorgehobene eigene Abteilung und Abteilungsfarben bei Tausch- und Rotationsphasen.

## Build 1558 - 2026-11-08

- automated build

## Build 1557 - 2026-11-08

- automated build

## Build 1556 - 2026-11-08

- automated build

## Build 1555 - 2026-11-08

- automated build

## Build 1554 - 2026-11-08

- automated build

## Build 1553 - 2026-11-08

- automated build

## Build 1552 - 2026-11-08

- automated build

## Build 1551 - 2026-10-29

- automated build

## Version 1.6.3 - 2026-10-29

- **Zuverlässiger Verfügbarkeits-Abgleich zwischen ITW- und RTW/NEF-Einteilung (Bugfix)**:
  - **Sperre für bereits eingeteilte ITW-Kollegen**: Ein Kollege, der an einem Datum bereits in der ITW-Einteilung aufgestellt ist (Fahrzeugführer `itw_row_1`, Maschinist `itw_row_2` oder Azubi `itw_row_3`), wird beim Klick auf seinen Namen im Kontrollkasten in der RTW-Einteilung nicht mehr fälschlicherweise als verfügbar (grüner Tagesspalten-Kopf) angezeigt.
  - **Reziproke Sperre in der ITW-Ansicht**: Ein Kollege, der bereits auf einem RTW- oder NEF-Fahrzeug eingeteilt ist, wird im ITW-Rack nicht mehr als verfügbar vorgeschlagen oder hervorgehoben.
  - **Schichtcode-Trennung (`evalMode`)**: Reine ITW-Schichtcodes (wie `IW` mit `evalMode === 'itw'`) werden in der RTW-Kandidaten- und Verfügbarkeitsprüfung konsequent ausgeschlossen und nur noch im ITW-Kontext berücksichtigt.
  - **Konsistente Datumsfilterung**: Klick auf ein Datum in der Spaltenkopfzeile filtert den Kontrollkasten nun modusspezifisch exakt nach Schichtcode-Eignung (RTW vs. ITW).

- **Performance-Schutz & Ladeindikator für Netzwerkfreigaben (Neue Funktion)**:
  - **Dezenter Status-Badge**: Im fixierten Header der Monats-Einteilung und des Dienstplans informiert ein schlanker, animierter Indikator dezent über aktive Datenbankvorgänge (`Daten werden geladen...` bei Abfragen / `Speichere in Datenbank...` bei Schreibvorgängen).
  - **Schreibschutz & Fehleingaben-Prävention (`isBusy`)**:
    - Während Datenabfragen und Speichervorgängen über langsame Netzwerkpfade wird der Tabellenbereich dezent abgeblendet (`opacity: 0.72`, `pointerEvents: none`, `cursor: wait`), um unvollständige Eingaben oder Race-Conditions zuverlässig zu verhindern.
    - Interaktive Steuerelemente (Dropdowns, Monats-Tabs, Jahr-Auswahl, Automatik-Buttons, Import/Sync, Status-Checkbox sowie Undo/Redo) sind währenddessen gesperrt.
    - Alle Mutations-Handler besitzen direkte Abbruch-Bedingungen (`if (!canWrite || isBusy) return;`), wodurch doppelte oder asynchrone Writes ausgeschlossen werden.

## Build 1550 - 2026-10-28

- automated build

## Version 1.6.2 - 2026-10-28

- **Automatische ITW-Einteilung im Monatsplan**:
  - **1-Klick-Zuweisung für den gesamten Monat**: Automatische Ermittlung und Besetzung der ITW-Schichten (Fahrzeugführer, Maschinist, Notarzt) anhand der hinterlegten ITW-Vorplanung und den `IW`-Diensten im Monatsdienstplan.
  - **Priorität für die eigene Abteilung**: Kollegen der aktiven Abteilung mit hinterlegtem `IW` werden prioritär an ihrer Vorplanungs-Position platziert.
  - **Interaktiver Klärungsdialog bei Abweichungen & Doppelbelegungen**:
    - Weicht ein Kollege mit `IW` von der Vorplanung ab, wird gezielt nach der Rolle (FzF oder Ma) gefragt.
    - Haben zwei Kollegen der eigenen Abteilung ein `IW`, fragt der Dialog nach der Zuweisung von Fahrzeugführer (`itw_row_1`) und Maschinist (`itw_row_2`).
  - **Farbliche Kennzeichnung der Abteilungen (Eigene & Fremde)**:
    - Fremde Kollegen werden nun in ihrer echten Abteilungsfarbe (Rot = 1. Abt., Blau = 2. Abt., Grün = 3. Abt.) dargestellt anstelle einer pauschalen Blaufärbung.
    - Die **aktuelle/eigene Abteilung** wird in der ITW-Einteilung ebenfalls farblich im Abteilungsfarbton hinterlegt (solider Rand, kräftige Schrift; Fremdabteilungen mit gestricheltem Rahmen und kursiver Schrift).
    - Streng isoliert: Reguläre RTW- und NEF-Zeilen bleiben unverändert.
  - **Fremdabteilungen als Info (ohne RTW-Berechnung)**: Verbleibende offene Planstellen werden mit Vorplanungs-Kollegen fremder Abteilungen belegt. Diese fließen **nicht** in die RTW-Berechnung des Kontrollkastens ein.
  - **Automatische Übernahme des Notarztes**: Notärzte aus dem ITW-Dienstplan werden automatisch in die Arzt-Zeile (`itw_row_4`) übernommen (violett hervorgehoben, reine Info).
  - **Aufgeräumter Header-Aufruf**: Zentraler Button *„ITW Automatik“* in der Header-Leiste; redundanter Button innerhalb des Tabs entfernt.
  - **Vollständige Undo-Historie**: Alle automatischen ITW-Zuweisungen können jederzeit über die Rückgängig-Funktion zurückgerollt werden.

- **Windows Focus-Bugfix nach Anwendungswechsel (z. B. Alt+Tab zu Excel/Word)**:
  - Behebung des Problems, dass Eingabefelder (wie Personalnummer / H-Nummer in den Personaleinstellungen) nach dem Wechsel zu einer externen Software und Zurückkehren in RD-Plan keinen Fokus mehr erhielten.
  - Deaktivierung der Menüleisten und `autoHideMenuBar` auf allen Dialog- und Editorfenstern (verhindert das Fangen des Fokus durch den Windows-Menümodus bei Alt+Tab).
  - Globaler WebContents-Fokus-Sync bei Fensteraktivierung.
  - Capture-Klickabsicherung im Preload-Script zur sofortigen Fokussierung von `<input>`, `<textarea>`, `<select>` und `<label>`.

- **Dynamische Rest V-Kapazitätsanzeige im Kontrollkasten**:
  - **Monatsabhängige Schwellenwerte**: Die Schwellenwerte für die Ampelfarben (Rot, Gelb, Grün) der Restkapazität (Rest V) skalieren nun dynamisch mit den verbleibenden Monaten im Planungsjahr:
    - Im letzten Planungsmonat (Dezember) genügt bereits ein Puffer von $\ge 1$ Schicht für den grünen Status (`#34c759`).
    - Ein Puffer von genau $0$ Schichten (auf Kante genäht, kein Ausfallpuffer) wird gelb (`#f59e0b`) dargestellt.
    - Erst ein echtes rechnerisches Defizit ($< 0$) schaltet auf Rot (`#ef4444`).
    - In früheren Monaten (Januar bis November) skalieren die Schwellenwerte kontinuierlich mit der Restmonatszahl und dem Teilzeitfaktor.
  - **Weiß-Status bei Sollerfüllung**: Hat ein Kollege sein Jahressoll bereits erfüllt oder ist im Plus, wird die Rest V-Anzeige auf eine neutrale weiße Kachel mit dezentem Rahmen umgeschaltet.
  - **Ruhiges Kachel-Design**: Feste Farbkacheln anstelle unübersichtlicher schrumpfender Fortschrittsbalken.
  - **Erweiterter Tooltip**: Beim Überfahren der Kachel werden freie Schichten, noch benötigte Schichten, Puffer (`+X Schichten`), Status und aktive Monatsschwellen angezeigt.

- **ITW-Vorplanung: Intelligenter Abteilungstausch & Schichtnachführung**:
  - Beim Ändern der Abteilungszuordnung einer Planstelle (FzF 1, FzF 2 oder Maschinist) in den Phasen 1–3 tauschen die beiden beteiligten Positionen automatisch ihre Abteilungen.
  - Bereits eingeteilte Kollegen der Abteilung werden automatisch auf die neue Position übertragen.
  - Die Dienstplan-Schichten (IW) werden für alle beteiligten Kollegen automatisch auf die neuen Schichttage aktualisiert.

- **Bugfix Grundqualifikation Rettungsdienst**:
  - Korrektur der Zeitraumprüfung in Einteilung, Dienstplan, Werte-Übersicht und Ü50-Modal, sodass Mitarbeiter ohne aktive Rettungsdienst-Grundqualifikation nicht mehr fälschlicherweise zur Einteilung angeboten werden.

## Build 1549 - 2026-10-26

- automated build

## Build 1548 - 2026-10-26

- automated build

## Build 1547 - 2026-10-26

- automated build

## Version 1.6.1 - 2026-10-26

- **Automatische 50. Geburtstags-Erkennung & Ü50-Planungsentscheidung**:
  - **Geburtsdatum-Erfassung**: Neues Feld „Geburtsdatum“ beim Anlegen und Bearbeiten von Personal.
  - **Taggenaue 50. Geburtstags-Berechnung**: Automatische Ermittlung des exakten Datums des 50. Geburtstags.
  - **Automatische Herausnahme aus der RTW-Berechnung**: Sobald ein Mitarbeiter 50 Jahre alt wird, scheidet er automatisch taggenau aus der regulären RTW-Berechnung und Besetzungsoptionen aus, sofern er nicht als Ü50 übernommen wird. Bereits ab Jahresbeginn wird die Grenze in der Anwesenheitsgewichtung taggenau berücksichtigt.
  - **Planer-Benachrichtigung 35 Tage im Voraus**: Beim ersten Login eines RTW-Planers 35 Tage vor dem 50. Geburtstag eines Kollegen erscheint ein schlanker, dezenter Entscheidungsdialog ohne störende Emojis:
    - *Als Ü50er in der RTW-Planung belassen*: Kollege unterstützt das Team weiterhin wie ein Azubi (Jahres-Soll = 0, Entlastung der Abteilung).
    - *Ab 50. Geburtstag aus der Liste entfernen*: Terminiert die Rettungsdienst-Qualifikation zum 50. Geburtstag.
  - **Konfigurierbarer Feature-Toggle**: Unter *Einstellungen* $\rightarrow$ *Features* kann die Funktion *„Automatische Ü50-Berechnung“* bei Bedarf flexibel deaktiviert werden.
  - **Saubere Benutzeroberfläche**: Vollständige Entfernung von Emojis und Symbolen im Dialog und in der Personalverwaltung für ein aufgeräumtes Erscheinungsbild.
  - **Jahressoll-Stabilität**: Nahtlose Integration in die ganzjährige Hamilton-Sollwertberechnung (keine unerwünschten Sollwert-Sprünge bei Monatswechseln).

## Build 1544 - 2026-10-20

- **ITW-Vorplanung**: Manuelle Abteilungszuordnung je Phase für ITW-Planer
  - ITW-Planer (`write_all`) können nun über ein Dropdown direkt an jeder einzelnen ITW-Phase und Planstelle (FzF 1, FzF 2, Maschinist) die zuständige Abteilung manuell anpassen.
  - Der in den Einstellungen hinterlegte Grund-Loop (`itw_rotation_pattern`) bleibt davon unberührt und unabhängig.
  - Manuell geänderte Positionen werden optisch hervorgehoben und können per `↺`-Button jederzeit wieder auf den Standard-Loop zurückgesetzt werden.
  - Bei bereits eingeteiltem Personal werden die Dienstplan-Schichten (IW) nach Bestätigung automatisch auf die Schichttage der neuen Abteilung aktualisiert.

## Build 1543 - 2026-09-29

- automated build

## Build 1542 - 2026-09-29

- automated build

## Build 1541 - 2026-09-29

- automated build

## Build 1540 - 2026-09-29

- automated build

## Version 1.6.0 - 2026-09-29

- **ITW-Vorplanung & Mitarbeiter-Self-Service**:
  - **Personalisierte Lücken-Übersicht**: Mitarbeiter mit Selbsteintragungsrechten (`canWriteOwn`) sehen im Modal und im Header-Zähler ausschließlich die freien Phasen der eigenen Abteilung, für die sie qualifiziert sind.
  - **1-Klick-Selbsteintragung**: Direktes Eintragen über den Button *„Mich eintragen“* in der Lücken-Übersicht.
  - **Reduzierte Oberfläche für Mitarbeiter**: Ausblenden irrelevanter Filter (Abteilung/Rolle) und des PDF-Export-Buttons bei einfachen Schreibrechten für maximale Übersichtlichkeit.
  - **1-Seiten-PDF-Export für Planer**: Kompakter DIN-A4-Export der Vorplanung im Kachel-Design mit Phasen- und Abteilungsfarben.
  - **Qualifikationsfilterung & Admin-Übersteuerung**: Intelligente Ausblendung unqualifizierter Mitarbeiter im Dropdown und Übersteuerungsmöglichkeit mit Bestätigungshinweis für Planer (`canWriteAll`).
- **Rollen & Rechte**:
  - Rollenrechte für den ITW-Dienstplan auf `Lesen` (nur eigene Zeile) und `Alle Lesen` (alle Zeilen) umgestellt.
- **Dokumentation**:
  - Neuer Planer-Leitfaden [ANLEITUNG-ITW-PLANER.md](file:///Users/benni/RD-Plan/ANLEITUNG-ITW-PLANER.md) und überarbeitete Mitarbeiter-Anleitung [ANLEITUNG-ITW-VORPLANUNG.md](file:///Users/benni/RD-Plan/ANLEITUNG-ITW-VORPLANUNG.md).

## Build 1539 - 2026-09-27

- automated build

## Build 1538 - 2026-09-26

- automated build

## Version 1.5.6 - 2026-09-26

- **ITW-Vorplanung**:
  - **Lücken-Übersicht (Gaps-Modal)**: Übersicht aller unbesetzten ITW-Phasen mit Filterung nach Abteilung/Rolle, direkter Schnelleinteilung und Klick-Sprung zur Phase.
  - **1-Seiten PDF-Export**: Vollständiger PDF-Export der Vorplanung im responsiven Kachel-Layout mit Farbcodierung und optimierter Platznutzung auf genau einer Seite.
  - **Dropdown-Filterung nach ITW-Qualifikation**: Mitarbeiter ohne ITW-Qualifikation (weder ITW-Fahrzeugführer noch ITW-Maschinist) werden vollständig aus dem Zuweisungs-Dropdown ausgeblendet.
  - **Qualifikations-Übersteuerung für Planer (`canWriteAll`)**: Benutzer mit vollen Schreibrechten können Kollegen bei Bedarf flexibel übersteuern; fehlende Teilqualifikationen werden optisch hervorgehoben (`FzF fehlt` / `Ma fehlt`) und beim Zuweisen mit einem Bestätigungshinweis versehen.
- **ITW-Dienstplan & Rechteverwaltung**:
  - Rollenrechte für ITW-Dienstplan auf `Lesen` (nur eigene Zeile) und `Alle Lesen` (alle Zeilen) umgestellt.
  - Berechtigungsprüfung im `auth-service` und `database-manager` überarbeitet, sodass Benutzer mit reinem Leserecht nur ihre eigene Zeile sehen.

## Build 1537 - 2026-09-26

- automated build

## Build 1536 - 2026-09-26

- automated build

## Build 1535 - 2026-09-26

- automated build

## Build 1534 - 2026-09-26

- automated build

## Build 1533 - 2026-09-26

- automated build

## Build 1532 - 2026-09-26

- automated build

## Build 1531 - 2026-09-26

- automated build

## Build 1530 - 2026-09-25

- automated build

## Build 1529 - 2026-09-25

- automated build

## Build 1528 - 2026-09-25

- automated build

## Build 1527 - 2026-09-25

- automated build

## Build 1526 - 2026-09-25

- automated build

## Build 1525 - 2026-09-25

- automated build

## Build 1524 - 2026-09-25

- automated build

## Build 1523 - 2026-09-25

- automated build

## Build 1522 - 2026-09-25

- automated build

## Build 1521 - 2026-09-25

- automated build

## Build 1520 - 2026-09-25

- automated build

## Build 1519 - 2026-09-22

- automated build

## Build 1518 - 2026-09-22

- automated build

## Build 1517 - 2026-09-22

- automated build

## Build 1516 - 2026-09-22

- automated build

## Build 1515 - 2026-09-22

- automated build

## Build 1514 - 2026-09-22

- automated build

## Build 1513 - 2026-09-22

- automated build

## Build 1512 - 2026-09-22

- automated build

## Build 1511 - 2026-09-22

- automated build

## Build 1510 - 2026-09-22

- automated build

## Build 1509 - 2026-09-22

- automated build

## Build 1508 - 2026-09-22

- automated build

## Build 1507 - 2026-09-22

- automated build

## Build 1506 - 2026-09-22

- automated build

## Build 1505 - 2026-09-22

- automated build

## Build 1504 - 2026-09-22

- automated build

## Build 1503 - 2026-09-22

- automated build

## Build 1502 - 2026-09-22

- **Taucher-Funktionalität konsolidiert**: Datumszeilen-Zähler entfernt; visuelle Taucher-Kennzeichnung (blauer Markierungsstrich im Kontrollkasten, Dienstplan und Werteübersicht) sowie der *Features*-Toggle bleiben wie gewohnt aktiv.
- **Dienstplan-Auswertung**: Korrigierte Auswertung für Abwesenheiten (`off`-Status vor `any`) sowie Ausschluss importierter Textschichten aus Fahrzeugeinteilungen.
- **macOS Klick-Optimierung**: `acceptFirstMouse: true` für direkte Klickreaktion auf Buttons und Menüs aus dem Hintergrund.

## Build 1499 - 2026-09-22

- automated build

## Build 1498 - 2026-09-22

- automated build

## Build 1497 - 2026-09-22

- automated build

## Build 1496 - 2026-09-22

- automated build

## Build 1495 - 2026-09-22

- automated build

## Build 1494 - 2026-09-22

- automated build

## Build 1493 - 2026-09-22

- automated build

## Build 1492 - 2026-09-22

- automated build

## Build 1491 - 2026-09-22

- automated build

## Build 1490 - 2026-09-22

- automated build

## Build 1489 - 2026-09-22

- automated build

## Build 1488 - 2026-09-22

- automated build

## Build 1487 - 2026-09-22

- automated build

## Build 1486 - 2026-09-22

- automated build

## Build 1485 - 2026-09-22

- automated build

## Build 1484 - 2026-09-22

- automated build

## Build 1483 - 2026-08-30

- automated build

## Build 1482 - 2026-08-30

- automated build

## Build 1481 - 2026-08-30

- automated build

## Build 1480 - 2026-08-30

- automated build

## Build 1479 - 2026-08-30

- automated build

## Build 1478 - 2026-08-30

- automated build

## Build 1477 - 2026-08-24

- **Azubi-Verwaltung – Automatische zeitraumgesteuerte Aktivierung**:
  - **Vollautomatische Statusberechnung**: Azubis werden nun basierend auf ihren Ausbildungszeiträumen (`azubi_periods`) automatisch als *Aktiv* bzw. *Inaktiv* eingestuft.
  - **Automatisches Auslaufen**: Endet der aktuelle Zeitraum und liegt kein weiterer Zeitraum vor, wird der Azubi automatisch als inaktiv geführt.
  - **Erweiterung & Reaktivierung**: Sobald ein neuer Zeitraum (weiteres Lehrjahr oder Praktikum) angelegt oder verlängert wird und das aktuelle Datum umfasst, ist der Azubi sofort wieder aktiv.
  - **Reine Statusanzeige**: Die manuelle Umschaltung wurde durch eine dezente, übersichtliche Statusanzeige (Badge `Aktiv` bzw. `Inaktiv`) in der Personalübersicht abgelöst.
  - **Datenbank & Migration**: Korrektur der SQLite- und PostgreSQL-Schemas sowie automatischer Tabellenmigrationen für die Spalte `active` in der Tabelle `azubis`.

## Build 1473 - 2026-08-24

- automated build

## Build 1472 - 2026-08-24

- automated build

## Build 1471 - 2026-08-24

- **Wertetabelle – Ampelsystem & Nullen-Kennzeichnung**:
  - Farbliche Ampelkennzeichnung für `Soll | Ist`-Werte:
    - 🟢 **Grün**: Soll exakt erreicht (`Ist == Soll` bei Soll > 0).
    - 🔵 **Blau**: Plus-Schichten / Überhang (`Ist > Soll`).
    - 🟠 **Orange**: Geringes Defizit (`Ist == Soll - 1`).
    - 🔴 **Rot**: Größeres Defizit (`Ist < Soll - 1` oder `0` geleistet bei Soll > 0).
    - ⚪ **Grau (`#94a3b8`)**: Dezent graue Darstellung für Nullen (`0 | 0`) und dienstfreie Monate für eine aufgeräumte, kontraststarke Übersicht.
    - 🟣 **Indigo**: Zusatzschichten ohne festes Monatssoll.
  - Kompakte Ampel-Legende im Seitenkopf der Wertetabelle.
  - Detaillierte Mouseover-Tooltips mit Delta-Angaben je Zelle.
- **Wertetabelle – Fallback-Zeilen für gelöschte Kollegen & Azubis**:
  - Vollständige Erhaltung aller Schichtdaten in der Datenbank ohne Datenbereinigung.
  - Automatische, transparente Fallback-Zeilen (`Gelöschter Azubi (ID X)` und `Gelöschter Mitarbeiter (ID X)`) für alle Schichten im Dienstplan, deren IDs keinem aktiven Datensatz mehr zugeordnet sind.
  - Exakte Übereinstimmung aller Einzelzeilen mit den berechneten Gesamt-KPIs.
- **Personalverwaltung – 1-Klick Inaktivschaltung für Azubis**:
  - Neuer Status `Aktiv` / `Inaktiv` für Azubis (inkl. Datenbankmigration `active INTEGER DEFAULT 1` auf der Tabelle `azubis`).
  - 1-Klick-Statusbadge in der Azubi-Tabelle zum schnellen Umschalten.
  - Standardmäßiges Ausblenden inaktiver Azubis zur Verkürzung der Liste; Einblenden und Reaktivieren über Checkbox *„Inaktive anzeigen“*.

## Build 1469 - 2026-08-22

- automated build

## Version 1.5.4 (Build 1468) - 2026-08-22

- **ITW-Schichtfolgen & Abteilungszuordnung**:
  - Behebung der ITW-Musterzuordnung im ITW-Dienstplan (`ItwDienstplanTab.tsx`) und in der ITW-Vorplanung (`ItwVorplanungTab.tsx`): Kollegen unterschiedlicher Abteilungen erhalten bei einer Phasenzuweisung nun exakt die ITW-Schichtfolge ihrer jeweiligen Abteilung.
  - Fehlerbereinigung beim Speichern von ITW-Schichtfolgen in den Einstellungen (`department`-Attribut wird nun konsistent gespeichert und normalisiert).
  - Automatisches Bereinigen fehlerhafter automatischer ITW-Einträge bei Abteilungsänderungen.
- **Einstellungsmenü & Seitenleiste**:
  - Einstellungskategorien (Allgemein, Dienstplan, Features, ITW, Qualifikationen, Rollen & Rechte, Verlauf) wurden als einklappbarer Ordnerbaum direkt in die Seitenleiste integriert.
  - Das Einstellungs-Untermenü ist standardmäßig eingeklappt und öffnet sich bei Aktivierung der Einstellungen oder per Klick auf den Pfeil-Button.
  - Die redundante horizontale Reiterleiste am oberen Rand der Einstellungsseite wurde entfernt für maximale Übersichtlichkeit und Arbeitsfläche.
  - Entfernung des redundanten Abteilungs-Umschalters im ITW-Einstellungsreiter (es gilt automatisch die im Hauptmenü ausgewählte Abteilung).
- **Personal- und Fahrzeugmenü**:
  - Personal und Fahrzeuge sind als eigenständige Hauptmenüpunkte direkt im Seitenmenü verankert.

## Build 1464 - 2026-08-20

- automated build

## Build 1463 - 2026-08-20

- **Wertetabelle & Soll/Ist-Berechnung**:
  - Vereinheitlichung der Berechnungslogik zwischen Kontrollkasten und Wertetabelle (`ValuesPage.tsx`) über `calculateTargetsWithDetails` und `computeAssignedShiftsPerPerson`.
  - Behebung des Schichtmuster-Parsings (`p.pattern.split(',')`) und der UTC-Datumsverarbeitung in der Wertetabelle, sodass alle Abteilungstage vollständig erfasst werden.
  - Spaltenreihenfolge in Abschnitt 2 der Wertetabelle einheitlich auf `Soll | Ist` angepasst (passend zum Kontrollkasten).
  - Transparente Detailaufschlüsselung der Hamilton-Berechnung im Popup beim Klick auf den Namen.
- **Fahrzeug-Validierung & Zeiträume (Reserveretter-Support)**:
  - Striktes Fallback in Datenbank-Adapter (`getRtwVehicleActivations` / `getNefVehicleActivations`) und Berechnungs-Engine: Fahrzeuge ohne hinterlegte aktive Zeiträume sind standardmäßig inaktiv und fließen nicht in die Soll-Positionen ein.
  - In `MonthTabs.tsx` prüfen Regel- und Reserve-Fahrzeuge einheitlich `isActiveInMonth`, um leere Tabellenspalten zu vermeiden.
- **DB-Validierungsskript**:
  - Neues Skript `scripts/validate-calculations.js` (`npm run validate`) zur automatisierten Validierung aller Soll/Ist-Werte, Qualifikationen und Fahrzeugzeiträume direkt gegen die SQLite-Datenbank.


## Build 1460 - 2026-08-15

- automated build

## Build 1459 - 2026-08-15

- automated build

## Build 1458 - 2026-08-05

- automated build

## Build 1457 - 2026-07-26

- automated build

## Build 1456 - 2026-06-30

- automated build

## Build 1455 - 2026-06-22

- automated build

## Build 1454 - 2026-06-22

- automated build

## Build 1453 - 2026-06-22

- automated build

## Build 1452 - 2026-06-22

- automated build

## Build 1451 - 2026-06-22

- automated build

## Build 1450 - 2026-06-22

- automated build

## Build 1449 - 2026-06-22

- automated build

## Build 1448 - 2026-06-22

- automated build

## Build 1447 - 2026-06-22

- automated build

## Build 1446 - 2026-06-22

- automated build

## Build 1445 - 2026-06-22

- automated build

## Build 1444 - 2026-06-22

- automated build

## Build 1443 - 2026-06-22

- automated build

## Build 1442 - 2026-06-20

- automated build

## Build 1441 - 2026-06-20

- automated build

## Build 1440 - 2026-06-20

- automated build

## Build 1439 - 2026-06-20

- automated build

## Build 1438 - 2026-06-20

- automated build

## Build 1437 - 2026-06-20

- automated build

## Build 1436 - 2026-06-20

- automated build

## Build 1435 - 2026-06-20

- automated build

## Build 1434 - 2026-06-20

- automated build

## Build 1433 - 2026-06-20

- automated build

## Build 1432 - 2026-06-20

- automated build

## Build 1431 - 2026-06-14

- automated build

## Build 1430 - 2026-06-14

- automated build

## Build 1429 - 2026-06-14

- automated build

## Build 1428 - 2026-06-14

- automated build

## Build 1427 - 2026-06-14

- automated build

## Build 1426 - 2026-06-14

- automated build

## Build 1425 - 2026-06-14

- automated build

## Build 1424 - 2026-06-14

- automated build

## Build 1423 - 2026-06-14

- automated build

## Build 1422 - 2026-06-14

- automated build

## Build 1421 - 2026-06-14

- automated build

## Build 1420 - 2026-06-01

- automated build

## Build 1419 - 2026-06-01

- automated build

## Build 1418 - 2026-06-01

- automated build

## Build 1417 - 2026-06-01

- automated build

## Build 1416 - 2026-06-01

- automated build

## Build 1415 - 2026-06-01

- automated build

## Build 1414 - 2026-06-01

- automated build

## Build 1413 - 2026-06-01

- automated build

## Build 1412 - 2026-06-01

- automated build

## Build 1411 - 2026-06-01

- automated build

## Build 1410 - 2026-06-01

- automated build

## Build 1409 - 2026-06-01

- automated build

## Build 1408 - 2026-06-01

- automated build

## Build 1407 - 2026-06-01

- automated build

## Build 1406 - 2026-06-01

- automated build

## Build 1405 - 2026-06-01

- automated build

## Build 1404 - 2026-06-01

- automated build

## Build 1403 - 2026-06-01

- automated build

## Build 1402 - 2026-06-01

- automated build

## Build 1401 - 2026-06-01

- automated build

## Build 1400 - 2026-06-01

- automated build

## Build 1399 - 2026-06-01

- automated build

## Build 1398 - 2026-06-01

- automated build

## Build 1397 - 2026-06-01

- automated build

## Build 1396 - 2026-06-01

- automated build

## Build 1395 - 2026-06-01

- automated build

## Build 1394 - 2026-05-31

- automated build

## Build 1393 - 2026-05-30

- automated build

## Build 1392 - 2026-05-30

- automated build

## Build 1391 - 2026-05-30

- automated build

## Build 1390 - 2026-05-30

- automated build

## Build 1389 - 2026-05-30

- automated build

## Build 1388 - 2026-05-30

- automated build

## Build 1387 - 2026-05-30

- automated build

## Build 1386 - 2026-05-30

- automated build

## Build 1385 - 2026-05-16

- automated build

## Build 1384 - 2026-05-14

- automated build

## Build 1383 - 2026-05-14

- automated build

## Build 1382 - 2026-05-14

- automated build

## Build 1381 - 2026-05-14

- automated build

## Build 1380 - 2026-05-14

- automated build

## Build 1379 - 2026-05-14

- automated build

## Build 1378 - 2026-04-29

- automated build

## Build 1377 - 2026-04-29

- automated build

## Build 1376 - 2026-04-29

- automated build

## Build 1375 - 2026-04-29

- automated build

## Build 1374 - 2026-04-28

- automated build

## Build 1373 - 2026-04-28

- automated build

## Build 1372 - 2026-04-28

- automated build

## Build 1371 - 2026-04-28

- automated build

## Build 1370 - 2026-04-28

- automated build

## Build 1369 - 2026-04-28

- automated build

## Build 1368 - 2026-04-28

- automated build

## Build 1367 - 2026-04-28

- automated build

## Build 1366 - 2026-04-28

- automated build

## Build 1365 - 2026-04-27

- automated build

## Build 1364 - 2026-04-27

- automated build

## Build 1363 - 2026-04-27

- automated build

## Build 1362 - 2026-04-27

- automated build

## Build 1361 - 2026-04-27

- automated build

## Build 1360 - 2026-04-27

- automated build

## Build 1359 - 2026-04-27

- automated build

## Build 1358 - 2026-04-27

- automated build

## Build 1357 - 2026-04-27

- automated build

## Build 1356 - 2026-04-27

- automated build

## Build 1355 - 2026-04-27

- automated build

## Build 1354 - 2026-04-27

- automated build

## Build 1353 - 2026-04-27

- automated build

## Build 1352 - 2026-04-27

- automated build

## Build 1351 - 2026-04-27

- automated build

## Build 1350 - 2026-04-27

- automated build

## Build 1349 - 2026-04-27

- automated build

## Build 1348 - 2026-04-27

- automated build

## Build 1347 - 2026-04-27

- automated build

## Build 1346 - 2026-04-27

- automated build

## Build 1345 - 2026-04-27

- automated build

## Build 1344 - 2026-04-27

- automated build

## Build 1343 - 2026-04-27

- automated build

## Build 1342 - 2026-04-27

- automated build

## Build 1341 - 2026-04-27

- automated build

## Build 1340 - 2026-04-27

- automated build

## Build 1339 - 2026-04-27

- automated build

## Build 1338 - 2026-04-27

- automated build

## Build 1337 - 2026-04-24

- automated build

## Build 1336 - 2026-04-24

- automated build

## Build 1335 - 2026-04-24

- automated build

## Build 1334 - 2026-04-24

- automated build

## Build 1333 - 2026-04-24

- automated build

## Build 1332 - 2026-04-24

- automated build

## Build 1331 - 2026-04-24

- automated build

## Build 1330 - 2026-04-24

- automated build

## Build 1329 - 2026-04-24

- automated build

## Build 1328 - 2026-04-24

- automated build

## Build 1327 - 2026-04-24

- automated build

## Build 1326 - 2026-04-24

- automated build

## Build 1325 - 2026-04-24

- automated build

## Build 1324 - 2026-04-24

- automated build

## Build 1323 - 2026-04-24

- automated build

## Build 1322 - 2026-04-24

- automated build

## Build 1321 - 2026-04-24

- automated build

## Build 1320 - 2026-04-24

- automated build

## Build 1319 - 2026-04-24

- automated build

## Build 1318 - 2026-04-24

- automated build

## Build 1317 - 2026-04-24

- automated build

## Build 1316 - 2026-04-24

- automated build

## Build 1315 - 2026-04-24

- automated build

## Build 1314 - 2026-04-24

- automated build

## Build 1313 - 2026-04-23

- automated build

## Build 1312 - 2026-04-23

- automated build

## Build 1311 - 2026-04-23

- automated build

## Build 1310 - 2026-04-23

- automated build

## Build 1309 - 2026-04-23

- automated build

## Build 1308 - 2026-04-23

- automated build

## Build 1307 - 2026-04-23

- automated build

## Build 1306 - 2026-04-23

- automated build

## Build 1305 - 2026-04-23

- automated build

## Build 1304 - 2026-04-23

- automated build

## Build 1303 - 2026-04-23

- automated build

## Build 1302 - 2026-04-23

- automated build

## Build 1301 - 2026-04-23

- automated build

## Build 1300 - 2026-04-23

- automated build

## Build 1299 - 2026-04-23

- automated build

## Build 1298 - 2026-04-23

- automated build

## Build 1297 - 2026-04-23

- automated build

## Build 1296 - 2026-04-23

- automated build

## Build 1295 - 2026-04-23

- automated build

## Build 1294 - 2026-04-23

- automated build

## Build 1293 - 2026-04-23

- automated build

## Build 1292 - 2026-04-23

- automated build

## Build 1291 - 2026-04-23

- automated build

## Build 1290 - 2026-04-23

- automated build

## Build 1289 - 2026-04-23

- automated build

## Build 1288 - 2026-04-23

- automated build

## Build 1287 - 2026-04-23

- automated build

## Build 1286 - 2026-04-23

- automated build

## Build 1285 - 2026-04-23

- automated build

## Build 1284 - 2026-04-23

- automated build

## Build 1283 - 2026-04-23

- automated build

## Build 1282 - 2026-04-23

- automated build

## Build 1281 - 2026-04-23

- automated build

## Build 1280 - 2026-04-23

- automated build

## Build 1279 - 2026-04-23

- automated build

## Build 1278 - 2026-04-22

- automated build

## Build 1277 - 2026-04-21

- automated build

## Build 1276 - 2026-04-21

- automated build

## Build 1275 - 2026-04-20

- automated build

## Build 1274 - 2026-04-20

- automated build

## Build 1273 - 2026-04-20

- automated build

## Build 1272 - 2026-04-20

- automated build

## Build 1271 - 2026-04-20

- automated build

## Build 1270 - 2026-04-20

- automated build

## Build 1269 - 2026-04-20

- automated build

## Build 1268 - 2026-04-18

- automated build

## Build 1267 - 2026-04-18

- automated build

## Build 1266 - 2026-04-18

- automated build

## Build 1265 - 2026-04-18

- automated build

## Build 1264 - 2026-04-18

- automated build

## Build 1263 - 2026-04-18

- automated build

## Build 1262 - 2026-04-18

- automated build

## Build 1261 - 2026-04-18

- automated build

## Build 1260 - 2026-04-18

- automated build

## Build 1259 - 2026-04-18

- automated build

## Build 1258 - 2026-04-18

- automated build

## Build 1257 - 2026-03-25

- automated build

## Build 1256 - 2026-03-25

- automated build

## Build 1255 - 2026-03-25

- automated build

## Build 1254 - 2026-03-25

- automated build

## Build 1253 - 2026-03-25

- automated build

## Build 1252 - 2026-03-25

- automated build

## Build 1251 - 2026-03-25

- automated build

## Build 1250 - 2026-03-25

- automated build

## Build 1249 - 2026-03-25

- automated build

## Build 1248 - 2026-03-25

- automated build

## Build 1247 - 2026-03-25

- automated build

## Build 1246 - 2026-03-25

- automated build

## Build 1245 - 2026-03-25

- automated build

## Build 1244 - 2026-03-25

- automated build

## Build 1243 - 2026-03-25

- automated build

## Build 1242 - 2026-03-25

- automated build

## Build 1241 - 2026-03-25

- automated build

## Build 1240 - 2026-03-25

- automated build

## Build 1239 - 2026-03-25

- automated build

## Build 1238 - 2026-03-25

- automated build

## Build 1237 - 2026-03-25

- automated build

## Build 1236 - 2026-03-25

- automated build

## Build 1235 - 2026-03-25

- automated build

## Build 1234 - 2026-03-25

- automated build

## Build 1233 - 2026-03-25

- automated build

## Build 1232 - 2026-03-25

- automated build

## Build 1231 - 2026-03-25

- automated build

## Build 1230 - 2026-03-25

- automated build

## Build 1229 - 2026-03-25

- automated build

## Build 1228 - 2026-03-25

- automated build

## Build 1227 - 2026-03-25

- automated build

## Build 1226 - 2026-03-25

- automated build

## Build 1225 - 2026-03-25

- automated build

## Build 1224 - 2026-03-02

- automated build

## Build 1223 - 2026-03-02

- automated build

## Build 1222 - 2026-03-02

- automated build

## Build 1221 - 2026-03-02

- automated build

## Build 1220 - 2026-03-02

- automated build

## Build 1219 - 2026-03-02

- automated build

## Build 1218 - 2026-03-01

- automated build

## Build 1217 - 2026-03-01

- automated build

## Build 1216 - 2026-03-01

- automated build

## Build 1215 - 2026-03-01

- automated build

## Build 1214 - 2026-03-01

- automated build

## Build 1213 - 2026-03-01

- automated build

## Build 1212 - 2026-03-01

- automated build

## Build 1211 - 2026-03-01

- automated build

## Build 1210 - 2026-03-01

- automated build

## Build 1209 - 2026-03-01

- automated build

## Build 1208 - 2026-03-01

- automated build

## Build 1207 - 2026-03-01

- automated build

## Build 1206 - 2026-03-01

- automated build

## Build 1205 - 2026-03-01

- automated build

## Build 1204 - 2026-03-01

- automated build

## Build 1203 - 2026-03-01

- automated build

## Build 1202 - 2026-03-01

- automated build

## Build 1201 - 2026-03-01

- automated build

## Build 1200 - 2026-02-27

- automated build

## Build 1199 - 2026-02-27

- automated build

## Build 1198 - 2026-02-27

- automated build

## Build 1197 - 2026-02-27

- automated build

## Build 1196 - 2026-02-27

- automated build

## Build 1195 - 2026-02-27

- automated build

## Build 1194 - 2026-02-27

- automated build

## Build 1193 - 2026-02-27

- automated build

## Build 1192 - 2026-02-27

- automated build

## Build 1191 - 2026-02-27

- automated build

## Build 1190 - 2026-02-26

- automated build

## Build 1189 - 2026-02-26

- automated build

## Build 1188 - 2026-02-26

- automated build

## Build 1187 - 2026-02-26

- automated build

## Build 1186 - 2026-02-26

- automated build

## Build 1185 - 2026-02-26

- automated build

## Build 1184 - 2026-02-26

- automated build

## Build 1183 - 2026-02-26

- automated build

## Build 1182 - 2026-02-26

- automated build

## Build 1181 - 2026-02-26

- automated build

## Build 1180 - 2026-02-26

- automated build

## Build 1179 - 2026-02-26

- automated build

## Build 1178 - 2026-02-26

- automated build

## Build 1177 - 2026-02-26

- automated build

## Build 1176 - 2026-02-26

- automated build

## Build 1175 - 2026-02-26

- automated build

## Build 1174 - 2026-02-26

- automated build

## Build 1173 - 2026-02-26

- automated build

## Build 1172 - 2026-02-26

- automated build

## Build 1171 - 2026-02-26

- automated build

## Build 1170 - 2026-02-26

- automated build

## Build 1169 - 2026-02-26

- automated build

## Build 1168 - 2026-02-26

- automated build

## Build 1167 - 2026-02-26

- automated build

## Build 1166 - 2026-02-26

- automated build

## Build 1165 - 2026-02-26

- automated build

## Build 1164 - 2026-02-26

- automated build

## Build 1163 - 2026-02-26

- automated build

## Build 1162 - 2026-02-26

- automated build

## Build 1161 - 2026-02-26

- automated build

## Build 1160 - 2026-02-26

- automated build

## Build 1159 - 2026-02-26

- automated build

## Build 1158 - 2026-02-26

- automated build

## Build 1157 - 2026-02-26

- automated build

## Build 1156 - 2026-02-26

- automated build

## Build 1155 - 2026-02-26

- automated build

## Build 1154 - 2026-02-26

- automated build

## Build 1153 - 2026-02-26

- automated build

## Build 1152 - 2026-02-26

- automated build

## Build 1151 - 2026-02-26

- automated build

## Build 1150 - 2026-02-26

- automated build

## Build 1149 - 2026-02-26

- automated build

## Build 1148 - 2026-02-26

- automated build

## Build 1147 - 2026-02-26

- automated build

## Build 1146 - 2026-02-26

- automated build

## Build 1145 - 2026-02-26

- automated build

## Build 1144 - 2026-02-26

- automated build

## Build 1143 - 2026-02-26

- automated build

## Build 1142 - 2026-02-26

- automated build

## Build 1141 - 2026-02-26

- automated build

## Build 1140 - 2026-02-26

- automated build

## Build 1139 - 2026-02-26

- automated build

## Build 1138 - 2026-02-26

- automated build

## Build 1137 - 2026-02-26

- automated build

## Build 1136 - 2026-02-26

- automated build

## Build 1135 - 2026-02-26

- automated build

## Build 1134 - 2026-02-26

- automated build

## Build 1133 - 2026-02-26

- automated build

## Build 1132 - 2026-02-25

- automated build

## Build 1131 - 2026-02-25

- automated build

## Build 1130 - 2026-02-25

- automated build

## Build 1129 - 2026-02-25

- automated build

## Build 1128 - 2026-02-25

- automated build

## Build 1127 - 2026-02-25

- automated build

## Build 1126 - 2026-02-25

- automated build

## Build 1125 - 2026-02-25

- automated build

## Build 1124 - 2026-02-25

- automated build

## Build 1123 - 2026-02-25

- automated build

## Build 1122 - 2026-02-25

- automated build

## Build 1121 - 2026-02-25

- automated build

## Build 1120 - 2026-02-25

- automated build

## Build 1119 - 2026-02-25

- automated build

## Build 1118 - 2026-02-25

- automated build

## Build 1117 - 2026-02-25

- automated build

## Build 1116 - 2026-02-25

- automated build

## Build 1115 - 2026-02-25

- automated build

## Build 1114 - 2026-02-25

- automated build

## Build 1113 - 2026-02-25

- automated build

## Build 1112 - 2026-02-25

- automated build

## Build 1111 - 2026-02-25

- automated build

## Build 1110 - 2026-02-25

- automated build

## Build 1109 - 2026-02-25

- automated build

## Build 1108 - 2026-02-25

- automated build

## Build 1107 - 2026-02-25

- automated build

## Build 1106 - 2026-02-25

- automated build

## Build 1105 - 2026-02-25

- automated build

## Build 1104 - 2026-02-25

- automated build

## Build 1103 - 2026-02-25

- automated build

## Build 1102 - 2026-02-25

- automated build

## Build 1101 - 2026-02-25

- automated build

## Build 1100 - 2026-02-25

- automated build

## Build 1099 - 2026-02-25

- automated build

## Build 1098 - 2026-02-25

- automated build

## Build 1097 - 2026-02-25

- automated build

## Build 1096 - 2026-02-25

- automated build

## Build 1095 - 2026-02-25

- automated build

## Build 1094 - 2026-02-25

- automated build

## Build 1093 - 2026-02-25

- automated build

## Build 1092 - 2026-02-25

- automated build

## Build 1091 - 2026-02-25

- automated build

## Build 1090 - 2026-02-25

- automated build

## Build 1089 - 2026-02-25

- automated build

## Build 1088 - 2026-02-25

- automated build

## Build 1087 - 2026-02-25

- automated build

## Build 1086 - 2026-02-24

- automated build

## Build 1085 - 2026-02-24

- automated build

## Build 1084 - 2026-02-24

- automated build

## Build 1083 - 2026-02-24

- automated build

## Build 1082 - 2026-02-24

- automated build

## Build 1081 - 2026-02-23

- automated build

## Build 1080 - 2026-02-23

- automated build

## Build 1079 - 2026-02-23

- automated build

## Build 1078 - 2026-02-23

- automated build

## Build 1077 - 2026-02-23

- automated build

## Build 1076 - 2026-02-23

- automated build

## Build 1075 - 2026-02-23

- automated build

## Build 1074 - 2026-02-23

- automated build

## Build 1073 - 2026-02-23

- automated build

## Build 1072 - 2026-02-23

- automated build

## Build 1071 - 2026-02-22

- automated build

## Build 1070 - 2026-02-22

- automated build

## Build 1069 - 2026-02-22

- automated build

## Build 1068 - 2026-02-22

- automated build

## Build 1067 - 2026-02-22

- automated build

## Build 1066 - 2026-02-22

- automated build

## Build 1065 - 2026-02-22

- automated build

## Build 1064 - 2026-02-22

- automated build

## Build 1063 - 2026-02-22

- automated build

## Build 1062 - 2026-02-22

- automated build

## Build 1061 - 2026-02-21

- automated build

## Build 1060 - 2026-02-21

- automated build

## Build 1059 - 2026-02-21

- automated build

## Build 1058 - 2026-02-21

- automated build

## Build 1057 - 2026-02-21

- automated build

## Build 1056 - 2026-02-21

- automated build

## Build 1055 - 2026-02-21

- automated build

## Build 1054 - 2026-02-21

- automated build

## Build 1053 - 2026-02-21

- automated build

## Build 1052 - 2026-02-21

- automated build

## Build 1051 - 2026-02-09

- automated build

## Build 1050 - 2026-02-09

- automated build

## Build 1049 - 2026-02-09

- automated build

## Build 1048 - 2026-02-09

- automated build

## Build 1047 - 2026-02-09

- automated build

## Build 1046 - 2026-02-09

- automated build

## Build 1045 - 2026-02-09

- automated build

## Build 1044 - 2026-02-09

- automated build

## Build 1043 - 2026-02-09

- automated build

## Build 1042 - 2026-02-09

- automated build

## Build 1041 - 2026-02-09

- automated build

## Build 1040 - 2026-02-09

- automated build

## Build 1039 - 2026-02-09

- automated build

## Build 1038 - 2026-02-09

- automated build

## Build 1037 - 2026-02-09

- automated build

## Build 1036 - 2026-02-09

- automated build

## Build 1035 - 2026-02-09

- automated build

## Build 1034 - 2026-02-09

- automated build

## Build 1033 - 2026-02-09

- automated build

## Build 1032 - 2026-02-09

- automated build

## Build 1031 - 2026-02-08

- automated build

## Build 1030 - 2026-02-08

- automated build

## Build 1029 - 2026-02-08

- automated build

## Build 1028 - 2026-02-08

- automated build

## Build 1027 - 2026-02-08

- automated build

## Build 1026 - 2026-02-08

- automated build

## Build 1025 - 2026-02-08

- automated build

## Build 1024 - 2026-02-08

- automated build

## Build 1023 - 2026-02-08

- automated build

## Build 1022 - 2026-02-08

- automated build

## Build 1021 - 2026-02-08

- automated build

## Build 1020 - 2026-02-08

- automated build

## Build 1019 - 2026-02-08

- automated build

## Build 1018 - 2026-02-08

- automated build

## Build 1017 - 2026-02-08

- automated build

## Build 1016 - 2026-02-08

- automated build

## Build 1015 - 2026-02-08

- automated build

## Build 1014 - 2026-02-08

- automated build

## Build 1013 - 2026-02-08

- automated build

## Build 1012 - 2026-02-08

- automated build

## Build 1011 - 2026-02-08

- automated build

## Build 1010 - 2026-02-05

- automated build

## Build 1009 - 2026-02-05

- automated build

## Build 1008 - 2026-02-05

- automated build

## Build 1007 - 2026-02-05

- automated build

## Build 1006 - 2026-02-05

- automated build

## Build 1005 - 2026-02-05

- automated build

## Build 1004 - 2026-02-05

- automated build

## Build 1003 - 2026-02-05

- automated build

## Build 1002 - 2026-02-03

- automated build

## Build 1001 - 2026-01-31

- automated build

## Build 1000 - 2026-01-24

- automated build

## Build 999 - 2026-01-24

- automated build

## Build 998 - 2026-01-24

- automated build

## Build 997 - 2026-01-24

- automated build

## Build 996 - 2026-01-24

- automated build

## Build 995 - 2026-01-24

- automated build

## Build 994 - 2026-01-24

- automated build

## Build 993 - 2026-01-24

- automated build

## Build 992 - 2026-01-24

- automated build

## Build 991 - 2026-01-24

- automated build

## Build 990 - 2026-01-24

- automated build

## Build 989 - 2026-01-24

- automated build

## Build 988 - 2026-01-24

- automated build

## Build 987 - 2026-01-24

- automated build

## Build 986 - 2026-01-22

- automated build

## Build 985 - 2026-01-22

- automated build

## Build 984 - 2026-01-22

- automated build

## Build 983 - 2026-01-22

- automated build

## Build 982 - 2026-01-22

- automated build

## Build 981 - 2026-01-22

- automated build

## Build 980 - 2026-01-22

- automated build

## Build 979 - 2026-01-22

- automated build

## Build 978 - 2026-01-22

- automated build

## Build 977 - 2026-01-22

- automated build

## Build 942 - 2026-01-22

- automated build

## Build 941 - 2026-01-22

- automated build

## Build 940 - 2026-01-22

- automated build

## Build 939 - 2026-01-22

- automated build

## Build 938 - 2026-01-22

- automated build

## Build 937 - 2026-01-22

- automated build

## Build 936 - 2026-01-22

- automated build

## Build 935 - 2026-01-22

- automated build

## Build 934 - 2026-01-18

- automated build

## Build 933 - 2026-01-18

- automated build

## Build 932 - 2026-01-18

- automated build

## Build 931 - 2026-01-18

- automated build

## Build 930 - 2026-01-18

- automated build

## Build 929 - 2026-01-18

- automated build

## Build 928 - 2026-01-18

- automated build

## Build 927 - 2026-01-18

- automated build

## Build 926 - 2026-01-18

- automated build

## Build 925 - 2026-01-18

- automated build

## Build 924 - 2026-01-18

- automated build

## Build 923 - 2026-01-18

- automated build

## Build 922 - 2026-01-18

- automated build

## Build 921 - 2026-01-18

- automated build

## Build 920 - 2026-01-18

- automated build

## Build 919 - 2026-01-15

- automated build

## Build 918 - 2026-01-15

- automated build

## Build 917 - 2026-01-15

- automated build

## Build 916 - 2026-01-15

- automated build

## Build 915 - 2026-01-15

- automated build

## Build 914 - 2026-01-15

- automated build

## Build 913 - 2026-01-15

- automated build

## Build 912 - 2026-01-15

- automated build

## Build 911 - 2026-01-15

- automated build

## Build 910 - 2026-01-15

- automated build

## Build 909 - 2026-01-15

- automated build

## Build 908 - 2026-01-15

- automated build

## Build 907 - 2026-01-15

- automated build

## Build 906 - 2026-01-15

- automated build

## Build 905 - 2026-01-15

- automated build

## Build 904 - 2026-01-15

- automated build

## Build 903 - 2026-01-15

- automated build

## Build 902 - 2026-01-14

- automated build

## Build 901 - 2026-01-14

- automated build

## Build 900 - 2026-01-14

- automated build

## Build 899 - 2026-01-14

- automated build

## Build 898 - 2026-01-14

- automated build

## Build 897 - 2026-01-14

- automated build

## Build 896 - 2026-01-14

- automated build

## Build 895 - 2026-01-14

- automated build

## Build 894 - 2026-01-14

- automated build

## Build 893 - 2026-01-14

- automated build

## Build 892 - 2026-01-14

- automated build

## Build 891 - 2026-01-12

- automated build

## Build 890 - 2026-01-12

- automated build

## Build 889 - 2026-01-11

- automated build

## Build 888 - 2026-01-11

- automated build

## Build 887 - 2026-01-11

- automated build

## Build 886 - 2026-01-11

- automated build

## Build 885 - 2026-01-11

- automated build

## Build 884 - 2026-01-11

- automated build

## Build 883 - 2026-01-11

- automated build

## Build 882 - 2026-01-11

- automated build

## Build 881 - 2026-01-11

- automated build

## Build 880 - 2026-01-11

- automated build

## Build 879 - 2026-01-11

- automated build

## Build 878 - 2026-01-11

- automated build

## Build 877 - 2026-01-11

- automated build

## Build 876 - 2026-01-11

- automated build

## Build 875 - 2026-01-11

- automated build

## Build 874 - 2026-01-11

- automated build

## Build 873 - 2026-01-11

- automated build

## Build 872 - 2026-01-11

- automated build

## Build 871 - 2026-01-11

- automated build

## Build 870 - 2026-01-11

- automated build

## Build 869 - 2026-01-11

- automated build

## Build 868 - 2026-01-11

- automated build

## Build 867 - 2026-01-11

- automated build

## Build 866 - 2026-01-11

- automated build

## Build 865 - 2026-01-11

- automated build

## Build 864 - 2026-01-11

- automated build

## Build 863 - 2026-01-11

- automated build

## Build 862 - 2026-01-11

- automated build

## Build 861 - 2026-01-11

- automated build

## Build 860 - 2026-01-11

- automated build

## Build 859 - 2026-01-11

- automated build

## Build 858 - 2026-01-11

- automated build

## Build 857 - 2026-01-11

- automated build

## Build 856 - 2026-01-11

- automated build

## Build 855 - 2026-01-11

- automated build

## Build 854 - 2026-01-11

- automated build

## Build 853 - 2026-01-11

- automated build

## Build 852 - 2026-01-11

- automated build

## Build 851 - 2026-01-11

- automated build

## Build 850 - 2026-01-11

- automated build

## Build 849 - 2026-01-11

- automated build

## Build 848 - 2026-01-11

- automated build

## Build 847 - 2026-01-11

- automated build

## Build 846 - 2026-01-11

- automated build

## Build 845 - 2026-01-11

- automated build

## Build 844 - 2026-01-11

- automated build

## Build 843 - 2026-01-11

- automated build

## Build 842 - 2026-01-11

- automated build

## Build 841 - 2026-01-11

- automated build

## Build 840 - 2026-01-11

- automated build

## Build 839 - 2026-01-11

- automated build

## Build 838 - 2026-01-11

- automated build

## Build 837 - 2026-01-11

- automated build

## Build 836 - 2026-01-11

- automated build

## Build 835 - 2026-01-11

- automated build

## Build 834 - 2026-01-11

- automated build

## Build 833 - 2026-01-11

- automated build

## Build 832 - 2026-01-11

- automated build

## Build 831 - 2026-01-11

- automated build

## Build 830 - 2026-01-11

- automated build

## Build 829 - 2026-01-11

- automated build

## Build 828 - 2026-01-11

- automated build

## Build 827 - 2026-01-11

- automated build

## Build 826 - 2026-01-11

- automated build

## Build 825 - 2026-01-11

- automated build

## Build 824 - 2026-01-11

- automated build

## Build 823 - 2026-01-11

- automated build

## Build 822 - 2026-01-11

- automated build

## Build 821 - 2026-01-11

- automated build

## Build 820 - 2026-01-11

- automated build

## Build 819 - 2026-01-11

- automated build

## Build 818 - 2026-01-11

- automated build

## Build 817 - 2026-01-09

- automated build

## Build 816 - 2026-01-09

- automated build

## Build 815 - 2026-01-09

- automated build

## Build 814 - 2026-01-09

- automated build

## Build 813 - 2026-01-09

- automated build

## Build 812 - 2026-01-09

- automated build

## Build 811 - 2026-01-09

- automated build

## Build 810 - 2026-01-09

- automated build

## Build 809 - 2026-01-09

- automated build

## Build 808 - 2026-01-09

- automated build

## Build 807 - 2026-01-09

- automated build

## Build 806 - 2026-01-09

- automated build

## Build 805 - 2026-01-09

- automated build

## Build 804 - 2026-01-09

- automated build

## Build 803 - 2026-01-09

- automated build

## Build 802 - 2026-01-09

- automated build

## Build 801 - 2026-01-09

- automated build

## Build 800 - 2026-01-09

- automated build

## Build 799 - 2026-01-09

- automated build

## Build 798 - 2026-01-09

- automated build

## Build 797 - 2026-01-09

- automated build

## Build 796 - 2026-01-09

- automated build

## Build 795 - 2026-01-09

- automated build

## Build 794 - 2026-01-09

- automated build

## Build 793 - 2026-01-09

- automated build

## Build 792 - 2026-01-09

- automated build

## Build 791 - 2026-01-09

- automated build

## Build 790 - 2026-01-09

- automated build

## Build 789 - 2026-01-08

- automated build

## Build 788 - 2026-01-08

- automated build

## Build 787 - 2026-01-08

- automated build

## Build 786 - 2026-01-08

- automated build

## Build 785 - 2026-01-08

- automated build

## Build 784 - 2026-01-08

- automated build

## Build 783 - 2026-01-08

- automated build

## Build 782 - 2026-01-08

- automated build

## Build 781 - 2026-01-08

- automated build

## Build 780 - 2026-01-08

- automated build

## Build 779 - 2026-01-08

- automated build

## Build 778 - 2026-01-08

- automated build

## Build 777 - 2026-01-08

- automated build

## Build 776 - 2026-01-08

- automated build

## Build 775 - 2026-01-08

- automated build

## Build 774 - 2026-01-08

- automated build

## Build 773 - 2026-01-08

- automated build

## Build 772 - 2026-01-08

- automated build

## Build 771 - 2026-01-08

- automated build

## Build 770 - 2026-01-08

- automated build

## Build 769 - 2026-01-06

- automated build

## Build 768 - 2026-01-06

- automated build

## Build 767 - 2026-01-06

- automated build

## Build 766 - 2026-01-06

- automated build

## Build 765 - 2026-01-06

- automated build

## Build 764 - 2026-01-06

- automated build

## Build 763 - 2026-01-06

- automated build

## Build 762 - 2026-01-06

- automated build

## Build 761 - 2026-01-06

- automated build

## Build 760 - 2026-01-06

- automated build

## Build 759 - 2026-01-06

- automated build

## Build 758 - 2026-01-06

- automated build

## Build 757 - 2026-01-06

- automated build

## Build 756 - 2026-01-06

- automated build

## Build 755 - 2026-01-06

- automated build

## Build 754 - 2026-01-06

- automated build

## Build 753 - 2026-01-06

- automated build

## Build 752 - 2026-01-06

- automated build

## Build 751 - 2026-01-05

- automated build

## Build 750 - 2026-01-05

- automated build

## Build 749 - 2026-01-05

- automated build

## Build 748 - 2026-01-05

- automated build

## Build 747 - 2026-01-05

- automated build

## Build 746 - 2026-01-05

- automated build

## Build 745 - 2026-01-05

- automated build

## Build 744 - 2026-01-05

- automated build

## Build 743 - 2026-01-05

- automated build

## Build 742 - 2026-01-05

- automated build

## Build 741 - 2026-01-05

- automated build

## Build 740 - 2026-01-05

- automated build

## Build 739 - 2026-01-05

- automated build

## Build 738 - 2026-01-05

- automated build

## Build 737 - 2026-01-05

- automated build

## Build 736 - 2026-01-05

- automated build

## Build 735 - 2026-01-05

- automated build

## Build 734 - 2026-01-05

- automated build

## Build 733 - 2026-01-05

- automated build

## Build 732 - 2026-01-05

- automated build

## Build 731 - 2026-01-05

- automated build

## Build 730 - 2026-01-05

- automated build

## Build 729 - 2026-01-05

- automated build

## Build 728 - 2026-01-05

- automated build

## Build 727 - 2026-01-05

- automated build

## Build 726 - 2026-01-05

- automated build

## Build 725 - 2026-01-05

- automated build

## Build 724 - 2026-01-05

- automated build

## Build 723 - 2026-01-05

- automated build

## Build 722 - 2026-01-05

- automated build

## Build 721 - 2026-01-05

- automated build

## Build 720 - 2026-01-05

- automated build

## Build 719 - 2026-01-05

- automated build

## Build 718 - 2026-01-05

- automated build

## Build 717 - 2026-01-05

- automated build

## Build 716 - 2026-01-05

- automated build

## Build 715 - 2026-01-05

- automated build

## Build 714 - 2026-01-05

- automated build

## Build 713 - 2026-01-05

- automated build

## Build 712 - 2026-01-05

- automated build

## Build 711 - 2026-01-05

- automated build

## Build 710 - 2026-01-05

- automated build

## Build 709 - 2026-01-05

- automated build

## Build 708 - 2026-01-05

- automated build

## Build 707 - 2026-01-05

- automated build

## Build 706 - 2026-01-05

- automated build

## Build 705 - 2026-01-05

- automated build

## Build 704 - 2026-01-05

- automated build

## Build 703 - 2026-01-05

- automated build

## Build 702 - 2026-01-05

- automated build

## Build 701 - 2026-01-05

- automated build

## Build 700 - 2026-01-05

- automated build

## Build 699 - 2026-01-05

- automated build

## Build 698 - 2026-01-05

- automated build

## Build 697 - 2026-01-05

- automated build

## Build 696 - 2026-01-05

- automated build

## Build 695 - 2026-01-05

- automated build

## Build 694 - 2026-01-05

- automated build

## Build 693 - 2026-01-05

- automated build

## Build 692 - 2026-01-05

- automated build

## Build 691 - 2026-01-05

- automated build

## Build 690 - 2026-01-04

- automated build

## Build 689 - 2026-01-04

- automated build

## Build 688 - 2026-01-04

- automated build

## Build 687 - 2026-01-04

- automated build

## Build 686 - 2026-01-04

- automated build

## Build 685 - 2026-01-04

- automated build

## Build 684 - 2026-01-04

- automated build

## Build 683 - 2026-01-04

- automated build

## Build 682 - 2026-01-04

- automated build

## Build 681 - 2026-01-04

- automated build

## Build 680 - 2026-01-04

- automated build

## Build 679 - 2026-01-04

- automated build

## Build 678 - 2026-01-04

- automated build

## Build 677 - 2025-12-26

- automated build

## Build 676 - 2025-12-26

- automated build

## Build 675 - 2025-12-26

- automated build

## Build 673 - 2025-12-26

- automated build

## Build 672 - 2025-12-18

- automated build

## Build 671 - 2025-12-18

- automated build

## Build 670 - 2025-12-18

- automated build

## Build 668 - 2025-12-18

- automated build

## Build 666 - 2025-12-18

- automated build

## Build 664 - 2025-12-18

- automated build

## Build 663 - 2025-12-18

- automated build

## Build 661 - 2025-12-18

- automated build

## Build 660 - 2025-12-18

- automated build

## Build 659 - 2025-12-18

- automated build

## Build 658 - 2025-12-18

- automated build

## Build 657 - 2025-12-18

- automated build

## Build 656 - 2025-12-16

- automated build

## Build 655 - 2025-12-16

- automated build

## Build 654 - 2025-12-16

- automated build

## Build 653 - 2025-12-16

- automated build

## Build 652 - 2025-12-16

- automated build

## Build 651 - 2025-12-16

- automated build

## Build 650 - 2025-12-16

- automated build

## Build 649 - 2025-12-16

- automated build

## Build 648 - 2025-12-16

- automated build

## Build 647 - 2025-12-16

- automated build

## Build 646 - 2025-12-16

- automated build

## Build 645 - 2025-12-16

- automated build

## Build 644 - 2025-12-16

- automated build

## Build 643 - 2025-12-16

- automated build

## Build 642 - 2025-12-16

- automated build

## Build 641 - 2025-12-16

- automated build

## Build 640 - 2025-12-16

- automated build

## Build 639 - 2025-12-16

- automated build

## Build 638 - 2025-12-16

- automated build

## Build 637 - 2025-12-16

- automated build

## Build 636 - 2025-12-16

- automated build

## Build 635 - 2025-12-15

- automated build

## Build 634 - 2025-12-15

- automated build

## Build 633 - 2025-12-15

- automated build

## Build 632 - 2025-12-15

- automated build

## Build 631 - 2025-12-15

- automated build

## Build 630 - 2025-12-15

- automated build

## Build 629 - 2025-12-15

- automated build

## Build 628 - 2025-12-15

- automated build

## Build 627 - 2025-12-15

- automated build

## Build 626 - 2025-12-15

- automated build

## Build 625 - 2025-12-15

- automated build

## Build 624 - 2025-12-15

- automated build

## Build 623 - 2025-12-15

- automated build

## Build 622 - 2025-12-15

- automated build

## Build 621 - 2025-12-15

- automated build

## Build 620 - 2025-12-15

- automated build

## Build 619 - 2025-12-15

- automated build

## Build 618 - 2025-12-15

- automated build

## Build 617 - 2025-12-15

- automated build

## Build 616 - 2025-12-15

- automated build

## Build 615 - 2025-12-15

- automated build

## Build 614 - 2025-12-15

- automated build

## Build 613 - 2025-12-15

- automated build

## Build 612 - 2025-12-15

- automated build

## Build 611 - 2025-12-15

- automated build

## Build 610 - 2025-12-14

- automated build

## Build 609 - 2025-12-14

- automated build

## Build 608 - 2025-12-14

- automated build

## Build 607 - 2025-12-14

- automated build

## Build 606 - 2025-12-14

- automated build

## Build 605 - 2025-12-14

- automated build

## Build 604 - 2025-12-14

- automated build

## Build 603 - 2025-12-14

- automated build

## Build 602 - 2025-12-14

- automated build

## Build 601 - 2025-12-14

- automated build

## Build 600 - 2025-12-14

- automated build

## Build 599 - 2025-12-14

- automated build

## Build 598 - 2025-12-14

- automated build

## Build 597 - 2025-12-14

- automated build

## Build 596 - 2025-12-14

- automated build

## Build 595 - 2025-12-14

- automated build

## Build 594 - 2025-12-14

- automated build

## Build 593 - 2025-12-14

- automated build

## Build 592 - 2025-12-14

- automated build

## Build 591 - 2025-12-14

- automated build

## Build 590 - 2025-12-14

- automated build

## Build 589 - 2025-12-14

- automated build

## Build 588 - 2025-12-14

- automated build

## Build 587 - 2025-12-14

- automated build

## Build 586 - 2025-12-14

- automated build

## Build 585 - 2025-12-14

- automated build

## Build 584 - 2025-12-14

- automated build

## Build 583 - 2025-12-14

- automated build

## Build 582 - 2025-12-14

- automated build

## Build 581 - 2025-12-14

- automated build

## Build 580 - 2025-12-14

- automated build

## Build 579 - 2025-12-14

- automated build

## Build 578 - 2025-12-14

- automated build

## Build 577 - 2025-12-14

- automated build

## Build 576 - 2025-12-14

- automated build

## Build 575 - 2025-12-13

- automated build

## Build 574 - 2025-12-13

- automated build

## Build 573 - 2025-12-13

- automated build

## Build 572 - 2025-12-13

- automated build

## Build 571 - 2025-12-13

- automated build

## Build 570 - 2025-12-13

- automated build

## Build 569 - 2025-12-13

- automated build

## Build 568 - 2025-12-13

- automated build

## Build 567 - 2025-12-13

- automated build

## Build 566 - 2025-12-13

- automated build

## Build 565 - 2025-12-13

- automated build

## Build 564 - 2025-12-13

- automated build

## Build 563 - 2025-12-13

- automated build

## Build 562 - 2025-12-13

- automated build

## Build 561 - 2025-12-13

- automated build

## Build 560 - 2025-12-13

- automated build

## Build 559 - 2025-12-13

- automated build

## Build 558 - 2025-12-13

- automated build

## Build 557 - 2025-12-13

- automated build

## Build 556 - 2025-12-13

- automated build

## Build 555 - 2025-12-13

- automated build

## Build 554 - 2025-12-13

- automated build

## Build 553 - 2025-12-13

- automated build

## Build 552 - 2025-12-13

- automated build

## Build 551 - 2025-12-13

- automated build

## Build 550 - 2025-12-13

- automated build

## Build 549 - 2025-12-13

- automated build

## Build 548 - 2025-12-13

- automated build

## Build 547 - 2025-12-13

- automated build

## Build 546 - 2025-12-13

- automated build

## Build 545 - 2025-12-13

- automated build

## Build 544 - 2025-12-13

- automated build

## Build 543 - 2025-12-13

- automated build

## Build 542 - 2025-12-13

- automated build

## Build 541 - 2025-12-13

- automated build

## Build 540 - 2025-12-13

- automated build

## Build 539 - 2025-12-13

- automated build

## Build 538 - 2025-12-13

- automated build

## Build 537 - 2025-12-13

- automated build

## Build 536 - 2025-12-13

- automated build

## Build 535 - 2025-12-13

- automated build

## Build 534 - 2025-12-13

- automated build

## Build 533 - 2025-12-13

- automated build

## Build 532 - 2025-12-13

- automated build

## Build 531 - 2025-12-13

- automated build

## Build 530 - 2025-12-13

- automated build

## Build 529 - 2025-12-13

- automated build

## Build 523 - 2025-12-13

- automated build

## Build 522 - 2025-12-13

- automated build

## Build 521 - 2025-12-13

- automated build

## Build 520 - 2025-12-13

- automated build

## Build 519 - 2025-12-13

- automated build

## Build 518 - 2025-12-13

- automated build

## Build 517 - 2025-12-13

- automated build

## Build 516 - 2025-12-13

- automated build

## Build 515 - 2025-12-13

- automated build

## Build 521 - 2025-12-13

- fix: ITW-Kontrollanzeige im ITW-Tab zählt nun ebenfalls an allen Tagen
  - Gleicher Fix wie Build 510 auch für ITW-Tab-Kontrollkasten angewendet
  - ITW-Schichten werden nun konsistent über alle Tage gezählt
  - Behebt Problem dass IST im ITW-Tab nicht hochgezählt wurde

## Build 520 - 2025-12-13

- debug: Erweiterte Debug-Logs für ITW-Kontrollkasten-Berechnung

## Build 514 - 2025-12-13

- fix: ITW-Kontrollanzeige wird sofort nach Einteilung aktualisiert
  - onRosterChanged() wird sofort aufgerufen statt mit 200ms Verzögerung
  - Behebt Race Condition wo Kontrollkasten alte Daten anzeigte

## Build 513 - 2025-12-13

- debug: Debug-Logging für ITW-IST-Zählung hinzugefügt (02.01/03.01)

## Build 512 - 2025-12-13

- automated build

## Build 511 - 2025-12-13

- automated build

## Build 511 - 2025-12-13

- fix: ITW-Slot-Prüfung verwendet nun t.startsWith('itw_row_') statt Regex
  - Matcht jetzt konsistent alle 4 ITW-Slots (FzF, Ma, Azubi, Arzt)
  - Behebt Problem dass ITW-Schichten nicht in IST-Kontrolle hochgezählt wurden

## Build 510 - 2025-12-13

- fix: ITW-Soll/Ist-Zählung berücksichtigt nun alle Tage statt nur Abteilungs-Tage
  - perPersonItwInMonth verwendet nun allMonthDays für ITW-Schichten
  - RTW/NEF-Zählung bleibt korrekt auf Abteilungs-Tage beschränkt

## Build 509 - 2025-12-13

- fix: ITW-Einteilung - Dienstplan wird beim Löschen nicht mehr gelöscht
  - assignSlot mit leerem slotType führt UPDATE statt DELETE aus
  - Nur type-Feld wird geleert, value (Dienstplan) bleibt erhalten
- fix: ITW-Schichten werden korrekt in Soll/Ist berücksichtigt
  - isItwShift prüft type UND value mit auswertung='itw'

## Build 508 - 2025-12-13

- feat: Fahrzeugverwaltung Event-System und Löschen-Buttons
  - Event vehicles-updated wird nach Änderungen getriggert
  - RTW/NEF/ITW-Komponenten reagieren auf vehicles-updated
  - Löschen-Buttons für RTW/NEF/ITW Fahrzeuge
  - Export/Import für ITW-Fahrzeuge

## Build 507 - 2025-12-13

- automated build

## Build 505 - 2025-12-13

- automated build

## Build 504 - 2025-12-13

- automated build

## Build 503 - 2025-12-13

- automated build

## Build 502 - 2025-12-13

- automated build

## Build 500 - 2025-12-13

- automated build

## Build 497 - 2025-12-12

- automated build

## Build 496 - 2025-12-12

- automated build

## Build 495 - 2025-12-12

- automated build

## Build 494 - 2025-12-12

- automated build

## Build 493 - 2025-12-12

- automated build

## Build 492 - 2025-12-11

- automated build

## Build 491 - 2025-12-11

- automated build

## Build 490 - 2025-12-11

- automated build

## Build 489 - 2025-12-11

- automated build

## Build 488 - 2025-12-11

- automated build

## Build 487 - 2025-12-11

- automated build

## Build 486 - 2025-12-11

- automated build

## Build 485 - 2025-12-11

- automated build

## Build 484 - 2025-12-11

- automated build

## Build 483 - 2025-12-11

- automated build

## Build 482 - 2025-12-11

- automated build

## Build 481 - 2025-12-11

- automated build

## Build 480 - 2025-12-11

- automated build

## Build 479 - 2025-12-11

- automated build

## Build 478 - 2025-12-11

- automated build

## Build 477 - 2025-12-11

- automated build

## Build 475 - 2025-12-11

- automated build

## Build 468 - 2025-12-11

- automated build

## Build 467 - 2025-12-11

- automated build

## Build 466 - 2025-12-11

- automated build

## Build 464 - 2025-12-11

- automated build

## Build 463 - 2025-12-11

- automated build

## Build 462 - 2025-12-11

- automated build

## Build 461 - 2025-12-11

- automated build

## Build 460 - 2025-12-11

- automated build

## Build 459 - 2025-12-11

- automated build

## Build 458 - 2025-12-11

- automated build

## Build 457 - 2025-12-11

- automated build

## Build 456 - 2025-12-11

- automated build

## Build 455 - 2025-12-11

- automated build

## Build 454 - 2025-12-11

- automated build

## Build 453 - 2025-12-11

- automated build

## Build 452 - 2025-12-11

- automated build

## Build 451 - 2025-12-11

- automated build

## Build 450 - 2025-12-11

- automated build

## Build 449 - 2025-12-11

- automated build

## Build 448 - 2025-12-11

- automated build

## Build 447 - 2025-12-11

- automated build

## Build 446 - 2025-12-11

- automated build

## Build 445 - 2025-12-11

- automated build

## Build 444 - 2025-12-11

- automated build

## Build 443 - 2025-12-11

- automated build

## Build 442 - 2025-12-11

- automated build

## Build 441 - 2025-12-11

- automated build

## Build 440 - 2025-12-11

- automated build

## Build 439 - 2025-12-11

- automated build

## Build 438 - 2025-12-11

- automated build

## Build 437 - 2025-12-11

- automated build

## Build 436 - 2025-12-11

- automated build

## Build 435 - 2025-12-11

- automated build

## Build 434 - 2025-12-11

- automated build

## Build 433 - 2025-12-11

- automated build

## Build 432 - 2025-12-11

- automated build

## Build 431 - 2025-12-11

- automated build

## Build 430 - 2025-12-11

- automated build

## Build 429 - 2025-12-11

- automated build

## Build 428 - 2025-12-11

- automated build

## Build 427 - 2025-12-11

- automated build

## Build 426 - 2025-12-11

- automated build

## Build 425 - 2025-12-11

- automated build

## Build 424 - 2025-12-11

- automated build

## Build 423 - 2025-12-11

- automated build

## Build 422 - 2025-12-11

- automated build

## Build 421 - 2025-12-11

- automated build

## Build 420 - 2025-12-10

- automated build

## Build 419 - 2025-12-10

- automated build

## Build 418 - 2025-12-10

- automated build

## Build 417 - 2025-12-10

- automated build

## Build 416 - 2025-12-10

- automated build

## Build 415 - 2025-12-10

- automated build

## Build 414 - 2025-12-10

- automated build

## Build 413 - 2025-12-10

- automated build

## Build 412 - 2025-12-09

- automated build

## Build 411 - 2025-12-09

- automated build

## Build 410 - 2025-12-09

- automated build

# Changelog

## [0.2.0-beta.1] - 2025-12-07

### Neue Features
- ✅ **Fahrzeug-Zeiträume**: RTW, NEF und ITW nutzen jetzt zeitraumbasierte Aktivierung (analog zu Qualifikationen)
- ✅ **Dynamische Fahrzeugpositionen**: Positionen können mit Qualifikationen verknüpft werden (konfigurierbar in Einstellungen → Fahrzeuge)
- ✅ **ITW-Integration**: ITW-Fahrzeuge in Fahrzeugeinstellungen integriert
- ✅ **Qualifikations-System**: Vollständige Integration in Dienstplan und Einteilung

### Bug-Fixes
- ✅ Fahrzeug-Qualifikationen werden nun aus qualification_periods geladen
- ✅ Azubi-Vorplanung wird bei Jahresimporten korrekt importiert
- ✅ Manuelle Einteilungen werden nicht mehr durch Synchronisation überschrieben
- ✅ Fahrzeugführer-Filter nutzt jetzt numerischen Vergleich (=== 1) statt Boolean-Check
- ✅ Dynamische Qualifikations-Validierung mit cellType-Parameter

### Technische Änderungen
- Migration 4: `vehicle_positions` Tabelle für flexible Position-Qualifikation-Zuordnung
- Neue Komponenten: `VehiclePositionEditor.tsx`, `VehiclePeriodEditor.tsx`
- Backend-Funktionen für Fahrzeugpositionen: CRUD-Operationen
- IPC-Handler erweitert mit cellType-Parameter für Qualifikations-Validierung
- EinteilungPage lädt Qualifikationen aus qualification_periods

### Bekannte Einschränkungen
- Bestehende Daten benötigen manuelle Qualifikations-Zuweisung in Einstellungen → Personal
- Splash-Screen noch nicht implementiert

---

## Build 409 - 2025-12-02

- automated build

## Build 408 - 2025-12-02

- automated build

## Build 407 - 2025-12-02

- automated build

## Build 406 - 2025-12-02

- automated build

## Build 405 - 2025-12-02

- automated build

## Build 404 - 2025-12-02

- automated build

## Build 403 - 2025-12-02

- automated build

## Build 402 - 2025-12-02

- automated build

## Build 401 - 2025-12-02

- automated build

## Build 400 - 2025-12-02

- automated build

## Build 399 - 2025-12-02

- automated build

## Build 398 - 2025-12-02

- automated build

## Build 397 - 2025-12-02

- automated build

## Build 396 - 2025-12-02

- automated build

## Build 395 - 2025-12-02

- automated build

## Build 394 - 2025-12-02

- automated build

## Build 393 - 2025-12-02

- automated build

## Build 392 - 2025-12-02

- automated build

## Build 391 - 2025-12-02

- automated build

## Build 390 - 2025-12-02

- automated build

## Build 389 - 2025-12-02

- automated build

## Build 388 - 2025-12-02

- automated build

## Build 387 - 2025-12-02

- automated build

## Build 386 - 2025-12-02

- automated build

## Build 385 - 2025-12-02

- automated build

## Build 384 - 2025-12-02

- automated build

## Build 383 - 2025-12-02

- automated build

## Build 382 - 2025-12-02

- automated build

## Build 381 - 2025-12-02

- automated build

## Build 380 - 2025-12-02

- automated build

## Build 379 - 2025-12-02

- automated build

## Build 378 - 2025-11-24

- automated build

## Build 377 - 2025-11-19

- automated build

## Build 376 - 2025-11-11

- automated build

## Build 375 - 2025-11-10

- automated build

## Build 374 - 2025-11-10

- automated build

## Build 373 - 2025-11-10

- automated build

## Build 372 - 2025-11-10

- automated build

## Build 371 - 2025-11-10

- automated build

## Build 370 - 2025-11-10

- automated build

## Build 369 - 2025-11-10

- automated build

## Build 368 - 2025-11-10

- automated build

## Build 367 - 2025-11-10

- automated build

## Build 366 - 2025-11-10

- automated build

## Build 365 - 2025-11-10

- automated build

## Build 364 - 2025-11-10

- automated build

## Build 363 - 2025-11-10

- automated build

## Build 362 - 2025-11-10

- automated build

## Build 361 - 2025-11-10

- automated build

## Build 360 - 2025-11-10

- automated build

## Build 359 - 2025-11-09

- automated build

## Build 358 - 2025-11-09

- automated build

## Build 357 - 2025-11-09

- automated build

## Build 356 - 2025-11-09

- automated build

## Build 355 - 2025-11-09

- automated build

## Build 354 - 2025-11-09

- automated build

## Build 353 - 2025-11-09

- automated build

## Build 352 - 2025-11-09

- automated build

## Build 351 - 2025-11-09

- automated build

## Build 350 - 2025-11-09

- automated build

## Build 349 - 2025-11-09

- automated build

## Build 348 - 2025-11-09

- automated build

## Build 347 - 2025-11-09

- automated build

## Build 346 - 2025-11-09

- automated build

## Build 345 - 2025-11-09

- automated build

## Build 344 - 2025-11-09

- automated build

## Build 343 - 2025-11-09

- automated build

## Build 342 - 2025-11-09

- automated build

## Build 341 - 2025-11-09

- automated build

## Build 340 - 2025-11-09

- automated build

## Build 339 - 2025-11-09

- automated build

## Build 338 - 2025-11-09

- automated build

## Build 337 - 2025-11-09

- automated build

## Build 336 - 2025-11-09

- automated build

## Build 335 - 2025-11-09

- automated build

## Build 334 - 2025-11-09

- automated build

## Build 333 - 2025-11-09

- automated build

## Build 332 - 2025-11-09

- automated build

## Build 331 - 2025-11-08

- automated build

## Build 330 - 2025-11-08

- automated build

## Build 329 - 2025-11-08

- automated build

## Build 328 - 2025-11-08

- automated build

## Build 327 - 2025-11-08

- automated build

## Build 326 - 2025-11-08

- automated build

## Build 325 - 2025-11-08

- automated build

## Build 324 - 2025-11-08

- automated build

## Build 323 - 2025-11-07

- automated build

## Build 322 - 2025-11-07

- automated build

## Build 321 - 2025-11-07

- automated build

## Build 320 - 2025-11-07

- automated build

## Build 319 - 2025-11-07

- automated build

## Build 318 - 2025-11-07

- automated build

## Build 317 - 2025-11-07

- automated build

## Build 316 - 2025-11-07

- automated build

## Build 315 - 2025-11-07

- automated build

## Build 314 - 2025-11-06

- automated build

## Build 313 - 2025-11-06

- automated build

## Build 312 - 2025-11-06

- automated build

## Build 311 - 2025-11-06

- automated build

## Build 310 - 2025-11-06

- automated build

## Build 309 - 2025-11-06

- automated build

## Build 308 - 2025-11-06

- automated build

## Build 307 - 2025-11-06

- automated build

## Build 306 - 2025-11-05

- automated build

## Build 305 - 2025-11-05

- automated build

## Build 304 - 2025-11-05

- automated build

## Build 303 - 2025-11-05

- automated build

## Build 302 - 2025-11-05

- automated build

## Build 301 - 2025-11-05

- automated build

## Build 300 - 2025-11-05

- automated build

## Build 299 - 2025-11-04

- automated build

## Build 298 - 2025-11-04

- automated build

## Build 297 - 2025-11-04

- automated build

## Build 296 - 2025-11-04

- automated build

## Build 295 - 2025-11-04

- automated build

## Build 294 - 2025-11-04

- automated build

## Build 293 - 2025-11-04

- automated build

## Build 292 - 2025-11-04

- automated build

## Build 291 - 2025-11-04

- automated build

## Build 290 - 2025-11-03

- automated build

## Build 289 - 2025-11-03

- automated build

## Build 288 - 2025-11-03

- automated build

## Build 287 - 2025-11-03

- automated build

## Build 286 - 2025-11-03

- automated build

## Build 285 - 2025-11-03

- automated build

## Build 284 - 2025-11-03

- automated build

## Build 283 - 2025-11-03

- automated build

## Build 282 - 2025-11-03

- automated build

## Build 281 - 2025-11-03

- automated build

## Build 280 - 2025-11-03

- automated build

## Build 279 - 2025-11-03

- automated build

## Build 278 - 2025-11-03

- automated build

## Build 277 - 2025-11-03

- automated build

## Build 276 - 2025-11-03

- automated build

## Build 275 - 2025-11-02

- automated build

## Build 274 - 2025-11-02

- automated build

## Build 273 - 2025-11-02

- automated build

## Build 272 - 2025-11-02

- automated build

## Build 271 - 2025-11-02

- automated build

## Build 270 - 2025-11-02

- automated build

## Build 269 - 2025-11-02

- automated build

## Build 268 - 2025-11-01

- automated build

## Build 267 - 2025-11-01

- automated build

## Build 266 - 2025-11-01

- automated build

## Build 265 - 2025-11-01

- automated build

## Build 264 - 2025-11-01

- automated build

## Build 263 - 2025-11-01

- automated build

## Build 262 - 2025-11-01

- automated build

## Build 261 - 2025-11-01

- automated build

## Build 260 - 2025-11-01

- automated build

## Build 259 - 2025-11-01

- automated build

## Build 258 - 2025-11-01

- automated build

## Build 257 - 2025-11-01

- automated build

## Build 256 - 2025-11-01

- automated build

## Build 255 - 2025-11-01

- automated build

## Build 254 - 2025-11-01

- automated build

## Build 253 - 2025-11-01

- automated build

## Build 252 - 2025-11-01

- automated build

## Build 251 - 2025-11-01

- automated build

## Build 250 - 2025-11-01

- automated build

## Build 249 - 2025-11-01

- automated build

## Build 248 - 2025-11-01

- automated build

## Build 247 - 2025-11-01

- automated build

## Build 246 - 2025-11-01

- automated build

## Build 245 - 2025-11-01

- automated build

## Build 244 - 2025-11-01

- automated build

## Build 243 - 2025-11-01

- automated build

## Build 242 - 2025-11-01

- automated build

## Build 241 - 2025-11-01

- automated build

## Build 240 - 2025-11-01

- automated build

## Build 239 - 2025-11-01

- automated build

## Build 238 - 2025-11-01

- automated build

## Build 237 - 2025-11-01

- automated build

## Build 236 - 2025-11-01

- automated build

## Build 235 - 2025-11-01

- automated build

## Build 234 - 2025-11-01

- automated build

## Build 233 - 2025-11-01

- automated build

## Build 232 - 2025-11-01

- automated build

## Build 231 - 2025-11-01

- automated build

## Build 230 - 2025-11-01

- automated build

## Build 229 - 2025-11-01

- automated build

## Build 228 - 2025-11-01

- automated build

## Build 227 - 2025-11-01

- automated build

## Build 226 - 2025-11-01

- automated build

## Build 225 - 2025-11-01

- automated build

## Build 224 - 2025-11-01

- automated build

## Build 223 - 2025-11-01

- automated build

## Build 222 - 2025-11-01

- automated build

## Build 221 - 2025-10-30

- automated build

## Build 220 - 2025-10-30

- automated build

## Build 219 - 2025-10-30

- automated build

## Build 218 - 2025-10-30

- automated build

## Build 217 - 2025-10-30

- automated build

## Build 216 - 2025-10-30

- automated build

## Build 215 - 2025-10-29

- automated build

## Build 214 - 2025-10-29

- automated build

# RD-Plan Changelog

Alle wichtigen Änderungen an diesem Projekt werden in dieser Datei dokumentiert.

## [1.0.0-beta.10] - 2025-10-26

### Hinzugefügt
- Excel Import/Export für Personal-Daten
- Settings Import/Export für Konfigurationen (JSON und Excel)
- Automatische Datei-Dialoge für Import/Export-Operationen
- Template-Generierung für neue Installationen

### Geändert
- Entfernung der initialen Personal-Daten-Seeding
- Verbesserte Database-Adapter-Architektur
- Erweiterte IPC-Handler für Datei-Operationen

### Behoben
- Settings-Synchronisation zwischen verschiedenen Fenstern
- Transaction-Safety bei Import-Operationen


## [1.0.0] - 2025-10-26

### Hinzugefügt
- Excel Import/Export für Personal-Daten
- Settings Import/Export für Konfigurationen (JSON und Excel)
- Automatische Datei-Dialoge für Import/Export-Operationen
- Template-Generierung für neue Installationen

### Geändert
- Entfernung der initialen Personal-Daten-Seeding
- Verbesserte Database-Adapter-Architektur
- Erweiterte IPC-Handler für Datei-Operationen

### Behoben
- Settings-Synchronisation zwischen verschiedenen Fenstern
- Transaction-Safety bei Import-Operationen


## [1.0.0] - 2025-10-26

### Hinzugefügt
- Excel Import/Export für Personal-Daten
- Settings Import/Export für Konfigurationen (JSON und Excel)
- Automatische Datei-Dialoge für Import/Export-Operationen
- Template-Generierung für neue Installationen

### Geändert
- Entfernung der initialen Personal-Daten-Seeding
- Verbesserte Database-Adapter-Architektur
- Erweiterte IPC-Handler für Datei-Operationen

### Behoben
- Settings-Synchronisation zwischen verschiedenen Fenstern
- Transaction-Safety bei Import-Operationen


## [1.0.0 Build {
  appId: 'com.example.rdplan',
  productName: 'RD-Plan',
  npmRebuild: false,
  win: { target: 'portable' },
  files: [ 'dist/**/*', 'node_modules/**/*', 'package.json' ]
}] - 2025-10-26

### Hinzugefügt
- Excel Import/Export für Personal-Daten
- Settings Import/Export für Konfigurationen (JSON und Excel)
- Automatische Datei-Dialoge für Import/Export-Operationen
- Template-Generierung für neue Installationen

### Geändert
- Entfernung der initialen Personal-Daten-Seeding
- Verbesserte Database-Adapter-Architektur
- Erweiterte IPC-Handler für Datei-Operationen

### Behoben
- Settings-Synchronisation zwischen verschiedenen Fenstern
- Transaction-Safety bei Import-Operationen


## [1.0.0 Build {
  appId: 'com.example.rdplan',
  productName: 'RD-Plan',
  npmRebuild: false,
  win: { target: 'portable' },
  files: [ 'dist/**/*', 'node_modules/**/*', 'package.json' ]
}] - 2025-10-26

### Hinzugefügt
- Excel Import/Export für Personal-Daten
- Settings Import/Export für Konfigurationen (JSON und Excel)
- Automatische Datei-Dialoge für Import/Export-Operationen
- Template-Generierung für neue Installationen

### Geändert
- Entfernung der initialen Personal-Daten-Seeding
- Verbesserte Database-Adapter-Architektur
- Erweiterte IPC-Handler für Datei-Operationen

### Behoben
- Settings-Synchronisation zwischen verschiedenen Fenstern
- Transaction-Safety bei Import-Operationen


## Build 202 - 2025-10-13

- automated build

## Build 201 - 2025-10-13

- automated build

## Build 200 - 2025-10-13

- automated build

## Build 199 - 2025-10-13

- automated build

## Build 198 - 2025-10-13

- automated build

## Build 197 - 2025-10-13

- automated build

## Build 196 - 2025-10-13

- automated build

## Build 195 - 2025-10-13

- automated build

## Build 194 - 2025-10-13

- automated build

## Build 193 - 2025-10-13

- automated build

## Build 192 - 2025-10-13

- automated build

## Build 191 - 2025-10-13

- automated build

## Build 190 - 2025-10-13

- automated build

## Build 189 - 2025-10-13

- automated build

## Build 188 - 2025-10-13

- automated build

## Build 187 - 2025-10-13

- automated build

## Build 186 - 2025-10-13

- automated build

## Build 185 - 2025-10-13

- automated build

## Build 184 - 2025-10-12

- automated build

## Build 183 - 2025-10-12

- automated build

## Build 182 - 2025-10-12

- automated build

## Build 181 - 2025-10-12

- automated build

## Build 180 - 2025-10-12

- automated build

## Build 179 - 2025-10-12

- automated build

## Build 178 - 2025-10-12

- automated build

## Build 177 - 2025-10-12

- automated build

## Build 176 - 2025-10-12

- automated build

## Build 175 - 2025-10-12

- automated build

## Build 174 - 2025-10-12

- automated build

## Build 173 - 2025-10-12

- automated build

## Build 172 - 2025-10-12

- automated build

## Build 171 - 2025-10-12

- automated build

## Build 170 - 2025-10-12

- automated build

## Build 169 - 2025-10-12

- automated build

## Build 168 - 2025-10-11

- automated build

## Build 167 - 2025-10-11

- automated build

## Build 166 - 2025-10-11

- automated build

## Build 165 - 2025-10-11

- automated build

## Build 164 - 2025-10-11

- automated build

## Build 163 - 2025-10-11

- automated build

## Build 162 - 2025-10-11

- automated build

## Build 161 - 2025-10-11

- automated build

## Build 160 - 2025-10-11

- automated build

## Build 159 - 2025-10-11

- automated build

## Build 158 - 2025-10-11

- automated build

## Build 157 - 2025-10-11

- automated build

## Build 156 - 2025-10-11

- automated build

## Build 155 - 2025-10-11

- automated build

## Build 154 - 2025-10-11

- automated build

## Build 153 - 2025-10-11

- automated build

## Build 152 - 2025-10-11

- automated build

## Build 151 - 2025-10-11

- automated build

## Build 150 - 2025-10-11

- automated build

## Build 149 - 2025-10-11

- automated build

## Build 148 - 2025-10-11

- automated build

## Build 147 - 2025-10-11

- automated build

## Build 146 - 2025-10-11

- automated build

## Build 145 - 2025-10-11

- automated build

## Build 144 - 2025-10-11

- automated build

## Build 143 - 2025-10-10

- automated build

## Build 142 - 2025-10-10

- automated build

## Build 141 - 2025-10-10

- automated build

## Build 140 - 2025-10-10

- automated build

## Build 139 - 2025-10-10

- automated build

## Build 138 - 2025-10-10

- automated build

## Build 137 - 2025-10-10

- automated build

## Build 136 - 2025-10-10

- automated build

## Build 135 - 2025-10-10

- automated build

## Build 134 - 2025-10-10

- automated build

## Build 133 - 2025-10-10

- automated build

## Build 132 - 2025-10-10

- automated build

## Build 131 - 2025-10-10

- automated build

## Build 130 - 2025-10-10

- automated build

## Build 129 - 2025-10-10

- automated build

## Build 128 - 2025-10-10

- automated build

## Build 127 - 2025-10-10

- automated build

## Build 126 - 2025-10-10

- automated build

## Build 125 - 2025-10-10

- automated build

## Build 124 - 2025-10-10

- automated build

## Build 123 - 2025-10-10

- automated build

## Build 122 - 2025-10-10

- automated build

## Build 121 - 2025-10-10

- automated build

## Build 120 - 2025-10-10

- automated build

## Build 119 - 2025-10-09

- automated build

## Build 118 - 2025-10-09

- automated build

## Build 117 - 2025-10-09

- automated build

## Build 116 - 2025-10-09

- automated build

## Build 115 - 2025-10-09

- automated build

## Build 114 - 2025-10-09

- automated build

## Build 113 - 2025-10-09

- automated build

## Build 112 - 2025-10-09

- automated build

## Build 111 - 2025-10-09

- automated build

## Build 110 - 2025-10-09

- automated build

## Build 109 - 2025-10-09

- automated build

## Build 108 - 2025-10-09

- automated build

## Build 107 - 2025-10-09

- automated build

## Build 106 - 2025-10-09

- automated build

## Build 105 - 2025-10-09

- automated build

## Build 104 - 2025-10-09

- automated build

## Build 103 - 2025-10-09

- automated build

## Build 102 - 2025-10-09

- automated build

## Build 101 - 2025-10-09

- automated build

## Build 100 - 2025-10-09

- automated build

## Build 99 - 2025-10-09

- automated build

## Build 98 - 2025-10-09

- automated build

## Build 97 - 2025-10-09

- automated build

## Build 96 - 2025-10-09

- automated build

## Build 95 - 2025-10-09

- automated build

## Build 94 - 2025-10-09

- automated build

## Build 93 - 2025-10-09

- automated build

## Build 92 - 2025-10-09

- automated build

## Build 91 - 2025-10-09

- automated build

## Build 90 - 2025-10-09

- automated build

## Build 89 - 2025-10-09

- automated build

## Build 88 - 2025-10-09

- automated build

## Build 87 - 2025-10-09

- automated build

## Build 86 - 2025-10-08

- automated build

## Build 85 - 2025-10-08

- automated build

## Build 84 - 2025-10-08

- automated build

## Build 83 - 2025-10-08

- automated build

## Build 82 - 2025-10-08

- automated build

## Build 81 - 2025-10-08

- automated build

## Build 80 - 2025-10-08

- automated build

## Build 79 - 2025-10-08

- automated build

## Build 78 - 2025-10-08

- automated build

## Build 77 - 2025-10-08

- automated build

## Build 76 - 2025-10-08

- automated build

## Build 75 - 2025-10-08

- automated build

## Build 74 - 2025-10-08

- automated build

## Build 73 - 2025-10-08

- automated build

## Build 72 - 2025-10-08

- automated build

## Build 71 - 2025-10-08

- automated build

## Build 70 - 2025-10-08

- automated build

## Build 69 - 2025-10-08

- automated build

## Build 68 - 2025-10-08

- automated build

## Build 67 - 2025-10-08

- automated build

## Build 66 - 2025-10-08

- automated build

## Build 65 - 2025-10-08

- automated build

## Build 64 - 2025-10-08

- automated build

## Build 63 - 2025-10-08

- automated build

## Build 62 - 2025-10-08

- automated build

## Build 61 - 2025-10-08

- automated build

## Build 60 - 2025-10-08

- automated build

## Build 59 - 2025-10-08

- automated build

## Build 58 - 2025-10-08

- automated build

## Build 57 - 2025-10-08

- automated build

## Build 56 - 2025-10-08

- automated build

## Build 55 - 2025-10-08

- automated build

## Build 54 - 2025-10-07

- automated build

## Build 53 - 2025-10-07

- automated build

## Build 52 - 2025-10-07

- automated build

## Build 51 - 2025-10-07

- automated build

## Build 50 - 2025-10-07

- automated build

## Build 49 - 2025-10-07

- automated build

## Build 48 - 2025-10-07

- automated build

## Build 47 - 2025-10-07

- automated build

## Build 46 - 2025-10-07

- automated build

## Build 45 - 2025-10-07

- automated build

## Build 44 - 2025-10-07

- automated build

## Build 43 - 2025-10-07

- automated build

## Build 42 - 2025-10-07

- automated build

## Build 41 - 2025-10-06

- automated build

## Build 40 - 2025-10-06

- automated build

## Build 39 - 2025-10-06

- automated build

## Build 38 - 2025-10-06

- automated build

## Build 37 - 2025-10-06

- automated build

## Build 36 - 2025-10-06

- automated build

## Build 35 - 2025-10-06

- automated build

## Build 35 - 2025-10-06

- RTW/NEF: Kolleg:innen mit Dienstart-Auswertung „ITW“ werden an diesem Tag in allen RTW/NEF-Dropdowns ausgeblendet (24h bleibt zulässig).
- Dienstplan: Neue Kopfzeilen-Zeile „ITW-Schichtfolge“ mit Anzeige des aktuellen 3×7-IW-Musters über das Jahr.
- Einteilung: ITW-Schichtfolge unter der Abteilung entfernt (Anzeige nur noch im Dienstplan).

## Build 34 - 2025-10-06

- automated build

## Build 33 - 2025-10-06

- automated build

## Build 32 - 2025-10-06

- automated build

## Build 31 - 2025-10-06

- automated build

## Build 31 - 2025-10-06

- Dienst-Ermittlung: 'V' als konfigurierbarer Dienstcode berücksichtigt (24h), nur Codes aus den Einstellungen zählen.
- Dropdown-Logik: Auswahl bleibt bestehen; fehlerhafte Doppelbelegungs-Bereinigung entfernt.
- Keyboard-Shortcuts: Backspace/Entf löscht Slot-Zuweisung und schließt das Dropdown.
- Leere Option: Löschen per Auswahl der leeren Option möglich (Dropdown schließt ebenfalls).
- DB: clearSlotAssignments lässt 'V' bestehen, wenn 'V' als Shift-Type konfiguriert ist.

## Build 30 - 2025-10-05

- automated build

## Build 29 - 2025-10-05

- automated build

## Build 28 - 2025-10-05

- automated build

## Build 27 - 2025-10-05

- automated build

## Build 26 - 2025-10-05

- automated build

## Build 25 - 2025-10-05

- automated build

## Build 24 - 2025-10-05

- automated build

## Build 23 - 2025-10-05

- automated build

## Build 22 - 2025-10-05

- automated build

## Build 21 - 2025-10-05

- automated build

## Build 20 - 2025-10-05

- automated build

## Build 19 - 2025-10-05

- automated build

## Build 18 - 2025-10-05

- automated build

## Build 17 - 2025-10-05

- automated build

## Build 16 - 2025-10-05

- automated build

## Build 15 - 2025-10-05

- automated build

## Build 14 - 2025-10-05

- automated build

## Build 13 - 2025-10-05

- automated build

## Build 12 - 2025-10-05

- automated build

## Build 11 - 2025-10-05

- automated build

## Build 10 - 2025-10-05

- automated build

## Build 9 - 2025-10-05

- automated build

## Build 8 - 2025-10-05

- automated build

## Build 7 - 2025-10-05

- automated build

## Build 6 - 2025-10-05

- automated build

## Build 5 - 2025-10-05

- automated build

# Changelog

## Build 3 (Version 0.1, 04.10.2025)
- Bugfix: 1.1. kann jetzt korrekt im Dienstplan eingetragen werden (UTC-Datum).
- Build- und Versionsanzeige im Dienstplan hinzugefügt.

## Build 1 (Version 0.1, 04.10.2025)
- Initialisierung des Buildzählers und der Versionierung
- Anzeige der Build-Nummer und Version auf der Hauptseite geplant
