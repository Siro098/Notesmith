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
