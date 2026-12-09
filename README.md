# Rotator

Minimalistische Zeichenscheibe für Android-Smartphones und Tablets. Farbige Spuren auf Schwarz, ohne sichtbare Beschriftung, ohne Framework oder externe Dienste.

**App:** https://thisisbert.github.io/Rotator/

## Bedienung

- Außenring tangential wischen: anschubsen, mehrfach wischen für mehr Schwung. Gegenrichtung bremst oder kehrt die Rotation um. Festhalten am Ring bremst.
- Innen mit Finger oder Stift zeichnen, auch während der Rotation. Stift still halten für Kreise, zur Mitte bewegen für Spiralen. Kurzes Antippen erzeugt Punkte.
- Ring und Zeichenfläche lassen sich gleichzeitig bedienen. Bei erkanntem Stiftkontakt werden zusätzliche Fingerkontakte im Zeichenbereich ignoriert; der Außenring bleibt bedienbar.
- Symbole: Stift, Radierer, Strichstärke, Farbe, Stopp, Rückgängig (sechs Schritte), Löschen. Löschen ist rückgängig machbar.
- Der Punkt öffnet vier direkt wählbare Strichstärken. Die Wellenlinie daneben aktiviert/deaktiviert druckabhängige Breite für Stifte: mittlerer Druck entspricht der gewählten Stärke, leichter Druck zeichnet feiner, stärkerer breiter. Finger und Maus zeichnen mit konstanter Breite. Der Stift und Browser müssen echte Druckwerte liefern.
- Der Farbkreis öffnet die ursprünglichen Pastellfarben, die sechs zuletzt gewählten Farben und den Regenbogenmodus. Das Plus öffnet direkt die freie Farbfläche mit Farbton- und Helligkeitsreglern auf Schwarz. Der Pfeil führt zurück zur Palette. Eigene Farben werden beim Verlassen des Farbfelds in die zuletzt genutzten Farben aufgenommen; Farben und Einstellungen bleiben nach einem Neustart erhalten.
- Der Regenbogenkreis aktiviert einen kontinuierlichen Farbverlauf entlang der Spur. Auch ein stillgehaltener Stift erzeugt auf der rotierenden Scheibe das Spektrum; auf einer ruhenden Scheibe bleibt ein Punkt farbstabil. Eine feste Farbe beendet den Regenbogenmodus. Der Radierer radiert weiterhin alle Farben.
- Desktop: Mausrad dreht; Leertaste stoppt; Strg/Cmd+Z macht rückgängig.
- Android: Im Browser-Menü „App installieren“ beziehungsweise „Zum Startbildschirm hinzufügen“. Wenn verfügbar erscheint zusätzlich ein Installationssymbol.

Nach dem ersten vollständigen Laden funktioniert die App offline. Die Zeichnung wird lokal in IndexedDB gespeichert, nicht hochgeladen. Browserdaten löschen entfernt sie. Rückgängig-Historie und Drehgeschwindigkeit gelten nur für die laufende Sitzung.

## Experimentelle Zusatzachse

- Mit dem Achsensymbol oben rechts (im Querformat neben der Galerie) die Scheibe anhalten und einen bereits gezeichneten Farbpunkt antippen. Die Auswahl rastet auf den nächstgelegenen sichtbaren Bildpixel ein; auch Punkte auf Linien sind möglich. Das mintfarbene Fadenkreuz folgt dem Punkt auf der Scheibe. Erneutes Tippen auf das Achsensymbol beendet den Modus.
- Solange die Achse aktiv ist, beziehen sich Stift, Radierer und Regenbogen auf ein zusätzlich um diesen Punkt rotierendes Koordinatensystem. Die relative Drehung beginnt bei jedem neuen Kontakt bei null, sodass der erste Strich unter der Stiftspitze liegt.
- Das Spur-Symbol erscheint erst bei gewählter Achse. Antippen, dann auf der Zeichenscheibe eine virtuelle Stiftspitze platzieren. Die Spitze zeichnet bei Bewegung der Hauptscheibe selbstständig weiter, mit der beim Setzen gewählten Farbe, Strichstärke und Zeichenart. Erneutes Antippen des Spur-Symbols oder manuelles Zeichnen beendet die automatische Spur; Stopp hält sie nur an. Der helle Ring zeigt die tatsächliche, transformierte Stiftposition.
- Der Regler stellt das Drehverhältnis von −20× bis +20× in Schritten von 0,01 ein. Für genaue Werte das Zahlenfeld antippen und den Wert eingeben. Negative Werte kehren die Zusatzrotation um; 0× hält die relative Zusatzrotation an. Der Regler kann während einer laufenden automatischen Spur oder eines manuellen Strichs bewegt werden: Der bisher erreichte Zusatzwinkel bleibt erhalten und die neue Drehgeschwindigkeit wirkt erst ab diesem Moment. So entsteht eine zusammenhängende Linie ohne Sprünge. Bei sehr hohen Verhältnissen und Drehzahlen steigt der Rechenaufwand, insbesondere im Regenbogenmodus. Die Kurven werden am äußeren Scheibenrand abgeschnitten.
- Die automatische Spur ist als ein Rückgängig-Schritt gespeichert. Rückgängig beendet die Spur und entfernt die Achse, falls der ausgewählte Pixel nicht mehr vorhanden ist. Löschen und Öffnen eines Galeriebildes setzen den Modus zurück; Achse und Stiftspitze werden nicht dauerhaft gespeichert. Die Hilfsmarkierungen erscheinen weder im PNG noch in der Galerie.

## Lokale Galerie

Das Bildsymbol oben links öffnet die aktuelle Zeichnung als Detailansicht über der Galerie. Das X der Detailansicht führt zum Raster mit drei Spalten zurück. Ein Vorschaubild öffnet die schwebende Detailansicht; die umliegenden Galeriebilder bleiben sichtbar. Die aktuelle Zeichnung bietet Speichern, Runterladen und deaktiviertes Löschen; gespeicherte Bilder bieten Öffnen, Runterladen und Löschen. Öffnen ist rückgängig machbar. Downloads sind PNGs mit schwarzem Hintergrund.

Die Galerie funktioniert offline und bleibt nach einem Neustart erhalten. Sie wird nicht zwischen Geräten synchronisiert. Das Löschen von Browser-/App-Daten entfernt auch die Galerie; wichtige Bilder deshalb als PNG exportieren. Die App fragt nach Möglichkeit dauerhaften Browserspeicher an, dessen Freigabe der Browser entscheidet.

## Entwicklung

Node.js 22 oder neuer, keine npm-Abhängigkeiten:

```sh
npm test
npm run dev
```

Vorschau: http://127.0.0.1:4173/Rotator/

`public/` ist die vollständige statische PWA. `physics.js` enthält zeitbasierte Rotation und adaptive Abtastung in Scheibenkoordinaten. Die Zeichnung liegt auf einer separaten 1536×1536-Pixel-Fläche. Bis zu acht Umdrehungen pro Sekunde; kurze Mehrfachbelichtung reduziert Stroboskopeffekte. Der tatsächliche Bewegungseindruck hängt von Bildwiederholrate und Leistung des Geräts ab.

Die Rotationsunschärfe in `rotation-blur.js` verwendet weiterhin 6 ms Belichtungszeit. Die Zahl der Zwischenpositionen wächst mit Drehgeschwindigkeit und Bildgröße von 1 bis 256; im Zwischenpuffer bleibt ihr Abstand am Rand höchstens ein Pixel. Jeder Mischdurchlauf verdoppelt die Positionenzahl, wodurch maximal acht Durchläufe statt 256 vollständiger Einzelbilder nötig sind. Die Zwischenpuffer sind für begrenzte Renderkosten auf 1024×1024 Pixel beschränkt. Unveränderte Zeichnungen können den vorberechneten Unschärfepuffer bei nur geringfügig geänderter Geschwindigkeit wiederverwenden. Im Stillstand wird direkt die scharfe Originalzeichnung gerendert. Der Außenring bleibt separat gerendert.

## GitHub Pages

In Settings → Pages ist GitHub Actions als Quelle eingestellt. Jeder Push auf `main` führt die Physiktests aus und veröffentlicht `public/` über `.github/workflows/pages.yml`.

Bei Änderungen an gecachten App-Dateien die Version in `public/sw.js` erhöhen. Ein neues Offline-Paket wird nach Schließen aller alten App-Fenster aktiv.

## Prüfung

Automatische Tests prüfen Reibung unabhängig von der Bildrate, Winkelsprünge am Kreisübergang, die inverse Rotation und kontinuierliche Kreis-/Spiralspuren bei hoher Drehzahl. Browserprüfungen ergänzen die Tests. Die Haptik, Stiftdruck und gerätespezifische Handballenerkennung sollten zusätzlich auf echter Android-Hardware beurteilt werden.

## Virtuelle Kamera

Das Kamerasymbol aktiviert den Stroboskopmodus: 1–60 FPS (0,1 FPS Schritte), −480 bis +480 U/min und optional die normale Bewegungsunschärfe (standardmäßig aus). Beide Werte lassen sich per Regler oder Zahlenfeld setzen. Die Scheibe hält im Kameramodus zwischen Gesten ihre Drehzahl; beim Ausschalten gilt wieder die normale Trägheit. Der Stopp-Knopf hält wie gewohnt an. Die virtuelle Kamera tastet feste Zeitpunkte ab, unabhängig vom Display; bei niedriger Bildschirm-Bildrate können Aufnahmen übersprungen werden. Gezeichnet wird weiterhin kontinuierlich auf die physisch rotierende Scheibe. Beispiel: 12 gleichmäßig verteilte Punkte, 30 FPS und 150 U/min ergeben ein scheinbar stehendes Muster.
