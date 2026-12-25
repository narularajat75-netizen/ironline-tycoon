export default {
  appId: 'com.ironlinestudio.railempire',
  appName: 'Ironline Tycoon',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    iosScheme: 'capacitor',
  },
  ios: {
    contentInset: 'never',
    backgroundColor: '#0b1826',
    preferredContentMode: 'mobile',
    scrollEnabled: false,
  },
  android: {
    backgroundColor: '#0b1826',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 600,
      backgroundColor: '#0b1826',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0b1826',
    },
    Haptics: {},
  },
};
