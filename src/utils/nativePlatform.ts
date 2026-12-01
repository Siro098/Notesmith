import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { StatusBar, Style } from '@capacitor/status-bar';

export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

export async function initNativeUi(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await StatusBar.setStyle({ style: Style.Dark });
    await StatusBar.setBackgroundColor({ color: '#0b1120' });
  } catch {
    // Ignore on platforms without status bar plugin support
  }
}

export function subscribeHardwareBack(onBack: () => boolean): () => void {
  if (!Capacitor.isNativePlatform()) {
    return () => {};
  }
  const listenerPromise = CapApp.addListener('backButton', () => {
    const handled = onBack();
    if (!handled) {
      void CapApp.minimizeApp();
    }
  });

  return () => {
    void listenerPromise.then((handle) => handle.remove());
  };
}

export async function saveOrShareBackupFile(
  filename: string,
  jsonContent: string,
  lang: 'de' | 'en' = 'de'
): Promise<string> {
  const isEn = lang === 'en';
  if (Capacitor.isNativePlatform()) {
    const written = await Filesystem.writeFile({
      path: filename,
      data: jsonContent,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    await Share.share({
      title: 'Notesmith Backup',
      text: isEn
        ? 'Backup of your sheet music, setlists, and annotations'
        : 'Sicherung deiner Noten, Setlists und Markierungen',
      url: written.uri,
      dialogTitle: isEn
        ? 'Save or share Notesmith backup'
        : 'Notesmith-Backup speichern oder teilen',
    });
    return isEn ? 'Backup ready to save / share!' : 'Backup bereit zum Speichern / Teilen!';
  }

  const blob = new Blob([jsonContent], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  return isEn ? 'Backup downloaded successfully!' : 'Backup erfolgreich heruntergeladen!';
}
