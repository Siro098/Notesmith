import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apkPath = path.resolve(__dirname, '..', 'Notesmith.apk');
const port = 8090;

function getLanIps() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const list of Object.values(nets)) {
    for (const iface of list || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push(iface.address);
      }
    }
  }
  return ips;
}

const server = http.createServer((req, res) => {
  if (req.url === '/Notesmith.apk') {
    if (!fs.existsSync(apkPath)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Notesmith.apk nicht gefunden.');
      return;
    }
    const stat = fs.statSync(apkPath);
    res.writeHead(200, {
      'Content-Type': 'application/vnd.android.package-archive',
      'Content-Length': stat.size,
      'Content-Disposition': 'attachment; filename="Notesmith.apk"',
    });
    fs.createReadStream(apkPath).pipe(res);
    return;
  }

  const stat = fs.existsSync(apkPath) ? fs.statSync(apkPath) : null;
  const sizeMb = stat ? (stat.size / (1024 * 1024)).toFixed(1) : '?';

  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Notesmith Android-App installieren</title>
  <style>
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #0b1120; color: #f8fafc; font-family: system-ui, sans-serif; padding: 24px; box-sizing: border-box; }
    .card { max-width: 460px; background: #131c31; border: 1px solid rgba(148,163,184,0.25); border-radius: 20px; padding: 32px 26px; text-align: center; box-shadow: 0 20px 45px rgba(0,0,0,0.5); }
    h1 { margin: 0 0 8px; font-size: 1.6rem; }
    p { color: #94a3b8; line-height: 1.55; margin: 0 0 24px; }
    a.btn { display: inline-block; background: #f59e0b; color: #0b1120; text-decoration: none; font-weight: 800; font-size: 1.08rem; padding: 15px 28px; border-radius: 12px; }
    ol { text-align: left; color: #cbd5e1; line-height: 1.65; margin-top: 24px; padding-left: 20px; font-size: 0.92rem; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Notesmith für Android</h1>
    <p>Echte native Android-App · komplett werbefrei & offline nutzbar (${sizeMb} MB)</p>
    <a class="btn" href="/Notesmith.apk">Notesmith.apk herunterladen</a>
    <ol>
      <li>Tippe oben auf <strong>„Notesmith.apk herunterladen“</strong>.</li>
      <li>Öffne die heruntergeladene Datei in der Benachrichtigung / in Chrome.</li>
      <li>Erlaube einmalig <em>„Unbekannte Apps installieren“</em> und tippe auf <strong>Installieren</strong>.</li>
      <li>Fertig! Ab sofort liegt <strong>Notesmith</strong> als eigene App auf deinem Tablet – dein PC wird nicht mehr gebraucht.</li>
    </ol>
  </div>
</body>
</html>`);
});

server.listen(port, '0.0.0.0', () => {
  console.log('Notesmith APK-Download-Server bereit:');
  for (const ip of getLanIps()) {
    console.log(`  -> http://${ip}:${port}`);
  }
});
