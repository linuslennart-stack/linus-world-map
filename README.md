# Linus World Map

Meine Weltkarte im Zimmer – jeder Pin hat einen NFC-Tag. Wer ihn mit dem Handy scannt,
landet hier auf der Reise mit Karte, Route und Fotos.

## So funktioniert's

- **Alles ist verschlüsselt.** Titel, Orte, Texte und Fotos liegen hier im Repository nur
  als verschlüsselte Dateien (`data/manifest.enc`, `media/*.bin`). Ohne Schlüssel ist das Datensalat.
- **Der Schlüssel steckt in den Pins.** Jeder Pin trägt einen festen Link:
  `https://<name>.github.io/<repo>/#p5-<schlüssel>` (Pin 5). Die Website liest den Schlüssel aus
  dem Link, entschlüsselt alles im Browser und entfernt ihn sofort wieder aus der Adresszeile.
- **Pins werden nur einmal beschrieben.** Welche Reise zu welchem Pin gehört, steht in der
  verschlüsselten Karte. Eine Reise einem Pin zuordnen = nur die Karte ändern, nicht den Tag.
- Die Fotos werden beim Hinzufügen verkleinert und **ohne Standortdaten** gespeichert.
- Karten: © OpenStreetMap-Mitwirkende, OpenMapTiles, OpenFreeMap, Natural Earth.

## Pins beschreiben (einmalig)

1. Website mit einem Pin-Link öffnen → unten **Pins & NFC-Links**.
2. Bei Pin X auf **Link kopieren**.
3. App **NFC Tools** → *Schreiben* → *Datensatz hinzufügen* → *URL* → einfügen → *Schreiben*,
   Handy an den Pin halten. **Nicht** „Tag sperren“ benutzen.

## Neue Reise anlegen

Das macht Claude: Fotoordner + Pin-Nummer + ein paar Stichpunkte pro Station schicken,
dazu einen Pin-Link (für den Schlüssel). Die genauen Schritte stehen in `CLAUDE.md`.

## Aufbau

```
index.html              Seite
assets/app.css          Design
assets/js/              main (Ablauf), globe (Punkte-Globus), board (Fallblatt-Titel),
                        tripmap (Reiseansicht), mapgl (Karte mit Straßen, WebGL),
                        mapflat (Ersatzkarte ohne WebGL), story (Fotos + Text), crypto, media, util, icons
assets/vendor/          MapLibre GL, topojson-client (lokal, keine fremden Skripte)
assets/geo/             Globus-Punkte, Länderumrisse (Fallback-Karte)
assets/fonts/           Schriften (lokal, keine Google-Anfragen)
data/manifest.enc       verschlüsselte Karte (alle Reisen)
media/*.bin             verschlüsselte Fotos
tools/weltkarte.py      Werkzeug: Reisen anlegen, verschlüsseln, Pin-Links ausgeben
```
