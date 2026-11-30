import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'de.notesmith.verein',
  appName: 'Notesmith',
  webDir: 'dist',
  backgroundColor: '#0b1120',
  android: {
    allowMixedContent: false,
    backgroundColor: '#0b1120',
  },
};

export default config;
