# Linus World Map – Anleitung für Claude

Statische Website (GitHub Pages) für Linus' NFC-Weltkarte. Alle Inhalte sind mit AES-GCM
verschlüsselt; der Schlüssel (32 Hex-Zeichen) steckt nur in den Pin-Links und **niemals** im Repo.

## Einmalig pro Sitzung

```bash
pip install --break-system-packages -q cryptography pillow pillow-heif reverse_geocoder
python3 tools/weltkarte.py key "<einen Pin-Link von Linus, z.B. ...#p3-0123abcd...>"
python3 tools/weltkarte.py unseal        # -> tools/.work/manifest.json (gitignored)
python3 tools/weltkarte.py check
```

Ohne Pin-Link von Linus kannst du nichts ändern – dann freundlich danach fragen
(er kann ihn auf der Website unter „Pins & NFC-Links“ kopieren).

## Neue Reise aus einem Fotoordner

1. Fotos holen (angehängt oder per Geräte-Brücke aus seinem Ordner) nach z.B. `/tmp/fotos/schottland`.
2. Anlegen:
   ```bash
   python3 tools/weltkarte.py add-trip /tmp/fotos/schottland --title "Schottland" --pin 5 --max 80
   ```
   Das liest Aufnahmezeit + GPS aus den Fotos, bildet Stationen (neue Station ab `--gap-km 25`),
   benennt sie offline nach dem nächsten Ort, verkleinert die Bilder, **entfernt alle Metadaten**
   und verschlüsselt alles. Ohne GPS: eine Station pro Tag, Koordinaten müssen nachgetragen werden.
3. `tools/.work/manifest.json` überarbeiten:
   - Stationen sinnvoll zusammenlegen/umbenennen (deutsche Ortsnamen, z.B. „Florenz“ statt „Florence“),
   - `title` jeder Station kurz und persönlich, `place` = „Ort, Region“,
   - `text`: 1–3 Sätze **aus Linus' Stichpunkten** – nichts erfinden, was er nicht erzählt hat;
     ohne Stichpunkte lieber leer lassen und ihn fragen,
   - `subtitle` der Reise (z.B. „Mit dem Zelt durch die Highlands“), `zoom` pro Station (9 = Region, 13 = Stadt),
   - Fotos pro Station auswählen/sortieren (Bilder ansehen!), `cover` = id des Titelbilds.
   - Anreise/Rückreise (Flughafen, Flugzeug) als eigene Stationen mit `"travel": true` –
     die zählen nicht für die Pin-Position auf dem Globus (sonst landet der Pin im Atlantik).
   - Fotos ohne GPS (z. B. von Freunden per Messenger) nach Bildinhalt der passenden Station zuordnen.
4. Verschlüsseln + aufräumen + prüfen:
   ```bash
   python3 tools/weltkarte.py seal && python3 tools/weltkarte.py gc && python3 tools/weltkarte.py check
   ```
5. Sobald es die erste echte Reise gibt: Beispielreisen entfernen
   `python3 tools/weltkarte.py remove-trip --demo`
6. Committen und pushen (nur `data/` und `media/` ändern sich), Linus kurz sagen, welcher Pin jetzt was zeigt.

## Regeln

- Schlüssel, Pin-Links und `tools/.work/` nie committen, nie in Commit-Nachrichten schreiben.
- Keine unverschlüsselten Fotos ins Repo legen.
- `weltkarte.py rekey` nur auf ausdrücklichen Wunsch (danach müssen **alle** Pins neu beschrieben werden).
- Website-Code: reines HTML/CSS/ES-Module ohne Build-Schritt. Karten-Kacheln von tiles.openfreemap.org,
  Fallback-Karte aus `assets/geo/countries-50m.json`.
