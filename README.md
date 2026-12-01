# Notesmith – Digitale Vereinsmappe

Werbefreie, komplett lokale Offline-App (PWA & Android via Capacitor) für Musikvereine zum Verwalten von Noten-PDFs, Erstellen von Setlists, Einzeichnen von Notizen, Üben mit Metronom und schrittweisen Auswendiglernen.

## Funktionen

- **PDF-Notenarchiv:** Beliebig viele PDFs per Drag & Drop oder Dateiauswahl gleichzeitig importieren, nach frei anpassbaren Kategorien (*Marsch, Polka & Walzer, Konzertwerk, Modern & Pop, Choral, …*) filtern und durchsuchen.
- **Setlists & Auftrittsmodus:** Programme für Konzerte, Festzüge oder Proben zusammenstellen, Hinweise pro Stück hinterlegen (z. B. *„Ohne Wiederholung“*) und im Auftrittsmodus nahtlos von Stück zu Stück blättern.
- **Auswendig-Lernen-Trainer (SRS):** Automatische Erkennung einzelner Notenzeilen und Taktstriche direkt aus dem PDF – inklusive schrittweisem Verdecken einzelner Takte, Vorzeilen-Kontext, Mini-Positionskarte und Spaced-Repetition-Wiederholungsplan.
- **Direkt auf Noten schreiben:** Stift, Textmarker, Text-Notizen, Ausschnitt-Werkzeug und Radierer direkt auf jeder PDF-Seite – zoomunabhängig gespeichert.
- **Eingebautes Metronom:** Präzises Web-Audio-Metronom mit Tap-Tempo, Taktarten (`4/4`, `3/4`, `2/4`, `2/2` Alla breve, `6/8`, `5/4`, `1/4`), Achtel-Unterteilung, speicherbarem Tempo pro Stück sowie **„Nur Licht“-Modus** für lautloses Einzählen beim Auftritt.
- **Bühnen-Extras & Dunkelmodus:** Einzelseiten- & Doppelseiten-Ansicht, **Farbinvertierer für dunkle Bühnen** (damit das Display im Dunkeln nicht weiß strahlt – inkl. kontrastangepasster Stiftfarben), warmes Notenpapier, Vollbildmodus sowie automatische Unterstützung für **Bluetooth-Fußpedale** (`Pfeiltasten` / `PageUp` / `PageDown` / `Leertaste`) und Tippen an den Seitenrändern.
- **Zweisprachig (DE / EN):** Komplette Oberfläche jederzeit per Klick zwischen **Deutsch** und **Englisch** umschaltbar.
- **100 % Lokal & Offline + Backup:** Alle PDFs, Setlists, Lernkarten und Markierungen liegen lokal auf deinem Gerät (IndexedDB) und lassen sich jederzeit als `.notesmith.json`-Datei sichern und auf andere Geräte übertragen.

## Entwicklung & Start am PC

```powershell
npm.cmd install
npm.cmd run dev
```

Im lokalen WLAN testen (z. B. für Tablet oder Smartphone):

```powershell
npx.cmd vite --host
```

## Produktions-Build & Android (Capacitor)

Web-Build erstellen:

```powershell
npm.cmd run build
npm.cmd run preview
```

Android-Projekt synchronisieren:

```powershell
npm.cmd run android:sync
```

Falls eine lokale `Notesmith.apk` im Projektordner liegt, kann sie im Heim-WLAN bereitgestellt werden:

```powershell
npm.cmd run apk:serve
```

*(Öffne anschließend die angezeigte lokale Adresse wie `http://192.168.x.x:8090` im Browser auf dem Android-Gerät.)*

## Autor & Lizenz

- **Made by Simon Liebl** ([github.com/siro098](https://github.com/siro098))
- **Freiwillige Unterstützung:** [buymeacoffee.com/siro098](https://buymeacoffee.com/siro098) *(komplett freiwillig – die App ist ohne Einschränkungen kostenlos & werbefrei)*
- **Lizenz:** Veröffentlicht unter der **PolyForm Noncommercial License 1.0.0** *inkl. Zusatzgenehmigung für Musiker, Dirigenten & Musikunterricht* (unveränderte Nutzung der App ist auch bei bezahlten Auftritten/Honoraren kostenlos erlaubt; kommerzieller Weiterverkauf, App-Store-Verkauf oder kostenpflichtiges Hosting der Software sind untersagt) – siehe [LICENSE](./LICENSE).
- **Drittanbieter-Lizenzen:** Hinweise zu verwendeten Open-Source-Bibliotheken befinden sich in [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) sowie direkt in der App unter *Info*.
- **Datenschutz:** 100 % offline ohne Datenerhebung – siehe [PRIVACY.md](./PRIVACY.md).
